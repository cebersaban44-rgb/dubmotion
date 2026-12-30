// Türkçe seslendirme çalışanı (Supertonic 3, ekran kartında).
import './yerel.js';
import * as ort from 'onnxruntime-web';
import { loadSupertonic, synthSupertonic } from './supertonic.js';
import { adapterInfo } from './gpu.js';

let eng = null;
let stSteps = 8;
let lost = null; // ekran kartı bağlantısı koptuysa nedeni
// Ürünün ses adı ("erkek_M1") → modelin sesi ("M1")
const stVoice = (v) => (/_(M|F)\d$/.test(v || '') ? v.split('_')[1] : String(v || '').startsWith('kadin') ? 'F4' : 'M1');

function reply(id, result, transfer = []) {
  self.postMessage({ id, ok: true, result }, transfer);
}

self.onmessage = async (e) => {
  const { id, type, ...p } = e.data;
  try {
    if (type === 'load') {
      ort.env.wasm.wasmPaths = p.wasmPaths || '/rt/ort/';
      ort.env.wasm.numThreads = p.threads ?? 1;
      if (p.powerPreference) ort.env.webgpu.powerPreference = p.powerPreference;
      // İşlemcide gerçek zamandan yavaş (tek çekirdek 1,7×): ekran kartı yoksa hata verilir, oturum yalnız altyazıyla sürer.
      {
        const adapter = await adapterInfo(p.powerPreference);
        if (!adapter?.available) throw new Error('GPU_YOK: tarayıcı ekran kartını kullanamıyor');
        const st = p.supertonic;
        // fp16 dosyalar "shader-f16" ister; GTX 9xx/10xx, RX 400/500 ve bazı eski Intel kartlarda yok → 32 bitlik graf (st.dir32, 1,4 MB).
        // Onun ağırlıkları ayrıca inmez: 16 bitlik .data dosyası yüklenirken 32 bite açılır (dir16; f16-buyut.js).
        // (Hata: bu denetim yoktu; o kartlarda ilk seslendirme hata verip dublaj sessizce başlamıyordu.)
        const precision = st.precision === 'fp32' || !adapter.shaderF16 ? 'fp32' : 'fp16';
        const dir = precision === 'fp32' ? st.dir32 : st.dir;
        if (precision === 'fp32' && !(await fetch(`${st.base}/${dir}/duration_predictor.onnx`, { method: 'HEAD' }).catch(() => null))?.ok) throw new Error('FP32_YOK: bu ekran kartı için gereken ses dosyası yüklü değil');
        const f = (n) => `${dir}/${n}.onnx`;
        eng = await loadSupertonic(ort, { base: st.base, providers: ['webgpu'], voices: st.voices, split: true, dir16: precision === 'fp32' ? st.dir : null, files: { dp: f('duration_predictor'), te: f('text_encoder'), ve: f('vector_estimator'), voc: f('vocoder') } });
        stSteps = st.steps || 8;
        // Ekran kartı sıfırlanırsa (sürücü çöktü, bellek bitti, uyku) bu çalışan bir daha ses üretemez: açıkça söylenir, motor yenisini kurar.
        Promise.resolve(ort.env.webgpu.device).then((d) => d?.lost).then((x) => x && (lost = `GPU_KAYIP: ${x.reason} ${x.message}`)).catch(() => {});
        reply(id, { engine: 'supertonic', precision, loadMs: eng.loadMs, bytes: eng.bytes, voices: st.voices.map((v) => (v[0] === 'M' ? 'erkek_' : 'kadin_') + v), sr: eng.sr, adapter, crossOriginIsolated: self.crossOriginIsolated, threads: ort.env.wasm.numThreads });
      }
    } else if (type === 'synth') {
      if (lost) throw new Error(lost);
      const t0 = performance.now();
      const r = await synthSupertonic(eng, p.text, { voice: stVoice(p.voice), steps: p.steps ?? stSteps, speed: Math.max(0.7, Math.min(2, p.speed ?? 1)), seed: p.seed ?? 1234 });
      reply(id, { audio: r.audio, sr: eng.sr, ms: { ...r.ms, total: performance.now() - t0 } }, [r.audio.buffer]);
    } else {
      throw new Error('bilinmeyen istek: ' + type);
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: lost || String(err?.stack || err) });
  }
};
