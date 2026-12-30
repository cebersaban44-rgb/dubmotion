// Ses grafiği: yakalanan sekme sesi → kısma (GainNode) → hoparlör; Türkçe klipler doğrudan hoparlöre.

// Türkçe konuşma aralıklarında orijinali kısar. Aralarında `merge` saniyeden kısa boşluk olan
// klipler tek blok sayılır; böylece Türkçe sürerken orijinal ses arada yükselmez.
export function createDucker(ctx, gainNode, level, merge = 2.0) {
  let duckEnd = -Infinity;
  let restoreAt = -Infinity;
  let cur = level;
  return {
    span(start, end, lvl = level) {
      const g = gainNode.gain;
      const now = ctx.currentTime;
      const continuing = start <= duckEnd + merge && now < restoreAt;
      if (continuing) g.cancelScheduledValues(restoreAt);
      if (!continuing || Math.abs(20 * Math.log10(lvl / cur)) > 1.5) g.setTargetAtTime(lvl, Math.max(now, start - 0.15), 0.05);
      cur = lvl;
      restoreAt = end + 0.3;
      g.setTargetAtTime(1, restoreAt, 0.25);
      duckEnd = end;
    },
    // Türkçe yarıda kesildiğinde (duraklatma, sarma, reklam) orijinali hemen geri aç.
    release() {
      const g = gainNode.gain;
      g.cancelScheduledValues(ctx.currentTime);
      g.setTargetAtTime(1, ctx.currentTime, 0.1);
      duckEnd = -Infinity;
      restoreAt = -Infinity;
    },
  };
}

// Sekme yakalanmadan: orijinal ses YouTube'un kendisinden çalar, Türkçe buradan. "tabCapture" izni gerekmez.
export function openOutput() {
  return { stream: null, ctx: new AudioContext({ latencyHint: 'interactive' }), source: null, orig: null };
}

export async function openCapture(streamId) {
  const tab = { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } };
  const stream = await navigator.mediaDevices.getUserMedia({ audio: tab });
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const source = ctx.createMediaStreamSource(stream);
  const orig = ctx.createGain();
  source.connect(orig).connect(ctx.destination);
  return { stream, ctx, source, orig };
}

// Sayfa tarafı kısma: orijinal ses sekmenin kendisinden (görüntüyle tam senkron) çalarken, Türkçe
// konuşma aralıklarında videonun ses düzeyi kısılır. Zamanlar AudioContext saatinden duvar saatine
// çevrilip köprüye gönderilir; köprü video.volume'u yumuşak bir rampayla değiştirir.
export function createPageDucker(ctx, getPort, level, merge = 2.0) {
  let duckEnd = -Infinity;
  let restoreAt = -Infinity;
  let cur = level;
  const wallOf = (ctxT) => performance.timeOrigin + performance.now() + (ctxT - ctx.currentTime) * 1000;
  return {
    // lvl: bu klip için kısma oranı (uyarlamalı). Kısma sürerken oran 1,5 dB'den çok değişirse klibin başında yeni orana geçilir.
    span(start, end, lvl = level) {
      const now = ctx.currentTime;
      const continuing = start <= duckEnd + merge && now < restoreAt;
      // Kısma komutu her klipte gönderilir (sayfa zaten kısıksa aynı düzeye geçiş duyulmaz). Eskiden süren kısmada
      // gönderilmiyordu: sayfanın geri açma zamanlayıcısı yeni mesajdan önce çalarsa klip boyunca orijinal tam seste
      // kalıyordu (ölçüm, NASA 10 dk: 6,8 sn).
      const change = !continuing || Math.abs(20 * Math.log10(lvl / cur)) > 1.5;
      cur = lvl;
      restoreAt = end + 0.3;
      duckEnd = end;
      getPort()?.postMessage({ type: 'duck', downAt: wallOf(Math.max(now, start - (change ? 0.15 : 0))), upAt: wallOf(restoreAt), level: lvl });
    },
    release() {
      duckEnd = -Infinity;
      restoreAt = -Infinity;
      getPort()?.postMessage({ type: 'duck', downAt: null, upAt: 0, level });
    },
  };
}
