// When Turkish stops by itself: the page tells a stop the viewer asked for from one nobody asked for, and the engine repairs a
// broken voice once before it gives up out loud. Also the sound of a muted tab. The real files run here; the browser around them,
// the voice and the translator are stand-ins.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const file = (variable, usual) => (process.env[variable] ? pathToFileURL(process.env[variable]) : new URL(usual, import.meta.url));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, done, ms = 8000) {
  for (const end = Date.now() + ms; !done(); await wait(20)) if (Date.now() > end) assert.fail(`waited ${ms} ms for: ${what}`);
}

// ---------------------------------------------------------------- the page: yt-bridge.js and yt-ui.js together, as Chrome runs them
class El extends EventTarget {
  constructor(tag = 'div') {
    super();
    Object.assign(this, { tag, kids: [], attrs: {}, dataset: {}, className: '', parentElement: null, hidden: false, clientWidth: 1280, clientHeight: 720, offsetWidth: 300, offsetHeight: 40 });
    this.style = { setProperty() {} };
    const list = () => this.className.split(/\s+/).filter(Boolean);
    this.classList = {
      contains: (c) => list().includes(c),
      add: (c) => this.classList.toggle(c, true),
      remove: (c) => this.classList.toggle(c, false),
      toggle: (c, on = !list().includes(c)) => (this.className = [...list().filter((x) => x !== c), ...(on ? [c] : [])].join(' ')),
    };
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'class') this.className = String(v);
    if (k.startsWith('data-')) this.dataset[k.slice(5)] = String(v);
  }
  getAttribute = (k) => this.attrs[k] ?? null;
  hasAttribute = (k) => k in this.attrs;
  append(...kids) {
    for (const k of kids) this.kids.push(k), k instanceof El && (k.parentElement = this);
  }
  prepend = this.append;
  insertBefore = this.append;
  remove() {
    if (this.parentElement) this.parentElement.kids = this.parentElement.kids.filter((x) => x !== this);
    this.parentElement = null;
  }
  attachShadow() {
    this.shadowRoot = new El('root');
    this.shadowRoot.isRoot = true;
    return this.shadowRoot;
  }
  get isConnected() {
    return !!this.parentElement;
  }
  getRootNode() {
    let e = this;
    while (e.parentElement && !e.isRoot) e = e.parentElement;
    return e;
  }
  get textContent() {
    return this.kids.map((k) => (k instanceof El ? k.textContent : k)).join('');
  }
  set textContent(t) {
    this.kids = t ? [String(t)] : [];
  }
  matches(selectors) {
    return selectors.split(',').some((s) => {
      const parts = s.trim().split(/\s+/);
      const one = (e, p) => /^[\w-]*([.#][\w-]+)*$/.test(p) && (p.match(/^[\w-]+/)?.[0] ?? e.tag) === e.tag && (p.match(/\.[\w-]+/g) || []).every((c) => e.classList.contains(c.slice(1))) && (!p.includes('#') || e.id === p.split('#')[1]);
      if (!one(this, parts.pop())) return false;
      for (let e = this.parentElement; parts.length && e; e = e.parentElement) if (one(e, parts.at(-1))) parts.pop();
      return !parts.length;
    });
  }
  querySelectorAll(s) {
    return this.kids.filter((k) => k instanceof El).flatMap((k) => [...(k.matches(s) ? [k] : []), ...k.querySelectorAll(s)]);
  }
  querySelector = (s) => this.querySelectorAll(s)[0] ?? null;
  getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 });
  focus() {}
  click() {
    this.dispatchEvent(new Event('click'));
  }
}

