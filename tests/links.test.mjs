// The links between the README, the documents, the website and the extension. A broken one is only noticed by the person who
// needed it, and the page after removal is opened by versions that are already installed. Other people's sites are not visited.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.join(import.meta.dirname, '..');
const SITE = 'https://cebersaban44-rgb.github.io/dubmotion/';
const REPO = 'https://github.com/cebersaban44-rgb/dubmotion';
const walk = (d, b = '') => fs.readdirSync(path.join(d, b), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['node_modules', 'dist', '.git'].includes(e.name) ? [] : walk(d, `${b}${e.name}/`)) : [b + e.name]));
const files = new Set(walk(ROOT)); // names as they are written: GitHub, unlike Windows, tells A from a
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const plain = (s) => s.replaceAll('&amp;', '&').replaceAll('&quot;', '"');

// Where a link can point to inside a file
const anchors = new Map();
function anchorsOf(f) {
  if (!anchors.has(f)) {
    const text = read(f);
    const set = new Set([...text.matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => m[1]));
    if (f.endsWith('.md')) for (const [, h] of text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6} +(.+?)\s*$/gm)) set.add(h.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-'));
    anchors.set(f, set);
  }
  return anchors.get(f);
}
const formFields = (f) => [...read(f).matchAll(/^\s+id: ([\w-]+)/gm)].map((m) => m[1]);

// What is wrong with a link in a file, or null
function problem(from, link) {
  const [address, hash = ''] = link.split('#');
  let file;
  if (link.startsWith(SITE) || (from.startsWith('site/') && address.startsWith('/dubmotion/'))) file = 'site/' + decodeURI(address.replace(SITE, '').replace(/^\/dubmotion\//, '').split('?')[0]);
  else if (address + '/' === SITE) return 'without the "/" at the end';
  else if (link.startsWith(REPO + '/blob/main/')) file = decodeURI(address.slice((REPO + '/blob/main/').length));
  else if (link.startsWith(REPO + '/commits/main/')) file = decodeURI(address.slice((REPO + '/commits/main/').length));
  else if (link.startsWith(REPO + '/issues/new?')) {
    const q = new URL(link).searchParams;
    const form = `.github/ISSUE_TEMPLATE/${q.get('template')}`;
    if (!files.has(form)) return `there is no ${form}`;
    const extra = [...q.keys()].filter((k) => !['template', 'title', 'labels', ...formFields(form)].includes(k));
    return extra.length ? `the form has no field "${extra.join('", "')}"` : null;
  } else if (/^[a-z][a-z+.-]*:/i.test(link)) return link.startsWith('http://') ? 'http instead of https' : null;
  else if (!address) file = from;
  else if (address.startsWith('/')) return 'starts at the root of the server';
  else file = path.posix.normalize(path.posix.join(path.posix.dirname(from), decodeURI(address.split('?')[0])));
  if (from.startsWith('site/') && !link.startsWith('https:') && !file.startsWith('site/')) return 'leads out of the website';
  if (file === '' || file.endsWith('/')) file += 'index.html';
  if (!files.has(file) && ![...files].some((f) => f.startsWith(file + '/'))) return `there is no ${file}`;
  return hash && /\.(html|md)$/.test(file) && files.has(file) && !anchorsOf(file).has(decodeURIComponent(hash)) ? `${file} has no "#${hash}"` : null;
}
const inHtml = (t) => [
  ...[...t.matchAll(/\s(?:href|src|data-adres)="([^"]+)"/g)].map((m) => m[1]),
  ...[...t.matchAll(/\ssrcset="([^"]+)"/g)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/\s+/)[0])),
  ...[...t.matchAll(/\scontent="(https?:[^"]+)"/g)].map((m) => m[1]),
];
const inMarkdown = (t) => {
  const text = t.replace(/^\s*```[\s\S]*?^\s*```/gm, '').replace(/`[^`\n]*`/g, '');
  return [...[...text.matchAll(/\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)].map((m) => m[1]), ...inHtml(text)];
};
function check(list, links) {
  const wrong = list.flatMap((f) => links(read(f)).map(plain).map((l) => [l, problem(f, l)]).filter(([, p]) => p).map(([l, p]) => `${f}: ${l}: ${p}`));
  assert.deepEqual([...new Set(wrong)], []);
}

test('README and documents', () => {
  const list = [...files].filter((f) => f.endsWith('.md'));
  assert.ok(list.includes('README.md') && list.includes('README.tr.md'));
  check(list, inMarkdown);
});
test('website: pages, styles and the list for search engines', () => {
  const pages = [...files].filter((f) => /^site\/.*\.html$/.test(f));
  assert.ok(pages.length >= 6);
  check(pages, inHtml);
  check([...files].filter((f) => /^site\/.*\.css$/.test(f)), (t) => [...t.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => m[1]).filter((u) => !/^(data:|#)/.test(u)));
  check(['site/sitemap.xml'], (t) => [...t.matchAll(/<loc>([^<]+)<\/loc>|href="([^"]+)"/g)].map((m) => m[1] || m[2]));
});
test('website: every example of the voice is there, and none is left over', () => {
  const named = [...read('site/site.js').matchAll(/'([\w-]+\.mp3)'/g)].map((m) => m[1]).sort();
  assert.ok(named.length);
  assert.deepEqual([...files].filter((f) => f.startsWith('site/ses/')).map((f) => path.basename(f)).sort(), named);
});
test('forms and the texts of the extension', () => {
  const links = (t) => [...t.matchAll(/https:\/\/(?:github\.com\/cebersaban44-rgb|cebersaban44-rgb\.github\.io)\/dubmotion[^\s'"`)<>\]$]*/g)].map((m) => m[0].replace(/[.,;]$/, ''));
  check([...files].filter((f) => /^\.github\/.*\.yml$|^extension\/.*\.(js|html|json)$|^package\.json$|^tools\/config\.mjs$/.test(f)), links);
});
test('the page Chrome opens after the extension is removed exists, in both languages', () => {
  const sw = read('extension/sw.js');
  assert.equal(/^const SITE = '([^']+)';/m.exec(sw)?.[1], SITE);
  const pages = [.../setUninstallURL\((.*)\);/.exec(sw)[1].matchAll(/'([\w-]+(?:\/[\w-]+)*\/)'/g)].map((m) => m[1]);
  assert.equal(pages.length, 2);
  for (const p of pages) assert.ok(files.has(`site/${p}index.html`), p);
});
