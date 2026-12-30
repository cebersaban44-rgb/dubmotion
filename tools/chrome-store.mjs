// Sends the built zip to the Chrome Web Store (API v2) and shows what the store says about it. No packages needed.
//
//   node tools/chrome-store.mjs status
//   node tools/chrome-store.mjs submit <zip> <version> [--staged]
//
// Environment: CWS_SERVICE_ACCOUNT_JSON (secret: the key file of a Google service account that is linked to the
// publisher), CWS_PUBLISHER_ID and CWS_ITEM_ID (not secret). Without the secret, "submit" says so and ends well:
// the zip is then uploaded by hand.
//
// "submit" sends the zip for review and the store publishes it by itself once Google has approved it.
// With --staged it waits for "Publish" in the developer dashboard. It never cancels or replaces a review in progress.
// Docs: https://developer.chrome.com/docs/webstore/using-api
import crypto from 'node:crypto';
import fs from 'node:fs';

const API = 'https://chromewebstore.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const b64 = (x) => Buffer.from(x).toString('base64url');

export function signedJwt(account, now = Math.floor(Date.now() / 1000)) {
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: account.private_key_id }));
  const body = b64(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), account.private_key).toString('base64url')}`;
}

async function call(url, options = {}) {
  const r = await fetch(url, options);
  const text = await r.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {}
  // Google's own message only: the request, and with it the token, never reaches the log.
  if (!r.ok) throw new Error(`${new URL(url).pathname.split(':').pop()}: HTTP ${r.status} ${json.error?.message || json.error_description || ''}`.trim());
  return json;
}

export async function connect({ account, publisher, item }) {
  const grant = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedJwt(account) });
  const { access_token: token } = await call('https://oauth2.googleapis.com/token', { method: 'POST', body: grant });
  const headers = { Authorization: `Bearer ${token}` };
  const name = `publishers/${publisher}/items/${item}`;
  return {
    status: () => call(`${API}/v2/${name}:fetchStatus`, { headers }),
    upload: (zip) => call(`${API}/upload/v2/${name}:upload`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/zip' }, body: zip }),
    publish: (body) => call(`${API}/v2/${name}:publish`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  };
}

const versionOf = (s) => s?.distributionChannels?.map((c) => c.crxVersion).filter(Boolean).join(', ') || '';
export const describe = (s) =>
  [
    `published: ${s.publishedItemRevisionStatus ? `${versionOf(s.publishedItemRevisionStatus)} (${s.publishedItemRevisionStatus.state})` : 'nothing yet'}`,
    `submitted: ${s.submittedItemRevisionStatus ? `${versionOf(s.submittedItemRevisionStatus)} (${s.submittedItemRevisionStatus.state})` : 'nothing'}`,
    ...(s.takenDown ? ['TAKEN DOWN by the store: open the developer dashboard'] : []),
    ...(s.warned ? ['WARNING from the store: open the developer dashboard'] : []),
  ].join('\n');

export async function submit(store, zip, version, { staged = false, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const before = await store.status();
  if (before.takenDown) throw new Error('the store has taken the extension down; nothing was sent');
  const open = before.submittedItemRevisionStatus?.state;
  if (open === 'PENDING_REVIEW' || open === 'STAGED') throw new Error(`version ${versionOf(before.submittedItemRevisionStatus)} is still ${open}; nothing was sent. Wait for it, or cancel it in the developer dashboard`);

  let up = await store.upload(zip);
  const busy = (s) => s === 'IN_PROGRESS' || s === 'UPLOAD_IN_PROGRESS';
  let state = up.uploadState;
  for (let i = 0; busy(state) && i < 60; i++) {
    await wait(5000);
    state = (await store.status()).lastAsyncUploadState;
  }
  if (state !== 'SUCCEEDED') throw new Error(`the upload ended as ${state}`);
  if (up.crxVersion && up.crxVersion !== version) throw new Error(`the store read version ${up.crxVersion} from the zip, expected ${version}; it was not sent for review`);

  const sent = await store.publish({ publishType: staged ? 'STAGED_PUBLISH' : 'DEFAULT_PUBLISH' });
  return { state: sent.state, warnings: (sent.warningInfo?.warnings || []).map((w) => `${w.reason}: ${w.description}`) };
}

if (import.meta.main) {
  const [cmd, file, version] = process.argv.slice(2);
  const { CWS_SERVICE_ACCOUNT_JSON: json, CWS_PUBLISHER_ID: publisher, CWS_ITEM_ID: item } = process.env;
  const say = (t) => {
    console.log(t);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, t.replace(/^/gm, '    ') + '\n');
  };
  try {
    if (cmd !== 'status' && !(cmd === 'submit' && file && version)) throw new Error('usage: chrome-store.mjs status | submit <zip> <version> [--staged]');
    if ((!json || !publisher || !item) && cmd === 'submit') throw new Error('The store account is not set up here (CWS_SERVICE_ACCOUNT_JSON, CWS_PUBLISHER_ID, CWS_ITEM_ID). Nothing was sent, and the release is not published. Upload the zip by hand in the developer dashboard.');
    if (!json || !publisher || !item) say('The store account is not set up here (CWS_SERVICE_ACCOUNT_JSON, CWS_PUBLISHER_ID, CWS_ITEM_ID). Nothing was sent: upload the zip by hand in the developer dashboard.');
    else {
      const store = await connect({ account: JSON.parse(json), publisher, item });
      if (cmd === 'submit') {
        const r = await submit(store, fs.readFileSync(file), version, { staged: process.argv.includes('--staged') });
        say([`Version ${version} was sent to the store: ${r.state}`, ...r.warnings].join('\n'));
      }
      say(describe(await store.status()));
    }
  } catch (e) {
    console.log(`${process.env.GITHUB_ACTIONS ? '::error::' : ''}${e.message}`);
    process.exitCode = 1;
  }
}
