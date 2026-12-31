// Konuşmacı gömmesi (WeSpeaker ResNet34, işlemcide): aynı kişinin cümleleri birbirine benzer 256 boyutlu vektörler verir; ses perdesi
// değişse (heyecan, taklit) bile kişi aynı kalır. Öznitelikleri kendimiz çıkarırız (fbank.js), Transformers.js gerekmez.
import './yerel.js';
import * as ort from 'onnxruntime-web/wasm'; // yalnız işlemci: ekran kartlı büyük çalıştırıcı (jsep) burada boşuna derleniyordu
import { speakerFeatures } from './fbank.js';

ort.env.wasm.wasmPaths = '/rt/ort/';
ort.env.wasm.numThreads = 1;

let sess = null;

self.onmessage = async (e) => {
  const { id, type, ...p } = e.data;
  try {
    if (type === 'load') {
      const t0 = performance.now();
      sess = await ort.InferenceSession.create(`/models/${p.model}/onnx/model_quantized.onnx`, { executionProviders: ['wasm'] });
      self.postMessage({ id, ok: true, result: { loadMs: Math.round(performance.now() - t0) } });
    } else if (type === 'embed') {
      const t0 = performance.now();
      const f = speakerFeatures(p.audio);
      const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor('float32', f.data, f.dims) });
      const v = Float32Array.from(out[sess.outputNames[0]].data);
      let s = 0;
      for (const a of v) s += a * a;
      s = Math.sqrt(s) || 1;
      for (let i = 0; i < v.length; i++) v[i] /= s;
      self.postMessage({ id, ok: true, result: { emb: v, ms: Math.round(performance.now() - t0) } }, [v.buffer]);
    } else throw new Error('bilinmeyen istek: ' + type);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
