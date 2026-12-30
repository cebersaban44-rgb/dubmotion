// Kendi çeviri modelimiz: QuickMT en→tr (CC-BY-4.0), işlemcide, tek iş parçacığı. Tarayıcının çevirmeni olmayan yerlerde (Brave) kullanılır.
//   {id, type:'load'}                    → {id, ok:true, result:{loadMs, bytes, heapBytes}}
//   {id, type:'translate', text, beam?}  → {id, ok:true, result:{text, ms}}     hata → {id, ok:false, error}
// Bir seferde bir cümle; sıradakiler bekler. Süre sınırlı: uzun metin bölünür, çeviri uzunluğu sınırlıdır, kendini yineleyen çeviri kesilir.
// Yanıtta hizli:true varsa metin o kadar uzundu ki son bölümleri ışınsız çevrildi.
import './yerel.js';
import { motorKur } from './ceviri-motor.js';

const DIZIN = '/models/ceviri-entr/';
let motor = null; // yüklenirken gelen istek aynı yüklemeyi bekler

async function yukle() {
  const t0 = performance.now();
  let bytes = 0;
  const m = await motorKur(async (ad) => {
    const r = await fetch(DIZIN + ad);
    bytes += Number(r.headers.get('content-length')) || 0;
    return r;
  });
  m.cevir('Hello.'); // çekirdek derlensin, ilk gerçek cümle beklemesin
  m.bilgi = { loadMs: Math.round(performance.now() - t0), bytes, heapBytes: m.bellek };
  return m;
}

self.onmessage = async (e) => {
  const { id, type, ...p } = e.data || {};
  try {
    if (type === 'load') {
      motor ??= yukle();
      const m = await motor.catch((h) => { motor = null; throw h; }); // başarısız yükleme akılda tutulmaz
      self.postMessage({ id, ok: true, result: m.bilgi });
    } else if (type === 'translate') {
      if (!motor) throw new Error('çeviri modeli yüklenmedi');
      const m = await motor;
      const t0 = performance.now();
      const { metin, hizli } = m.cevir(String(p.text ?? ''), { isin: p.beam });
      self.postMessage({ id, ok: true, result: { text: metin, ms: performance.now() - t0, ...(hizli && { hizli }) } });
    } else throw new Error('bilinmeyen istek: ' + type);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.stack || err) });
  }
};
