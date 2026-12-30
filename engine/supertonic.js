// Supertonic 3 (Supertone, model OpenRAIL-M, kod MIT) için tarayıcı/Node çıkarımı.
// Python SDK'sının (pip supertonic, core.py) işleyişi: metin → unicode dizinleri → süre tahmini → metin kodlayıcı →
// akış eşleştirme (vector_estimator, adım sayısı kadar) → vocoder. Metin harf düzeyinde (fonem katmanı yok).
// ort: onnxruntime-web ya da onnxruntime-node. Ses stilleri: voice_styles/<ad>.json ({style_ttl, style_dp}: {dims, data}).
import { buyut } from './f16-buyut.js';
const SYMBOLS = { '\u2013': '-', '\u2011': '-', '\u2014': '-', '\u00af': ' ', _: ' ', '\u201c': '"', '\u201d': '"', '\u2018': "'", '\u2019': "'", '\u00b4': "'", '`': "'", '[': ' ', ']': ' ', '|': ' ', '/': ' ', '#': ' ', '→': ' ', '←': ' ' };
const EMOJI = /[\u{1f600}-\u{1f64f}\u{1f300}-\u{1f5ff}\u{1f680}-\u{1f6ff}\u{1f700}-\u{1f77f}\u{1f780}-\u{1f7ff}\u{1f800}-\u{1f8ff}\u{1f900}-\u{1f9ff}\u{1fa00}-\u{1fa6f}\u{1fa70}-\u{1faff}\u{2600}-\u{26ff}\u{2700}-\u{27bf}\u{1f1e6}-\u{1f1ff}]+/gu;
export function preprocess(text, lang = 'tr') {
  let t = text.normalize('NFKD').replace(EMOJI, '');
  for (const [a, b] of Object.entries(SYMBOLS)) t = t.split(a).join(b);
  t = t.replace(/[♥☆♡©\\]/g, '').replace('@', ' at ');
  for (const p of [',', '.', '!', '?', ';', ':', "'"]) t = t.split(' ' + p).join(p);
  t = t.replace(/(["'`])\1+/g, '$1').replace(/\s+/g, ' ').trim();
  if (!/[.!?;:,'"')\]}…。」』】〉》›»]$/.test(t)) t += '.';
  return `<${lang}>${t}</${lang}>`;
}
export async function loadSupertonic(ort, { base, providers = ['wasm'], voices = ['M1', 'F1'], files = {}, split = false, dir16 = null }) {
  const get = async (f) => {
    const r = await fetch(`${base}/${f}`);
    if (!r.ok) throw new Error(`${f} HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };
  // dir16 verilirse graf 32 bitliktir ama ağırlıklar paketteki 16 bitlik dosyadan, akarken açılarak okunur (f16-buyut.js).
  const getData = async (f) => {
    if (!dir16) return get(f.replace(/\.onnx$/, '.data'));
    const h = await fetch(`${base}/${f.replace(/\.onnx$/, '.harita.json')}`);
    const r = await fetch(`${base}/${dir16}/${f.split('/').pop().replace(/\.onnx$/, '.data')}`);
    if (!h.ok || !r.ok) throw new Error(`${f} haritası ya da 16 bitlik verisi yok (HTTP ${h.status}/${r.status})`);
    return buyut(r.body, await h.json());
  };
  const t0 = performance.now();
  const cfg = await (await fetch(`${base}/onnx/tts.json`)).json();
  const indexer = await (await fetch(`${base}/onnx/unicode_indexer.json`)).json();
  const F = { dp: 'onnx/duration_predictor.onnx', te: 'onnx/text_encoder.onnx', ve: 'onnx/vector_estimator.onnx', voc: 'onnx/vocoder.onnx', ...files };
  const opts = { executionProviders: providers, graphOptimizationLevel: 'all' };
  const S = {};
  let bytes = 0;
  let fetchMs = 0;
  // Dosyalar tek tek alınır, kurulur ve bırakılır. Ağırlıklar ayrı dosyadaysa (split) çalıştırıcı onları doğrudan ekran kartına yükler;
  // dosyanın içindeyken önce WebAssembly belleğine kopyalanıyordu ve o bellek bir daha küçülmüyor (docs/MODELS.md).
  for (const [k, f] of Object.entries(F)) {
    const t = performance.now();
    const model = await get(f);
    const data = split ? await getData(f) : null;
    fetchMs += performance.now() - t;
    bytes += model.length + (data?.length || 0);
    S[k] = await ort.InferenceSession.create(model, data ? { ...opts, externalData: [{ path: f.split('/').pop().replace(/\.onnx$/, '.data'), data }] } : opts);
  }
  const styles = {};
  for (const v of voices) {
    const j = await (await fetch(`${base}/voice_styles/${v}.json`)).json();
    const mk = (o) => new ort.Tensor('float32', Float32Array.from(o.data.flat(Infinity)), o.dims);
    styles[v] = { ttl: mk(j.style_ttl), dp: mk(j.style_dp) };
  }
  return {
    ort, cfg, indexer, S, styles,
    sr: cfg.ae.sample_rate, chunk: cfg.ae.base_chunk_size * cfg.ttl.chunk_compress_factor, ldim: cfg.ttl.latent_dim * cfg.ttl.chunk_compress_factor,
    bytes,
    loadMs: { fetch: fetchMs, init: performance.now() - t0 - fetchMs },
  };
}
function rng(seed) {
  let s = seed >>> 0 || 1;
  const u = () => ((s = (s * 1664525 + 1013904223) >>> 0) + 0.5) / 4294967296;
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}
// Bir cümle sentezler. dur verilirse süre tahmini yerine o süre (sn) kullanılır (senkron için doğrudan süre hedefi).
// Dönüş: { audio, dur (sn, tahmin/hedef), predDur (modelin kendi tahmini, hız 1,0), ms }
export async function synthSupertonic(eng, text, { voice = 'M1', steps = 8, speed = 1.0, dur = null, seed = 1234, lang = 'tr' } = {}) {
  const { ort, S, indexer } = eng;
  const st = eng.styles[voice];
  const ms = {};
  let t = performance.now();
  const p = preprocess(text, lang);
  const ids = BigInt64Array.from([...p].map((ch) => BigInt(Math.max(0, indexer[ch.codePointAt(0)] ?? 0))));
  const L = ids.length;
  const textIds = new ort.Tensor('int64', ids, [1, L]);
  const textMask = new ort.Tensor('float32', new Float32Array(L).fill(1), [1, 1, L]);
  const dpOut = await S.dp.run({ text_ids: textIds, style_dp: st.dp, text_mask: textMask });
  const predDur = dpOut[Object.keys(dpOut)[0]].data[0];
  const D = dur ?? predDur / speed;
  ms.dp = performance.now() - t; t = performance.now();
  const teOut = await S.te.run({ text_ids: textIds, style_ttl: st.ttl, text_mask: textMask });
  const textEmb = teOut[Object.keys(teOut)[0]];
  ms.te = performance.now() - t; t = performance.now();
  const wavLen = Math.floor(D * eng.sr);
  const T = Math.max(1, Math.ceil(wavLen / eng.chunk));
  const C = eng.ldim;
  const g = rng(seed);
  let x = new Float32Array(C * T);
  for (let i = 0; i < x.length; i++) x[i] = g();
  const latentMask = new ort.Tensor('float32', new Float32Array(T).fill(1), [1, 1, T]);
  const total = new ort.Tensor('float32', Float32Array.of(steps), [1]);
  for (let s = 0; s < steps; s++) {
    const out = await S.ve.run({ noisy_latent: new ort.Tensor('float32', x, [1, C, T]), text_emb: textEmb, style_ttl: st.ttl, latent_mask: latentMask, text_mask: textMask, current_step: new ort.Tensor('float32', Float32Array.of(s), [1]), total_step: total });
    x = out[Object.keys(out)[0]].data;
  }
  ms.ve = performance.now() - t; t = performance.now();
  const vo = await S.voc.run({ latent: new ort.Tensor('float32', x, [1, C, T]) });
  const wav = vo[Object.keys(vo)[0]].data;
  ms.voc = performance.now() - t;
  return { audio: Float32Array.from(wav.subarray(0, Math.min(wav.length, wavLen))), dur: D, predDur, ms };
}
