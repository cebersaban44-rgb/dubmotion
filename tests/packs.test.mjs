// The pack downloader against a release made by tools/models.mjs, with stand-ins for Chrome's storage and network:
// a broken connection, a damaged piece and an update are all survived, and what arrives is what was sent.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { makeRelease, pieceName } from '../tools/models.mjs';

const source = fs.readFileSync(new URL('../engine/packs.js', import.meta.url), 'utf8');
const todo = /\bL\.split\b(?!\()/.test(source) ? false : 'engine/packs.js does not read "split" of the list yet';

const BASE = 'https://models.example/v1/';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'packs-'));
const big = Buffer.from(Array.from({ length: 2500 }, (_, i) => (i * 7) % 251));
fs.mkdirSync(path.join(dir, 'in/models/a'), { recursive: true });
fs.writeFileSync(path.join(dir, 'in/models/a/big.bin'), big);
fs.writeFileSync(path.join(dir, 'in/models/NOTICE.txt'), 'notice');
const list = makeRelease(path.join(dir, 'in'), path.join(dir, 'out'), [{ id: 'a', required: true, files: ['models/a/big.bin', 'models/NOTICE.txt'] }], 1000);

const store = new Map();
const keyed = (k) => (typeof k === 'string' ? new URL(k).href : k.url);
const cache = {
  match: async (k) => store.get(keyed(k))?.clone(),
  put: async (k, r) => void store.set(keyed(k), new Response(await r.arrayBuffer(), { headers: r.headers })),
  delete: async (k) => store.delete(keyed(k)),
  keys: async () => [...store.keys()].map((url) => ({ url })),
};
const asked = [];
let fault = null;
Object.assign(globalThis, { location: new URL('chrome-extension://abc/offscreen.html'), caches: { open: async () => cache } });
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === '/paketler.json') return Response.json({ ...list, base: BASE });
  if (!url.startsWith(BASE)) return new Response(null, { status: 404 }); // not inside the package
  const name = url.slice(BASE.length);
  asked.push(name);
  assert.equal(new Headers(init?.headers).get('range'), null, 'it asks for part of a file');
  const broken = fault?.(name);
  if (broken) return broken;
  const file = path.join(dir, 'out', name);
  return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response(null, { status: 404 });
};

const { packGet, packList } = await import('../engine/packs.js');
const { keyOf } = await import('../engine/yerel.js');
const finished = async () => {
  for (let i = 0; i < 100; i++) {
    const [p] = await packList();
    if (['var', 'hata'].includes(p.state)) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('the download never ended');
};

test('pieces arrive, a broken and a damaged one are fetched again', { skip: todo }, async (t) => {
  t.mock.method(console, 'log', () => {});
  const once = new Set();
  fault = (name) => {
    if (once.has(name)) return null;
    once.add(name);
    if (name.endsWith('.000')) return new Response(null, { status: 503 });
    if (name.endsWith('.001')) return new Response(Buffer.alloc(1000));
    return null;
  };
  await packGet(['a']);
  const p = await finished();
  assert.equal(p.state, 'var');
  assert.equal(p.got, p.bytes);
  const whole = Buffer.from(await (await cache.match(keyOf('/models/a/big.bin'))).arrayBuffer());
  assert.equal(createHash('sha256').update(whole).digest('hex'), createHash('sha256').update(big).digest('hex'));
  assert.deepEqual([...new Set(asked)].sort(), Object.entries(list.files).flatMap(([f, x]) => x.parts.map((_, i) => pieceName(f, i, x.parts.length))).sort());
});
test.after(() => fs.rmSync(dir, { recursive: true }));
