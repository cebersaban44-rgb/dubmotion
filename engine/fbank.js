// Konuşmacı modelinin (WeSpeaker) istediği ses öznitelikleri: 80 mel bandının logaritması, 25 ms pencere, 10 ms adım (Kaldi biçimi).
// Eskiden Transformers.js hesaplıyordu; o, tek bir matris çarpımı için kendi 27 MB'lık çalıştırıcısını (rt/ort-tf) yüklüyordu. 1.0.1'de o dosya
// pakette olmadığı için her parmak izi sessizce hatayla düştü. Sonuç onunkiyle aynı: tests/speakers.test.mjs.
const RATE = 16000, FRAME = 400, HOP = 160, FFT = 512, BINS = FFT / 2 + 1, MELS = 80, FLOOR = 1.192092955078125e-7;
const mel = (hz) => 1127 * Math.log(1 + hz / 700);

const WINDOW = Float64Array.from({ length: FRAME }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (FRAME - 1))); // Hamming
// Her bandın yalnız sıfırdan farklı kısmı tutulur: [ilk frekans kutusu, ağırlıklar]
const BANDS = (() => {
  const lo = mel(20);
  const step = (mel(RATE / 2) - lo) / (MELS + 1);
  const bin = Float64Array.from({ length: BINS }, (_, i) => mel((i * RATE) / FFT));
  return Array.from({ length: MELS }, (_, m) => {
    const [a, b, c] = [lo + m * step, lo + (m + 1) * step, lo + (m + 2) * step];
    const w = Array.from(bin, (f) => Math.max(0, Math.min((f - a) / (b - a), (c - f) / (c - b))));
    const from = w.findIndex((x) => x > 0);
    return from < 0 ? [0, []] : [from, Float32Array.from(w.slice(from, w.findLastIndex((x) => x > 0) + 1))];
  });
})();

// Yerinde karmaşık FFT (2 tabanlı)
const COS = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const SIN = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / FFT));
function fft(re, im) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= FFT; len <<= 1) {
    const half = len >> 1;
    const stride = FFT / len;
    for (let i = 0; i < FFT; i += len)
      for (let k = 0; k < half; k++) {
        const wr = COS[k * stride];
        const wi = -SIN[k * stride];
        const a = i + k;
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
  }
}

/** pcm: 16 kHz, −1…1. Dönüş: { data, dims: [1, kare, 80] }, her bandın ortalaması çıkarılmış. */
export function speakerFeatures(pcm, minFrames = 9) {
  const frames = Math.max(minFrames, 1 + Math.floor((pcm.length - FRAME) / HOP));
  const data = new Float32Array(frames * MELS);
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  const power = new Float32Array(BINS);
  for (let t = 0; t < frames; t++) {
    const at = t * HOP;
    const n = Math.max(0, Math.min(pcm.length - at, FRAME));
    re.fill(0);
    im.fill(0);
    let mean = 0;
    for (let i = 0; i < n; i++) mean += re[i] = Math.fround(pcm[at + i] * 32768); // Kaldi: 16 bitlik tam sayı ölçeği
    mean /= n || 1;
    for (let i = 0; i < n; i++) re[i] -= mean;
    for (let i = n - 1; i >= 1; i--) re[i] -= 0.97 * re[i - 1]; // tiz vurgusu
    re[0] *= 1 - 0.97;
    for (let i = 0; i < FRAME; i++) re[i] *= WINDOW[i];
    fft(re, im);
    for (let k = 0; k < BINS; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < MELS; m++) {
      const [from, w] = BANDS[m];
      let s = 0;
      for (let k = 0; k < w.length; k++) s += w[k] * power[from + k];
      data[t * MELS + m] = Math.log(Math.max(FLOOR, s));
    }
  }
  for (let m = 0; m < MELS; m++) {
    let s = 0;
    for (let t = 0; t < frames; t++) s += data[t * MELS + m];
    s /= frames;
    for (let t = 0; t < frames; t++) data[t * MELS + m] -= s;
  }
  return { data, dims: [1, frames, MELS] };
}