// answers: what the service worker says instead of the usual, by the type of the message
function page(prefs = {}, answers = {}) {
  const document = Object.assign(new El('document'), { visibilityState: 'visible' });
  const player = new El();
  document.documentElement = new El('html');
  document.body = new El('body');
  document.body.append(player);
  document.createElement = document.createElementNS = (a, b) => new El(b || a);
  document.getElementById = (id) => (id === 'movie_player' ? player : null);
  const location = { href: 'https://www.youtube.com/watch?v=abcdefghijk', pathname: '/watch', search: '?v=abcdefghijk', hash: '', reload: () => (p.reloaded = true) };
  const toPage = [];
  const p = { asked: [], ports: [], reloaded: false };
  const chrome = {
    runtime: {
      id: 'extension',
      onMessage: { addListener: (f) => toPage.push(f) },
      connect() {
        const port = { closedByPage: false, messages: [], gone: [], onMessage: { addListener: (f) => (port.say = f) }, onDisconnect: { addListener: (f) => port.gone.push(f) }, postMessage: (m) => port.messages.push(m), disconnect: () => (port.closedByPage = true) };
        p.ports.push(port);
        return port;
      },
      async sendMessage(m) {
        if (!chrome.runtime.id) throw new Error('Extension context invalidated.');
        p.asked.push(m);
        if (answers[m.type]) return answers[m.type](m);
        if (m.type === 'prefs') return { autoMode: 'dugme', view: 'ses', tips: { acik: 1 }, uiLang: 'tr', ...prefs };
        if (m.type === 'dub-start') p.tell('dub-start');
        return { ok: true };
      },
    },
  };
  p.tell = (type, more) => toPage.forEach((f) => f({ target: 'page', type, ...more }, null, () => {}));
  // The other end closes the connection. The browser never says so to the side that closed it.
  p.cut = (gone) => {
    const port = p.ports.at(-1);
    assert.equal(port.closedByPage, false);
    if (gone) chrome.runtime.id = undefined;
    port.gone.forEach((f) => f(port));
  };
  p.leave = () => context.dispatchEvent(new Event('pagehide'));
  p.root = () => document.body.querySelector('div').kids.find((k) => k.id === 'dubmotion-katman').shadowRoot;
  p.button = () => p.root().kids.find((k) => k.id === 'dubmotion-dugme').shadowRoot;
  p.note = () => p.root().querySelector('.not p')?.textContent ?? null;
  p.press = (label) => p.root().querySelectorAll('.not button').find((b) => b.textContent === label).click();
  p.state = () => p.button().querySelector('.kok').dataset.durum;
  class CustomEvent extends Event {
    constructor(type, o) {
      super(type);
      this.detail = o?.detail;
    }
  }
  const context = Object.assign(new EventTarget(), {
    document, location, chrome, CustomEvent, Event, URL, URLSearchParams, Intl, performance, setTimeout: (f, ms) => setTimeout(f, ms === 2000 ? 40 : ms), clearTimeout, innerWidth: 1280, innerHeight: 720,
    console: { log() {} }, setInterval: () => 0, clearInterval() {}, MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} },
  });
  for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) context[k] = EventTarget.prototype[k].bind(context);
  context.window = context;
  vm.createContext(context);
  for (const f of [file('YT_BRIDGE', '../extension/yt-bridge.js'), file('YT_UI', '../extension/yt-ui.js')]) vm.runInContext(fs.readFileSync(f, 'utf8'), context);
  p.turnOn = async () => {
    await wait(10);
    p.tell('toggle');
    await wait(10);
    p.ports.at(-1).say({ type: 'state', state: 'acik' });
    assert.equal(p.state(), 'acik');
  };
  return p;
}

test('a stop somebody asked for says nothing', async () => {
  const stops = {
    'the button': (p) => (p.tell('toggle'), p.tell('dub-stop')), // the service worker answers the button with dub-stop
    'another tab took over': (p) => p.tell('dub-stop'),
    'the page is left': (p) => p.leave(),
  };
  for (const [name, stop] of Object.entries(stops)) {
    const p = page();
    await p.turnOn();
    stop(p);
    await wait(600);
    assert.equal(p.state(), 'kapali', name);
    assert.equal(p.note(), null, name);
    assert.equal(p.ports[0].closedByPage, true, name);
  }
});

