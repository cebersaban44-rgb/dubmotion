// The pack downloader against files made by tools/models.mjs, with stand-ins for Chrome's storage and network: a broken
// connection, a damaged piece, a full disk, a restart and an update are all survived, and what arrives is what was sent.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { makeRelease, pieceName } from '../tools/models.mjs';

const BASE = 'https://models.example/v1/';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'packs-'));
const big = Buffer.from(Array.from({ length: 2500 }, (_, i) => (i * 7) % 251));
const other = Buffer.from(big.map((x) => x ^ 1));
fs.mkdirSync(path.join(dir, 'in/models/a'), { recursive: true });
fs.writeFileSync(path.join(dir, 'in/models/a/big.bin'), big);
fs.writeFileSync(path.join(dir, 'in/models/b.bin'), 'a small one');
fs.writeFileSync(path.join(dir, 'in/models/NOTICE.txt'), 'notice');
const PACKS = [{ id: 'a', required: true, files: ['models/a/big.bin', 'models/NOTICE.txt'] }, { id: 'extra', required: false, files: ['models/b.bin', 'models/NOTICE.txt'] }];
const release = (packs = PACKS) => makeRelease(path.join(dir, 'in'), path.join(dir, 'out'), packs, 1000);
let list = release();

// ---------------------------------------------------------------- Chrome around it
const store = new Map();
let full = false; // the disk
const keyed = (k) => (typeof k === 'string' ? new URL(k).href : k.url);
const cache = {
  match: async (k) => store.get(keyed(k))?.clone(),
  put: async (k, r) => {
    const body = await r.arrayBuffer();
    if (full && !/kuyruk$/.test(keyed(k))) throw new DOMException('no room', 'QuotaExceededError');
    store.set(keyed(k), new Response(body, { headers: r.headers }));
  },
  delete: async (k) => store.delete(keyed(k)),
  keys: async () => [...store.keys()].map((url) => ({ url })),
};
const asked = [];
let fault = null; // (name) => a response in place of the file, or it throws
const online = [];
Object.assign(globalThis, { location: new URL('chrome-extension://abc/offscreen.html'), caches: { open: async () => cache }, addEventListener: (type, f) => type === 'online' && online.push(f) });
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === '/paketler.json') return Response.json({ ...list, base: BASE });
  if (!url.startsWith(BASE)) return new Response(null, { status: 404 }); // not inside the package
  const name = url.slice(BASE.length);
  asked.push(name);
  assert.equal(new Headers(init?.headers).get('range'), null, 'it asks for part of a file');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.referrerPolicy, 'no-referrer');
  const broken = fault?.(name);
  if (broken) return broken;
  const file = path.join(dir, 'out', name);
  return fs.existsSync(file) ? new Response(fs.readFileSync(file)) : new Response(null, { status: 404 });
};
// The short waits inside one attempt pass quickly. The long ones, before it tries again by itself, only when a test says so.
const real = globalThis.setTimeout;
let later = null;
globalThis.setTimeout = (f, ms, ...a) => {
  if (ms === 45000) return real(f, ms, ...a).unref(); // patience with a silent server
  if (ms >= 15000) return void (later = { f, ms });
  return real(f, ms / 50, ...a);
};
const logged = console.log;
console.log = (...a) => String(a[0]).startsWith('[dublaj]') || logged(...a);
test.after(() => fs.rmSync(dir, { recursive: true }));

const { keyOf } = await import('../engine/yerel.js');
let opened = 0;
/** The extension's page as Chrome opens it: a new one, with what is stored. */
const open = () => ((online.length = 0), import(`../engine/packs.js?${++opened}`));
async function fresh(packs = PACKS) {
  store.clear();
  asked.length = 0;
  full = false;
  fault = later = null;
  list = release(packs);
  return open();
}
async function until(p, id, ...states) {
  for (let i = 0; i < 400; i++) {
    const x = (await p.packList()).find((y) => y.id === id);
    if (states.includes(x.state)) return x;
    await new Promise((r) => real(r, 10));
  }
  throw new Error(`${id} never became ${states}`);
}
const stored = async (f) => Buffer.from(await (await cache.match(keyOf('/' + f))).arrayBuffer());
const hash = (b) => createHash('sha256').update(b).digest('hex');
const offline = () => {
  throw new TypeError('Failed to fetch');
};

