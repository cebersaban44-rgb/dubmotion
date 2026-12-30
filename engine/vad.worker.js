// Silero VAD (v5, onnx-community/silero-vad, MIT) ile 16 kHz sesi konuşma parçalarına böler.
import './yerel.js';
import * as ort from 'onnxruntime-web/wasm'; // yalnız işlemci: ekran kartlı büyük çalıştırıcı (jsep) burada boşuna derleniyordu

const WIN = 512; // 32 ms
const CTX = 64; // Silero v5 her pencerenin önüne önceki 64 örneği ekler
let sess = null;

function reply(id, result) {
  self.postMessage({ id, ok: true, result });
}

async function probabilities(audio) {
  let state = new ort.Tensor('float32', new Float32Array(2 * 128), [2, 1, 128]);
  const sr = new ort.Tensor('int64', BigInt64Array.from([16000n]), []);
  let context = new Float32Array(CTX);
  const n = Math.floor(audio.length / WIN);
  const probs = new Float32Array(n);
  const x = new Float32Array(CTX + WIN);
  for (let i = 0; i < n; i++) {
    x.set(context, 0);
    x.set(audio.subarray(i * WIN, (i + 1) * WIN), CTX);
    const out = await sess.run({ input: new ort.Tensor('float32', x.slice(), [1, CTX + WIN]), state, sr });
    probs[i] = out.output.data[0];
    state = out.stateN;
    context = x.slice(WIN);
  }
  return probs;
}

// Silero'nun get_speech_timestamps mantığının sadeleştirilmiş hali.
function segments(probs, o) {
  const fr = WIN / 16000;
  const th = o.threshold ?? 0.5;
  const neg = o.negThreshold ?? Math.max(th - 0.15, 0.01);
  const minSpeech = o.minSpeech ?? 0.25;
  const minSilence = o.minSilence ?? 0.4;
  const maxSpeech = o.maxSpeech ?? 12;
  const pad = o.pad ?? 0.08;
  const out = [];
  let start = -1;
  let silStart = -1;
  let lastGoodCut = -1; // uzun parçayı bölmek için en son kısa sessizlik
  for (let i = 0; i < probs.length; i++) {
    const t = i * fr;
    const p = probs[i];
    if (start < 0) {
      if (p >= th) {
        start = t;
        silStart = -1;
        lastGoodCut = -1;
      }
      continue;
    }
    if (p >= th) {
      if (silStart >= 0 && t - silStart >= 0.1) lastGoodCut = silStart + (t - silStart) / 2;
      silStart = -1;
    } else if (p < neg && silStart < 0) {
      silStart = t;
    }
    if (silStart >= 0 && t - silStart >= minSilence) {
      if (silStart - start >= minSpeech) out.push([start, silStart]);
      start = -1;
      silStart = -1;
      continue;
    }
    if (t - start >= maxSpeech) {
      const cut = lastGoodCut > start + 1 ? lastGoodCut : t;
      out.push([start, cut]);
      start = cut;
      lastGoodCut = -1;
    }
  }
  if (start >= 0) {
    const end = probs.length * fr;
    if (end - start >= minSpeech) out.push([start, end]);
  }
  const total = probs.length * fr;
  return out.map(([s, e], i) => {
    const prevEnd = i > 0 ? out[i - 1][1] : 0;
    const nextStart = i < out.length - 1 ? out[i + 1][0] : total;
    return {
      start: +Math.max(prevEnd, s - pad).toFixed(3),
      end: +Math.min(nextStart, e + pad).toFixed(3),
    };
  });
}

self.onmessage = async (e) => {
  const { id, type, ...p } = e.data;
  try {
    if (type === 'load') {
      ort.env.wasm.wasmPaths = '/rt/ort/';
      ort.env.wasm.numThreads = 1;
      const t0 = performance.now();
      sess = await ort.InferenceSession.create('/models/onnx-community/silero-vad/onnx/model.onnx', { executionProviders: ['wasm'] });
      reply(id, { loadMs: performance.now() - t0, inputs: sess.inputNames, outputs: sess.outputNames });
    } else if (type === 'segment') {
      const t0 = performance.now();
      const probs = await probabilities(p.audio);
      const segs = segments(probs, p.options || {});
      reply(id, { segments: segs, ms: performance.now() - t0 });
    } else {
      throw new Error('bilinmeyen istek: ' + type);
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.stack || err) });
  }
};
