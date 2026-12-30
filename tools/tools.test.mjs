// The scripts the workflows rely on. Run: node --test "tools/*.test.mjs"
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { LICENSES, checkFolder, checkList } from './check-models.mjs';
import { CONTACT, checkMail, checkText } from './check-public.mjs';
import { changelogSection, hasDate, versionProblems, withDate } from './check-version.mjs';
import { signedJwt, submit } from './chrome-store.mjs';
import { modelBaseProblem, modelHosts, modelSources } from './config.mjs';
import { PACKS, addCard, makeRelease, pieceName, withPacks } from './models.mjs';
import { CONNECT, allowModels, cleanText, connectSources, inspectText } from './package.mjs';

const rules = (file, text) => checkText(file, text).map((x) => x.split(': ')[1]);
// Put together here, so this file does not trip the check itself.
const key = 'gsk' + '_' + 'a'.repeat(24);
const home = 'C:' + '\\Users\\' + 'someone\\x';

test('private things are found, and the message does not repeat them', () => {
  assert.deepEqual(rules('tools/a.mjs', `const k = '${key}';`), ['API key']);
  assert.ok(!checkText('tools/a.mjs', key)[0].includes('aaaa'));
  assert.deepEqual(rules('tools/a.py', `D = r'${home}'`), ['path of a personal computer']);
  assert.deepEqual(rules('tools/a.mjs', "'--disable-blink-features=Automation" + "Controlled'"), ['hides that the browser is automated']);
  assert.deepEqual(rules('results/s.json', '"gro' + 'q": "0123456789abcdef0123"'), ['API key']);
});
test('only our contact address may be published, and only where people look for it', () => {
  for (const f of ['extension/ui/api.js', 'PRIVACY.md', 'PRIVACY.tr.md', 'SUPPORT.md', 'SUPPORT.tr.md', 'SECURITY.md', 'site/kaldirildi.js', 'site/index.html', 'site/en/index.html', 'site/gizlilik/index.html', 'site/en/privacy/index.html']) assert.deepEqual(checkMail(f, `x ${CONTACT}.`), [], f);
  assert.deepEqual(checkMail('site/stil.css', CONTACT), ['site/stil.css:1: e-mail address']);
  assert.deepEqual(checkMail('engine/common.js', `// a\n// ${CONTACT}`), ['engine/common.js:2: e-mail address']);
  const other = 'someone' + '@' + 'mail.test';
  assert.deepEqual(checkMail('PRIVACY.md', `${CONTACT}, ${other}`), ['PRIVACY.md:1: e-mail address']);
  assert.deepEqual(checkMail('PRIVACY.md', 'x' + CONTACT), ['PRIVACY.md:1: e-mail address']);
  assert.deepEqual(checkMail('extension/ui/api.js', "'ornek@example.com'; '@huggingface/transformers@4.3.2'"), []);
  assert.deepEqual(checkMail('licenses/x.txt', other), []);
});
test('a local server is fine for tools and not in the extension', () => {
  assert.deepEqual(rules('tools/dev.mjs', 'http://localhost:5173'), []);
  assert.deepEqual(rules('engine/common.js', 'http://localhost:5173'), ['development server address']);
});
test('ordinary code passes', () => {
  assert.deepEqual(rules('extension/ui/api.js', "cloudKeys: { groq: 'ornek-anahtar-0000-3f7a' }"), []);
  assert.deepEqual(rules('extension/sw.js', "groq: () => fetch('https://api.groq.com/openai/v1/models')"), []);
});

