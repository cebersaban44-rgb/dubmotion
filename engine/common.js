// Offscreen tarafı ortak yardımcılar: yapılandırma, çalışan mesajlaşması, günlük, istatistik, ses kırpma.

export const CFG = {
  // Yerel Whisper small.en (isteğe bağlı paket; NASA'da WER %3,4)
  aheadAsr: { model: 'onnx-community/whisper-small.en_timestamped', dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4f16' }, device: 'webgpu', threads: 1 },
  tts: {
    // Supertonic 3 (kör dinlemede önceki sesi 7–2 yendi; hatalı kelime 1,1×'te %0,2). Ekran kartı (WebGPU) gerekir.
    engine: 'supertonic',
    supertonic: { base: '/models/Supertone/supertonic-3', dir: 'onnx_fp16d', dir32: 'onnx_buyut', precision: 'auto', steps: 8, voices: ['M1', 'M2', 'M3', 'M4', 'M5', 'F1', 'F2', 'F3', 'F4', 'F5'] },
    device: 'webgpu',
    threads: 4,
  },
  voice: 'erkek_M1',
  voices: ['erkek_M1', 'kadin_F4'], // konuşmacı değişiminde (">>") sırayla
  duck: 0.1, // orijinal sesin Türkçe konuşurken kalan oranı, orijinalin düzeyi bilinmediğinde (-20 dB)
  // Uyarlamalı kısma (yayıncılıkta ses üstüne ses: dublaj sesi ile kısılmış orijinal arasında ≥20 LU; Torcoli/Geary,
  // JAES 2019–2020). Her klipte Türkçenin ve altındaki orijinal konuşmanın düzeyi ölçülür; kısma derinliği farkı
  // duckGapDb'ye tamamlayacak kadar seçilir (duckMinDb–duckMaxDb arası; orijinal hep duyulur kalır).
  duckGapDb: 25, // 20 iken arkadaki İngilizce dinlemeyi bozuyordu; kullanıcı "orijinal ses" ayarıyla değiştirir
  duckMinDb: 12,
  duckMaxDb: 30,
  baseSpeed: 1.0,
  maxSpeed: 1.25, // bunun üstü dinleyiciye "hızlandırılmış" gelir
  maxSpeedShort: 1.32, // kısa cümlelerde (klip < 2,5 sn) biraz daha hızlı okumaya izin
  minVideoRate: 0.85, // video en fazla bu kadar yavaşlatılır
  // Genel dublaj motoru (dub-engine.js) sabitleri. Hepsi algısal ya da kaynak gerekçeli; videoya özel değil.
  dub: {
    lateFrac: 0.5, // I2: klip en geç cümle süresinin yarısı geçmeden başlar (sonrası "yanlış sahne")
    maxLate: 1.0, // ve konuşmanın başlangıcından en fazla 1 sn sonra (daha geç Türkçe, konuşmacıdan kopuk duyulur)
    mergeGap: 1.5, // birleştirme yalnızca aynı konuşma akışında: iki cümle arası en fazla 1,5 sn sessizlik
    mergeMaxSec: 14, // birleşik cümle en fazla 14 sn kaynak konuşma (tek seferde konuşulabilir uzunluk)
    borrowMax: 0.3, // önceki sessizlikten en fazla 0,3 sn erken başlama (dudak/ses kayması fark edilmez)
    videoFloor: 0.85, // video en fazla %15 yavaşlar (daha fazlası görüntüde fark edilir)
    rateSlew: 0.15, // video hızı saniyede en fazla 0,15 değişir (ani değişim fark edilir)
    // Türkçe anlaşılırlık tavanı, saf konuşma hızı olarak (kenar payı hariç; ses başına ölçülür). 7,4 hece/sn bu
    // seslerde ~1,32×'e denk: eski motorun kısa cümle tavanı (1,32) ve önceki sürümün fiilen kullandığı tavan. 7,0'a
    // indirince video yavaş kalma süresi %18 → %23 çıktı, taşan cümleler "geç" düştü (hız en son öncelik).
    // Dinleme denemesinde 1,1× açık ara tercih edildi (1,3×'e karşı); anlaşılırlık ölçümünde hatalı kelime 1,1×'te %2,7, 1,3×'te
    // %3,5–3,7. Tavan 1,35× → 1,2× (hece hızı 7,4 → 6,6/sn); fazlası videoyu yavaşlatma ve kısaltmayla karşılanır.
    maxSylPerSec: 7.6, // hece/sn: mutlak hız tavanı (en hızlı ses M3'e ~1,1× bırakır)
    speedCapMax: 1.2, // eskiden 1,35 (modelin bozulmadan hızlanabildiği sınır); kulak ve anlaşılırlık daha yavaşı istiyor
    sylRatePrior: 6.0, // hece/sn, 1,0× hızda (ölçüm: 10 ses, 5,4–6,9); ilk cümlelerden sonra ölçülen kullanılır
    trEnPrior: 1.1, // Türkçe/İngilizce hece oranı, 12 videoda ölçülen ~1,09–1,12 (ilk ölçümden önce)
    // Deneme: tıkla-başlat bekletmesi (adreste #dublaj-hold). Başlarken video kısa süre durur; süren cümlenin başına
    // (en fazla holdRewind sn) geri sarılır; ilk holdSec sn'lik konuşma hazır olunca (en fazla holdMax sn) oynar.
    startHold: true, // #dublaj-nohold ile kapatılır
    holdSec: 8,
    holdMax: 15,
    holdRewind: 10, // birim üst süresi 8 sn (altyazıda 12 sn'ye kadar): süren cümlenin başı bu kadar geride olabilir
    // Aynı konuşmacının süren konuşmasında Türkçe en fazla maxLateSame sn geç başlayabilir (yine cümlenin yarısını
    // geçmeden); konuşmacı değişiminde maxLate. Profesyonel seslendirmede (dudak senkronu yok) kısa gecikme, cümlenin
    // hiç seslendirilmemesinden iyi kabul edilir. #dublaj-strictsync ile kapatılır.
    maxLateSame: 2.0,
    lateLong: false, // eski deneme: uzun cümlede geç başlama (adreste #dublaj-latelong ile de açılır)
    longSlot: 4, // "uzun cümle": 4 sn ve üzeri aralık
    maxLateLong: 3.0, // uzun cümlede en fazla 3 sn geç başlama (yine aralığın yarısını geçmeden)
    tryAnyway: false, // birleşemeyen cümleyi yine de deneme: benzetimde yavaş makinede kapsamayı düşürdü (%83,6 → %77,6), kapalı
    absorbNext: true, // taşma sonrakinin son tarihini aşacaksa sonraki cümle hazırlık anında klibe katılır
    sentenceJoin: true, // cümlenin devamı olan birim (arada ≤ sentenceGap sn) hazırlıkta aynı klibe katılır: bütün cümle çevrilir
    sentenceGap: 0.8,
    sentenceMaxSec: 15,
    condenseGain: 1.0, // birleştirmenin sığma tahmininde kısaltma kazancı varsayılmaz (dolgu yoksa kazanç ~0;
    // 0,8 varsayımı oturum başında sığmayan birleşik klip üretip sonraki iki cümleyi düşürüyordu)
    fullQualitySlack: 3, // 3 sn'den fazla pay varsa tam ses analizi (konuşmacı gömmesi), yoksa mevcut ses
  },
  nativeAudio: true, // YouTube'da orijinal ses sekmeden (görüntüyle senkron), kısma video.volume ile
  allowHold: false, // videoyu durdurma (kullanıcı geri bildirimi: duraklama kötü)
  lookahead: 40, // altyazı modunda kaç saniye önden çevrilip seslendirilir
};

let seq = 0;
export function rpc(worker, type, payload = {}, transfer = []) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const off = () => (worker.removeEventListener('message', on), worker.removeEventListener('error', fail));
    const on = (e) => {
      if (e.data?.id !== id) return;
      off();
      e.data.ok ? resolve(e.data.result) : reject(new Error(e.data.error));
    };
    const fail = (e) => (off(), reject(new Error('ÇALIŞAN_HATASI: ' + (e.message || 'kapandı')))); // çalışan açılamadı, çöktü ya da kapatıldı
    worker.addEventListener('message', on);
    worker.addEventListener('error', fail);
    worker.postMessage({ id, type, ...payload }, transfer);
  });
}
// Çalışanı kapatır; ondan yanıt bekleyenler sonsuza dek beklemez.
export function dropWorker(w) {
  w?.terminate();
  w?.dispatchEvent(new Event('error'));
}
// Yanıt bu sürede gelmezse hata sayılır (bozulan bir çalışan hata bile vermeyebilir).
export function within(p, ms, what) {
  let t = 0;
  return Promise.race([p, new Promise((_, no) => (t = setTimeout(() => no(new Error('YANIT_YOK: ' + what)), ms)))]).finally(() => clearTimeout(t));
}

