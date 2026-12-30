// Dil kapısı: videonun hangi dilde olduğuna karar verir, dublajın başlayıp başlamayacağını söyler.
// Neden var: eklenti her videoyu İngilizce sanıyordu; özgün sesi Lehçe olan bir Shorts'a uydurma İngilizce metin yazdı.
// Kanıt sırası: özgün ses izinin dili (YouTube) → otomatik altyazının dili (YouTube) → sesin kendisi (tinylid). Saf işlevler; ağ yok.

export const VIEWER = 'tr';
// Kaynak diller: hazir = kendi ölçümümüzden geçti; deneysel = çalışıyor, ölçülmedi. Deneysel diller kullanıcı açınca çalışır.
export const SOURCES = { en: 'hazir', ru: 'deneysel', uk: 'deneysel', es: 'deneysel', de: 'deneysel', fr: 'deneysel', it: 'deneysel', pt: 'deneysel', pl: 'deneysel' };
export const LOCAL_ASR = ['en', 'ru', 'uk']; // inmiş dinleme paketindeki diller; diğerleri şimdilik bulut tanıma ister

const ALIAS = { iw: 'he', in: 'id', ji: 'yi', nb: 'no', nn: 'no', cmn: 'zh', fil: 'tl' };
export const base = (c) => {
  const b = String(c || '').toLowerCase().split(/[-_.]/)[0];
  return ALIAS[b] || b;
};
export const nameOf = (c, ui = 'tr') => {
  try {
    return new Intl.DisplayNames([ui], { type: 'language' }).of(c) || c;
  } catch {
    return c;
  }
};

export const HEAR = { minS: 5, p: 0.6, giveUpMs: 45000 }; // ölçüm: 10 sn konuşmada İngilizce 38/38 (≥0,6); müzik ve doğa sesinde güven ≤0,11

// sig: { orig, asr: [], captions: 'en' | null (elle yazılmış altyazının metninden doğrulanmış dili) }
// heard: null (henüz dinlenmedi) | { lang, p } | { lang: null } (dinlendi, anlaşılamadı)
// Döner: { action: 'start' | 'listen' | 'block', state, lang, by }
export function decideLang(sig = {}, heard = null, { enabled = ['en'], viewer = VIEWER, sources = SOURCES, local = LOCAL_ASR, cloud = false } = {}) {
  const orig = base(sig.orig);
  const asr = [...new Set((sig.asr || []).map(base).filter(Boolean))];
  const sure = heard?.lang && heard.p >= HEAR.p ? base(heard.lang) : null;
  let lang = null;
  let by = null;
  // Birden çok otomatik altyazı = YouTube'un kendi dublajları; hangisinin özgün olduğunu yalnız ses izi söyler.
  const clash = orig && asr.length && !asr.includes(orig);
  if (orig && !clash) [lang, by] = [orig, 'özgün ses izi'];
  else if (!orig && asr.length === 1) [lang, by] = [asr[0], 'otomatik altyazı'];
  else if (sure) [lang, by] = [sure, 'ses'];

  if (lang === viewer) return { action: 'block', state: 'zaten', lang, by };
  // İnsan eliyle yazılmış İngilizce altyazı: konuşma hangi dilde olursa olsun metin hazır (ör. İngilizce altyazılı Korece belgesel).
  if (sig.captions === 'en' && enabled.includes('en')) return { action: 'start', state: 'altyazıdan', lang: lang || 'en', src: 'en', by: 'elle altyazı' };
  if (lang) {
    if (!sources[lang]) return { action: 'block', state: 'desteklenmiyor', lang, by };
    // Servis isteyen dil, servis bağlı değilken "açılabilir" gibi sorulmaz: önce servis gerektiği söylenir.
    if (!local.includes(lang) && !cloud) return { action: 'block', state: 'servis-gerek', lang, by };
    return enabled.includes(lang) ? { action: 'start', state: 'uygun', lang, src: lang, by } : { action: 'block', state: 'kapali', lang, by };
  }
  if (!heard) return { action: 'listen', state: 'dinleniyor', lang: null, by: clash ? 'çelişki' : 'bilgi yok' };
  return { action: 'block', state: 'emin-degil', lang: null, by: 'ses' };
}
