// Bulut çeviri zinciri: kullanıcının kendi ücretsiz anahtarlarıyla (BYOK) sırayla denenen
// sağlayıcılar, en sonda cihazdaki çevirmen (Chrome). Neden: ölçümümüzde Chrome çevirisi 100 üzerinden 69
// (cümlelerin %31'inde büyük hata: deyim, çok anlamlı kelime, özel ad); büyük dil modelleri bağlamı ve deyimi anlıyor.
// Tasarım:
// - Ön alma: cümleler geldikçe (prefetch) 15'erli paketlerle, önceki 3 satır bağlam olarak gider; seslendirme sırası
//   gelince çeviri çoğunlukla hazırdır. Paket = az istek (ücretsiz dakika/gün limitlerine sığar) + bağlam (kalite).
// - Zincir: sırayla; 429/503/zaman aşımı alan sağlayıcı bir süre dinlenir, anahtarı geçersizse oturum boyunca atlanır,
//   dakikalık istek bütçesi dolan sağlayıcı o an atlanır; hepsi düşerse Chrome.
// - Yetişme: fn(en) bulut sonucunu en çok `waitMs` bekler; yetişmezse Chrome çevirisi kullanılır (senkron önce gelir).
// - Doğrulama: satır sayısı tutmalı, boş satır olmamalı, çıktının çoğu İngilizceyle aynı olmamalı.
import { SRC, isEn } from './src-lang.js';
import { nameOf } from './lang-gate.js';
export const PROVIDERS = {
  groq_gptoss: { kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', key: 'groq', model: 'openai/gpt-oss-120b', rpm: 9, extra: { reasoning_effort: 'low' } },
  groq_qwen: { kind: 'openai', url: 'https://api.groq.com/openai/v1/chat/completions', key: 'groq', model: 'qwen/qwen3.8-27b', rpm: 9 },
  gemini_flash: { kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: 'gemini', model: 'gemini-3-flash-preview', rpm: 4 },
  gemini_lite: { kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: 'gemini', model: 'gemini-3.1-flash-lite', rpm: 14 },
  gemma4: { kind: 'openai', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: 'gemini', model: 'gemma-4-31b-it', rpm: 25 },
  cf_llama: { kind: 'cf', key: 'cloudflare', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', rpm: 30 },
  deepl: { kind: 'deepl', url: 'https://api-free.deepl.com/v2/translate', key: 'deepl', rpm: 60 },
};
// Varsayılan sıra, kendi karşılaştırmamızdan (240 cümle, adları gizlenmiş çeviriler, 100 üzerinden):
// Gemini 3 Flash 90,9 · Gemini 3.1 Flash-Lite 89,0 · DeepL Free 88,0 · Groq gpt-oss-120b 85,5 · Groq Qwen 3.8 85,5 ·
// Chrome 75,8. Cloudflare Llama 3.3 (75,8, 5 sn) Chrome'dan iyi değil; OpenRouter ücretsiz modelleri cevap vermedi;
// Gemma 4 31B çok yavaştı: sıraya alınmadı (kayıtta duruyorlar). Flash günde ~20 istek verir; bitince Flash-Lite'a geçilir.
export const DEFAULT_ORDER = ['gemini_flash', 'gemini_lite', 'deepl', 'groq_gptoss', 'groq_qwen'];
// İki mod: elle yazılmış altyazıda bütün video baştan çevrilir, zaman bol → kalite önce.
// Önden ses / canlı modda cümle çalınmadan kısa süre önce gelir → hız ve güvenilirlik önce: DeepL (0,6 sn, hep < 1 sn,
// 88 puan), sonra Gemini Flash; Flash-Lite (uzun kuyruk, sık 503) bu modda yok.
export const MODES = {
  captions: { order: DEFAULT_ORDER, hedgeMs: 2500, waitMs: 3500 },
  ahead: { order: ['deepl', 'gemini_flash', 'groq_gptoss', 'groq_qwen'], hedgeMs: 1200, waitMs: 2500 },
  live: { order: ['deepl', 'gemini_flash', 'groq_gptoss', 'groq_qwen'], hedgeMs: 1200, waitMs: 1500 },
};

// Komutlar İngilizce kaynak için yazıldı; başka dilde yalnız dilin adı ve dolgu sözcüğü örneği değişir.
const promptFor = (p) => {
  if (isEn()) return p;
  const n = nameOf(SRC.lang);
  return p.replace('İngilizce ', n + ' ').replace('dolgu sözcüklerini (um, uh, like) atla', 'dolgu sözcüklerini atla');
};
const PROMPT =
  'Sen profesyonel bir Türkçe dublaj çevirmenisin. Sana bir YouTube videosundan art arda gelen, numaralı İngilizce ' +
  'konuşma satırları verilecek (önce yalnızca bağlam için önceki satırlar). Numaralı her satırı doğal, akıcı, konuşma dilinde ' +
  'Türkçeye çevir: deyimleri kelimesi kelimesine değil anlamıyla çevir; kişi, marka, ürün, yer, kurum ve eser adlarını çevirme; ' +
  'aynı kişiye hitapta sen/siz tutarlı olsun; satırları birleştirme ya da bölme, her satırın anlamını kendi satırında ver; ' +
  'konuşma tanıma hatası olduğu açık kelimeleri bağlamdan en makul olana göre düzelt; dolgu sözcüklerini (um, uh, like) atla. ' +
  'Yalnızca JSON döndür, başka hiçbir şey yazma: {"1": "...", "2": "..."}';

// Gönderim biçimi v2: video başlığı (konu → terim),
// önceki satırların Türkçesi (sen/siz ve terim tutarlılığı), satır başına hece bütçesi (dublaj süresine sığma),
// kısaltma/sembol yasağı (ses motoru okuduğu gibi okur).
const PROMPT_V2 =
  'Sen profesyonel bir Türkçe dublaj çevirmenisin. Sana bir YouTube videosunun başlığı ve videodan art arda gelen, numaralı ' +
  'İngilizce konuşma satırları verilecek (önce yalnızca bağlam için önceki satırlar ve verildiyse onların Türkçesi). Numaralı her ' +
  'satırı doğal, akıcı, konuşma dilinde Türkçeye çevir:\n' +
  '- Videonun konusunu başlıktan ve bağlamdan anla; terimleri o alanda yerleşik Türkçe karşılıklarıyla çevir.\n' +
  '- Deyimleri kelimesi kelimesine değil anlamıyla çevir; kişi, marka, ürün, yer, kurum ve eser adlarını çevirme.\n' +
  '- Önceki satırların Türkçesi verildiyse aynı hitapla (sen/siz), aynı terimlerle ve aynı üslupla devam et.\n' +
  '- Bu bir dublaj: her satırın başındaki köşeli parantez, o satırın konuşma süresine sığan yaklaşık hece sayısıdır. Türkçe ' +
  'satır bu sayıyı mümkünse geçmesin. Anlamı eksiksiz ver ama gereksiz sözcükleri at, daha kısa ve doğal söyleyişi seç. ' +
  'Parantezi ve hece sayısını çıktıya yazma.\n' +
  '- Kısaltma ve sembol yazma, okunacağı gibi yaz: "vb." değil "ve benzeri", "vs." değil "vesaire", "%" değil "yüzde", ' +
  '"&" değil "ve", "Dr." değil "Doktor".\n' +
  '- Satırları birleştirme ya da bölme, her satırın anlamını kendi satırında ver. Bir satır cümlenin yarısıysa Türkçesi de o ' +
  'yarıyı doğal biçimde karşılasın.\n' +
  '- Konuşma tanıma hatası olduğu açık kelimeleri bağlamdan en makul olana göre düzelt; dolgu sözcüklerini (um, uh, like) atla.\n' +
  'Yalnızca JSON döndür, başka hiçbir şey yazma: {"1": "...", "2": "..."}';
export const SYL_RATE = 6.6; // hece/sn: Supertonic doğal hızı ~6,0; motor 1,1× civarını rahat karşılar
const budgetOf = (slot) => Math.max(3, Math.round((slot > 0 ? slot : 3) * SYL_RATE));

const now = () => Date.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseJsonLines(txt, n) {
  const t = String(txt || '').replace(/^```(?:json)?|```$/gm, '').trim();
  const m = t.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let d;
  try {
    d = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const out = [];
  for (let i = 1; i <= n; i++) {
    const v = d[String(i)];
    if (typeof v !== 'string' || !v.trim()) return null;
    out.push(v.trim().replace(/^\[[^\]]*\]\s*/, '')); // model hece bütçesini geri yazarsa
  }
  return out;
}

export function createCloudMt({ keys = {}, order = null, mode = 'captions', fallback, waitMs = null, hedgeMs = null, batch = 15, prompt = 'v2', title = '', log = () => {}, onUse = null }) {
  const has = (id) => PROVIDERS[id] && keys[PROVIDERS[id].key];
  const usable = [...new Set([...(order || []), ...Object.values(MODES).flatMap((m) => m.order)])].filter(has);
  let cur = MODES[mode] || MODES.captions;
  let closed = false; // servisler kapatıldı ya da anahtar değişti: bundan sonra hiçbir şey gönderilmez
  const live = new Set(); // yoldaki istekler
  const curOrder = () => (closed ? [] : (order || cur.order).filter(has));
  const st = {}; // sağlayıcı durumu: { until (dinlenme bitişi), dead, sent: [zaman damgaları], ok, fail }
  for (const id of usable) st[id] = { until: 0, dead: false, sent: [], ok: 0, fail: 0, ms: [], strikes: 0 };
  const cache = new Map(); // en → tr
  const pending = new Map(); // en → Promise<tr|null>
  const queue = []; // { en, slot, resolve }
  const history = []; // gönderilen son satırlar { en, tr } (bağlam; tr geldikçe dolar)
  let videoTitle = String(title || '').replace(/\s*-\s*YouTube\s*$/, '').trim();
  const stats = { cloud: 0, fallback: 0, timeouts: 0, batches: 0, byProvider: {}, errors: [] };
  let cfAccount = keys.cloudflareAccount || null;
  let timer = null;

  async function cfUrl() {
    if (!cfAccount) {
      const r = await fetch('https://api.cloudflare.com/client/v4/accounts', { headers: { Authorization: 'Bearer ' + keys.cloudflare } });
      cfAccount = (await r.json())?.result?.[0]?.id || null;
    }
    return cfAccount ? `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/v1/chat/completions` : null;
  }

  async function call(id, items, ctx) {
    const r = await callRaw(id, items, ctx);
    onUse?.({ id, req: 1, chars: r.out ? items.reduce((n, x) => n + x.en.length, 0) : 0, out: r.err === 429 || r.err === 456 });
    return r;
  }
  async function callRaw(id, items, ctx) {
    const p = PROVIDERS[id];
    const lines = items.map((x) => x.en);
    if (closed) return { err: 'kapalı' };
    const ac = new AbortController();
    live.add(ac);
    const to = setTimeout(() => ac.abort(), 15000);
    const t0 = now();
    try {
      if (p.kind === 'deepl') {
        const body = { text: lines, source_lang: SRC.lang.toUpperCase(), target_lang: 'TR' };
        const c = (prompt === 'v2' && videoTitle ? `Video: ${videoTitle}. ` : '') + ctx.map((x) => x.en).join(' ');
        if (c.trim()) body.context = c;
        const r = await fetch(p.url, { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json', Authorization: 'DeepL-Auth-Key ' + keys.deepl }, body: JSON.stringify(body) });
        if (!r.ok) return { err: r.status === 403 ? 401 : r.status }; // DeepL tanımadığı anahtara 403 der
        const j = await r.json();
        return { out: (j.translations || []).map((x) => x.text), ms: now() - t0 };
      }
      const url = p.kind === 'cf' ? await cfUrl() : p.url;
      if (!url) return { err: 'cf-hesap' };
      let user = '';
      if (prompt === 'v2') {
        if (videoTitle) user += `Video başlığı: "${videoTitle}"\n\n`;
        if (ctx.length) user += 'Önceki satırlar (bağlam, çevirme):\n' + ctx.map((c) => '- ' + c.en + (c.tr ? '  →  ' + c.tr : '')).join('\n') + '\n\n';
        user += 'Çevrilecek satırlar:\n' + items.map((x, i) => `${i + 1}. [≈${budgetOf(x.slot)} hece] ${x.en}`).join('\n');
      } else {
        if (ctx.length) user += 'Bağlam (çevirme):\n' + ctx.map((c) => '- ' + c.en).join('\n') + '\n\n';
        user += 'Çevrilecek satırlar:\n' + lines.map((l, i) => `${i + 1}. ${l}`).join('\n');
      }
      const body = { model: p.model, temperature: 0.2, messages: [{ role: 'system', content: promptFor(prompt === 'v2' ? PROMPT_V2 : PROMPT) }, { role: 'user', content: user }], ...(p.extra || {}) };
      const r = await fetch(url, { method: 'POST', signal: ac.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + keys[p.key] }, body: JSON.stringify(body) });
      if (!r.ok) {
        // Gemini tanımadığı anahtara 400 der, nedeni yanıtın içinde yazar.
        const bad = (r.status === 400 || r.status === 403) && /API_KEY_INVALID|API key (not valid|expired)|valid API key/i.test(await r.text().catch(() => ''));
        return { err: bad ? 401 : r.status, retryAfter: Number(r.headers.get('retry-after')) || 0 };
      }
      const j = await r.json();
      const out = parseJsonLines(j?.choices?.[0]?.message?.content, lines.length);
      return out ? { out, ms: now() - t0 } : { err: 'ayrıştırma' };
    } catch (e) {
      return { err: e?.name === 'AbortError' ? 'zaman aşımı' : 'ağ' };
    } finally {
      live.delete(ac);
      clearTimeout(to);
    }
  }

  const valid = (lines, out) => out && out.length === lines.length && out.every((x) => x && x.trim()) && out.filter((x, i) => x.trim().toLowerCase() === lines[i].trim().toLowerCase()).length <= lines.length / 2;

  const ready = (id) => {
    const s = st[id];
    if (s.dead || s.until > now()) return false;
    s.sent = s.sent.filter((t) => t > now() - 60000);
    return s.sent.length < PROVIDERS[id].rpm; // dakikalık bütçe dolu: sıradaki
  };
  async function attempt(id, items, ctx) {
    const s = st[id];
    const lines = items.map((x) => x.en);
    s.sent.push(now());
    const r = await call(id, items, ctx);
    if (r.out && valid(lines, r.out)) {
      s.ok++;
      s.strikes = 0;
      s.ms.length < 200 && s.ms.push(r.ms);
      stats.byProvider[id] = (stats.byProvider[id] || 0) + lines.length;
      return r.out;
    }
    s.fail++;
    if (stats.errors.length < 30) stats.errors.push([id, r.err ?? 'geçersiz']);
    if (r.err === 401) onUse?.({ id, bad: true });
    if (r.err === 401 || r.err === 403) s.dead = true; // anahtar geçersiz/yetkisiz: bu oturumda bir daha denenmez
    else {
      // Art arda hata alan sağlayıcı katlanarak daha uzun dinlenir (günlük kotası biten 429'u her dakika denemesin).
      s.strikes++;
      const base = r.retryAfter ? r.retryAfter * 1000 : r.err === 429 ? 60000 : 20000;
      s.until = now() + Math.min(3600000, base * 2 ** Math.min(6, s.strikes - 1));
    }
    return null;
  }
  // Sıradaki sağlayıcıya geçiş: hata alınca hemen; cevap hedgeMs içinde gelmezse de "yedek istek" (hedging) olarak
  // sıradaki aynı anda denenir, önce gelen geçerli cevap kullanılır. Neden: ölçümde Gemini cevaplarının ortancası
  // 1,5 sn ama her 10 cevaptan biri 8–14 sn (en çok 120 sn); DeepL ve Groq hep 2 sn'nin altında.
  function translateBatch(items, ctx) {
    return new Promise((resolve) => {
      const tried = new Set();
      let live = 0;
      let done = false;
      const next = () => {
        if (done) return;
        const id = curOrder().find((x) => !tried.has(x) && ready(x));
        if (!id) {
          if (!live) {
            done = true;
            resolve(null);
          }
          return;
        }
        tried.add(id);
        live++;
        if (tried.size > 1) stats.hedges = (stats.hedges || 0) + 1;
        const hedge = setTimeout(next, hedgeMs ?? cur.hedgeMs);
        attempt(id, items, ctx).then((out) => {
          live--;
          clearTimeout(hedge);
          if (done) return;
          if (out) {
            done = true;
            resolve(out);
          } else next();
        });
      };
      next();
    });
  }

  async function flush() {
    timer = null;
    while (queue.length) {
      const items = queue.splice(0, batch);
      const ctx = history.slice(-3).map((h) => ({ en: h.en, tr: cache.get(h.en) || null }));
      for (const it of items) history.push({ en: it.en });
      if (history.length > 50) history.splice(0, history.length - 50);
      stats.batches++;
      const out = await translateBatch(items, ctx);
      items.forEach((it, i) => {
        if (out) cache.set(it.en, out[i]);
        it.resolve(out ? out[i] : null);
      });
    }
  }
  const schedule = (delay) => {
    if (!timer) timer = setTimeout(flush, delay);
  };
  // urgent: seslendirme sırası gelmiş cümle kuyruğun başına alınır (önden alınmış satırların arkasında beklemesin).
  function enqueue(en, slot, urgent = false) {
    if (cache.has(en)) return Promise.resolve(cache.get(en));
    if (pending.has(en)) {
      const k = queue.findIndex((x) => x.en === en);
      if (urgent && k > 0) queue.unshift(...queue.splice(k, 1));
      return pending.get(en);
    }
    const pr = new Promise((resolve) => (urgent ? queue.unshift({ en, slot, resolve }) : queue.push({ en, slot, resolve }))).finally(() => pending.delete(en));
    pending.set(en, pr);
    return pr;
  }

  return {
    get engine() {
      return 'bulut+' + (fallback?.engine || 'chrome');
    },
    get providers() {
      return curOrder();
    },
    get mode() {
      return mode;
    },
    setTitle(t) {
      videoTitle = String(t || '').replace(/\s*-\s*YouTube\s*$/, '').trim();
    },
    // Motor türü değişince (altyazı / önden ses / canlı) sıra, yedek istek eşiği ve bekleme süresi değişir.
    setMode(m) {
      if (!MODES[m] || m === mode) return;
      mode = m;
      cur = MODES[m];
      log('bulut çeviri modu', m, curOrder());
    },
    get stats() {
      const per = {};
      for (const id of usable) {
        const s = st[id];
        const ms = [...s.ms].sort((a, b) => a - b);
        per[id] = { ok: s.ok, fail: s.fail, dead: s.dead, medMs: ms.length ? ms[ms.length >> 1] : null };
      }
      return { ...stats, per };
    },
    cached: (en) => cache.get(en) || null,
    // Kullanıcı servisleri kapatınca ya da anahtarı silince: yoldaki istekler kesilir, sıradakiler cihazdaki çevirmene kalır.
    close() {
      closed = true;
      clearTimeout(timer);
      timer = null;
      for (const ac of live) ac.abort();
      for (const x of queue.splice(0)) x.resolve(null);
    },
    // Kısaltma adayları gibi ikincil çeviriler: doğrudan cihazdaki çevirmen (kota asıl çeviriye kalır).
    quick: (en) => fallback.fn(en),
    // Ön alma: gelecekteki cümleler (sırasıyla; metin ya da { en, slot }). 250 ms içinde gelenler tek pakette toplanır.
    prefetch(list) {
      if (!curOrder().length) return;
      for (const x of list) {
        const en = typeof x === 'string' ? x : x?.en;
        if (en && !cache.has(en) && !pending.has(en)) enqueue(en, typeof x === 'string' ? null : x.slot);
      }
      if (queue.length >= batch) schedule(0);
      else schedule(250);
    },
    // Tek cümle: bulut sonucu en çok waitMs beklenir; yetişmezse ya da bulut düşerse cihazdaki çevirmen.
    // opts.waitMs: motorun cümleye kalan payından hesapladığı bekleme (senkron önce gelir; pay yoksa hiç beklenmez).
    async fn(en, opts = {}) {
      if (!curOrder().length) return fallback.fn(en);
      if (cache.has(en)) {
        stats.cloud++;
        return cache.get(en);
      }
      const pr = enqueue(en, opts.slot ?? null, true);
      schedule(0);
      const w = Math.max(0, Math.min(opts.waitMs ?? Infinity, waitMs ?? cur.waitMs));
      if (w < (waitMs ?? cur.waitMs)) stats.shortWaits = (stats.shortWaits || 0) + 1;
      const r = await Promise.race([pr, sleep(w).then(() => undefined)]);
      if (r) {
        stats.cloud++;
        return r;
      }
      if (r === undefined) stats.timeouts++;
      stats.fallback++;
      return fallback.fn(en);
    },
  };
}
