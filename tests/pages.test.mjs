// The settings, welcome and toolbar pages are not bundled, so nobody else notices a wrong name in them.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const UI = path.join(import.meta.dirname, '..', 'extension', 'ui');
const read = (f) => fs.readFileSync(path.join(UI, f), 'utf8');
const scripts = fs.readdirSync(UI).filter((f) => f.endsWith('.js'));
const { METIN } = await import('../extension/ui/metin.js');

test('every imported name exists', () => {
  const missing = [];
  for (const f of scripts)
    for (const [, names, from] of read(f).matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/([\w.-]+)'/g)) {
      const text = read(from);
      for (const n of names.split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean))
        if (!new RegExp(`export\\s+(?:async\\s+)?(?:const|let|function\\*?|class)\\s+${n.replace('$', '\\$')}\\b`).test(text)) missing.push(`${f}: "${n}" from ${from}`);
    }
  assert.deepEqual(missing, []);
});
test('every script and style a page names exists', () => {
  for (const f of fs.readdirSync(UI).filter((x) => x.endsWith('.html')))
    for (const [, to] of read(f).matchAll(/(?:src|href)="(?!https?:|#|data:)([^"?#]+)/g)) assert.ok(fs.existsSync(path.join(UI, to)), `${f}: ${to}`);
});
test('Turkish and English have the same texts, with the same places to fill in', () => {
  const { tr, en } = METIN;
  assert.deepEqual(Object.keys(en).sort(), Object.keys(tr).sort());
  const places = (s) => [...new Set(String(s).match(/\{\w+\}/g) || [])].sort().join();
  assert.deepEqual(Object.keys(tr).filter((k) => places(tr[k]) !== places(en[k])), []);
});
test('every text a page asks for by name exists', () => {
  const missing = [];
  for (const f of scripts.filter((x) => x !== 'metin.js')) for (const [, k] of read(f).matchAll(/\bm\('([\w]+)'[,)]/g)) if (!(k in METIN.tr)) missing.push(`${f}: ${k}`);
  assert.deepEqual(missing, []);
});
const form = (f) => fs.readFileSync(path.join(UI, '../../.github/ISSUE_TEMPLATE', f), 'utf8');
test('"Send on GitHub" fills in fields the forms have', () => {
  const links = [...read('ayarlar.js').matchAll(/\{\s*template: '([\w.-]+)',([^\n]*)\}/g)];
  assert.deepEqual(links.map((m) => m[1]).sort(), ['bug.yml', 'translation.yml'], 'the links to the forms in ayarlar.js');
  for (const [, file, fields] of links) {
    const ids = [...form(file).matchAll(/^\s+id: (\w+)/gm)].map((m) => m[1]);
    const sent = [...fields.matchAll(/(?:^|, | )(\w+): /g)].map((m) => m[1]).filter((k) => k !== 'title');
    assert.ok(sent.length >= 2, file);
    assert.deepEqual(sent.filter((k) => !ids.includes(k)), [], file);
  }
});
test('the box a page names is on the form for translations', () => {
  const labels = [...form('translation.yml').matchAll(/^\s+label: (.+)$/gm)].map((m) => m[1]);
  for (const t of [METIN.tr, METIN.en]) {
    const box = /[“"]([^”"]+)[”"]/.exec(t.r_githubKayitCeviri)?.[1];
    assert.ok(box && labels.some((l) => l.split(' / ').includes(box)), String(box));
  }
});