test('a stop nobody asked for is said, and "Restart" starts again', async () => {
  const p = page();
  await p.turnOn();
  p.cut();
  await wait(600);
  assert.equal(p.state(), 'sorun');
  assert.equal(p.note(), 'Türkçe beklenmedik şekilde durdu.');
  p.press('Yeniden başlat');
  await wait(10);
  assert.equal(p.ports.length, 2);
  assert.equal(p.note(), null);
  assert.equal(p.state(), 'dil');
});

test('in English', async () => {
  const p = page({ uiLang: 'en' });
  await p.turnOn();
  p.cut();
  await wait(600);
  assert.equal(p.note(), 'Turkish stopped unexpectedly.');
  p.press('Restart');
});

test('started again before the page could say it: no message over the new session', async () => {
  const p = page();
  await p.turnOn();
  p.cut();
  await p.turnOn();
  await wait(600);
  assert.equal(p.state(), 'acik');
  assert.equal(p.note(), null);
});

test('the extension was updated: a restart cannot work, so it asks for a reload', async () => {
  const p = page();
  await p.turnOn();
  p.cut(true);
  await wait(600);
  assert.equal(p.note(), 'Dubmotion yeniden başladı. Sayfayı yenile.');
  p.press('Sayfayı yenile');
  assert.ok(p.reloaded);
});

test('the engine gave up: said even if the viewer is already on the next video', async () => {
  const p = page();
  await p.turnOn();
  p.ports[0].say({ type: 'lang', state: 'hata', why: 'bozuk', videoId: 'another-one' });
  p.tell('dub-stop');
  await wait(600);
  assert.equal(p.note(), 'Türkçe durdu, kendiliğinden düzelmedi.');
  assert.equal(p.state(), 'sorun');
});

test('a browser without a translator of its own: offers a service, not a download that does not exist', async () => {
  const p = page();
  await p.turnOn();
  p.ports[0].say({ type: 'mt-status', engine: 'yok' });
  await wait(20);
  assert.doesNotMatch(p.note() || '', /paketi/);
  p.ports[0].say({ type: 'lang', state: 'ceviri' });
  await wait(20);
  assert.equal(p.note(), 'Bu tarayıcının kendi çevirmeni yok. Ücretsiz bir çeviri servisi bağla.');
});

// ---------------------------------------------------------------- the voice files are being renewed (after an update, tests/renewal.test.mjs)
const renewing = (more) => ({ hal: 'iniyor', yuzde: 40, sn: 100, ...more });
function renewal(prefs, first = renewing()) {
  let now = first;
  const p = page(prefs, { 'dub-start': () => (now.hal === 'bitti' ? { ok: true } : { ok: false, error: 'yenileniyor', ...now }), renewal: () => now });
  p.now = (r) => (now = r);
  p.sent = (type) => p.asked.filter((m) => m.type === type);
  p.label = () => p.button().querySelector('b').textContent;
  return p;
}
async function pressed(p) {
  await wait(10);
  p.tell('toggle');
  await wait(20);
}

test('pressed while the voice files are being renewed: it says how far and how long, and starts by itself', async () => {
  const p = renewal();
  await pressed(p);
  assert.equal(p.state(), 'yenileniyor');
  assert.equal(p.note(), 'Ses dosyaları yenileniyor, %40. Yaklaşık 2 dakika sonra Türkçe kendiliğinden başlar.');
  assert.equal(p.label(), 'Yenileniyor %40');
  p.now(renewing({ yuzde: 90, sn: 20 }));
  await until('the new percentage', () => /%90/.test(p.note()));
  assert.equal(p.note(), 'Ses dosyaları yenileniyor, %90. Bir dakikadan kısa sürede Türkçe kendiliğinden başlar.');
  assert.equal(p.sent('dub-start').length, 1);
  p.now({ hal: 'bitti' });
  await until('Turkish', () => p.state() === 'dil');
  assert.equal(p.sent('dub-start').length, 2);
  assert.equal(p.note(), null);
  await wait(120);
  const asked = p.sent('renewal').length;
  await wait(120);
  assert.equal(p.sent('renewal').length, asked, 'it still asks');
});

