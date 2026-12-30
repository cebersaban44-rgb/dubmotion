// YouTube'un MediaSource'a verdiği ses akışını (webm/opus) sayfa yüklenirken yakalar ve WebM
// kümelerine (Cluster: zaman damgalı blok grubu) böler. Her küme mutlak medya zamanını taşır.
// Böylece oynatıcının 30–40 sn önden indirdiği ses, oynatılmadan önce tanınıp çevrilebilir.
// Ana dünyada (MAIN world) document_start'ta çalışır; sonuçları sayfa olaylarıyla köprüye verir.
(() => {
  const ID = { EBML: 0x1a45dfa3, SEGMENT: 0x18538067, CLUSTER: 0x1f43b675, TIMECODE: 0xe7, INFO: 0x1549a966, SCALE: 0x2ad7b1, DURATION: 0x4489 };
  const LEN_TOL = 0.012; // sn; ses dosyasındaki süre ile YouTube'un yazdığı süre (ölçüm: milisaniyesine kadar aynı)
  const MAX_BYTES = 12 * 1024 * 1024; // akış başına bellek sınırı (~10 dk opus)
  const streams = []; // { sid, mime, init, scale, duration, clusters: [{tc, bytes}], pending, total, vid, ms }
  let active = false;
  let want = ''; // dublajı süren video (köprü söyler); motora yalnız onun sesi gider
  let nextSid = 1;
  const diag = { streams, appends: 0, errors: [] };
  const DENEME = false; // deneme anahtarları (docs/ARCHITECTURE.md)
  if (DENEME && location.hash.includes('dublaj-tani')) window.__dublajMse = diag;

  // EBML: ID (işaret bitleri korunur) ve boyut (işaret biti atılır) okuma
  function readId(u8, p) {
    const b = u8[p];
    if (b === undefined) return null;
    const len = b >= 0x80 ? 1 : b >= 0x40 ? 2 : b >= 0x20 ? 3 : b >= 0x10 ? 4 : 0;
    if (!len || p + len > u8.length) return null;
    let v = 0;
    for (let i = 0; i < len; i++) v = v * 256 + u8[p + i];
    return { id: v, len };
  }
  function readSize(u8, p) {
    const b = u8[p];
    if (b === undefined) return null;
    let len = 1;
    while (len <= 8 && !(b & (0x80 >> (len - 1)))) len++;
    if (len > 8 || p + len > u8.length) return null;
    let v = b & (0xff >> len);
    let allOnes = v === 0xff >> len;
    for (let i = 1; i < len; i++) {
      v = v * 256 + u8[p + i];
      if (u8[p + i] !== 0xff) allOnes = false;
    }
    return { size: allOnes ? -1 : v, len };
  }
  function findCluster(u8, from) {
    for (let q = from; q < u8.length - 3; q++) if (u8[q] === 0x1f && u8[q + 1] === 0x43 && u8[q + 2] === 0xb6 && u8[q + 3] === 0x75) return q;
    return -1;
  }
  function readUint(u8, p, n) {
    if (!(n >= 0 && n <= 8)) return NaN; // bozuk dosya: dev bir boy yazıyorsa döngüye girilmez
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + u8[p + i];
    return v;
  }

  // Init parçasından TimecodeScale ve Duration (Info içinde)
  function parseInit(u8) {
    let scale = 1e6;
    let duration = null;
    for (let p = 0; p < u8.length - 4; p++) {
      if (u8[p] === 0x2a && u8[p + 1] === 0xd7 && u8[p + 2] === 0xb1) {
        const s = readSize(u8, p + 3);
        if (s) scale = readUint(u8, p + 3 + s.len, s.size);
      }
      if (u8[p] === 0x44 && u8[p + 1] === 0x89) {
        const s = readSize(u8, p + 2);
        if (s && (s.size === 4 || s.size === 8)) {
          const dv = new DataView(u8.buffer, u8.byteOffset + p + 2 + s.len, s.size);
          duration = s.size === 4 ? dv.getFloat32(0) : dv.getFloat64(0);
        }
      }
    }
    return { scale, duration: duration !== null ? (duration * scale) / 1e9 : null };
  }

  function concat(a, b) {
    const out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }

  // Biriken baytlardan tamamlanmış kümeleri çıkar.
  function extract(st) {
    let u8 = st.pending;
    let p = 0;
    const out = [];
    while (p < u8.length) {
      const id = readId(u8, p);
      if (!id) break;
      if (![ID.CLUSTER, ID.SEGMENT, ID.EBML, 0x1c53bb6b, 0xec, 0x1254c367].includes(id.id)) {
        // senkron kaybı: bir sonraki küme başına atla
        const q = findCluster(u8, p + 1);
        if (q < 0) break;
        p = q;
        continue;
      }
      const sz = readSize(u8, p + id.len);
      if (!sz) break;
      const head = id.len + sz.len;
      if (id.id === ID.CLUSTER) {
        let size = sz.size;
        if (size < 0) {
          // Bilinmeyen boyutlu küme (akış tarzı): sonu bir sonraki kümenin başı.
          const q = findCluster(u8, p + head);
          if (q < 0) break;
          size = q - p - head;
        }
        if (p + head + size > u8.length) break; // küme henüz tamamlanmadı
        const body = p + head;
        let tc = null;
        const tid = readId(u8, body);
        if (tid && tid.id === ID.TIMECODE) {
          const ts = readSize(u8, body + tid.len);
          if (ts) tc = readUint(u8, body + tid.len + ts.len, ts.size);
        }
        if (Number.isFinite(tc)) out.push({ tc, bytes: u8.slice(p, p + head + size) });
        p += head + size;
      } else if (id.id === ID.SEGMENT || id.id === ID.EBML) {
        // yeni init gömülü geldiyse: segment başlığının içine gir
        p += id.id === ID.SEGMENT ? head : head + Math.max(0, sz.size);
      } else {
        if (sz.size < 0 || p + head + sz.size > u8.length) break;
        p += head + sz.size; // Cues, Void vb. atla
      }
    }
    st.pending = u8.length - p > MAX_BYTES ? new Uint8Array(0) : u8.slice(p);
    return out;
  }

  // ---- MP4 (AAC): canlı yayınlar ve bazı videolar. Yapı: [ftyp][moov] = init, sonra ([styp][sidx])[moof][mdat] parçaları.
  // Her parçanın mutlak zamanı moof/traf/tfdt içinde, moov'daki mdhd ölçeğiyle (canlıda parça 5 sn, geri sarma açık).
  const u32 = (u, p) => ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0;
  const tag = (u, p) => String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]);
  function* boxes(u, p, end) {
    while (p + 8 <= end) {
      let size = u32(u, p);
      let head = 8;
      if (size === 1) {
        if (p + 16 > end) return;
        size = u32(u, p + 8) * 2 ** 32 + u32(u, p + 12);
        head = 16;
      }
      if (size === 0) size = end - p;
      if (size < head) return;
      yield { type: tag(u, p + 4), p, body: p + head, end: p + size, whole: p + size <= end };
      p += size;
    }
  }
  const find = (u, b, ...path) => {
    let r = b;
    for (const t of path) {
      let hit = null;
      for (const x of boxes(u, r.body, r.end)) if (x.type === t) { hit = x; break; }
      if (!hit) return null;
      r = hit;
    }
    return r;
  };
  const timed = (u, b) => { // mvhd / mdhd: ölçek ve süre (sürüm 0: 32 bit, 1: 64 bit)
    const v1 = u[b.body] === 1;
    const q = b.body + 4 + (v1 ? 16 : 8);
    return { scale: u32(u, q), dur: v1 ? u32(u, q + 4) * 2 ** 32 + u32(u, q + 8) : u32(u, q + 4) };
  };
  const isMp4Head = (u) => u.length >= 8 && ['ftyp', 'styp', 'moov', 'moof', 'sidx', 'emsg'].includes(tag(u, 4));
  function extractMp4(st) {
    const u = st.pending;
    const out = [];
    let done = 0;
    let head = null; // init başlangıcı (ftyp)
    let frag = null; // { p, tc }
    for (const b of boxes(u, 0, u.length)) {
      if (!b.whole) break;
      if (b.type === 'ftyp') head = b.p;
      else if (b.type === 'moov') {
        const mdhd = find(u, b, 'trak', 'mdia', 'mdhd');
        const mvhd = find(u, b, 'mvhd');
        const mehd = find(u, b, 'mvex', 'mehd');
        const ts = mdhd ? timed(u, mdhd).scale : 44100;
        const mv = mvhd ? timed(u, mvhd) : { scale: 1000, dur: 0 };
        const total = mehd ? (u[mehd.body] === 1 ? u32(u, mehd.body + 4) * 2 ** 32 + u32(u, mehd.body + 8) : u32(u, mehd.body + 4)) : mv.dur;
        st.init = u.slice(head ?? b.p, b.end);
        st.initVer++;
        st.scale = 1e9 / ts; // emit() ns ölçeği bekler
        st.duration = total > 0 && total < 2 ** 32 - 1 ? total / mv.scale : null; // canlıda süre yok
        done = b.end;
      } else if (b.type === 'moof') {
        const tfdt = find(u, b, 'traf', 'tfdt');
        const v1 = tfdt && u[tfdt.body] === 1;
        frag = { p: b.p, tc: tfdt ? (v1 ? u32(u, tfdt.body + 4) * 2 ** 32 + u32(u, tfdt.body + 8) : u32(u, tfdt.body + 4)) : null };
      } else if (b.type === 'mdat' && frag) {
        if (frag.tc !== null) out.push({ tc: frag.tc, bytes: u.slice(frag.p, b.end) });
        frag = null;
        done = b.end;
      } else if (!frag && head === null) done = b.end; // styp, sidx, emsg: atla
    }
    st.pending = u.length - done > MAX_BYTES ? new Uint8Array(0) : u.slice(done);
    return out;
  }

  function isInit(u8) {
    return u8[0] === 0x1a && u8[1] === 0x45 && u8[2] === 0xdf && u8[3] === 0xa3;
  }

  function b64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }

  // ---- Hangi ses hangi videonun? Oynatıcı bir sekmede önceki videonun, reklamların ve sıradaki Shorts'un sesini de indirir. Hepsi
  // motora gidince motor, reklam sürerken en uzun olanı seçiyor, yeni video önceki videonun sözleriyle başlıyordu.
  // Ses dosyasının süresi YouTube'un yanıtında milisaniyesine kadar yazar: akış, süresi uyan videoya bağlanır.
  const lens = new Map(); // video → ses dosyalarının süreleri (sn)
  const playerEl = () => (location.pathname.startsWith('/shorts/') && document.getElementById('shorts-player')) || document.getElementById('movie_player');
  const learn = (r) => {
    const id = r?.videoDetails?.videoId;
    const d = (r?.streamingData?.adaptiveFormats || []).filter((f) => /^audio/.test(f.mimeType || '')).map((f) => f.approxDurationMs / 1000).filter((x) => x > 0);
    if (!id || !d.length) return;
    lens.set(id, [...new Set(d)]);
    if (lens.size > 30) lens.delete(lens.keys().next().value);
  };
  const playerId = () => {
    try {
      return playerEl()?.getVideoData?.()?.video_id || '';
    } catch {
      return '';
    }
  };
  const pageId = () => new URL(location.href).searchParams.get('v') || (location.pathname.match(/^\/(?:shorts|live)\/([\w-]{6,})/) || [])[1] || playerId();
  function lensOf(id) {
    if (!lens.has(id)) {
      try {
        learn(window.ytInitialPlayerResponse);
        learn(playerEl()?.getPlayerResponse?.());
      } catch {}
    }
    return lens.get(id) || null;
  }
  const attached = (st) => !!st.ms?.deref?.() && st.ms.deref().readyState !== 'closed'; // hâlâ bir oynatıcıya bağlı mı
  // Süreden tanınamıyorsa (canlı yayın, süresi yazmayan yanıt): reklam yokken oynatıcıya bağlı ve süresi videonunkine uyan akış.
  function onScreen(st, id) {
    const p = playerEl();
    if (!p || p.matches('.ad-showing, .ad-interrupting') || playerId() !== id || !attached(st)) return false;
    if (st.duration !== null && lens.has(id) && !lens.get(id).some((d) => Math.abs(d - st.duration) < 1)) return false;
    const v = (p.querySelector('video.html5-main-video') || p.querySelector('video'))?.duration;
    return st.duration === null || (Number.isFinite(v) && Math.abs(v - st.duration) < 1);
  }
  function claim(id) {
    if (!id) return;
    const L = lensOf(id);
    const exact = (st) => st.duration !== null && !!L?.some((d) => Math.abs(d - st.duration) < LEN_TOL);
    // Süresi birebir aynı iki Shorts art arda gelirse, önceden inen ikincisi birinciye yazılmıştır: iki akıştan yenisi geri alınır.
    if (!streams.some((s) => s.vid === id)) {
      const same = streams.filter((s) => s.vid && s.vid !== id && attached(s) && exact(s));
      if (same.length > 1) same.at(-1).vid = id;
    }
    for (const st of streams) if (!st.vid && st.init && (exact(st) || onScreen(st, id))) st.vid = id;
  }
  // Geçilmiş videoların ve biten reklamların sesi bellekten atılır (sekme açık kaldıkça video başına 12 MB'a kadar birikiyordu).
  function prune() {
    const now = pageId();
    for (let i = streams.length - 1; i >= 0; i--) {
      const st = streams[i];
      if (st.vid ? st.vid === now || st.vid === want : attached(st)) continue;
      streams.splice(i, 1);
      st.clusters = [];
      st.total = 0;
    }
  }
  // İstenen videonun daha önce gönderilmemiş sesi
  function flush() {
    if (!active) return;
    claim(want);
    for (const st of streams) {
      if (st.vid !== want || st.sentTo === want) continue;
      st.sentTo = want;
      st.sentInit = -1;
      // Önce izlenen yerden sonrası: uzun izlenmiş videoda baştaki dakikaların çözülmesi beklenmesin
      const p = playerEl();
      const t = playerId() === want && !p.matches('.ad-showing, .ad-interrupting') ? (p.querySelector('video.html5-main-video') || p.querySelector('video'))?.currentTime || 0 : 0;
      const at = (c) => (c.tc * st.scale) / 1e9 + (c.off || 0);
      const list = [...st.clusters.filter((c) => at(c) >= t - 20), ...st.clusters.filter((c) => at(c) < t - 20)];
      for (let i = 0; i < list.length; i += 6) emit(st, list.slice(i, i + 6));
    }
  }

  function emit(st, clusters) {
    if (!active || !clusters.length || st.sentTo !== want) return;
    const scale = st.scale / 1e9;
    document.dispatchEvent(
      new CustomEvent('dublaj:audio', {
        detail: JSON.stringify({
          sid: st.sid,
          vid: st.vid,
          duration: st.duration,
          init: st.sentInit === st.initVer ? null : b64(st.init),
          initVer: st.initVer,
          clusters: clusters.map((c) => ({ t: c.tc * scale + (c.off || 0), b: b64(c.bytes) })),
        }),
      }),
    );
    st.sentInit = st.initVer;
  }

  const origAdd = MediaSource.prototype.addSourceBuffer;
  MediaSource.prototype.addSourceBuffer = function (mime) {
    const sb = origAdd.call(this, mime);
    if (!/^audio\/(webm|mp4)/i.test(mime)) return sb; // webm/opus (videolar) ya da mp4/AAC (canlı yayın)
    const mp4 = /^audio\/mp4/i.test(mime);
    const st = { sid: nextSid++, mime, init: null, initVer: 0, sentInit: -1, scale: 1e6, duration: null, clusters: [], pending: new Uint8Array(0), total: 0, vid: '', sentTo: null, ms: new WeakRef(this) };
    prune();
    streams.push(st);
    const origAppend = sb.appendBuffer;
    sb.appendBuffer = function (data) {
      diag.appends++;
      try {
        const u8 = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        if (mp4) {
          if (isMp4Head(u8) && tag(u8, 4) === 'ftyp') st.pending = new Uint8Array(0); // yeni başlangıç: yarım kalan parça atılır
          st.pending = concat(st.pending, u8);
          st.off = Number(this.timestampOffset) || 0; // oynatıcı medya zamanını kaydırabilir
        } else if (isInit(u8)) {
          // init: kümeye kadar olan kısım; ardından gelen kümeler pending'e
          let p = findCluster(u8, 0);
          if (p < 0) p = u8.length; // init tek başına geldi
          st.init = u8.slice(0, p);
          st.initVer++;
          Object.assign(st, parseInit(st.init));
          st.pending = u8.slice(p);
        } else {
          st.pending = concat(st.pending, u8);
        }
        const got = mp4 ? extractMp4(st) : extract(st);
        if (st.len && st.duration && Math.abs(st.duration - st.len) > 0.75) {
          // aynı kanal başka içerik için yeniden kullanıldı: eski içeriğin sesi atılır
          st.clusters = [];
          st.total = 0;
          st.vid = '';
          st.sentTo = null;
        }
        st.len = st.duration;
        if (!streams.includes(st)) streams.push(st); // listeden atılmıştı ama oynatıcı kanalı kullanmayı sürdürüyor
        if (mp4 && st.off) for (const c of got) c.off = st.off;
        for (const c of got) {
          st.clusters.push(c);
          st.total += c.bytes.length;
        }
        while (st.total > MAX_BYTES && st.clusters.length > 1) st.total -= st.clusters.shift().bytes.length;
        if (!st.vid) claim(pageId());
        if (active && st.sentTo !== want) flush();
        else emit(st, got);
      } catch (e) {
        console.log('[dublaj-mse] hata', String(e));
        diag.errors.push(String(e));
      }
      return origAppend.call(this, data);
    };
    return sb;
  };

  // Köprü dublajı başlatınca ve video değişince: o videonun tamponlanan sesi gönderilir, sonra yenisi akar. Hangi videonun olduğu daha belli
  // olmayan ses (yanıt gecikti, reklam sürüyor) bekletilir; belli olunca gider.
  let timer = 0;
  document.addEventListener('dublaj:audio-start', (e) => {
    active = true;
    want = e.detail?.videoId || pageId();
    for (const st of streams) st.sentTo = null;
    flush();
    clearInterval(timer);
    timer = setInterval(flush, 300);
  });
  document.addEventListener('dublaj:audio-stop', () => {
    active = false;
    clearInterval(timer);
    want = '';
  });
  document.addEventListener('yt-navigate-finish', (e) => {
    try {
      learn(e.detail?.response?.playerResponse);
      claim(pageId());
      prune();
    } catch {}
  });
})();
