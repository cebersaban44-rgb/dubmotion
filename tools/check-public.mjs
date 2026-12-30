// Stops things that must never be published: keys, e-mail addresses, paths of somebody's own computer, addresses of
// a development server in the extension, test-browser settings that hide automation, models and recordings.
//
//   node tools/check-public.mjs              every file git knows or would add (without git: every file here)
//   node tools/check-public.mjs --dir <dir>  another folder
//
// The built extension has its own gate, which uses these rules too: tools/package.mjs.
// It names the file, the line and the rule. It never prints what it found: a key in a build log is public too.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SELF = /(^|\/)tools\/check-public(\.test)?\.mjs$/;
const TEXT = /\.(m?js|cjs|ts|json|jsonl|html|css|svg|md|txt|ya?ml|py|sh|ps1|toml|csv|log)$|(^|\/)(NOTICE|LICENSE[^/]*|\.[a-z]+)$/i;
const BANNED = /(^|\/)\.env(\..*)?$|\.(onnx|gguf|tzf|safetensors|wav|mp3|mp4|webm|opus|zip|crx|pem|har)$|\.(tzf|bin|onnx)\.gz$|(^|\/)\.chrome-profile/i;
const EXAMPLES = /^site\/ses\/[\w-]+\.mp3$/; // the website's own examples of the synthetic voice
const MAX_BYTES = 3 * 1024 * 1024;

const RULES = [
  ['API key', /gsk_[A-Za-z0-9]{20}|\bAIza[A-Za-z0-9_-]{30}|\bAQ\.[A-Za-z0-9_-]{30}|\bcf(?:ut|at|k)_[A-Za-z0-9_-]{20}|\bhf_[A-Za-z0-9]{20}|\bgh[pousr]_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{30}|\bsk-[A-Za-z0-9_-]{24}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:fx\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['API key', /["'](groq|gemini|deepl|cloudflare|openrouter)["']\s*:\s*["'](?!ornek-|example-)[^"'\s]{16,}["']/],
  ['path of a personal computer', /\b[A-Z]:[\\/]+(Users|dev)[\\/]|\/c\/(Users|dev)\/|\/home\/(?!runner\b)[a-z][\w-]*\/|\\AppData\\/i],
  ['hides that the browser is automated', /AutomationControlled|ignoreDefaultArgs[^\n]{0,40}enable-automation/],
];
// E-mail addresses: only our contact address, and only where people look for it. Examples may use example.com.
export const CONTACT = 'cebersaban44@gmail.com';
const CONTACT_IN = /^(extension\/ui\/api\.js|(PRIVACY|SUPPORT)(\.tr)?\.md|SECURITY\.md|site\/kaldirildi\.js|site\/(en\/)?index\.html|site\/(gizlilik|en\/privacy)\/index\.html)$/;
const OTHERS_TEXT = /^(licenses|vendor)\/|^package-lock\.json$/; // written by others
export function checkMail(file, text) {
  if (OTHERS_TEXT.test(file)) return [];
  const known = (a) => /@example\.(com|org)$/i.test(a) || (a === CONTACT && CONTACT_IN.test(file));
  return text.split('\n').flatMap((line, i) => ((line.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi) || []).every(known) ? [] : [`${file}:${i + 1}: e-mail address`]));
}
// Only in the extension itself; build and test tools may use a local server.
const SHIPPED = [['development server address', /\blocalhost\b|\b127\.0\.0\.1\b/]];
const isShipped = (f) => /^(extension|engine)\//.test(f);

export function checkText(file, text, { shipped = isShipped(file) } = {}) {
  const out = [];
  const lines = text.split('\n');
  for (const [name, re] of shipped ? [...RULES, ...SHIPPED] : RULES)
    lines.forEach((line, i) => {
      if (re.test(line)) out.push(`${file}:${i + 1}: ${name}`);
    });
  return out;
}

function walk(root, dir = '') {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const p = dir ? `${dir}/${e.name}` : e.name;
    if (e.name === 'node_modules' || e.name === '.git' || e.isSymbolicLink() || (!dir && ['dist', 'models'].includes(e.name))) return []; // what .gitignore keeps out
    return e.isDirectory() ? walk(root, p) : [p];
  });
}
function listed(root) {
  try {
    const out = execFileSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return [...new Set(out.split('\0'))].filter((f) => f && fs.existsSync(path.join(root, f))); // a deleted file may still be known
  } catch {
    return walk(root);
  }
}

export function checkFiles(root, files, { shipped = false, mail = false } = {}) {
  const out = [];
  for (const f of files) {
    if (SELF.test(f)) continue;
    const size = fs.statSync(path.join(root, f)).size;
    // The engines' .wasm files are code and belong in the package; everything else that is large does not.
    if (BANNED.test(f) && !EXAMPLES.test(f)) out.push(`${f}: file type that is never published here`);
    else if (size > MAX_BYTES && !/\.wasm$/.test(f)) out.push(`${f}: larger than ${MAX_BYTES / 1048576} MB`);
    if (!TEXT.test(f)) continue;
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    out.push(...checkText(f, text, shipped ? { shipped } : {}), ...(mail ? checkMail(f, text) : []));
  }
  return out;
}

if (import.meta.main) {
  const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
  const root = path.resolve(arg('--dir') || '.');
  const files = listed(root);
  const found = checkFiles(root, files, { mail: true });
  for (const f of found) console.log(process.env.GITHUB_ACTIONS ? `::error::${f}` : f);
  console.log(found.length ? `${found.length} problem(s) in ${files.length} files` : `clean: ${files.length} files`);
  process.exitCode = found.length ? 1 : 0;
}
