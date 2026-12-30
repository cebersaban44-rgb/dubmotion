// Bulut tanıma zinciri: altyazısız (önden ses) modda
// konuşmayı yazıya çeviren Whisper yerelde değil, kullanıcının kendi ücretsiz anahtarlarıyla bulutta çalışır.
// Neden: yerel Whisper'ın yüklenmesi 9–35 sn sürüyor, ekran kartını ses üretimiyle (Supertonic) paylaşıyor, ~900 MB
// indirme istiyor; bulutta büyük model hem daha iyi (8 videoda WER %5,2 / yerel small %6,1) hem 30 sn'lik sesi ~0,8 sn'de
// tanıyor. Ölçülen limitler: Groq model başına dakikada 10, günde 100 istek; Cloudflare günde 10.000 nöron
// (Whisper turbo ~210 dk/gün, Nova-3 ~20 dk/gün, fiyat listesinden). Zincir boşalırsa tanıyıcı yerel modele döner.
import { SRC } from './src-lang.js';
export const ASR_PROVIDERS = {
  groq_turbo: { kind: 'groq', model: 'whisper-large-v3-turbo', key: 'groq', rpm: 10, timeout: 10000 },
  groq_large: { kind: 'groq', model: 'whisper-large-v3', key: 'groq', rpm: 10, timeout: 10000 },
  cf_turbo: { kind: 'cf', model: '@cf/openai/whisper-large-v3-turbo', key: 'cloudflare', rpm: 60, timeout: 20000 },
  cf_nova3: { kind: 'nova', model: '@cf/deepgram/nova-3', key: 'cloudflare', rpm: 60, timeout: 12000 },
};
export const ASR_ORDER = ['groq_turbo', 'groq_large', 'cf_turbo', 'cf_nova3'];

const now = () => Date.now();

// 16 kHz tek kanal Float32 → 16 bit PCM WAV
function wav(f32) {
  const buf = new ArrayBuffer(44 + f32.length * 2);
  const v = new DataView(buf);
  const str = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + f32.length * 2, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, f32.length * 2, true);
  for (let i = 0; i < f32.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i])) * 32767, true);
  return new Uint8Array(buf);
}
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// "2h24m0s" / "6s" / "585ms" → ms
function dur(s) {
  if (!s) return 0;
  let ms = 0;
  for (const [, n, u] of String(s).matchAll(/([\d.]+)(ms|h|m|s)/g)) ms += +n * { h: 3600e3, m: 60e3, s: 1e3, ms: 1 }[u];
  return ms;
}
// Groq'un günlük hakkı bir anda değil azar azar geri gelir: "reset" başlığı hakkın TAMAMEN dolma süresidir (ölçüm: 51/100 iken
// 11 sa 45 dk = 49 × 14,4 dk). Bir isteğin geri gelme süresi = reset / eksik istek. (Hata: kalan 0 olunca ~24 saat bekleniyordu.)
const refillMs = (reset, limit, rem) => Math.max(60e3, dur(reset) / Math.max(1, (Number(limit) || 100) - (Number(rem) || 0)));
const nextUtcMidnight = () => {
  const d = new Date();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) + 60e3;
};

