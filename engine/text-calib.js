// Metin eşleştirmeli altyazı kalibrasyonu.
// Sekme sesinden kısa bir parça tanınır (Moonshine); tanınan kelime dizileri altyazının zaman damgalı
// kelimeleriyle eşleştirilir. Eşleşen her ikili/üçlü kelime grubu bir kayma örneği verir:
//   kayma = (kelimenin seste duyulduğu an) − (altyazıdaki zamanı)
// − : altyazı konuşmadan geç (ör. canlı yayın altyazısı), + : altyazı erken.

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'is', 'it', 'i', 'you', 'we', 'that', 'this', 'so', 'uh', 'um', 'like', 'yeah', 'oh', 'be', 'are', 'was', 'for', 'with', 'they', 'he', 'she', 'my', 'your', 'do', 'just']);

import { isEn } from './src-lang.js';
export const normWords = (text) =>
  text
    .toLowerCase()
    .replace(isEn() ? /[^a-z0-9'\s]/g : /[^\p{L}\p{N}'\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

// Bir ses parçası için kayma tahmini. a, b: parçanın medya saniyesi aralığı.
// anchors: { t: [...], w: [...] } (sıralı). Arama penceresi: kayma −9 … +4 sn.
export function alignSegment(words, a, b, anchors, minOff = -9, maxOff = 4) {
  if (words.length < 3) return null;
  const lo = a - maxOff - 1;
  const hi = b - minOff + 1;
  let j0 = lowerBound(anchors.t, lo);
  const cand = [];
  for (let j = j0; j < anchors.t.length && anchors.t[j] <= hi; j++) cand.push(j);
  if (!cand.length) return null;
  const samples = [];
  const per = (b - a) / words.length;
  for (let i = 0; i + 1 < words.length; i++) {
    for (const j of cand) {
      if (anchors.w[j] !== words[i] || anchors.w[j + 1] !== words[i + 1]) continue;
      const tri = i + 2 < words.length && anchors.w[j + 2] === words[i + 2];
      // İkili eşleşme yalnızca iki kelimeden biri yaygın (stop) değilse ve yeterince uzunsa sayılır.
      if (!tri && (STOP.has(words[i]) && STOP.has(words[i + 1]))) continue;
      if (!tri && words[i].length + words[i + 1].length < 7) continue;
      const tSpeech = a + (i + 0.5) * per;
      const o = tSpeech - anchors.t[j];
      if (o >= minOff && o <= maxOff) samples.push({ o, w: tri ? 2 : 1 });
    }
  }
  if (samples.length < 2) return null;
  // En yoğun küme (±0,6 sn) — tekrarlanan ifadelerin yanlış eşleşmelerini eler.
  let best = null;
  for (const s of samples) {
    const near = samples.filter((x) => Math.abs(x.o - s.o) <= 0.6);
    const w = near.reduce((acc, x) => acc + x.w, 0);
    if (!best || w > best.w) best = { w, near };
  }
  if (best.w < 3) return null;
  const os = best.near.map((x) => x.o).sort((x, y) => x - y);
  return { offset: os[Math.floor(os.length / 2)], weight: best.w, n: samples.length };
}

// Son tahminlerden karar: en az 3 parça ±0,5 sn içinde hemfikirse ortanca kayma.
export function decide(estimates) {
  const recent = estimates.slice(-7);
  if (recent.length < 3) return null;
  let best = null;
  for (const e of recent) {
    const near = recent.filter((x) => Math.abs(x.offset - e.offset) <= 0.5);
    if (!best || near.length > best.length) best = near;
  }
  if (best.length < 3 || best.length < recent.length * 0.6) return null;
  const os = best.map((x) => x.offset).sort((x, y) => x - y);
  return os[Math.floor(os.length / 2)];
}

function lowerBound(arr, x) {
  let l = 0;
  let r = arr.length;
  while (l < r) {
    const m = (l + r) >> 1;
    if (arr[m] < x) l = m + 1;
    else r = m;
  }
  return l;
}
