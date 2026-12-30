// docs/ARCHITECTURE.md is where people look first, so it must not fall behind the code.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.join(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const doc = read('docs/ARCHITECTURE.md');
const said = (name) => doc.includes(`\`${name}\``) || new RegExp(`\`[^\`\\n]*(?<![\\w-])${name}(?![\\w-])[^\`\\n]*\``).test(doc);
const missing = (names) => names.filter((n) => !said(n));

test('every message of the service worker is described', () => {
  const api = read('extension/sw.js').split('const API = {')[1].split('\n};')[0];
  const names = [...api.matchAll(/^ {2}(?:'([\w-]+)'|(\w+)):/gm)].map((m) => m[1] || m[2]);
  assert.ok(names.length > 15);
  assert.deepEqual(missing(names), []);
});
test('every setting is described', () => {
  const prefs = /const PREFS = \{(.*?)\};/s.exec(read('extension/sw.js'))[1];
  assert.deepEqual(missing([...prefs.matchAll(/(\w+):/g)].map((m) => m[1])), []);
});
test('every pack is described', () => {
  assert.deepEqual(missing(JSON.parse(read('extension/paketler.json')).packs.map((p) => p.id)), []);
});
test('every file it names exists', () => {
  const files = [...doc.matchAll(/`([\w./*-]+\.(?:m?js|py|json|md))`/g)].map((m) => m[1]).filter((f) => !f.includes('*'));
  assert.deepEqual([...new Set(files)].filter((f) => ![f, `engine/${f}`, `extension/${f}`, `docs/${f}`].some((p) => fs.existsSync(path.join(ROOT, p)))), []);
});