test('versions', () => {
  const ok = (v, m, tag) => versionProblems({ pkg: { version: v }, manifest: m, tag }).length === 0;
  assert.ok(ok('1.2.0', { version: '1.2.0' }, 'v1.2.0'));
  assert.ok(ok('1.2.0-beta.1', { version: '1.2.0', version_name: '1.2.0-beta.1' }, 'v1.2.0-beta.1'));
  assert.ok(!ok('1.2.0', { version: '1.1.0' }));
  assert.ok(!ok('1.2.0', { version: '1.2.0' }, 'v1.2.1'));
  assert.ok(!ok('1.2.0-beta.1', { version: '1.2.0' }));
});
test('release notes come from the changelog', () => {
  const log = '# C\n\n## [Unreleased]\n\n## [1.1.0] - 2027-02-01\n\n### Added\n\n- x\n\n## [1.0.0] - 2027-01-01\n\n- y\n\n[1.0.0]: https://example.com\n';
  assert.equal(changelogSection(log, '1.1.0'), '### Added\n\n- x');
  assert.equal(changelogSection(log, '1.0.0'), '- y');
  assert.equal(changelogSection(log, 'Unreleased'), null);
  assert.equal(changelogSection(log, '9.9.9'), null);
});

test('the day of a release goes into the heading that has none, and only there', () => {
  const log = '# C\r\n\r\n## [1.1.0] - Yayınlanmadı\r\n\r\n- Unreleased\r\n\r\n## [1.0.0] - 2027-01-01\r\n';
  const done = withDate(log, '1.1.0', '2027-02-01');
  assert.equal(done, log.replace('Yayınlanmadı', '2027-02-01'));
  assert.ok(!hasDate(log, '1.1.0') && hasDate(done, '1.1.0') && hasDate(log, '1.0.0'));
  assert.equal(withDate(done, '1.1.0', '2027-02-02'), null);
  assert.equal(withDate(log, '1.2.0', '2027-02-02'), null);
});
test('the sign-in token can be checked with the public key', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwt = signedJwt({ client_email: 'a@b', private_key_id: 'k', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, 1000);
  const [h, b, s] = jwt.split('.');
  assert.ok(crypto.verify('RSA-SHA256', Buffer.from(`${h}.${b}`), publicKey, Buffer.from(s, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).exp, 4600);
});
const fakeStore = (o = {}) => {
  const calls = [];
  const states = o.states || [];
  return {
    calls,
    status: async () => (calls.push('status'), { submittedItemRevisionStatus: o.open && { state: o.open }, lastAsyncUploadState: states.shift() }),
    upload: async () => (calls.push('upload'), { uploadState: o.upload || 'SUCCEEDED', crxVersion: o.crx || '1.0.0' }),
    publish: async (b) => (calls.push('publish ' + b.publishType), { state: 'PENDING_REVIEW' }),
  };
};
const wait = async () => {};
test('a version is uploaded, then sent for review', async () => {
  const s = fakeStore();
  assert.equal((await submit(s, Buffer.from(''), '1.0.0', { wait })).state, 'PENDING_REVIEW');
  assert.deepEqual(s.calls, ['status', 'upload', 'publish DEFAULT_PUBLISH']);
});
test('a slow upload is waited for', async () => {
  const s = fakeStore({ upload: 'UPLOAD_IN_PROGRESS', states: [undefined, 'IN_PROGRESS', 'SUCCEEDED'] });
  await submit(s, Buffer.from(''), '1.0.0', { wait, staged: true });
  assert.equal(s.calls.at(-1), 'publish STAGED_PUBLISH');
});
test('a review in progress, a failed upload and a wrong version are never sent', async () => {
  for (const o of [{ open: 'PENDING_REVIEW' }, { open: 'STAGED' }, { upload: 'FAILED' }, { crx: '0.9.0' }]) {
    const s = fakeStore(o);
    await assert.rejects(submit(s, Buffer.from(''), '1.0.0', { wait }));
    assert.ok(!s.calls.some((c) => c.startsWith('publish')));
  }
});

// A folder with two small "models", cut into pieces of 4 bytes.
function release() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
  const files = { 'models/lexicon/a.json': 'abcdef', 'models/lexicon/CMUDICT-LICENSE.txt': 'xy', 'models/NOTICE.txt': 'Carnegie Mellon University' };
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, 'in', f)), { recursive: true });
    fs.writeFileSync(path.join(dir, 'in', f), text);
  }
  const list = makeRelease(path.join(dir, 'in'), path.join(dir, 'out'), [{ id: 'p', required: true, files: Object.keys(files) }], 4);
  return { dir, out: path.join(dir, 'out'), files, list, done: () => fs.rmSync(dir, { recursive: true }) };
}
test('the pieces of a model release, put together, are the files', () => {
  const { out, files, list, done } = release();
  assert.ok(fs.existsSync(path.join(out, 'models__lexicon__a.json.001')));
  assert.ok(fs.existsSync(path.join(out, 'models__lexicon__CMUDICT-LICENSE.txt')), 'a file of one piece keeps its name');
  for (const [f, { bytes, parts }] of Object.entries(list.files)) {
    const whole = Buffer.concat(parts.map((_, i) => fs.readFileSync(path.join(out, pieceName(f, i, parts.length)))));
    assert.equal(whole.toString(), files[f]);
    assert.equal(whole.length, bytes);
  }
  assert.equal(list.packs[0].bytes, 34);
  done();
});
test('a model release must match the list byte for byte and bring its licenses', () => {
  const { out, files, list, done } = release();
  const notice = files['models/NOTICE.txt'];
  assert.deepEqual([...checkList(list, notice), ...checkFolder(list, out)], []);
  assert.deepEqual(checkList(list, ''), ['models/NOTICE.txt does not say "Carnegie Mellon University", needed for models/lexicon/']);
  assert.equal(checkList({ ...list, packs: [{ id: 'p', files: ['models/lexicon/a.json'] }] }, notice).length, 2);
  fs.writeFileSync(path.join(out, 'models__lexicon__a.json.001'), 'eX');
  fs.rmSync(path.join(out, 'models__lexicon__a.json.000'));
  fs.writeFileSync(path.join(out, 'extra.bin'), '');
  assert.deepEqual(checkFolder(list, out), ['extra.bin: not in the list', 'models__lexicon__a.json.000: missing', 'models__lexicon__a.json.001: differs from the list']);
  done();
});
test('every pack has the licenses, and no name is used twice', () => {
  const files = PACKS.flatMap((p) => p.files);
  assert.deepEqual(checkList({ flat: true, split: true, packs: PACKS }, Object.values(LICENSES).flatMap((l) => l.says).join(' ')), []);
  assert.equal(new Set(files.map((f) => pieceName(f, 0, 1).toLowerCase())).size, new Set(files).size);
});

