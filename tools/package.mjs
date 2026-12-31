// The gate between a build and the store. cleanPackage takes out lines of libraries that look like loading code
// from elsewhere; inspectPackage lists everything that must not be in a package. The store has turned down
// extensions for such library lines even though they never ran, so a build stops when one is missing or left over.
//
//   node tools/package.mjs dist/extension   looks at a finished build again (tools/build.mjs already does)
import fs from 'node:fs';
import path from 'node:path';
import { checkFiles } from './check-public.mjs';
import { MODEL_BASE, modelHosts, modelSources } from './config.mjs';

export const walk = (d, b = '') => fs.readdirSync(path.join(d, b), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d, `${b}${e.name}/`) : [b + e.name]));

// The permissions the store page and PRIVACY.md describe. A new one turns the extension off for every user until
// they accept it, so it is added here on purpose, together with those texts.
export const PERMISSIONS = ['offscreen', 'storage', 'system.memory', 'unlimitedStorage'];
export const HOSTS = ['https://www.youtube.com/*'];
// Asked for only when somebody connects the service.
export const OPTIONAL_HOSTS = ['https://api-free.deepl.com/*', 'https://api.cloudflare.com/*', 'https://api.groq.com/*'];

// The services the extension may connect to (connect-src in extension/manifest.json). The build adds where the models come from.
export const CONNECT = ["'self'", 'https://api.groq.com', 'https://api-free.deepl.com', 'https://generativelanguage.googleapis.com', 'https://api.cloudflare.com'];
const CONNECT_SRC = /(?<=^|;)\s*connect-src\s+([^;]*)/;
export const connectSources = (policy) => (CONNECT_SRC.exec(policy || '')?.[1] || '').split(/\s+/).filter(Boolean);
export function allowModels(manifest, base) {
  const p = manifest.content_security_policy;
  if (!connectSources(p?.extension_pages).length) throw new Error('manifest.json: content_security_policy has no connect-src');
  p.extension_pages = p.extension_pages.replace(CONNECT_SRC, (d) => [d.trimEnd(), ...modelSources(base)].join(' '));
  return manifest;
}

const MAX_MB = 90;

// [what, pattern, replacement]. Each must be found in both workers that contain Transformers.js; if a new version
// of it changed the line, read what it does now and change the rule.
const REMOTE_CODE = [
  ['engine address on a CDN', /`https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@\$\{ONNX_ENV\.versions\.web\}\/dist\/`/g, "'/rt/ort-tf/'"], // we always give the address; this is the unused default
  ['remote model address', /remoteHost: "https:\/\/huggingface\.co\/"/g, 'remoteHost: ""'], // loading remote models is off anyway (allowRemoteModels = false)
  ['code loaded through a blob', /const blob = new Blob\(\[code\], \{ type: "text\/javascript" \}\);\s*return URL\.createObjectURL\(blob\);/g, 'return libURL;'],
];
export function cleanText(name, text) {
  for (const [what, re, to] of REMOTE_CODE) {
    if (!text.match(re)) throw new Error(`${name}: the line for "${what}" was not found; the library changed, look at it by hand`);
    text = text.replace(re, to);
  }
  return text;
}
export function cleanPackage(dir) {
  for (const w of ['asr.worker']) {
    const f = fs.readdirSync(path.join(dir, 'assets')).filter((n) => n.startsWith(w) && n.endsWith('.js'));
    if (f.length !== 1) throw new Error(`assets: expected one ${w}*.js, found ${f.length}`);
    const p = path.join(dir, 'assets', f[0]);
    fs.writeFileSync(p, cleanText(f[0], fs.readFileSync(p, 'utf8')));
  }
}