test('the same in English, before the speed is known', async () => {
  const p = renewal({ uiLang: 'en' }, renewing({ sn: null }));
  await pressed(p);
  assert.equal(p.note(), 'Voice files are being renewed, 40%. Turkish starts by itself when they’re ready.');
  assert.equal(p.label(), 'Renewing 40%');
  p.tell('toggle');
});

test('the notice was closed: the button keeps counting, and only a change brings it back', async () => {
  const p = renewal();
  await pressed(p);
  p.root().querySelector('.not .x').click();
  p.now(renewing({ yuzde: 60 }));
  await until('the button', () => p.label() === 'Yenileniyor %60');
  assert.equal(p.note(), null);
  p.now({ hal: 'hata', neden: 'sunucu', yuzde: 60 });
  await until('the reason', () => p.note());
  assert.equal(p.note(), 'Ses dosyalarının durduğu site şu an yanıt vermiyor. Birazdan yeniden denenecek.');
  assert.equal(p.state(), 'yenileniyor');
  p.press('Yeniden dene');
  await wait(10);
  assert.ok(p.sent('renewal').some((m) => m.press === true));
  p.tell('toggle');
});

test('each reason is said in words', async () => {
  for (const [r, said] of [[{ neden: 'baglanti' }, /ulaşılamıyor/], [{ neden: 'disk', yerMB: 330 }, /330 MB boş yer/], [{ neden: 'bozuk' }, /bozuk geliyor/]]) {
    const p = renewal({}, { hal: 'hata', yuzde: 10, ...r });
    await pressed(p);
    assert.match(p.note(), said);
    p.tell('toggle');
  }
});

test('pressed again, or Turkish started in another tab: it no longer waits', async () => {
  for (const stop of ['toggle', 'dub-stop']) {
    const p = renewal();
    await pressed(p);
    p.tell(stop);
    await wait(10);
    assert.equal(p.state(), 'kapali', stop);
    assert.equal(p.note(), null, stop);
    p.now({ hal: 'bitti' });
    await wait(120);
    assert.equal(p.sent('dub-start').length, 1, stop);
  }
});

test('the hint shows the shortcut the viewer has, or none', async () => {
  for (const [shortcut, shown] of [['Ctrl+Shift+Y', 'Ctrl+Shift+Y'], ['', null], [undefined, null]]) {
    const p = page({ shortcut });
    await wait(10);
    const hint = p.button().querySelector('kbd');
    assert.equal(hint.hidden ? null : hint.textContent, shown);
  }
});

