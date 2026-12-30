// İngilizce konuşma tanıma (Moonshine, transformers.js) çalışanı.
import './yerel.js';
import { pipeline, env } from '@huggingface/transformers';
import { adapterInfo } from './gpu.js';

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.useBrowserCache = false;
env.backends.onnx.wasm.wasmPaths = '/rt/ort-tf/';

let asr = null;

function reply(id, result) {
  self.postMessage({ id, ok: true, result });
}

self.onmessage = async (e) => {
  const { id, type, ...p } = e.data;
  try {
    if (type === 'load') {
      if (p.wasmPaths) env.backends.onnx.wasm.wasmPaths = p.wasmPaths;
      if (p.modelBase) env.localModelPath = p.modelBase;
      env.backends.onnx.wasm.numThreads = p.threads ?? 1;
      if (p.powerPreference && env.backends.onnx.webgpu) env.backends.onnx.webgpu.powerPreference = p.powerPreference;
      const t0 = performance.now();
      asr = await pipeline('automatic-speech-recognition', p.model, { device: p.device, dtype: p.dtype });
      const loadMs = performance.now() - t0;
      // İlk çağrı (ısınma) ayrı ölçülür: WebGPU'da gölgelendirici derlemesi burada olur.
      const t1 = performance.now();
      await asr(new Float32Array(16000 * 2));
      const warmupMs = performance.now() - t1;
      const adapter = p.device === 'webgpu' ? await adapterInfo(p.powerPreference) : null;
      reply(id, { loadMs, warmupMs, adapter, crossOriginIsolated: self.crossOriginIsolated, threads: env.backends.onnx.wasm.numThreads });
    } else if (type === 'transcribe') {
      const t0 = performance.now();
      const r = await asr(p.audio, p.options || {});
      reply(id, { text: (r.text || '').trim(), chunks: r.chunks, ms: performance.now() - t0 });
    } else {
      throw new Error('bilinmeyen istek: ' + type);
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.stack || err) });
  }
};
