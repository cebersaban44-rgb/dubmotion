// Paket indirici (offscreen): dosyalar 16 MB'lık parçalar hâlinde iner, her parça SHA-256 ile doğrulanır ve hemen saklanır; yarıda kalan indirme
// kaldığı yerden sürer. Liste paketler.json (tools/models.mjs), adresi derleme yazar (tools/config.mjs; yayında Hugging Face, tek bir sürüme sabit); aynı
// kod her adresle çalışır.
import { CACHE, keyOf } from './yerel.js';
let L = null;
let cache = null;
const S = {}; // paket → { state, got, live, neden, yeniden, yerMB }
let queue = [];
let running = false;
let paused = false;
let ctl = null;
let notify = () => {};
let lastSent = 0;

// Bir paket ne zaman zorunludur? Listede true, false ya da tek koşul yazar: 'cevirmen-yok' = tarayıcının kendi çevirmeni yoksa (Brave) ya da bu
// bilgisayarda açılamayacağını söylüyorsa ("unavailable": kurum politikası, yer yok). Karar yalnız burada verilir; sayfalara ve sw.js'e hep true ya da
// false gider. Süreli sorulur: yanıt vermeyen bir çevirmen kurulumu bekletmesin (o zaman var sayılır).
let noTranslator = false;
// Whisper'ın dosyaları 16 bitlik. Bunu yapamayan kartta (GTX 900/1000; Chrome 161'den sonra Windows'ta AMD) açılmaz: orada hiç önerilmez, inmişse silinebilsin diye listede kalır.
let noHalf = false;
export const hasHalf = async () => !!(await globalThis.navigator?.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null))?.features.has('shader-f16');
async function askTranslator() {
  const T = globalThis.Translator;
  if (!T) return true;
  const late = new Promise((r) => setTimeout(() => r(''), 3000));
  const ask = (async () => T.availability({ sourceLanguage: 'en', targetLanguage: 'tr' }))().catch(() => 'unavailable');
  return (await Promise.race([ask, late])) === 'unavailable';
}
const isRequired = (p) => (p.required === 'cevirmen-yok' ? noTranslator : p.required);
const pack = (id) => L.packs.find((p) => p.id === id);

