// Paket indirici (offscreen): 16 MB'lık parçalar, her parça SHA-256 ile doğrulanır, inen parça saklanır; yarıda kalan indirme kaldığı
// yerden sürer. Liste paketler.json (tools/models.mjs), adresi derleme sırasında yazılır (tools/config.mjs); aynı kod her adresle çalışır.
import { CACHE, keyOf } from './yerel.js';
let L = null;
let cache = null;
const S = {}; // paket → { state, got }
let queue = [];
let running = false;
let paused = false;
let ctl = null;
let notify = () => {};
let lastSent = 0;

const partKey = (f, i) => keyOf(`/parca/${L.files[f].parts[i].slice(0, 32)}`);
// Yayında her 16 MB'lık parça ayrı dosyadır ("….onnx.000"); denemede (split yok) dosya bütün durur, parça Range ile istenir.
const urlOf = (f, i) => L.base + (L.flat ? f.replaceAll('/', '__') : f) + (L.split && L.files[f].parts.length > 1 ? '.' + String(i).padStart(3, '0') : '');
// Dosya kimliği içeriğinden gelir: model yenilenince (liste eklentiyle gelir) eski kopya geçersiz sayılır ve yenisi iner.
const idOf = (f) => L.files[f].parts.map((h) => h.slice(0, 16)).join('');
async function has(f) {
  const r = await cache.match(keyOf('/' + f));
  if (r) return r.headers.get('x-ozet') === idOf(f);
  return fetch('/' + f, { method: 'HEAD' }).then((x) => x.ok).catch(() => false); // eklenti paketinin içinde
}

// Kuyruk da saklanır: Chrome kapanırsa ya da arka plan belgesi yenilenirse indirme kendiliğinden sürer (duraklatıldıysa bekler).
const QKEY = keyOf('/kuyruk');
const saveQueue = () => cache.put(QKEY, new Response(JSON.stringify({ queue, paused }))).catch(() => {});

let initP = null;
const init = () => (initP ||= doInit().catch((e) => ((initP = null), Promise.reject(e))));
async function doInit() {
  const list = await (await fetch('/paketler.json')).json();
  cache = await caches.open(CACHE);
  L = list;
  // Bazı eski ekran kartları (GTX 9xx/10xx, RX 400/500…) küçük ses dosyasını (16 bit) çalıştıramaz: onlarda zorunlu olan büyük dosyadır.
  const gpu = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (gpu && !gpu.features.has('shader-f16')) for (const p of L.packs) if (/^ses/.test(p.id)) p.required = p.id === 'ses-buyuk';
  for (const p of L.packs) {
    let got = 0;
    let all = true;
    for (const f of p.files) {
      if (await has(f)) got += L.files[f].bytes;
      else {
        all = false;
        for (let i = 0; i < L.files[f].parts.length; i++) if (await cache.match(partKey(f, i))) got += Math.min(L.chunk, L.files[f].bytes - i * L.chunk);
      }
    }
    S[p.id] = { state: all ? 'var' : 'yok', got };
  }
  // Listede artık olmayan dosyalar ve yarım kalmış eski parçalar silinir (güncellemeden sonra yer kaplamasın).
  const keep = new Set([QKEY, ...Object.keys(L.files).map((f) => keyOf('/' + f)), ...Object.entries(L.files).flatMap(([f, x]) => x.parts.map((_, i) => partKey(f, i)))].map((u) => new URL(u).href));
  for (const k of await cache.keys()) if (!keep.has(k.url)) await cache.delete(k);
  const q = await cache.match(QKEY).then((r) => r?.json()).catch(() => null);
  queue = (q?.queue || []).filter((id) => S[id] && S[id].state !== 'var');
  paused = !!q?.paused && queue.length > 0;
  for (const id of queue) S[id].state = paused ? 'duraklatildi' : 'sirada';
  if (queue.length && !paused) setTimeout(loop, 0);
}
export async function packList() {
  await init();
  return L.packs.map((p) => ({ id: p.id, bytes: p.bytes, required: p.required, got: Math.min(p.bytes, S[p.id].got + (S[p.id].live || 0)), state: S[p.id].state }));
}
export const requiredReady = async (mode) => (await packList()).every((p) => !p.required || p.state === 'var' || (mode === 'altyazi' && /^ses/.test(p.id)));
export const onPacks = (f) => (notify = f);
const send = (force) => {
  const t = Date.now();
  if (!force && t - lastSent < 400) return;
  lastSent = t;
  packList().then(notify);
};