// ---------------------------------------------------------------- the engine: offscreen.js with everything it loads
const voices = []; // every voice worker that was opened
let plan = []; // what the next voice workers do: (n) => undefined | Error, n: the sentence, counted after the two that warm it up
class Worker extends EventTarget {
  constructor(url) {
    super();
    this.kind = String(url).match(/(\w+)\.worker/)[1];
    if (this.kind !== 'tts') return;
    this.said = -2;
    this.act = plan.shift() || (() => {});
    voices.push(this);
  }
  postMessage({ id, type, text, supertonic }) {
    if (this.closed) return;
    if (type === 'load') this.precision = supertonic?.precision;
    const answer = (data) => setTimeout(() => this.closed || this.dispatchEvent(new MessageEvent('message', { data: { id, ...data } })), 15);
    if (this.kind !== 'tts') return answer({ ok: true, result: { emb: new Float32Array(256) } });
    const problem = type === 'load' ? this.act('load') : ++this.said > 0 ? this.act(this.said) : null;
    if (problem === 'crash') return void setTimeout(() => this.dispatchEvent(new Event('error')), 15);
    if (problem) return answer({ ok: false, error: problem });
    answer({ ok: true, result: type === 'load' ? { engine: 'supertonic' } : { audio: new Float32Array(12000).fill(0.2), sr: 8000, ms: { total: 15 }, text } });
  }
  terminate() {
    this.closed = true;
  }
}
const played = [];
let output = null; // the volume of the Turkish voice
class AudioContext {
  state = 'running';
  destination = {};
  t0 = performance.now();
  get currentTime() {
    return (performance.now() - this.t0) / 1000;
  }
  createGain() {
    return (output = { gain: { value: 1, setTargetAtTime: (v) => (output.gain.value = v) }, connect() {} });
  }
  createBuffer = (_, length, sampleRate) => ({ length, sampleRate, duration: length / sampleRate, copyToChannel() {}, getChannelData: () => new Float32Array(length) });
  createBufferSource() {
    const s = { playbackRate: { value: 1 }, connect() {}, start: () => (played.push(Date.now()), (s.timer = setTimeout(() => s.onended?.(), s.buffer.duration * 1000))), stop: () => clearTimeout(s.timer) };
    return s;
  }
  async close() {}
}
const translators = { made: 0, broken: false };
const toEngine = [];
const connected = [];
const told = []; // what the engine tells the service worker
const real = setTimeout;
Object.assign(globalThis, {
  self: globalThis, Worker, AudioContext, location: { href: 'chrome-extension://id/offscreen.html', origin: 'chrome-extension://id' },
  caches: { open: async () => ({ match: async () => undefined }) },
  fetch: async () => ({ ok: false }),
  Translator: { availability: async () => 'available', create: async () => ({ n: ++translators.made, async translate(t) { if (translators.broken === this.n) throw new Error('the translator is gone'); return t; } }) },
  chrome: { runtime: { onConnect: { addListener: (f) => connected.push(f) }, onMessage: { addListener: (f) => toEngine.push(f) }, getURL: (x) => 'chrome-extension://id/' + x, sendMessage: async (m) => void told.push(m) } },
  // the long guards (a minute and more) must not keep the test running
  setTimeout: (f, ms, ...a) => (ms > 20000 ? real(f, ms, ...a).unref() : real(f, ms, ...a)),
});
const log = console.log;
console.log = (...a) => a[0] === '[dublaj]' || log(...a);
const OFFSCREEN = file('OFFSCREEN', '../engine/offscreen.js');
let opened = 0;
const engine = (type, more) => toEngine.at(-1)({ target: 'offscreen', type, ...more }, {}, () => {});
// A new engine page, as Chrome opens it: nothing is loaded yet.
async function open(...behaviour) {
  await import(`${OFFSCREEN}?${++opened}`);
  (await import(new URL('./common.js', OFFSCREEN))).CFG.tts.supertonic.precision = 'auto'; // a real engine page starts with fresh settings
  plan = behaviour;
  voices.length = 0;
}