test('an optional pack that is not offered is not in the list, and what the others need stays', () => {
  const file = { bytes: 1, parts: ['0'] };
  const list = { packs: [{ id: 'a', required: true, files: ['x', 'n'] }, { id: 'b', required: 'cevirmen-yok', files: ['y', 'n'] }, { id: 'c', required: false, files: ['z', 'n'] }], files: { x: file, y: file, z: file, n: file }, chunk: 4 };
  assert.deepEqual(withPacks(list, ['c']), list);
  const less = withPacks(list, []);
  assert.deepEqual(less.packs.map((p) => p.id), ['a', 'b']);
  assert.deepEqual(Object.keys(less.files), ['x', 'y', 'n']);
  assert.equal(less.chunk, 4);
});
test('the page on Hugging Face: every pack and every model, with the origin and the license the other documents give', () => {
  const { out, list, done } = release();
  addCard({ ...list, packs: PACKS.map((p) => ({ ...p, bytes: 5e6 })) }, out);
  assert.deepEqual(checkFolder(list, out), [], 'the page counts as something extra');
  const card = fs.readFileSync(path.join(out, 'README.md'), 'utf8');
  for (const p of PACKS) assert.ok(card.includes(`| \`${p.id}\` |`), p.id);
  for (const d of Object.keys(LICENSES)) assert.ok(card.includes(d.split('/').slice(0, d.includes('onnx-community') ? 3 : 2).join('__') + '__`'), `${d} is not on the page`);
  const root = path.join(import.meta.dirname, '..');
  const revisions = fs.readFileSync(path.join(root, 'docs/MODELS.md'), 'utf8').split('## Where the current files come from')[1].match(/\b[0-9a-f]{40}\b/g);
  assert.ok(revisions.length >= 5);
  for (const r of revisions) assert.ok(card.includes(r), r);
  // What we changed must be said the same way everywhere.
  const cell = (text, model) => text.split('\n').find((l) => l.startsWith(`| **${model}**`));
  const notices = fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  const changed = /Four files were converted.*?maps we made/;
  const voice = card.split('\n\n').find((b, i, all) => all[i - 1]?.startsWith('**Supertonic 3'));
  assert.ok(changed.test(voice));
  assert.equal(changed.exec(voice)?.[0], changed.exec(cell(notices, 'Supertonic 3'))?.[0]);
  for (const f of [...card.matchAll(/blob\/main\/(licenses\/[\w.-]+)/g)].map((m) => m[1])) assert.ok(fs.existsSync(path.join(out, f)), f);
  done();
});