export const LOGS = [];
export const log = (...a) => {
  console.log('[dublaj]', ...a);
  LOGS.push(a.map((x) => (x instanceof Error ? x.stack || x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ').slice(0, 2000));
  if (LOGS.length > 300) LOGS.shift();
};

// Farklı bağlamlarla (içerik betiği) karşılaştırılabilir duvar saati (ms).
export const nowMs = () => performance.timeOrigin + performance.now();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function stats(a) {
  const v = a.filter((x) => Number.isFinite(x));
  if (!v.length) return null;
  const s = [...v].sort((x, y) => x - y);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  return { n: s.length, mean: +(s.reduce((x, y) => x + y, 0) / s.length).toFixed(3), median: +q(0.5).toFixed(3), p90: +q(0.9).toFixed(3), max: +s[s.length - 1].toFixed(3) };
}

// Türkçe klibin içindeki uzun duraklamaları kısaltır (>120 ms → 70 ms). Sessiz bölgeden kesildiği için tık
// sesi olmaz; konuşma hızını değiştirmeden %3–8 süre kazandırır.
export function compressPauses(audio, sr, { th = 0.006, maxGap = 0.12, keep = 0.07 } = {}) {
  const hop = Math.round(0.01 * sr);
  const n = Math.floor(audio.length / hop);
  const quiet = new Uint8Array(n);
  for (let f = 0; f < n; f++) {
    let e = 0;
    for (let k = f * hop; k < (f + 1) * hop; k++) e += audio[k] * audio[k];
    quiet[f] = Math.sqrt(e / hop) < th ? 1 : 0;
  }
  const cuts = [];
  for (let f = 0; f < n; ) {
    if (!quiet[f]) {
      f++;
      continue;
    }
    let g = f;
    while (g < n && quiet[g]) g++;
    if (f > 0 && g < n && (g - f) * hop > maxGap * sr) {
      const k = Math.round(keep * sr);
      const a = f * hop + Math.floor(k / 2);
      const b = g * hop - Math.ceil(k / 2);
      if (b > a) cuts.push([a, b]);
    }
    f = g;
  }
  if (!cuts.length) return audio;
  const out = new Float32Array(audio.length - cuts.reduce((t, [a, b]) => t + b - a, 0));
  let o = 0;
  let p = 0;
  for (const [a, b] of cuts) {
    out.set(audio.subarray(p, a), o);
    o += a - p;
    p = b;
  }
  out.set(audio.subarray(p), o);
  return out;
}

// Türkçe klibin başındaki ve sonundaki sessizliği kırpar (süreye sığdırmanın ilk basamağı).
export function trimSilence(audio, sr, th = 0.01) {
  let a = 0;
  while (a < audio.length && Math.abs(audio[a]) < th) a++;
  let b = audio.length - 1;
  while (b > a && Math.abs(audio[b]) < th) b--;
  a = Math.max(0, a - Math.round(0.03 * sr));
  b = Math.min(audio.length, b + Math.round(0.06 * sr));
  return audio.slice(a, b);
}
