// tinyasr (github.com/dkaraush/tinyasr, commit c2e03f2, Apache-2.0) WASM sarmalayıcısı: İngilizce konuşma → noktalı metin + kelime
// zamanları; tek iş parçacığı, ekran kartı gerekmez. Tarayıcı işçisi (tiny.worker.js) ve Node denemeleri aynı kodu kullanır.
// Ses tek seferde verilir, sonuç finish'ten SONRA okunur: itmeler arasında okununca ilk kelime düşebiliyor (upstream #84).
const gunzip = async (b) => {
  const u = new Uint8Array(b, 0, 2);
  return u[0] === 0x1f && u[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
};

export async function createTinyAsr({ wasm, wasmPlain, model, vad, lid = null, lang = 'en', beam = 1 }) {
  // relaxed SIMD derlemesi (daha hızlı, aynı sonuç) tarayıcıda yoksa düz SIMD derlemesi
  const bytes = WebAssembly.validate(wasm) ? wasm : wasmPlain;
  const { instance } = await WebAssembly.instantiate(bytes, { env: { now: () => performance.now() / 1000 } });
  const x = instance.exports;
  const mem = () => new Uint8Array(x.memory.buffer);
  const put = (b) => {
    const p = x.tinyasr_alloc(b.length);
    mem().set(b, p);
    return p;
  };
  const str = (p) => {
    if (!p) return null;
    const m = mem();
    let e = p;
    while (m[e]) e++;
    return new TextDecoder().decode(m.slice(p, e));
  };
  const withErr = (f, what) => {
    const err = x.tinyasr_alloc(512);
    mem()[err] = 0;
    const r = f(err, 512);
    const msg = str(err);
    x.tinyasr_dealloc(err, 512);
    if (!r) throw new Error(`tinyasr: ${what}: ${msg || 'bilinmeyen hata'}`);
    return r;
  };
  const mb = new Uint8Array(await gunzip(model));
  const vb = new Uint8Array(await gunzip(vad));
  const mp = put(mb);
  const vp = put(vb);
  const M = withErr((e, n) => x.tinyasr_load(mp, mb.length, vp, vb.length, e, n), 'model yüklenemedi');
  x.tinyasr_dealloc(mp, mb.length);
  x.tinyasr_dealloc(vp, vb.length);
  // Dil başına bir kez yazılır; tek pakette birden çok dil var (en-ru-uk).
  const lps = {};
  const lpOf = (l) => (lps[l] ??= put(new TextEncoder().encode(l + '\0')));
  // Dil tanıma (tinylid, 3,9 MB): sesin hangi dilde olduğunu söyler. Yalnız konuşma kısımları verilmeli.
  let L = 0;
  let langs = [];
  if (lid) {
    const b = new Uint8Array(await gunzip(lid));
    const p = put(b);
    L = x.tinylid_load(p, b.length);
    x.tinyasr_dealloc(p, b.length);
    if (L) langs = Array.from({ length: x.tinylid_num_languages(L) }, (_, i) => str(x.tinylid_language(L, i)));
  }

  return {
    version: x.tinyasr_version(),
    langs,
    // pcm: 16 kHz mono konuşma (ilk 30 sn'si kullanılır) → en olası diller [[kod, olasılık], …]; tanıyıcı yoksa null
    detect(pcm, top = 3, exact = 0) {
      if (!L || pcm.length < 16000) return null;
      const p = x.tinyasr_alloc(pcm.length * 4);
      const q = x.tinyasr_alloc(langs.length * 4);
      new Float32Array(x.memory.buffer, p, pcm.length).set(pcm);
      const rc = x.tinylid_predict(L, p, pcm.length, 16000, exact, q);
      const pr = rc === 0 ? Array.from(new Float32Array(x.memory.buffer, q, langs.length)) : null;
      x.tinyasr_dealloc(p, pcm.length * 4);
      x.tinyasr_dealloc(q, langs.length * 4);
      return pr && pr.map((v, i) => [langs[i], +v.toFixed(3)]).sort((a, b) => b[1] - a[1]).slice(0, top);
    },
    memMB: () => Math.round(x.memory.buffer.byteLength / 1048576),
    // pcm: Float32Array, 16 kHz mono → [{ w, s, e }] (sn, sesin başına göre)
    transcribe(pcm, l = lang) {
      if (pcm.length < 1600) return [];
      const f = withErr((e, n) => x.tinyasr_file_new(M, lpOf(l), beam, e, n), 'tanıma başlatılamadı');
      const out = [];
      try {
        const p = x.tinyasr_alloc(pcm.length * 4);
        new Float32Array(x.memory.buffer, p, pcm.length).set(pcm);
        x.tinyasr_file_push(f, p, pcm.length);
        x.tinyasr_dealloc(p, pcm.length * 4);
        x.tinyasr_file_finish(f);
        for (let r; (r = x.tinyasr_file_next(f)); )
          for (const k of JSON.parse(str(r))) {
            const w = String(k.text || '').trim();
            if (w) out.push({ w, s: k.start, e: k.end });
          }
      } finally {
        x.tinyasr_file_free(f);
      }
      return out;
    },
  };
}
