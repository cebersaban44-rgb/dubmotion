// Konuşmacı gömmesi (WeSpeaker ResNet34, transformers.js, CPU): aynı kişinin cümleleri birbirine
// benzer 256 boyutlu vektörler verir; ses perdesi değişse (heyecan, taklit) bile kişi aynı kalır.
import './yerel.js';
import { AutoProcessor, AutoModel, env } from '@huggingface/transformers';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = '/rt/ort-tf/';

let proc = null;
let model = null;

self.onmessage = async (e) => {
  const { id, type, ...p } = e.data;
  try {
    if (type === 'load') {
      env.backends.onnx.wasm.numThreads = 1;
      const t0 = performance.now();
      proc = await AutoProcessor.from_pretrained(p.model);
      model = await AutoModel.from_pretrained(p.model, { dtype: p.dtype || 'q8', device: 'wasm' });
      self.postMessage({ id, ok: true, result: { loadMs: Math.round(performance.now() - t0) } });
    } else if (type === 'embed') {
      const t0 = performance.now();
      const out = await model(await proc(p.audio));
      const v = Float32Array.from(Object.values(out)[0].data);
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
