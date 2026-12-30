// Konuşmacı gömmesi (WeSpeaker ResNet34, transformers.js, CPU): aynı kişinin cümleleri birbirine
// benzer 256 boyutlu vektörler verir; ses perdesi değişse (heyecan, taklit) bile kişi aynı kalır.
import './yerel.js';
import * as ort from 'onnxruntime-web/wasm'; // yalnız işlemci: ekran kartlı büyük çalıştırıcı (jsep) burada boşuna derleniyordu
import { AutoProcessor, env } from '@huggingface/transformers';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.useBrowserCache = false;
env.useWasmCache = false; // onun kendi çalıştırıcısı kullanılmıyor, aranmasın
// Model, küçük (yalnız işlemci) çalıştırıcıda çalışır; transformers.js yalnız sesin özniteliklerini çıkarır. (Eskiden onun kendi çalıştırıcısı da
// yükleniyordu: 27 MB'lık ikinci bir WebAssembly ve onun derlenmiş hâli.)
ort.env.wasm.wasmPaths = '/rt/ort/';
ort.env.wasm.numThreads = 1;

let proc = null;
let sess = null;

self.onmessage = async (e) => {
  const { id, type, ...p } = e.data;
  try {
    if (type === 'load') {
      const t0 = performance.now();
      proc = await AutoProcessor.from_pretrained(p.model);
      sess = await ort.InferenceSession.create(`/models/${p.model}/onnx/model_quantized.onnx`, { executionProviders: ['wasm'] });
      self.postMessage({ id, ok: true, result: { loadMs: Math.round(performance.now() - t0) } });
    } else if (type === 'embed') {
      const t0 = performance.now();
      const { input_features: f } = await proc(p.audio);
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