test('model addresses name one fixed version', () => {
  assert.match(modelBaseProblem('NOT-SET'), /not set/);
  assert.equal(modelBaseProblem('https://github.com/o/r/releases/download/models-v1/'), null);
  assert.equal(modelBaseProblem(`https://huggingface.co/o/r/resolve/${'a'.repeat(40)}/`), null);
  for (const bad of ['https://huggingface.co/o/r/resolve/main/', 'https://github.com/o/r/releases/latest/download/', 'http://localhost:5173/']) assert.match(modelBaseProblem(bad), /not a fixed version/);
  assert.equal(modelHosts('https://github.com/o/r/releases/download/models-v1/').length, 2);
  assert.deepEqual(modelHosts(`https://huggingface.co/o/r/resolve/${'a'.repeat(40)}/`), []);
});
test('the extension may reach the four services and the address of its models, and nothing else', () => {
  const manifest = () => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'extension', 'manifest.json'), 'utf8'));
  const after = (base) => connectSources(allowModels(manifest(), base).content_security_policy.extension_pages);
  assert.deepEqual(connectSources(manifest().content_security_policy.extension_pages), CONNECT);
  assert.deepEqual(after('http://localhost:5173/'), [...CONNECT, 'http://localhost:5173']);
  assert.deepEqual(after('https://github.com/o/r/releases/download/models-v1/'), [...CONNECT, 'https://github.com', 'https://release-assets.githubusercontent.com']);
  assert.deepEqual(after(`https://huggingface.co/o/r/resolve/${'a'.repeat(40)}/`), [...CONNECT, 'https://huggingface.co', 'https://*.hf.co']);
  assert.deepEqual(modelSources('NOT-SET'), []);
  const p = allowModels({ content_security_policy: { extension_pages: "connect-src 'self'; object-src 'self'" } }, 'http://localhost:1/').content_security_policy.extension_pages;
  assert.equal(p, "connect-src 'self' http://localhost:1; object-src 'self'");
  assert.throws(() => allowModels({ content_security_policy: { extension_pages: "object-src 'self'" } }, 'http://localhost:1/'), /no connect-src/);
});
test('library lines that look like remote code are taken out, and a changed library stops the build', () => {
  const library = 'x = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ONNX_ENV.versions.web}/dist/`;\nremoteHost: "https://huggingface.co/"\nconst blob = new Blob([code], { type: "text/javascript" });\n  return URL.createObjectURL(blob);';
  const clean = cleanText('w.js', library);
  assert.deepEqual(inspectText('w.js', clean), []);
  assert.ok(inspectText('w.js', library).includes('w.js: remote code'));
  assert.throws(() => cleanText('w.js', library.replace('remoteHost', 'remote_host')), /remote model address/);
  assert.deepEqual(inspectText('a.js', "fetch('https://unknown.example/x')"), ['a.js: address that is not in the list: unknown.example']);
  assert.deepEqual(inspectText('m.json', "script-src 'self' 'wasm-unsafe-eval'"), []);
});
