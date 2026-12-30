// Konuşmayı perdesini bozmadan hızlandırır ya da yavaşlatır (WSOLA: dalga biçimi benzerliğiyle üst üste ekleme). Kullanıcı videoyu
// 1,25–2× izlerken Türkçe ses de o hızda çalınır; düz hızlandırma sesi inceltiyordu (2×'te bir oktav).
export function stretch(x, sr, rate) {
  if (Math.abs(rate - 1) < 0.02 || x.length < sr * 0.06) return x;
  const N = Math.round(sr * 0.032) & ~1; // 32 ms pencere
  const H = N >> 1; // çıktı adımı
  const S = Math.round(sr * 0.009); // en iyi eşleşme ±9 ms içinde aranır
  const D = Math.max(1, Math.round(sr / 8000)); // arama seyreltilmiş örnekte (hız için)
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const outN = Math.round(x.length / rate);
  const out = new Float32Array(outN + N);
  const norm = new Float32Array(outN + N);
  let prev = 0; // önceki seçilen pencerenin girdideki başı
  for (let o = 0; o < outN; o += H) {
    const want = Math.round(o * rate);
    let best = Math.min(want, Math.max(0, x.length - N));
    if (o > 0) {
      const ref = prev + H; // önceki pencerenin doğal devamı: yeni pencere buna en çok benzemeli
      const from = Math.max(0, want - S);
      const to = Math.min(x.length - N, want + S);
      let top = -Infinity;
      for (let c = from; c <= to; c += D) {
        let xy = 0;
        let yy = 1e-9;
        for (let i = 0; i < H; i += D) {
          const a = x[ref + i] || 0;
          const b = x[c + i];
          xy += a * b;
          yy += b * b;
        }
        const sc = xy / Math.sqrt(yy);
        if (sc > top) (top = sc), (best = c);
      }
    }
    if (best < 0) best = 0;
    for (let i = 0; i < N && best + i < x.length; i++) {
      out[o + i] += x[best + i] * win[i];
      norm[o + i] += win[i];
    }
    prev = best;
  }
  for (let i = 0; i < outN; i++) if (norm[i] > 1e-3) out[i] /= norm[i];
  return out.subarray(0, outN);
}