async function dub(t, tab = { id: 7, mutedInfo: { muted: false } }) {
  played.length = told.length = 0;
  const v = { got: [], slider: 1, muted: false };
  engine('start', { info: {}, settings: { langs: ['en'], view: 'ses', trLevel: 100, origLevel: 'kisik' } });
  const port = { name: 'dublaj-page', sender: { tab }, postMessage: (m) => v.got.push(m), onMessage: { addListener: (f) => (v.say = f) }, onDisconnect: { addListener: (f) => (v.disconnect = f) } };
  connected.at(-1)(port);
  v.say({ type: 'flags', flags: 'nohold' });
  const units = Array.from({ length: 40 }, (_, i) => ({ i, start: 0.5 + i * 2, end: 2.3 + i * 2, text: `This is a sentence about the old house number ${'abcdefghij'[i % 10]}.`, turn: false }));
  v.say({ type: 'units', videoId: 'v', kind: 'manual', style: 'manual', lang: 'en', sig: { captions: 'en', asr: ['en'] }, title: '', units, spans: [], anchors: null });
  const t0 = performance.now();
  const clock = () => v.say({ type: 'clock', reason: 'tick', t: (performance.now() - t0) / 1000, rate: 1, factor: 1, paused: false, waiting: false, ad: false, videoId: 'v', at: performance.timeOrigin + performance.now(), sv: v.slider, mut: v.muted, vol: 1, uvol: 1 });
  v.timer = setInterval(clock, 50);
  v.lang = () => v.got.filter((m) => m.type === 'lang' && m.state !== 'uygun');
  v.states = () => v.got.filter((m) => m.type === 'state').map((m) => m.state);
  v.end = async () => {
    clearInterval(v.timer);
    engine('stop');
    v.disconnect();
    await wait(60);
  };
  t.after(v.end);
  return v;
}

test('two sentences fail, the next one works: nothing is rebuilt', async (t) => {
  await open((n) => (n === 1 || n === 2 ? 'no' : null));
  const v = await dub(t);
  await until('Turkish', () => played.length > 1);
  assert.equal(voices.length, 1);
  assert.deepEqual(v.lang(), []);
  await v.end();
  assert.ok(!told.some((m) => m.type === 'idle'), 'the engine stays warm for the next video');
});

test('three failures in a row: the voice is rebuilt once and Turkish goes on', async (t) => {
  await open((n) => (n > 0 ? 'no' : null));
  const v = await dub(t);
  await until('Turkish', () => played.length > 1);
  assert.equal(voices.length, 2);
  assert.equal(voices[0].closed, true);
  assert.equal(voices[0].said, 3);
  assert.deepEqual(v.lang(), []);
});

test('the graphics device is lost: no need to wait for three', async (t) => {
  await open((n) => (n > 1 ? 'GPU_KAYIP: unknown' : null));
  await dub(t);
  await until('Turkish', () => played.length > 1);
  assert.deepEqual([voices.length, voices[0].said], [2, 2]);
});

const noLoad = (n) => (n === 'load' ? 'no file' : null);
for (const [name, ...next] of [['the new one fails too', (n) => (n > 0 ? 'no' : null)], ['no new one can be loaded, in 16 or 32 bits', noLoad, noLoad]])
  test(`three failures, rebuilt, ${name}: said once, no third try, and a restart is a clean one`, async (t) => {
    await open((n) => (n > 0 ? 'no' : null), ...next);
    const v = await dub(t);
    await until('the message', () => v.lang().length);
    await wait(500);
    assert.deepEqual(v.lang().map((m) => [m.state, m.why]), [['hata', 'bozuk']]);
    assert.equal(voices.length, 1 + next.length);
    assert.ok(voices.every((w) => w.closed));
    assert.equal(played.length, 0);
    await v.end();
    assert.equal(told.filter((m) => m.type === 'idle').length, 1, 'the engine page is closed');
    // even in the same engine page nothing broken is left
    await dub(t);
    await until('Turkish', () => played.length > 0);
    assert.equal(voices.length, 2 + next.length);
    assert.equal(voices.at(-1).precision, 'auto');
  });

for (const [name, first] of [['cannot be loaded', (n) => (n === 'load' ? 'crash' : null)], ['is lost while it loads', (n) => (n === 'load' ? 'GPU_KAYIP: unknown' : null)]])
  test(`the 16-bit voice ${name}: the 32-bit one is used, and remembered`, async (t) => {
    await open(first);
    const v = await dub(t);
    await until('Turkish', () => played.length > 0);
    assert.deepEqual(voices.map((w) => w.precision), ['auto', 'fp32']);
    assert.deepEqual(v.lang(), []);
    assert.ok(told.some((m) => m.type === 'voice32'));
  });

