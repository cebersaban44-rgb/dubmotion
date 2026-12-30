// From version 1.0.0 to the next one: the voice files were inside the package and are gone, setup was finished long ago. They come
// back by themselves, nothing the user chose changes, and whoever presses the button is told how far it is instead of "setup isn't
// finished". The real service worker runs here; the browser and the engine page around it are stand-ins.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { indirmeOzeti, yenileniyor } from '../extension/ui/api.js';

const SW = fs.readFileSync(new URL('../extension/sw.js', import.meta.url), 'utf8');
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const MB = 1e6;
const DONE = { done: true, mode: 'yerel', secim: 'yerel', device: { state: 'uygun', speed: 0.2 } };
const packs = (state) => [
  { id: 'ses', required: true, bytes: 200 * MB, got: state === 'var' ? 200 * MB : 0, state },
  { id: 'dinleme-en', required: true, bytes: 40 * MB, got: state === 'var' ? 40 * MB : 0, state },
  { id: 'whisper-en', required: false, bytes: 300 * MB, got: 0, state: 'yok' },
];

/** The extension with these things in its storage and these packs in its engine page. */
async function extension(stored, list) {
  const x = { stored: structuredClone(stored), list, asked: [], opened: [], toPage: [], events: {} };
  const event = (name) => ({ addListener: (f) => (x.events[name] ||= []).push(f), removeListener() {} });
  const area = {
    async get(k) {
      const all = structuredClone(x.stored);
      if (typeof k === 'string') k = [k];
      return Array.isArray(k) ? Object.fromEntries(k.filter((n) => n in all).map((n) => [n, all[n]])) : k ? { ...k, ...Object.fromEntries(Object.keys(k).filter((n) => n in all).map((n) => [n, all[n]])) } : all;
    },
    async set(o) {
      Object.assign(x.stored, structuredClone(o));
    },
    async remove(k) {
      for (const n of [k].flat()) delete x.stored[n];
    },
  };
  const engine = {
    packs: () => structuredClone(x.list),
    ready: ({ mode }) => x.list.every((p) => !p.required || p.state === 'var' || (mode === 'altyazi' && p.id === 'ses')),
    'pack-get'({ ids }) {
      for (const p of x.list) if (ids.includes(p.id) || p.state === 'duraklatildi') p.state = 'iniyor';
      return { ok: true };
    },
  };
  const chrome = {
    storage: { local: area, session: { get: async () => ({}), set: async () => {} }, onChanged: event('changed') },
    runtime: {
      id: 'x', getURL: (p) => 'chrome-extension://x/' + p, getManifest: () => ({ version: '1.0.1' }), getContexts: async () => [{}], setUninstallURL: async () => {},
      onInstalled: event('installed'), onStartup: event('startup'), onMessage: event('message'),
      async sendMessage(m) {
        if (m.target !== 'offscreen') return;
        x.asked.push(m);
        return engine[m.type] ? engine[m.type](m) : { ok: true };
      },
    },
    tabs: { onUpdated: event('updated'), onRemoved: event('removed'), get: async (id) => ({ id }), query: async () => [], create: async (o) => void x.opened.push(o.url), sendMessage: async (id, m) => void x.toPage.push(m) },
    action: { setIcon: async () => {} },
    commands: { onCommand: event('command') },
    system: { memory: { getInfo: async () => ({ capacity: 8 * 2 ** 30 }) } },
  };
  const context = vm.createContext({ chrome, console: { log() {} }, setTimeout, clearTimeout, URL, Intl, structuredClone, navigator: {}, crypto, TextEncoder, TextDecoder });
  context.self = context;
  vm.runInContext(SW, context);
  x.fire = async (name, ...a) => {
    x.asked.length = 0;
    for (const f of x.events[name]) f(...a);
    await wait();
  };
  // A message from one of the extension's own pages, or from the script in a YouTube tab.
  const send = (sender) => (type, more) => new Promise((done) => x.events.message.some((f) => f({ target: 'sw', type, ...more }, sender, (r) => done(structuredClone(r)))) || done('refused'));
  x.page = send({ url: 'https://www.youtube.com/watch?v=abc', tab: { id: 7, url: 'https://www.youtube.com/watch?v=abc' } });
  x.own = send({ url: 'chrome-extension://x/offscreen.html' });
  x.got = () => x.asked.filter((m) => m.type === 'pack-get').map((m) => [...m.ids]);
  await wait();
  return x;
}

test('the update: the files come by themselves, and nothing else changes', async () => {
  const mine = { setup: DONE, autoMode: 'kanal', autoChannels: [{ id: 'UC1', name: 'A channel' }], view: 'ikisi', consent: { groq: '2026-12-30' }, cloudKeys: { groq: { s: 'sealed', son: '4321' } } };
  const x = await extension(mine, packs('yok'));
  await x.fire('installed', { reason: 'update', previousVersion: '1.0.0' });
  assert.deepEqual(x.got(), [['ses', 'dinleme-en']]);
  assert.deepEqual(x.opened, [], 'the welcome page opened again');
  const { yenileme, yenilik, ...rest } = x.stored;
  assert.equal(yenileme, true);
  assert.deepEqual(rest, mine);
});