test('pieces arrive, a broken and a damaged one are fetched again', async () => {
  const p = await fresh();
  const once = new Set();
  fault = (name) => {
    if (once.has(name)) return null;
    once.add(name);
    if (name.endsWith('.000')) return new Response(null, { status: 503 });
    if (name.endsWith('.001')) return new Response(Buffer.alloc(1000));
    return null;
  };
  await p.packGet(['a']);
  const a = await until(p, 'a', 'var', 'hata');
  assert.equal(a.state, 'var');
  assert.equal(a.got, a.bytes);
  assert.equal(hash(await stored('models/a/big.bin')), hash(big));
  assert.deepEqual([...new Set(asked)].sort(), PACKS[0].files.flatMap((f) => list.files[f].parts.map((_, i, all) => pieceName(f, i, all.length))).sort());
});

test('no connection: it says so, keeps what it has and goes on by itself when the connection is back', async () => {
  const p = await fresh();
  fault = (name) => (name.endsWith('.001') ? offline() : null);
  await p.packGet(['a']);
  const a = await until(p, 'a', 'hata');
  assert.deepEqual([a.neden, a.yeniden, a.got], ['baglanti', true, 1000]);
  assert.equal(later.ms, 15000, 'it tries again by itself');
  later.f();
  await until(p, 'a', 'hata');
  await new Promise((r) => real(r, 700));
  assert.ok(later.ms > 15000, 'and waits longer each time');
  fault = null;
  asked.length = 0;
  online[0]();
  await until(p, 'a', 'var');
  assert.ok(!asked.some((n) => n.endsWith('.000')), 'the piece it had was fetched again');
  assert.equal(hash(await stored('models/a/big.bin')), hash(big));
});

test('the server has a problem: another reason, and a "no" is not asked again at once', async () => {
  for (const status of [503, 429, 404]) {
    const p = await fresh();
    fault = () => new Response(null, { status });
    await p.packGet(['a']);
    const a = await until(p, 'a', 'hata');
    assert.deepEqual([a.neden, a.yeniden], ['sunucu', true], String(status));
    assert.equal(asked.length, status === 503 ? 5 : 1, String(status));
  }
});

test('a wrong file is never kept, and not downloaded over and over', async () => {
  const p = await fresh();
  fault = (name) => (name.endsWith('.002') ? new Response(other.subarray(2000)) : null);
  await p.packGet(['a']);
  const a = await until(p, 'a', 'hata');
  assert.deepEqual([a.neden, a.yeniden, later], ['bozuk', false, null]);
  assert.equal(asked.filter((n) => n.endsWith('.002')).length, 3);
  assert.equal(await cache.match(keyOf('/models/a/big.bin')), undefined);
  fault = null;
  await p.packGet(['a']);
  await until(p, 'a', 'var');
  assert.equal(hash(await stored('models/a/big.bin')), hash(big));
});

test('a full disk: it says how much is needed, and asks for nothing when it already knows', async (t) => {
  const p = await fresh();
  full = true;
  await p.packGet(['a']);
  const a = await until(p, 'a', 'hata');
  assert.deepEqual([a.neden, a.yeniden, a.yerMB], ['disk', true, 1]);
  asked.length = 0;
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate: async () => ({ quota: 6000, usage: 2000 }) } });
  t.after(() => delete navigator.storage);
  full = false;
  await p.packGet(['a']);
  assert.equal((await until(p, 'a', 'hata')).neden, 'disk'); // 2506 bytes, and 2500 more while the pieces become one file
  assert.equal(asked.length, 0);
  navigator.storage.estimate = async () => ({ quota: 8000, usage: 2000 });
  later.f();
  await until(p, 'a', 'var');
});