test('without a usable card the 32-bit voice is not tried', async (t) => {
  await open((n) => (n === 'load' ? 'GPU_YOK: none' : null));
  const v = await dub(t);
  await until('subtitles only', () => v.lang().length);
  assert.ok(voices.every((w) => w.precision === 'auto'));
});

test('a voice that could not be loaded is not remembered: the next start tries again', async (t) => {
  await open(...Array(2).fill((n) => (n === 'load' ? 'crash' : null)));
  const v = await dub(t);
  await until('subtitles only', () => v.lang().length);
  assert.deepEqual(v.lang().map((m) => [m.state, m.why]), [['yalniz-altyazi', 'cihaz']]);
  assert.equal(voices[0].closed, true);
  await v.end();
  const again = await dub(t);
  await until('Turkish', () => played.length > 0);
  assert.deepEqual(again.lang(), []);
});

test('a translator that broke is replaced within the same sentence', async (t) => {
  await open();
  const v = await dub(t);
  await until('Turkish', () => played.length > 0);
  translators.broken = translators.made;
  engine('stop');
  await wait(60);
  const made = translators.made;
  const again = await dub(t);
  await until('Turkish', () => played.length > 0);
  assert.equal(translators.made, made + 1);
  assert.deepEqual(again.lang(), []);
  clearInterval(v.timer);
});

test('a muted tab and the mute button of the player: either one silences, the voice keeps its place', async (t) => {
  await open();
  const v = await dub(t, { id: 7, mutedInfo: { muted: true } });
  await until('Turkish', () => played.length > 0);
  assert.equal(output.gain.value, 0, 'muted before Turkish was turned on');
  engine('tab-muted', { tabId: 8, muted: false });
  assert.equal(output.gain.value, 0, 'another tab');
  v.slider = 0.5;
  engine('tab-muted', { tabId: 7, muted: false });
  await wait(80);
  assert.equal(output.gain.value, 0.5);
  v.muted = true;
  await wait(80);
  assert.equal(output.gain.value, 0, 'the mute button');
  engine('tab-muted', { tabId: 7, muted: true });
  v.muted = false;
  await wait(80);
  assert.equal(output.gain.value, 0, 'the tab is still muted');
  const n = played.length;
  await until('the next sentence, silent', () => played.length > n);
  engine('tab-muted', { tabId: 7, muted: false });
  assert.equal(output.gain.value, 0.5);
  await v.end();
  const { clips } = told.findLast((m) => m.type === 'diag').data.sessions[0];
  assert.ok(clips.length > 1 && clips.every((c) => Math.abs(c.syncErr) < 0.4), JSON.stringify(clips.map((c) => c.syncErr)));
});

test('the page is gone: Turkish does not go on talking', async (t) => {
  await open();
  const v = await dub(t);
  await until('Turkish', () => played.length > 0);
  clearInterval(v.timer);
  v.disconnect();
  const n = played.length;
  await wait(2500);
  assert.equal(played.length, n);
});

test('listening survives an error: the same place once more, then past it, and the session is told', async () => {
  const { AheadTranscriber } = await import(new URL('./ahead.js', OFFSCREEN));
  const sound = { streams: new Map(), streamAt: () => ({ sid: 1, duration: 600, chunks: [] }), coverage: () => 120, slice: () => new Float32Array(0) };
  const t = new AheadTranscriber({}, sound, { fastW: {}, onUnits() {}, getNow: () => 20 });
  const at = [];
  const fails = [];
  t.onFail = (n) => fails.push(n);
  t.process = async function (_, a) {
    at.push(a);
    if (at.length < 4) throw new Error('no');
    this.stopped = true;
    return true;
  };
  await t.run();
  assert.deepEqual(at, [20, 20, 25, 25]);
  assert.deepEqual(fails, [1, 2, 3]);
});