test('an update that brings no new file downloads nothing', async () => {
  const x = await extension({ setup: DONE }, packs('var'));
  await x.fire('installed', { reason: 'update', previousVersion: '1.0.1' });
  assert.deepEqual(x.got(), []);
  assert.equal(x.stored.yenileme, undefined);
});

test('whoever presses the button is told how far it is, and Turkish starts when the files are there', async () => {
  const x = await extension({ setup: DONE }, packs('yok'));
  await x.fire('installed', { reason: 'update', previousVersion: '1.0.0' });
  Object.assign(x.list[0], { got: 60 * MB, hiz: 2 * MB });
  const r = await x.page('dub-start');
  assert.deepEqual([r.ok, r.error, r.hal, r.yuzde, r.sn], [false, 'yenileniyor', 'iniyor', 25, 90]);
  assert.equal(x.toPage.some((m) => m.type === 'dub-start'), false);
  for (const p of x.list.slice(0, 2)) Object.assign(p, { state: 'var', got: p.bytes });
  await x.own('packs-changed', { packs: x.list });
  assert.equal(x.stored.yenileme, undefined);
  assert.deepEqual(x.stored.setup, DONE);
  assert.deepEqual(await x.page('renewal'), { hal: 'bitti' });
  assert.equal((await x.page('dub-start')).ok, true);
});

test('files that are gone without an update come back the same way', async () => {
  const x = await extension({ setup: DONE }, packs('yok'));
  assert.equal((await x.page('dub-start')).error, 'yenileniyor');
  assert.deepEqual(x.got(), [['ses', 'dinleme-en']]);
});

test('a setup that was never finished is still called that', async () => {
  const x = await extension({ setup: { done: false, mode: 'yerel' } }, packs('yok'));
  await x.fire('installed', { reason: 'update', previousVersion: '1.0.0' });
  assert.deepEqual(x.got(), []);
  assert.deepEqual(await x.page('dub-start'), { ok: false, error: 'kurulum' });
});

test('subtitles only: the voice is not downloaded', async () => {
  const x = await extension({ setup: { ...DONE, mode: 'altyazi' } }, packs('yok'));
  await x.fire('installed', { reason: 'update', previousVersion: '1.0.0' });
  assert.deepEqual(x.got(), [['dinleme-en']]);
});

test('it goes on after Chrome was closed, but a paused download waits until somebody wants Turkish', async () => {
  const x = await extension({ setup: DONE, yenileme: true }, packs('yok'));
  await x.fire('startup');
  assert.equal(x.got().length, 1);
  x.list = packs('duraklatildi');
  await x.fire('startup');
  await x.page('yt-page');
  assert.equal((await x.page('renewal')).hal, 'duraklatildi');
  assert.deepEqual(x.got(), []);
  assert.equal((await x.page('dub-start', { auto: true })).hal, 'duraklatildi');
  assert.equal((await x.page('dub-start')).hal, 'iniyor');
});

test('a download that stopped says why', async () => {
  const x = await extension({ setup: DONE, yenileme: true }, packs('var'));
  Object.assign(x.list[0], { state: 'hata', neden: 'disk', yerMB: 330, got: 50 * MB });
  const r = await x.page('renewal');
  assert.deepEqual([r.hal, r.neden, r.yerMB, r.yuzde], ['hata', 'disk', 330, 37]);
});

test('a page of YouTube may ask how far it is, and nothing about the packs', async () => {
  const x = await extension({ setup: DONE }, packs('var'));
  for (const type of ['packs', 'pack-get', 'pack-pause', 'pack-remove']) assert.equal(await x.page(type, { ids: [], id: 'ses' }), 'refused', type);
});

test('the popup and the settings: when it counts as a renewal, and how long it takes', () => {
  const half = packs('iniyor');
  Object.assign(half[0], { got: 100 * MB, hiz: 1 * MB });
  assert.equal(yenileniyor({ setup: DONE, yenileme: true }, half), true);
  assert.equal(yenileniyor({ setup: DONE, yenileme: true }, packs('var')), false);
  assert.equal(yenileniyor({ setup: { done: false, mode: 'yerel' }, yenileme: true }, half), false);
  assert.equal(yenileniyor({ setup: { ...DONE, mode: 'altyazi' }, yenileme: true }, [half[0]]), false);
  const o = indirmeOzeti(half.slice(0, 2));
  assert.deepEqual([o.hal, o.yuzde, o.sn], ['iniyor', 41, 140]);
  const { hal, neden, yerMB, sn } = indirmeOzeti([{ ...half[0], state: 'hata', neden: 'disk', yerMB: 330 }]);
  assert.deepEqual([hal, neden, yerMB, sn], ['hata', 'disk', 330, null]);
});
