// Hızlı yerel tanıyıcı işçisi (tinyasr). İstek/cevap biçimi asr.worker.js ile aynı: load, transcribe → { text, chunks, ms }.
import './yerel.js';
import { createTinyAsr } from './tinyasr.js';
let asr = null;
const get = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.arrayBuffer();
};
self.onmessage = async (e) => {
  const { id, type, ...p } = e.data;
  try {
    if (type === 'load') {
      const t0 = performance.now();
      const B = p.base || '/models/tinyasr';
      const [wasm, wasmPlain, model, vad] = await Promise.all(['tinyasr-relaxed.wasm', 'tinyasr.wasm', 'en-ru-uk.tzf.gz', 'silero_vad.onnx.gz'].map((f) => get(`${B}/${f}`)));
      const lid = await get(`${B}/tinylid.bin.gz`).catch(() => null); // dil tanıyıcı yoksa tanıma yine çalışır
      asr = await createTinyAsr({ wasm, wasmPlain, model, vad, lid, beam: p.beam ?? 1 });
      const loadMs = performance.now() - t0;
      const t1 = performance.now();
      asr.transcribe(new Float32Array(16000 * 2)); // ısınma
      self.postMessage({ id, ok: true, result: { loadMs, warmupMs: performance.now() - t1, memMB: asr.memMB(), version: asr.version, lid: asr.langs.length } });
    } else if (type === 'transcribe') {
      const t0 = performance.now();
      const ws = asr.transcribe(p.audio, p.lang || 'en');
      self.postMessage({ id, ok: true, result: { text: ws.map((w) => w.w).join(' '), chunks: ws.map((w) => ({ text: w.w, timestamp: [w.s, w.e] })), ms: performance.now() - t0, memMB: asr.memMB() } });
    } else if (type === 'detect') {
      const t0 = performance.now();
      self.postMessage({ id, ok: true, result: { top: asr.detect(p.audio, p.top ?? 3), ms: performance.now() - t0 } });
    } else throw new Error('bilinmeyen istek: ' + type);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.stack || err) });
  }
};