async function getFile(f, pk) {
  if (await has(f)) return;
  const { bytes, parts } = L.files[f];
  for (let i = 0; i < parts.length; i++) {
    if (await cache.match(partKey(f, i))) continue;
    const a = i * L.chunk;
    const b = Math.min(bytes, a + L.chunk) - 1;
    let buf = null;
    for (let k = 0; ; k++) {
      if (paused) throw new Error('durduruldu');
      try {
        ctl = new AbortController();
        const range = parts.length > 1 && !L.split;
        const r = await fetch(urlOf(f, i), { signal: ctl.signal, headers: range ? { Range: `bytes=${a}-${b}` } : {}, cache: 'no-store' });
        if (!r.ok || (range && r.status !== 206)) throw new Error('http ' + r.status);
        buf = new Uint8Array(b - a + 1);
        let n = 0;
        for (const rd = r.body.getReader(); ; ) {
          const { done, value } = await rd.read();
          if (done) break;
          if (n + value.length > buf.length) throw new Error('fazla bayt');
          buf.set(value, n);
          n += value.length;
          S[pk].live = n;
          send();
        }
        if (n !== buf.length) throw new Error(`eksik parça ${n}/${buf.length}`);
        const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((x) => x.toString(16).padStart(2, '0')).join('');
        if (h !== parts[i]) throw new Error('özet tutmadı');
        break;
      } catch (e) {
        S[pk].live = 0;
        if (paused) throw new Error('durduruldu');
        if (k >= 4) throw e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** k)); // bağlantı koptuysa bekleyip aynı parçadan sürdür
      }
    }
    await cache.put(parts.length > 1 ? partKey(f, i) : keyOf('/' + f), new Response(buf, { headers: { 'content-length': String(buf.length), 'x-ozet': idOf(f) } }));
    S[pk].got += buf.length;
    S[pk].live = 0;
    send();
  }
  if (parts.length > 1) {
    S[pk].state = 'dogrulaniyor';
    send(true);
    let i = 0;
    const body = new ReadableStream({
      async pull(c) {
        if (i >= parts.length) return c.close();
        c.enqueue(new Uint8Array(await (await cache.match(partKey(f, i++))).arrayBuffer()));
      },
    });
    await cache.put(keyOf('/' + f), new Response(body, { headers: { 'content-length': String(bytes), 'x-ozet': idOf(f) } }));
    for (let k = 0; k < parts.length; k++) await cache.delete(partKey(f, k));
    S[pk].state = 'iniyor';
  }
}

async function loop() {
  if (running) return;
  running = true;
  try {
    while (queue.length && !paused) {
      const id = queue[0];
      const p = L.packs.find((x) => x.id === id);
      S[id].state = 'iniyor';
      send(true);
      try {
        for (const f of p.files) await getFile(f, id);
        S[id] = { state: 'var', got: p.bytes };
        queue.shift();
        await saveQueue();
      } catch (e) {
        S[id].state = paused ? 'duraklatildi' : 'hata';
        S[id].error = String(e).slice(0, 160);
        S[id].live = 0;
        if (!paused) console.log('[dublaj] paket inmedi', id, String(e).slice(0, 200));
        if (!paused) queue.shift();
        await saveQueue();
      }
      send(true);
    }
  } finally {
    running = false;
  }
}
export async function packGet(ids) {
  await init();
  paused = false;
  for (const id of ids || []) if (S[id] && S[id].state !== 'var' && !queue.includes(id)) (queue.push(id), (S[id].state = 'sirada'));
  for (const id of queue) if (S[id].state === 'duraklatildi') S[id].state = 'sirada';
  await saveQueue();
  send(true);
  loop();
  return { ok: true };
}
export function packPause() {
  paused = true;
  ctl?.abort();
  for (const id of queue) S[id].state = 'duraklatildi';
  saveQueue();
  send(true);
  return { ok: true };
}
export async function packRemove(id) {
  await init();
  const p = L.packs.find((x) => x.id === id);
  if (!p) return { ok: false };
  const keep = new Set(L.packs.filter((x) => x.id !== id && S[x.id].state === 'var').flatMap((x) => x.files));
  for (const f of p.files) if (!keep.has(f)) await cache.delete(keyOf('/' + f));
  const all = (await Promise.all(p.files.map(has))).every(Boolean); // eklenti paketinin içindeyse silinemez
  S[id] = { state: all ? 'var' : 'yok', got: all ? p.bytes : 0 };
  send(true);
  return { ok: !all };
}