test('Chrome was closed in between: the next start goes on with the missing pieces, unless it was paused', async () => {
  for (const paused of [false, true]) {
    let p = await fresh();
    fault = (name) => (name.endsWith('.002') ? offline() : null);
    await p.packGet(['a']);
    await until(p, 'a', 'hata');
    if (paused) p.packPause();
    await new Promise((r) => real(r, 20));
    fault = null;
    asked.length = 0;
    p = await open();
    if (paused) {
      assert.equal((await p.packList())[0].state, 'duraklatildi');
      assert.equal((await p.packList())[0].got, 2000);
      await new Promise((r) => real(r, 50));
      assert.equal(asked.length, 0);
      await p.packGet([]);
    }
    await until(p, 'a', 'var');
    assert.deepEqual(asked, ['models__a__big.bin.002', 'models__NOTICE.txt']);
  }
});

test('an update brings one other file: only that one is fetched, and what nobody needs is deleted', async () => {
  let p = await fresh([...PACKS, { id: 'old', required: true, files: ['models/b.bin'] }]);
  await p.packGet(['a', 'old']);
  await until(p, 'old', 'var');
  await until(p, 'a', 'var');
  fs.writeFileSync(path.join(dir, 'in/models/a/big.bin'), other);
  list = release([PACKS[0]]);
  asked.length = 0;
  p = await open();
  assert.equal((await p.packList())[0].state, 'yok');
  assert.equal(await p.requiredReady('yerel'), false);
  assert.equal(await cache.match(keyOf('/models/b.bin')), undefined);
  await p.packGet(['a']);
  await until(p, 'a', 'var');
  assert.ok(!asked.includes('models__NOTICE.txt'));
  assert.equal(hash(await stored('models/a/big.bin')), hash(other));
  fs.writeFileSync(path.join(dir, 'in/models/a/big.bin'), big);
});

test('a pack that only browsers without a usable translator need', async (t) => {
  t.after(() => delete globalThis.Translator);
  const list = [PACKS[0], { id: 'ceviri', required: 'cevirmen-yok', files: ['models/b.bin'] }];
  const says = (state) => ({ availability: async () => state });
  const cases = [[undefined, true], [says('unavailable'), true], [{ availability: async () => { throw new Error('no'); } }, true], [says('available'), false], [says('downloadable'), false], [says('downloading'), false]];
  for (const [translator, needed] of cases) {
    if (translator) globalThis.Translator = translator;
    else delete globalThis.Translator;
    const p = await fresh(list);
    await p.packGet(['a']);
    await until(p, 'a', 'var');
    assert.equal((await p.packList()).find((x) => x.id === 'ceviri').required, needed);
    assert.equal(await p.requiredReady('yerel'), !needed);
    assert.equal(await p.requiredReady('altyazi'), !needed, 'subtitles need the translation too');
  }
});

test('Whisper needs 16-bit numbers: it is offered only where the graphics card has them, but can always be removed', async (t) => {
  t.after(() => delete navigator.gpu);
  const list = [PACKS[0], { id: 'whisper-en', required: false, files: ['models/b.bin'] }];
  const card = (half) => Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: async () => ({ features: new Set(half ? ['shader-f16'] : []) }) } });
  const offered = async (p) => (await p.packList()).some((x) => x.id === 'whisper-en');
  card(false);
  assert.equal(await offered(await fresh(list)), false);
  card(true);
  const p = await fresh(list);
  assert.equal(await offered(p), true);
  assert.ok((await p.packList()).every((x) => x.yer >= x.bytes), 'the space a pack needs for a moment is never less than its size');
});

test('needed packs come before the optional one, and a removed pack is not downloaded again', async () => {
  const p = await fresh();
  fault = (name) => (name === 'models__b.bin' ? offline() : null);
  await p.packGet(['extra']);
  await until(p, 'extra', 'hata');
  fault = null;
  asked.length = 0;
  await p.packGet(['a']);
  await until(p, 'extra', 'var');
  assert.equal(asked[0], 'models__a__big.bin.000');
  await p.packRemove('extra');
  asked.length = 0;
  await p.packGet([]);
  await new Promise((r) => real(r, 50));
  assert.equal(asked.length, 0);
  assert.equal((await p.packList())[1].state, 'yok');
});