const partKey = (f, i) => keyOf(`/parca/${L.files[f].parts[i].slice(0, 32)}`);
// Yayında her 16 MB'lık parça ayrı dosyadır ("….onnx.000"); denemede (split yok) dosya bütün durur, parça Range ile istenir.
const urlOf = (f, i) => L.base + (L.flat ? f.replaceAll('/', '__') : f) + (L.split && L.files[f].parts.length > 1 ? '.' + String(i).padStart(3, '0') : '');
const sizeOf = (f, i) => Math.min(L.chunk, L.files[f].bytes - i * L.chunk);
// Dosya kimliği içeriğinden gelir: model yenilenince (liste eklentiyle gelir) eski kopya geçersiz sayılır ve yenisi iner.
const idOf = (f) => L.files[f].parts.map((h) => h.slice(0, 16)).join('');
async function has(f) {
  const r = await cache.match(keyOf('/' + f));
  if (r) return r.headers.get('x-ozet') === idOf(f);
  return fetch('/' + f, { method: 'HEAD' }).then((x) => x.ok).catch(() => false); // eklenti paketinin içinde
}
/** Bütünü daha durmayan dosyanın inmiş parçaları kaç bayt. */
async function stored(f) {
  let n = 0;
  for (let i = 0; i < L.files[f].parts.length; i++) if (await cache.match(partKey(f, i))) n += sizeOf(f, i);
  return n;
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
  if (L.packs.some((p) => p.required === 'cevirmen-yok')) noTranslator = await askTranslator();
  if (L.packs.some((p) => p.id === 'whisper-en')) noHalf = !(await hasHalf());
  for (const p of L.packs) {
    let got = 0;
    let all = true;
    for (const f of p.files) {
      if (await has(f)) got += L.files[f].bytes;
      else {
        all = false;
        got += await stored(f);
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
/**
 * state: yok · sirada · iniyor · duraklatildi · dogrulaniyor · var · hata. İnerken hiz (bayt/sn; ölçülene kadar 0). Hatada neden (baglanti:
 * siteye ulaşılamadı · sunucu: site yanıt verdi ama dosyayı vermedi · disk: yer yok, yerMB kadar gerekir · bozuk: gelen, listedeki dosya değil)
 * ve yeniden: kendiliğinden yeniden denenecek mi.
 */
// Paketi baştan indirirken bir anda en çok kaplanan yer: büyük dosya birleştirilirken parçalarıyla birlikte iki kez durur.
const peakOf = (p) => {
  let sum = 0;
  let peak = 0;
  for (const f of p.files) {
    sum += L.files[f].bytes;
    peak = Math.max(peak, sum + (L.files[f].parts.length > 1 ? L.files[f].bytes : 0));
  }
  return peak;
};
export async function packList() {
  await init();
  return L.packs.filter((p) => p.id !== 'whisper-en' || !noHalf || S[p.id].state === 'var').map((p) => {
    const { state, got, live = 0, neden, yeniden, yerMB } = S[p.id];
    return { id: p.id, bytes: p.bytes, yer: peakOf(p), required: isRequired(p), got: Math.min(p.bytes, got + live), state, ...(state === 'iniyor' && { hiz: speed() }), ...(state === 'hata' && { neden, yeniden, yerMB }) };
  });
}
export const requiredReady = async (mode) => (await packList()).every((p) => !p.required || p.state === 'var' || (mode === 'altyazi' && /^ses/.test(p.id)));
export const onPacks = (f) => (notify = f);
const send = (force) => {
  const t = Date.now();
  if (!force && t - lastSent < 400) return;
  lastSent = t;
  packList().then(notify);
};

// İndirme hızı son 20 saniyeden ölçülür; kalan süre yalnız bundan hesaplanır.
let marks = []; // [an, o ana kadar inen bayt]
let total = 0;
function count(n) {
  const t = Date.now();
  total += n;
  if (!marks.length || t - marks.at(-1)[0] >= 500) marks.push([t, total]);
  while (t - marks[0][0] > 20000) marks.shift();
}
function speed() {
  const [a, b] = [marks[0], marks.at(-1)];
  return a && b[0] - a[0] >= 2000 ? Math.round(((b[1] - a[1]) * 1000) / (b[0] - a[0])) : 0;
}

const problem = (neden, text, more) => Object.assign(new Error(text), { neden, ...more });
// Kuyruğun bir anda en çok kaplayacağı yer: büyük dosya birleştirilirken parçalarıyla birlikte bir süre iki kez durur.
async function needed() {
  let sum = 0;
  let peak = 0;
  for (const f of new Set(queue.flatMap((id) => pack(id).files))) {
    if (await has(f)) continue;
    sum += L.files[f].bytes - (await stored(f));
    peak = Math.max(peak, sum + (L.files[f].parts.length > 1 ? L.files[f].bytes : 0));
  }
  return peak;
}
const full = async (why) => problem('disk', 'diskte yer yok: ' + why, { yerMB: Math.max(1, Math.ceil((await needed().catch(() => 0)) / 1e6)) });
async function checkSpace() {
  const e = await globalThis.navigator?.storage?.estimate?.().catch(() => null);
  if (e?.quota && e.quota - e.usage < (await needed())) throw await full(`${Math.round((e.quota - e.usage) / 1e6)} MB boş`);
}
const store = (key, body, f, bytes) => cache.put(key, new Response(body, { headers: { 'content-length': String(bytes), 'x-ozet': idOf(f) } })).catch(async (e) => { throw await full(String(e)); });

const PATIENCE = 45000; // ms: sunucu bu kadar süre hiçbir şey göndermezse aynı parça yeniden istenir
async function getPart(f, i, pk) {
  const size = sizeOf(f, i);
  const range = L.files[f].parts.length > 1 && !L.split;
  const c = (ctl = new AbortController());
  const patient = (p) => {
    const stuck = setTimeout(() => c.abort(), PATIENCE);
    return p.finally(() => clearTimeout(stuck));
  };
  // Çerez ve sayfa adresi gitmez: karşı taraf yalnız olağan bir dosya isteği görür.
  const r = await patient(fetch(urlOf(f, i), { signal: c.signal, headers: range ? { Range: `bytes=${i * L.chunk}-${i * L.chunk + size - 1}` } : {}, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }));
  if (!r.ok || (range && r.status !== 206)) throw problem('sunucu', 'http ' + r.status, { quick: r.status >= 500 }); // 404, 403, 429: hemen yeniden sormak bir şey değiştirmez
  const buf = new Uint8Array(size);
  let n = 0;
  for (const rd = r.body.getReader(); ; ) {
    const { done, value } = await patient(rd.read());
    if (done) break;
    if (n + value.length > size) throw problem('bozuk', 'fazla bayt');
    buf.set(value, n);
    n += value.length;
    count(value.length);
    Object.assign(S[pk], { live: n, state: 'iniyor' });
    send();
  }
  if (n !== size) throw new Error(`eksik parça ${n}/${size}`);
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (h !== L.files[f].parts[i]) throw problem('bozuk', 'özet tutmadı');
  return buf;
}
const TRIES = { baglanti: 5, sunucu: 5, bozuk: 3 };
const stopped = (id) => paused || !queue.includes(id); // duraklatıldı ya da bu arada silindi

async function getFile(f, pk) {
  if (await has(f)) return;
  const { bytes, parts } = L.files[f];
  for (let i = 0; i < parts.length; i++) {
    if (await cache.match(partKey(f, i))) continue;
    let buf = null;
    for (let k = 1; !buf; k++) {
      if (stopped(pk)) throw new Error('durduruldu');
      try {
        buf = await getPart(f, i, pk);
      } catch (e) {
        S[pk].live = 0;
        if (stopped(pk)) throw new Error('durduruldu');
        e.neden ||= 'baglanti';
        if (k >= TRIES[e.neden] || e.quick === false || globalThis.navigator?.onLine === false) throw e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** (k - 1))); // bağlantı koptuysa bekleyip aynı parçadan sürdür
      }
    }
    await store(parts.length > 1 ? partKey(f, i) : keyOf('/' + f), buf, f, buf.length);
    S[pk].got += buf.length;
    S[pk].live = 0;
    failed = 0;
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
    await store(keyOf('/' + f), body, f, bytes);
    for (let k = 0; k < parts.length; k++) await cache.delete(partKey(f, k));
    S[pk].state = 'iniyor';
  }
}

// Olmayan indirme bırakılmaz: kuyrukta kalır, arası gittikçe açılarak ve bağlantı gelince hemen, kendiliğinden yeniden denenir. Dosya listedekiyle
// tutmuyorsa yinelenmez (her denemede yeniden MB'larca inerdi); paket kuyruktan çıkar, istenince baştan denenir.
const PAUSES = [15, 30, 60, 120, 300, 600]; // sn; sonrakiler hep sonuncusu kadar
let failed = 0;
let timer = 0;
function later() {
  clearTimeout(timer);
  timer = setTimeout(() => loop(true), PAUSES[Math.min(failed++, PAUSES.length - 1)] * 1000);
}
globalThis.addEventListener?.('online', () => queue.length && !paused && loop(true));

async function loop(again) {
  if (running) return;
  running = true;
  clearTimeout(timer);
  try {
    while (queue.length && !paused) {
      const id = queue[0];
      if (!again || S[id].state !== 'hata') S[id].state = 'iniyor'; // kendiliğinden denerken ekran, ilk bayt gelene kadar "durdu"da kalır; iki yazı arasında gidip gelmez
      send(true);
      try {
        await checkSpace();
        for (const f of pack(id).files) await getFile(f, id);
        if (!queue.includes(id)) continue; // bu arada silindi
        S[id] = { state: 'var', got: pack(id).bytes };
        queue = queue.filter((x) => x !== id);
        failed = 0;
      } catch (e) {
        S[id].live = 0;
        marks = [];
        if (stopped(id)) {
          if (paused) S[id].state = 'duraklatildi';
        } else {
          const { neden = 'baglanti', yerMB } = e;
          console.log('[dublaj] paket inmedi', id, neden, String(e).slice(0, 200));
          Object.assign(S[id], { state: 'hata', neden, yerMB, yeniden: neden !== 'bozuk' });
          if (neden === 'bozuk') queue = queue.filter((x) => x !== id);
          else return later();
        }
      } finally {
        await saveQueue();
        send(true);
      }
    }
  } finally {
    running = false;
    marks = [];
  }
}
export async function packGet(ids) {
  await init();
  paused = false;
  failed = 0;
  for (const id of ids || []) if (S[id] && S[id].state !== 'var' && !queue.includes(id)) queue.push(id);
  const rank = (id) => (isRequired(pack(id)) ? 0 : 1);
  queue.sort((a, b) => rank(a) - rank(b)); // zorunlular önce iner
  for (const id of queue) if (S[id].state !== 'iniyor' && S[id].state !== 'dogrulaniyor') S[id].state = 'sirada';
  await saveQueue();
  send(true);
  loop();
  return { ok: true };
}
export function packPause() {
  paused = true;
  clearTimeout(timer);
  ctl?.abort();
  for (const id of queue) S[id].state = 'duraklatildi';
  saveQueue();
  send(true);
  return { ok: true };
}
export async function packRemove(id) {
  await init();
  const p = pack(id);
  if (!p) return { ok: false };
  queue = queue.filter((x) => x !== id);
  paused &&= queue.length > 0;
  await saveQueue();
  const keep = new Set(L.packs.filter((x) => x.id !== id && S[x.id].state === 'var').flatMap((x) => x.files));
  for (const f of p.files) if (!keep.has(f)) {
    await cache.delete(keyOf('/' + f));
    for (let i = 0; i < L.files[f].parts.length; i++) await cache.delete(partKey(f, i));
  }
  const all = (await Promise.all(p.files.map(has))).every(Boolean); // eklenti paketinin içindeyse silinemez
  S[id] = { state: all ? 'var' : 'yok', got: all ? p.bytes : 0 };
  send(true);
  return { ok: !all };
}