// Every address that may appear in the package's code.
const ALLOWED = new Set([
  // used: the page, the services, and a name for stored files that is never looked up
  'www.youtube.com', 'api.groq.com', 'generativelanguage.googleapis.com', 'api.cloudflare.com', 'api-free.deepl.com', 'release-assets.githubusercontent.com', 'paket.invalid',
  // links people can open, licenses, name spaces
  'console.groq.com', 'www.deepl.com', 'aistudio.google.com', 'dash.cloudflare.com', 'github.com', 'cebersaban44-rgb.github.io', 'chromewebstore.google.com', 'huggingface.co', 'www.apache.org', 'www.w3.org',
  // comments in the libraries
  'web.dev', 'rolldown.rs', 'pillow.readthedocs.io', 'jinja.palletsprojects.com', 'arxiv.org', 'numpy.org', 'pytorch.org', 'docs.python.org', 'en.wikipedia.org', 'developer.mozilla.org', 'bugzilla.mozilla.org', 'librosa.org', 'gist.github.com', 'stackoverflow.com', 'docs.scipy.org',
]);
const FORBIDDEN = [
  ['remote code', /cdn\.jsdelivr|unpkg\.com|cdnjs|esm\.sh|skypack/],
  ['unsafe-eval', /(?<!wasm-)unsafe-eval/],
  ['import from an address', /import\(\s*["'`]https?:/],
  ['importScripts from an address', /importScripts\(\s*["'`]https?:/],
];
export function inspectText(name, text, { local = false } = {}) {
  const out = FORBIDDEN.filter(([, re]) => re.test(text)).map(([what]) => `${name}: ${what}`);
  for (const [, host] of text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) if (!ALLOWED.has(host.toLowerCase()) && !(local && /^(localhost|127\.0\.0\.1)$/i.test(host))) out.push(`${name}: address that is not in the list: ${host}`);
  return [...new Set(out)];
}

// The files a package is made of. Anything else (a backup, a log, a note) stops the build.
const EXPECTED = [
  /^(manifest\.json|paketler\.json|third-party-notices\.txt|offscreen\.html|sw\.js|yt-(mse|main|bridge|ui)\.js)$/,
  /^assets\/(offscreen|(asr|ceviri|spk|tiny|tts|vad)\.worker)-[\w-]+\.js$/,
  /^ui\/[a-z]+\.(js|html|css)$/,
  /^ui\/simge(-acik)?\.svg$/,
  /^icons\/simge(-acik)?-\d+\.png$/,
  /^_locales\/(tr|en)\/messages\.json$/,
  /^rt\/ort(-tf)?\/ort-wasm-simd-threaded(\.(jsep|asyncify))?\.(mjs|wasm)$/,
  /^models\//, // looked at below
];

export function inspectPackage(dir, { base, local = false }) {
  const files = walk(dir);
  if (!files.includes('manifest.json')) return ['manifest.json: missing, is this a built extension?'];
  const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
  const m = JSON.parse(read('manifest.json'));
  const out = checkFiles(dir, files, { shipped: !local });
  for (const f of files) if (/\.(js|mjs|html|json|css)$/.test(f)) out.push(...inspectText(f, read(f), { local }));

  for (const f of files) if (!EXPECTED.some((re) => re.test(f))) out.push(`${f}: not one of the files a package is made of`);

  const same = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...b].sort());
  if (!same(m.permissions, PERMISSIONS)) out.push(`manifest.json: permissions are [${m.permissions}], tools/package.mjs says [${PERMISSIONS}]`);
  const hosts = [...HOSTS, ...(local ? [`${new URL(base).origin}/*`] : modelHosts(base))];
  if (!same(m.host_permissions, hosts)) out.push(`manifest.json: host_permissions should be [${hosts.join(', ')}]`);
  if (!same(m.optional_host_permissions, OPTIONAL_HOSTS)) out.push(`manifest.json: optional_host_permissions should be [${OPTIONAL_HOSTS.join(', ')}]`);
  const sources = [...CONNECT, ...modelSources(base)];
  if (!same(connectSources(m.content_security_policy?.extension_pages), sources)) out.push(`manifest.json: connect-src should be [${sources.join(' ')}]`);
  if (!local && m.name !== 'Dubmotion' && !/^__MSG_\w+__$/.test(m.name)) out.push(`manifest.json: the name is "${m.name}"`);
  if (JSON.stringify(m).includes('__MSG_') && !files.includes(`_locales/${m.default_locale}/messages.json`)) out.push('manifest.json: it uses __MSG_ texts, but _locales or default_locale is missing');

  const list = JSON.parse(read('paketler.json'));
  const whisper = list.packs.some((p) => p.id === 'whisper-en'); // its runtime is in the package only when it is offered
  const named = [m.background?.service_worker, m.action?.default_popup, m.options_page, ...Object.values(m.icons || {}), ...Object.values(m.action?.default_icon || {}), ...(m.content_scripts || []).flatMap((c) => [...(c.js || []), ...(c.css || [])]), 'offscreen.html', 'paketler.json', 'third-party-notices.txt', ...['tinyasr', 'tinyasr-relaxed'].map((n) => `models/tinyasr/${n}.wasm`), ...['mjs', 'wasm'].flatMap((x) => [`rt/ort/ort-wasm-simd-threaded.jsep.${x}`, `rt/ort/ort-wasm-simd-threaded.${x}`, whisper && `rt/ort-tf/ort-wasm-simd-threaded.asyncify.${x}`])];
  for (const f of named.filter(Boolean)) if (!files.includes(f)) out.push(`${f}: needed, but not in the package`);
  for (const f of files) if (f.startsWith('models/') && !/^models\/tinyasr\/tinyasr(-relaxed)?\.wasm$/.test(f)) out.push(`${f}: models do not belong in the package`);

  // Code that looks for a runtime the package doesn't have fails only when it is used, and silently: in 1.0.1 nobody was recognized.
  if (!whisper) for (const f of files.filter((n) => /^assets\/(?!asr\.worker).*\.js$/.test(n))) if (fs.readFileSync(path.join(dir, f), 'utf8').includes('rt/ort-tf')) out.push(`${f}: looks for rt/ort-tf, which is not in the package`);
  if (!whisper && files.some((f) => f.startsWith('rt/ort-tf/'))) out.push('rt/ort-tf: only Whisper needs it, and Whisper is not offered');
  if (list.base !== base) out.push(`paketler.json: models from ${list.base}, expected ${base}`);
  if (list.split && !files.some((f) => /^assets\/offscreen.*\.js$/.test(f) && /\bL(\$\d+)?\.split\b(?!\()/.test(read(f)))) out.push('engine/packs.js cannot download files in pieces yet (it never reads "split" of the list)');
  const mb = files.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) / 1e6;
  if (mb > MAX_MB) out.push(`the package is ${mb.toFixed(0)} MB; the limit set here is ${MAX_MB} MB`);
  return [...new Set(out)];
}

if (import.meta.main) {
  const found = inspectPackage(path.resolve(process.argv[2] || 'dist/extension'), { base: MODEL_BASE });
  for (const f of found) console.log(process.env.GITHUB_ACTIONS ? `::error::${f}` : f);
  console.log(found.length ? `${found.length} problem(s)` : 'the package is fit to publish');
  process.exitCode = found.length ? 1 : 0;
}