export function createCloudAsr({ keys = {}, order = ASR_ORDER, log = () => {}, onUse = null }) {
  const usable = order.filter((id) => ASR_PROVIDERS[id] && keys[ASR_PROVIDERS[id].key]);
  const st = {};
  for (const id of usable) st[id] = { until: 0, dead: false, sent: [], ok: 0, fail: 0, ms: [], strikes: 0, audioS: 0, remaining: null };
  const stats = { calls: 0, fails: 0, audioS: 0, byProvider: {}, errors: [] };
  let cfAccount = keys.cloudflareAccount || null;
  let closed = false;
  const live = new Set(); // yoldaki istekler

  async function cfBase() {
    if (!cfAccount) {
      const r = await fetch('https://api.cloudflare.com/client/v4/accounts', { headers: { Authorization: 'Bearer ' + keys.cloudflare } });
      cfAccount = (await r.json())?.result?.[0]?.id || null;
    }
    return cfAccount && `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/run/`;
  }

  async function call(id, f32) {
    const p = ASR_PROVIDERS[id];
    const ac = new AbortController();
    live.add(ac);
    const to = setTimeout(() => ac.abort(), p.timeout);
    const t0 = now();
    const bytes = wav(f32);
    try {
      let r;
      if (p.kind === 'groq') {
        const fd = new FormData();
        fd.append('file', new Blob([bytes], { type: 'audio/wav' }), 'a.wav');
        fd.append('model', p.model);
        fd.append('language', SRC.lang);
        fd.append('response_format', 'verbose_json');
        fd.append('timestamp_granularities[]', 'word');
        r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', signal: ac.signal, headers: { Authorization: 'Bearer ' + keys.groq }, body: fd });
      } else {
        const base = await cfBase();
        if (!base) return { err: 'cf-hesap' };
        const h = { Authorization: 'Bearer ' + keys.cloudflare };
        r =
          p.kind === 'nova'
            ? await fetch(base + p.model + `?smart_format=true&punctuate=true&language=${SRC.lang}`, { method: 'POST', signal: ac.signal, headers: { ...h, 'Content-Type': 'audio/wav' }, body: bytes })
            : await fetch(base + p.model, { method: 'POST', signal: ac.signal, headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: b64(bytes), language: SRC.lang }) });
      }
      const rem = r.headers.get('x-ratelimit-remaining-requests');
      const reset = r.headers.get('x-ratelimit-reset-requests');
      const limit = r.headers.get('x-ratelimit-limit-requests');
      if (!r.ok) {
        const body = await r.text().catch(() => '');
        return { err: r.status, retryAfter: Number(r.headers.get('retry-after')) || 0, rem, reset, limit, daily: /4006|daily|per day|RPD/i.test(body) };
      }
      const j = await r.json();
      let words;
      if (p.kind === 'groq') words = (j.words || []).map((w) => ({ w: w.word, s: w.start, e: w.end }));
      else if (p.kind === 'nova') {
        const alt = j?.result?.results?.channels?.[0]?.alternatives?.[0] || {};
        words = (alt.words || []).map((w) => ({ w: w.punctuated_word || w.word, s: w.start, e: w.end }));
      } else {
        const res = j?.result || {};
        words = (res.words || (res.segments || []).flatMap((s) => s.words || [])).map((w) => ({ w: w.word, s: w.start, e: w.end }));
      }
      return { words, ms: now() - t0, rem, reset, limit };
    } catch (e) {
      return { err: e?.name === 'AbortError' ? 'zaman aşımı' : 'ağ' };
    } finally {
      live.delete(ac);
      clearTimeout(to);
    }
  }

  const ready = (id) => {
    const s = st[id];
    if (s.dead || s.until > now()) return false;
    s.sent = s.sent.filter((t) => t > now() - 60000);
    return s.sent.length < ASR_PROVIDERS[id].rpm;
  };

  return {
    get providers() {
      return usable;
    },
    // Kullanıcı servisleri kapattı ya da anahtarı sildi: ses artık gönderilmez, yoldaki istek kesilir.
    close() {
      closed = true;
      for (const ac of live) ac.abort();
    },
    get available() {
      return usable.some(ready);
    },
    get stats() {
      const per = {};
      for (const id of usable) {
        const s = st[id];
        const ms = [...s.ms].sort((a, b) => a - b);
        per[id] = { ok: s.ok, fail: s.fail, dead: s.dead, audioS: Math.round(s.audioS), remaining: s.remaining, medMs: ms.length ? ms[ms.length >> 1] : null, restingS: s.until > now() ? Math.round((s.until - now()) / 1000) : 0 };
      }
      return { ...stats, audioS: Math.round(stats.audioS), per };
    },
    // Ses parçası (16 kHz Float32) → transformers.js Whisper çıktısıyla aynı biçim: { chunks: [{ text, timestamp: [s, e] }] }.
    // Zincirdeki hiçbir servis cevap veremezse null (çağıran yerel tanıyıcıya döner).
    async transcribe(f32) {
      const sec = f32.length / 16000;
      for (const id of usable) {
        if (closed) return null;
        if (!ready(id)) continue;
        const s = st[id];
        s.sent.push(now());
        stats.calls++;
        const r = await call(id, f32);
        onUse?.({ id, req: 1, sec: r.words ? sec : 0, rem: r.rem != null ? +r.rem : undefined, limit: r.limit ? +r.limit : undefined, out: r.err === 429 && (r.rem === '0' || r.daily) });
        if (r.rem !== null && r.rem !== undefined) s.remaining = +r.rem;
        if (r.words) {
          s.ok++;
          s.strikes = 0;
          s.audioS += sec;
          stats.audioS += sec;
          s.ms.length < 300 && s.ms.push(r.ms);
          stats.byProvider[id] = (stats.byProvider[id] || 0) + 1;
          // günlük hak bitti (kalan 0): bir isteklik hak geri gelene kadar dinlen
          if (s.remaining === 0) s.until = now() + refillMs(r.reset, r.limit, 0);
          return { chunks: r.words.filter((w) => w.w && w.s !== undefined).map((w) => ({ text: w.w, timestamp: [w.s, w.e ?? w.s + 0.2] })), provider: id };
        }
        s.fail++;
        stats.fails++;
        if (stats.errors.length < 30) stats.errors.push([id, r.err]);
        if (r.err === 401) onUse?.({ id, bad: true });
        if (r.err === 401 || r.err === 403) s.dead = true;
        else if (r.err === 429 && (r.rem === '0' || r.daily)) s.until = r.rem === '0' ? now() + (r.retryAfter ? Math.max(60e3, r.retryAfter * 1000) : refillMs(r.reset, r.limit, 0)) : nextUtcMidnight();
        else {
          s.strikes++;
          const base = r.retryAfter ? r.retryAfter * 1000 : r.err === 429 ? 6000 : 15000;
          s.until = now() + Math.min(3600e3, base * 2 ** Math.min(6, s.strikes - 1));
        }
      }
      return null;
    },
  };
}
