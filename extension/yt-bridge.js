// YouTube köprü betiği (izole içerik betiği):
// - Ana dünyadaki betikten İngilizce altyazıyı ister, cümle birimlerine böler ve offscreen'e yollar.
// - Videonun saatini (konum, hız, duraklama, reklam) düzenli olarak bildirir.
// - Offscreen'in isteğiyle videoyu kısa süre bekletir ya da hafifçe yavaşlatır.
(() => {
  let port = null;
  let videoId = '';
  let clockTimer = 0;
  let userRate = 1; // kullanıcının seçtiği hız
  let factor = 1; // bizim uyguladığımız yavaşlatma çarpanı
  let ignoreRateUntil = 0;
  let holding = false;
  const retries = {};
  // Adresteki #dublaj-… deneme anahtarları kapalıdır; denemek için kendi kopyanda true yap (docs/ARCHITECTURE.md).
  const DENEME = false;
  const hash = () => (DENEME ? location.hash : '');
  const hashForce = () => (hash().match(/dublaj-(trigger|clock|ahead|live)/) || [])[1] || null;
  let resume = true; // hazırlık bitince video oynasın mı (duruyorken basıldıysa: ancak kullanıcı oynat derse)

  const now = () => performance.timeOrigin + performance.now();
  // Etkin oynatıcı: Shorts sayfasında #shorts-player (orada #movie_player'ın videosu boş); diğerlerinde
  // #movie_player. Video yalnızca etkin oynatıcının içinden seçilir (ilk <video> Shorts'ta boş olan).
  const playerEl = () => (location.pathname.startsWith('/shorts/') && document.getElementById('shorts-player')) || document.getElementById('movie_player');
  const vid = () => playerEl()?.querySelector('video.html5-main-video') || playerEl()?.querySelector('video') || document.querySelector('video');
  const ad = () => !!playerEl()?.matches('.ad-showing, .ad-interrupting');
  // Küçük (mini) oynatıcıda adres videoyu göstermez; oynatıcının başlık bağlantısına bakılır.
  const miniId = () => (document.querySelector('#movie_player.ytp-player-minimized .ytp-title-link')?.href?.match(/[?&]v=([\w-]{6,})/) || [])[1] || '';
  const idNow = () => new URL(location.href).searchParams.get('v') || (location.pathname.match(/^\/(?:shorts|live)\/([\w-]{6,})/) || [])[1] || miniId();
  const dbg = (...a) => console.log('[dublaj-köprü]', ...a);
  const send = (m) => {
    if (m.type !== 'clock') dbg('gönder', m.type, m.units ? m.units.length + ' birim' : m.reason || '');
    try {
      port?.postMessage(m);
    } catch (e) {
      dbg('gönderilemedi', String(e));
    }
  };

  // Adresteki başlangıç konumu (t=90, 90s, 1m30s): ön reklam sırasında içeriğin nereden başlayacağı.
  function urlStart() {
    const t = new URL(location.href).searchParams.get('t');
    if (!t) return 0;
    const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }

  function clock(reason) {
    const v = vid();
    if (!v) return;
    const isAd = ad();
    send({ type: 'clock', reason, t: v.currentTime, rate: v.playbackRate, factor, paused: v.paused, waiting: v.readyState < 3, ad: isAd, adDur: isAd ? v.duration : undefined, vdur: isAd || !Number.isFinite(v.duration) ? undefined : Math.round(v.duration), startHint: isAd ? urlStart() : undefined, videoId: idNow(), at: now(), holding, sv: sliderVol, mut: muted, atr: audioTrack, vol: +v.volume.toFixed(3), uvol: userVolume === null ? null : +userVolume.toFixed(3), duckT: duckTarget, volFixes });
  }

  // ---------------------------------------------------------------- altyazı → cümle birimleri
  // Konuşma olmayan bilgi seslendirilmez (eşi ve gerekçesi: engine/shorten.js, stripTagsEn). Köşeli parantez her
  // zaman etiket; ♪ arası şarkı sözü; *...* etiket; yuvarlak parantez tamamı büyük harfse ya da en çok 4 kelime olup
  // özne/yüklem içermiyorsa etiket ("(Laughter)", "(LAUGHS)", "(audience laughing)"). Satır başındaki konuşmacı adı
  // ("JOHN:") konuşmacı değişimi işaretine (">>") çevrilir. Uzunluk korunur: kelime zamanları karakter konumuyla
  // eşleniyor.
  const TAG_FUNC = /\b(i|you|we|he|she|they|it|it's|that's|there's|what's|i'm|you're|we're|they're|is|are|was|were|am|be|do|does|did|don't|didn't|can't|have|has|had|will|would|can|could|should|not|my|your|our|their|this|that)\b/i;
  const tagParen = (inner) => {
    const t = inner.trim();
    if (!t) return true;
    const letters = t.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 2 && letters === letters.toUpperCase()) return true;
    return t.split(/\s+/).length <= 4 && !TAG_FUNC.test(t) && !/\d/.test(t);
  };
  const blank = (m) => ' '.repeat(m.length);
  const blankTags = (s) =>
    s
      .replace(/\[[^\[\]]*\]/g, blank)
      .replace(/[♪♫][^♪♫]*(?:[♪♫]|$)/g, blank)
      .replace(/\*[^*]{1,60}\*/g, blank)
      .replace(/\(([^)]{0,60})\)/g, (m, inner) => (tagParen(inner) ? blank(m) : m))
      .replace(/(^|>>)(\s*[A-Z][A-Z.'\-]+(?:\s[A-Z][A-Z.'\-]+){0,2}:)(?=\s)/g, (m, a, b) => a + (a ? blank(b) : '>>' + blank(b).slice(2)));
  // Görünmez karakterler (sıfır genişlikli boşluk vb.; MrBeast altyazısında kelimelerin arasındaydı) atılır.
  const clean = (s) => blankTags(s.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')).replace(/\s+/g, ' ').trim();
  // Kayan altyazı (roll-up): her olay bir önceki satırı tekrar içerir ("A B" sonra "B C"). Yeni metnin başındaki,
  // önceki metnin sonuyla örtüşen kelimeler atılır; birebir aynı satır tamamen atlanır (cümleler iki kez
  // seslendiriliyordu).
  const dropOverlap = (prev, cur) => {
    if (!prev) return cur;
    const a = prev.split(' ');
    const b = cur.split(' ');
    for (let k = Math.min(a.length, b.length); k >= 2; k--) {
      if (a.slice(a.length - k).join(' ').toLowerCase() === b.slice(0, k).join(' ').toLowerCase()) return b.slice(k).join(' ');
    }
    return cur;
  };
  // TAMAMI BÜYÜK HARF altyazıyı cümle düzenine çevirir (çevirmen büyük harfli metinde kötüleşir).
  function sentenceCase(s) {
    const letters = s.replace(/[^A-Za-z]/g, '');
    if (letters.length < 2 || letters.replace(/[^A-Z]/g, '').length / letters.length < 0.7) return s;
    return s
      .toLowerCase()
      .replace(/(^\s*|[.?!]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase())
      .replace(/\bi\b/g, 'I')
      .replace(/\bi'(m|ve|ll|d)\b/g, "I'$1")
      .replace(/\bnasa\b/g, 'NASA');
  }


  // Noktalamasız otomatik altyazıyı çeviri birimlerine böler. Anlam için: tam cümle ya da belirgin
  // duraklama; asla tanımlık, edat, bağlaç ya da yardımcı fiilden sonra (yarım öbek) kesilmez.
  const DANGLING = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'from', 'by', 'about', 'into', 'and', 'or', 'but', 'so', 'that', 'which', 'who', 'whose', 'if', 'because', 'when', 'while', 'as', 'than', 'is', 'are', 'was', 'were', 'be', 'been', 'am', 'have', 'has', 'had', 'will', 'would', 'can', 'could', 'should', 'must', 'my', 'your', 'our', 'their', 'his', 'her', 'its', 'this', 'these', 'those', 'very', 'really', 'just', 'i', 'we', 'you', 'they', 'he', 'she', 'it', "i'm", "we're", "you're", "they're", "it's", "don't", "can't", 'not', 'no', 'more', 'most', 'some', 'any', 'all', 'every']);
  const bare = (w) => w.toLowerCase().replace(/[^a-z']/g, '');
  // Kısaltma noktası cümle sonu değildir: U.S., e.g., Dr., Mr., No., vs.
  const ABBR = /^(([a-z]\.){2,}|(mr|mrs|ms|dr|st|vs|no|jr|sr|prof|inc|etc|approx)\.)$/i;
  const estDur = (w) => Math.min(0.6, Math.max(0.15, w.replace(/[^a-z0-9]/gi, '').length * 0.065));
  function segmentWords(words, broadcast = false) {
    const out = [];
    let cur = [];
    const close = (n, endT) => {
      const part = cur.slice(0, n);
      cur = cur.slice(n);
      const text = part.map((x) => x.w).join(' ');
      if (/[a-z0-9]/i.test(text)) out.push({ start: part[0].t, end: endT, text, turn: !!part[0].brk });
    };
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w.brk && cur.length) close(cur.length, w.t);
      cur.push(w);
      const next = words[i + 1];
      const pause = next ? next.t - (w.t + estDur(w.w)) : 9;
      const end = w.t + estDur(w.w) + Math.min(0.3, Math.max(0, pause));
      const n = cur.length;
      const ok = !DANGLING.has(bare(w.w));
      const punct = /[.?!]["')\]]*$/.test(w.w) && !ABBR.test(w.w);
      const byPause = broadcast ? pause >= 3.0 && n >= 4 : pause >= 1.0 || (ok && ((n >= 5 && pause >= 0.45) || (n >= 12 && pause >= 0.25)));
      if (!next || (punct && (!broadcast || n >= 3 || /[?!]$/.test(w.w))) || byPause || (broadcast && next.brk)) {
        close(n, end);
        continue;
      }
      if (n >= (broadcast ? 30 : 26)) {
        // Çok uzadı: son 14 kelime içinde en uzun duraklamalı güvenli noktadan kes.
        let best = -1;
        let bestPause = -1;
        for (let k = n - 2; k >= Math.max(5, n - 14); k--) {
          const a = cur[k];
          const b = cur[k + 1];
          const p = b.t - (a.t + estDur(a.w));
          if (!DANGLING.has(bare(a.w)) && p > bestPause) {
            best = k;
            bestPause = p;
          }
        }
        if (best < 0) best = n - 2;
        close(best + 1, cur[best].t + estDur(cur[best].w));
      }
    }
    return out;
  }

  // Döndürür: { units: çeviri birimleri, spans: konuşma kalibrasyonu için ince yazı aralıkları [[başla, bitir], …] }
  function unitsFromJson3(events, kind) {
    const units = [];
    const spans = [];
    let style = kind === 'asr' ? 'asr' : 'manual';
    const anchors = { t: [], w: [] }; // zaman damgalı küçük harf kelimeler
    const anchor = (t, w) => {
      const n = w.toLowerCase().replace(/[^a-z0-9']/g, '');
      if (n) {
        anchors.t.push(+t.toFixed(2));
        anchors.w.push(n);
      }
    };
    if (kind === 'asr') {
      // Parçaları ham haliyle birleştir (bazı izlerde kelimeler iki harflik parçalara bölünür),
      // her karakterin zamanını tut, kelimeleri boşluklardan ayır.
      let str = '';
      const times = [];
      const add = (text, t) => {
        for (const ch of text) {
          str += ch;
          times.push(t);
        }
      };
      // Yayın (daktilo) tarzı altyazı: parçalar 1–2 harf, çoğu büyük harf. Zamanları yazma anıdır,
      // konuşma duraklaması değildir; bu yüzden cümleler noktalama ve konuşmacı değişiminden bölünür.
      let segN = 0;
      let segChars = 0;
      for (const ev of events) for (const sg of ev.segs || []) if ((sg.utf8 || '').trim()) (segN++, (segChars += sg.utf8.trim().length));
      style = segN && segChars / segN <= 3 ? 'broadcast' : 'asr';
      for (const ev of events) {
        if (!ev.segs) continue;
        const t0 = (ev.tStartMs || 0) / 1000;
        if (str && !/\s$/.test(str)) add(' ', t0);
        for (const sg of ev.segs) add((sg.utf8 || '').replace(/\n/g, ' '), t0 + (sg.tOffsetMs || 0) / 1000);
      }
      const words = [];
      let brk = false;
      str = blankTags(str);
      for (const m of str.matchAll(/\S+/g)) {
        if (/^>+$/.test(m[0])) {
          brk = true; // ">>" konuşmacı değişimi
          continue;
        }
        const w = clean(m[0].replace(/>>/g, ''));
        if (w) words.push({ t: times[m.index], w, brk });
        brk = false;
      }
      units.push(...segmentWords(words, style === 'broadcast'));
      for (const w of words) anchor(w.t, w.w);
      for (let i = 0; i < words.length; i++) {
        const a = words[i].t;
        const b = Math.min(a + estDur(words[i].w), words[i + 1]?.t ?? a + 0.6);
        if (spans.length && a - spans[spans.length - 1][1] < 0.15) spans[spans.length - 1][1] = b;
        else spans.push([a, b]);
      }
    } else {
      const lines = [];
      let prevLine = '';
      for (const ev of events) {
        if (!ev.segs) continue;
        const raw = ev.segs.map((s) => s.utf8 || '').join('').replace(/\n/g, ' ');
        if (/[♪♫]/.test(raw)) continue; // şarkı sözü satırı: seslendirilmez
        const full = clean(raw);
        if (!full) continue;
        const text = dropOverlap(prevLine, full);
        prevLine = full;
        if (!text) continue;
        const start = (ev.tStartMs || 0) / 1000;
        lines.push({ start, end: start + (ev.dDurationMs || 0) / 1000, text });
        const ws = text.replace(/>>/g, ' ').split(/\s+/).filter(Boolean);
        const d = Math.min((ev.dDurationMs || 0) / 1000, ws.length * 0.45) * 0.9;
        ws.forEach((w, k) => anchor(start + (d * k) / ws.length, w));
        spans.push([start, start + (ev.dDurationMs || 0) / 1000]);
      }
      let cur = null;
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        // ">>" konuşmacı değişimi demek: önceki birimi kapat.
        const speakerChange = /^\s*>>/.test(l.text);
        l.text = l.text.replace(/>>/g, ' ').trim();
        if (!l.text) continue;
        if (speakerChange && cur) {
          units.push(cur);
          cur = null;
        }
        if (!cur) cur = { start: l.start, end: l.end, text: l.text, turn: speakerChange };
        else {
          cur.end = Math.max(cur.end, l.end);
          cur.text += ' ' + l.text;
        }
        const next = lines[i + 1];
        const gap = next ? next.start - l.end : 9;
        const dur = cur.end - cur.start;
        const lastWord = l.text.split(/\s+/).pop() || '';
        // Birim bir cümledir (çeviri bütün cümleyle yapılır). Yalnızca 15 sn'yi aşan cümle yarım bırakmayan bir satır
        // sonunda kapanır (20 sn'de her durumda).
        const okEnd = !DANGLING.has(bare(lastWord));
        if ((/[.?!…]["')\]]*$/.test(l.text) && !ABBR.test(lastWord)) || gap >= 1.0 || (dur >= 15 && (okEnd || /[,;:]$/.test(l.text))) || dur >= 20) {
          units.push(cur);
          cur = null;
        }
      }
      if (cur) units.push(cur);
    }
    // Bitişleri bir sonraki birimin başlangıcıyla sınırla.
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      u.i = i;
      u.text = sentenceCase(u.text.replace(/\s+/g, ' ').trim());
      const nextStart = units[i + 1]?.start ?? Infinity;
      u.end = Math.max(u.start + 0.3, Math.min(u.end, nextStart));
      u.start = +u.start.toFixed(3);
      u.end = +u.end.toFixed(3);
    }
    spans.sort((a, b) => a[0] - b[0]);
    return { units, anchors, style, spans: spans.map(([a, b]) => [+a.toFixed(2), +b.toFixed(2)]) };
  }

  // Metnin dili (Chrome'un yerleşik algılayıcısı; izin ve indirme gerekmez). Emin değilse null.
  const textLang = (text) =>
    new Promise((res) => {
      if (text.length < 40 || !chrome.i18n?.detectLanguage) return res(null);
      chrome.i18n.detectLanguage(text, (r) => res(r?.isReliable && r.languages?.[0]?.percentage >= 70 ? r.languages[0].language.split('-')[0] : null));
    });

  // Canlı yayında bir kez geriye al (dublaj başlarken). Kullanıcı sonra canlıya dönerse zorlanmaz: Türkçe yetişemeyeceği söylenir,
  // isterse yeniden geri alınır (dönüş başına bir kez sorulur).
  let liveNear = 0;
  setInterval(async () => {
    if (!port || !liveBacked || liveBacked !== idNow() || ad()) return;
    const b = await goBack(0);
    if (!b.ok) return;
    globalThis.DM.behind = b.behind;
    if (b.behind >= 12) return void ((liveNear = 0), globalThis.DM?.onLiveBack?.());
    if (++liveNear === 2) globalThis.DM?.onLiveEdge?.(() => goBack(30));
  }, 3000);
  let liveBacked = null;
  const goBack = (back) =>
    new Promise((res) => {
      const done = (e) => {
        document.removeEventListener('dublaj:live', done);
        res(JSON.parse(e.detail));
      };
      document.addEventListener('dublaj:live', done);
      document.dispatchEvent(new CustomEvent('dublaj:live-back', { detail: { back } }));
      setTimeout(() => (document.removeEventListener('dublaj:live', done), res({ ok: false })), 1500);
    });
  const langBanner = (m) => m && globalThis.DM?.onLang?.(m); // çizim: yt-ui.js

  const titleOf = (r) => String(r.title || '').slice(0, 300); // servise giden "video adı" yalnız budur
  function requestCaptions() {
    const id = idNow();
    videoId = id;
    const onResult = async (e) => {
      let r;
      try {
        r = JSON.parse(e.detail);
      } catch {
        return;
      }
      if (r.videoId !== id) return;
      document.removeEventListener('dublaj:captions', onResult);
      if (idNow() !== id) return; // yanıt gelene kadar başka videoya geçildi: eski videonun bilgisiyle yeni videoya karar verilmez
      globalThis.DM?.setVideo?.({ channel: r.channel, live: r.live, music: !!r.sig?.music });
      if (r.live && liveBacked !== id && port) {
        liveBacked = id;
        const b = await goBack(30);
        dbg('canlı yayın, geri sarma', r.live.dvr, JSON.stringify(b));
        send({ type: 'live', dvr: !!r.live.dvr, ok: !!b.ok, behind: Number(b.behind) || 0, room: Number(b.room) || 0 });
        if (!port || idNow() !== id) return;
      }
      dbg('altyazı yanıtı', r.ok, r.reason || r.kind, (r.events || []).length);
      if (!r.ok) {
        send({ type: 'no-captions', videoId: id, reason: r.reason, languages: r.languages, sig: r.sig, title: titleOf(r), force: hashForce(), flags: hash() });
        // Altyazı var ama okunamadı (çoğunlukla reklam sırasında): bir süre sonra tekrar dene.
        if (r.reason === 'fetch-failed' && (retries[id] = (retries[id] || 0) + 1) <= 8) setTimeout(() => port && idNow() === id && requestCaptions(), ad() ? 2000 : 5000);
        return;
      }
      const { units, spans, anchors, style } = unitsFromJson3(r.events, r.kind);
      // Elle yazılmış "İngilizce" altyazının metni gerçekten İngilizce mi? (Bir reklamda "en-GB" etiketli altyazı Lehçeydi.)
      if (r.kind !== 'asr') {
        const t = await textLang(units.map((u) => u.text).join(' ').slice(0, 3000));
        if (!port || idNow() !== id) return;
        r.sig = { ...(r.sig || {}), captions: t && t !== 'en' ? t : 'en' };
        if (r.sig.captions !== 'en') {
          send({ type: 'no-captions', videoId: id, reason: 'altyazı İngilizce değil: ' + t, sig: r.sig, title: titleOf(r), force: hashForce(), flags: hash() });
          return;
        }
      }
      send({ type: 'units', videoId: id, kind: r.kind, style, lang: r.lang, sig: r.sig, title: titleOf(r), units: units.slice(0, 20000), spans, anchors, force: hashForce(), flags: hash() });
    };
    document.addEventListener('dublaj:captions', onResult);
    dbg('altyazı istendi', id);
    document.dispatchEvent(new CustomEvent('dublaj:captions-request', { detail: { videoId: id } }));
  }

  // ---------------------------------------------------------------- video denetimi
  function setFactor(f) {
    const v = vid();
    if (!v) return;
    factor = f;
    ignoreRateUntil = now() + 600;
    v.playbackRate = +(userRate * f).toFixed(3);
  }

  // Kısma: Türkçe konuşurken videonun ses düzeyi düşer (orijinal ses görüntüyle senkron kalır).
  let duckTimers = [];
  let userVolume = null;
  let ourVolumeUntil = 0;
  // Kısma durumu: hedef düzey (1 = kısık değil) ve en son bizim yazdığımız ses değeri. Ses düzeyini bizden başka
  // biri değiştirirse (YouTube oynatıcısı reklam/kalite/ayar değişiminde kendi düzeyini yeniden yazabiliyor)
  // kullanıcı değilse kısma yeniden uygulanır; kullanıcıysa (ses çubuğu, tekerlek, ok/m tuşu) yeni düzeyi kabul edilir.
  let duckTarget = 1;
  let lastSetVol = null;
  let userVolAt = 0;
  let volFixes = 0;
  document.addEventListener('pointerdown', (e) => {
    if (e.target.closest?.('.ytp-volume-area, .ytp-volume-panel, .ytp-mute-button')) userVolAt = now();
  }, true);
  document.addEventListener('wheel', (e) => {
    if (e.target.closest?.('#movie_player, #shorts-player')) userVolAt = now();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (/^(ArrowUp|ArrowDown|m|M)$/.test(e.key) && !/input|textarea/i.test(e.target?.tagName || '') && !e.target?.isContentEditable) userVolAt = now();
  }, true);
  function setVol(v, x) {
    lastSetVol = x;
    v.volume = x;
  }
  // Oynatıcı kaydırıcısı ve sessiz durumu (ana dünyadan). Kısma sırasında oynatıcı kaydırıcıyı bizim yazdığımız düzeye
  // çekebilir: o sırada gelen değer, kullanıcı etkileşimi yoksa yok sayılır (Türkçe ses kendi kısmamızla kısılmasın).
  let sliderVol = null;
  let muted = false;
  let audioTrack = '';
  document.addEventListener('dublaj:vol', (e) => {
    try {
      const { v, m, a } = JSON.parse(e.detail);
      muted = !!m;
      if (a) audioTrack = a;
      const userAct = now() - userVolAt < 2500;
      if (userAct || (duckTarget === 1 && Date.now() > ourVolumeUntil + 500) || sliderVol === null) sliderVol = Math.max(0, Math.min(1, v / 100));
    } catch {}
  });
  // Reklamın ses düzeyi videonunki değildir (YouTube reklamı 0,38'e kısabiliyor). Reklamda sese dokunulmaz ve düzey öğrenilmez;
  // bitince videonun kendi düzeyi yeniden okunur. (Eskiden reklamda başlayınca video da o kısık düzeyde kalıyordu.)
  let adWas = false;
  let adEndAt = 0;
  function adVolume() {
    const a = ad();
    if (a !== adWas) {
      adWas = a;
      clearTimeout(rampTimer);
      userVolume = lastSetVol = null;
      if (!a) {
        adEndAt = Date.now();
        setTimeout(() => port && !ad() && rampVolume(duckTarget), 400);
      }
    }
    return a;
  }
  function onVolumeChange() {
    const v = vid();
    if (adVolume() || !v || userVolume === null) return;
    if (lastSetVol !== null && Math.abs(v.volume - lastSetVol) < 0.003) return; // bizim değişikliğimiz
    if (now() - userVolAt < 2500) {
      // kullanıcı değiştirdi: kısık durumdaysa bu, kısılmış düzeyin ölçeğinde bir istek sayılır
      userVolume = Math.max(0, Math.min(1, duckTarget > 0 ? v.volume / duckTarget : v.volume));
      lastSetVol = v.volume;
      return;
    }
    if (Date.now() - adEndAt < 1800) userVolume = v.volume; // reklam yeni bitti: oynatıcı videonun kendi düzeyini şimdi yazıyor
    // oynatıcı (ya da başka bir şey) değiştirdi: bizim durumumuzu yeniden uygula
    volFixes++;
    setVol(v, Math.max(0, Math.min(1, userVolume * duckTarget)));
  }
  let rampTimer0 = null;
  function rampVolume(target, ms = 150) {
    const v = vid();
    if (!v) return;
    if (adVolume()) return void (duckTarget = target);
    if (userVolume === null) userVolume = v.volume;
    duckTarget = target;
    const from = v.volume;
    const to = Math.max(0, Math.min(1, userVolume * target));
    const t0 = performance.now();
    ourVolumeUntil = Date.now() + ms + 100;
    // Zamanlayıcıyla adımla (requestAnimationFrame değil): pencere başka bir pencerenin arkasında kalınca ya da
    // görünmezken Chrome animasyon karelerini durduruyor; kısma hiç ilerlemiyor, orijinal ses yüksek kalıyordu.
    clearTimeout(rampTimer);
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      setVol(v, from + (to - from) * k);
      if (k < 1) rampTimer = setTimeout(step, 16);
    };
    step();
  }
  let rampTimer = null;
  let duckBase = 1; // cümle aralarında orijinal sesin düzeyi ("Kapalı"da 0)
  function duck(m) {
    const wall = performance.timeOrigin + performance.now();
    if (m.upAt === 0) {
      duckTimers.forEach(clearTimeout);
      duckTimers = [];
      rampVolume(duckBase, 100);
      return;
    }
    // yeni bir geri açma zamanı: öncekini iptal et
    duckTimers.forEach(clearTimeout);
    duckTimers = [];
    if (m.downAt !== null) duckTimers.push(setTimeout(() => rampVolume(m.level, 150), Math.max(0, m.downAt - wall)));
    duckTimers.push(setTimeout(() => rampVolume(duckBase, 400), Math.max(0, m.upAt - wall)));
  }

  // Başlangıç bekletmesi katmanı: video neden durdu, ne kadar kaldı; beklemeden oynatma düğmesi.
  let ourPlayUntil = 0;
  // Kullanıcının açık "oynat" niyeti: oynat düğmesi, videoya tıklama ya da boşluk/k tuşu. (Sayfadaki genel kullanıcı
  // etkileşimi yetmez: ilerleme çubuğuna tıklayıp sarınca YouTube'un kendi oynatması kullanıcınınki sanılıyordu.)
  let playIntentAt = 0;
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.ytp-play-button, .ytp-large-play-button, video.html5-main-video')) playIntentAt = now();
  }, true);
  document.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'k' || e.key === 'K') && !/input|textarea/i.test(e.target?.tagName || '') && !e.target?.isContentEditable) playIntentAt = now();
  }, true);
  const showOverlay = (pct) => globalThis.DM?.onHold?.(Math.max(0, Math.min(1, pct ?? 0))); // çizim: yt-ui.js
  // Çeviri kalitesi uyarısı: Chrome'un Türkçe dil paketi yoksa (yedek çevirmen) oynatıcıda küçük bir şerit; tıklayınca
  // paket indirilir (kullanıcı tıklaması gerekiyor), bitince çevirmen yenilenir.
  let mtNoted = false;
  function mtBanner(engine) {
    const DM = globalThis.DM;
    if (/chrome|bulut|model/.test(engine || '')) return mtNoted && DM?.closeNote?.();
    if (mtNoted || !('Translator' in globalThis)) return; // Brave'de inecek paket yok: motor durunca yt-ui.js servis bağlamayı önerir
    mtNoted = true;
    DM?.note?.('Çeviri şu an zayıf: tarayıcının Türkçe paketi inmemiş.', [['İndir', async () => {
      try {
        if (!('Translator' in self)) throw new Error('yok');
        const p = Translator.create({ sourceLanguage: 'en', targetLanguage: 'tr' });
        DM.note('Türkçe paketi iniyor. Dublaj bu arada sürer.', []);
        await p;
        send({ type: 'mt-reload' });
        DM.closeNote();
      } catch {
        chrome.runtime.sendMessage({ target: 'sw', type: 'open', page: 'ayarlar', section: 'paketler' }).catch(() => {});
      }
    }]]);
  }
  const hideOverlay = () => globalThis.DM?.onHold?.(null);

  function hold(on) {
    const v = vid();
    if (!v) return;
    if (on && !holding) {
      // Video zaten duruyorsa da hazırlık görünür. (Eskiden durmuşken basınca kapsül çıkmıyor, video hazırlık bitmeden oynuyordu.)
      holding = true;
      resume = !v.paused;
      if (resume) v.pause();
      showOverlay(0);
    } else if (!on && holding) {
      holding = false;
      hideOverlay();
      ourPlayUntil = now() + 1000;
      if (resume) v.play().catch(() => {});
    }
    clock('hold');
  }

  function onVideoEvent(e) {
    if (e.type === 'volumechange') onVolumeChange();
    if (e.type === 'ratechange' && now() > ignoreRateUntil) userRate = vid().playbackRate / factor;
    if (e.type === 'play' && holding && now() > ourPlayUntil) {
      // Bekletme sırasında oynatma: kullanıcı kendisi bastıysa (sayfada yeni bir kullanıcı etkileşimi var) isteğine
      // uyulur, dublaj kaldığı yerden yetişir; YouTube kendiliğinden oynattıysa video yeniden bekletilir.
      if (!resume) {
        // Duruyorken "Türkçe"ye basmıştı, şimdi oynattı (düğme, tuş, kulaklık): video Türkçesi hazır olunca başlar. İkinci kez oynatırsa beklenmez.
        resume = true;
        playIntentAt = 0;
        vid()?.pause();
      } else if (now() - playIntentAt < 1500) {
        holding = false;
        hideOverlay();
        send({ type: 'hold-cancel', why: 'kullanıcı oynattı' });
      } else vid()?.pause();
    }
    clock(e.type);
  }

  let boundVideo = null;
  function bind() {
    const v = vid();
    if (!v || v === boundVideo) return;
    for (const t of ['play', 'pause', 'seeking', 'seeked', 'ratechange', 'waiting', 'playing', 'ended', 'volumechange']) v.addEventListener(t, onVideoEvent);
    boundVideo = v;
    userRate = v.playbackRate;
  }

  function start() {
    dbg('başla isteği geldi, port var mı:', !!port);
    if (port) return;
    port = chrome.runtime.connect({ name: 'dublaj-page' });
    port.onMessage.addListener((m) => {
      if (m.type === 'rate') setFactor(m.factor);
      else if (m.type === 'hold') hold(m.on);
      else if (m.type === 'hold-progress' && holding) showOverlay(m.pct);
      else if (m.type === 'mt-status') mtBanner(m.engine);
      else if (m.type === 'lang') langBanner(m);
      else if (m.type === 'state') globalThis.DM?.onState?.(m.state);
      else if (m.type === 'sub') setTimeout(() => globalThis.DM?.onSub?.(m), Math.max(0, m.at - (performance.timeOrigin + performance.now())));
      else if (m.type === 'seek') {
        const v = vid();
        if (v && Number.isFinite(m.t)) v.currentTime = Math.max(0, m.t);
      }
      else if (m.type === 'duck') duck(m);
      else if (m.type === 'duck-base') {
        const idle = duckTarget === duckBase; // şu an cümle arası
        duckBase = m.base;
        if (idle || duckBase === 0) rampVolume(duckBase, 200);
      }
      else if (m.type === 'native-audio') {
        if (!adVolume()) lastSetVol = userVolume = vid()?.volume ?? null;
        duckTarget = 1;
      }
      else if (m.type === 'clock?') clock('poll');
      else if (m.type === 'captions?') requestCaptions();
    });
    port.onDisconnect.addListener(lost);
    bind();
    send({ type: 'flags', flags: hash() });
    requestCaptions();
    // Oynatıcının önden indirdiği ses (webm kümeleri) offscreen'e akar.
    if (!hash().includes('noaudio')) {
      document.addEventListener('dublaj:audio', onAudio);
      audioFor(idNow());
    }
    document.dispatchEvent(new CustomEvent('dublaj:vol-start'));
    clockTimer = setInterval(() => {
      bind();
      const id = idNow();
      if (id && id !== videoId) {
        setFactor(1);
        globalThis.DM?.onVideo?.({ channel: null });
        holding = false; // önceki videonun hazırlığı yeni videoya taşınmaz
        send({ type: 'video-changed', videoId: id });
        requestCaptions();
        if (!hash().includes('noaudio')) audioFor(id);
      }
      // güvence: ses düzeyi bizim durumumuzdan sapmışsa (olay kaçtıysa) düzelt
      adVolume();
      const v = vid();
      if (v && userVolume !== null && lastSetVol !== null && Math.abs(v.volume - lastSetVol) > 0.01) onVolumeChange();
      clock('tick');
    }, 250);
  }

  // Oynatıcı arayüzünün (yt-ui.js) köprüye ihtiyacı olan işler
  const DM = (globalThis.DM = globalThis.DM || {});
  DM.active = () => !!port;
  DM.videoId = () => idNow();
  DM.forceLang = (lang) => send({ type: 'lang-force', videoId: idNow(), lang });
  DM.skipHold = () => {
    resume = true;
    send({ type: 'hold-cancel', why: 'düğme' });
    hold(false);
  };
  DM.videoInfo = () =>
    new Promise((res) => {
      const id = idNow();
      const done = (e) => {
        try {
          const v = JSON.parse(e.detail);
          if (v.videoId !== id) return;
          document.removeEventListener('dublaj:info', done);
          res(v);
        } catch {}
      };
      document.addEventListener('dublaj:info', done);
      document.dispatchEvent(new CustomEvent('dublaj:info-request', { detail: { videoId: id } }));
      setTimeout(() => (document.removeEventListener('dublaj:info', done), res(null)), 190000); // ön reklam boyunca bekleyebilir
    });

  // Sayfadaki ses yakalayıcı (yt-mse.js) yalnız bu videonun sesini gönderir.
  const audioFor = (id) => document.dispatchEvent(new CustomEvent('dublaj:audio-start', { detail: { videoId: id } }));
  function onAudio(e) {
    // Olay sayfanın dünyasından gelir: yalnız beklenen alanlar geçer, "type" oradan alınmaz (başka bir mesaj kılığına giremesin).
    try {
      const d = JSON.parse(e.detail);
      if (d.vid !== idNow() || !Array.isArray(d.clusters)) return;
      port?.postMessage({ type: 'audio', sid: Number(d.sid), vid: d.vid, duration: Number(d.duration) || null, init: d.init || null, initVer: d.initVer, clusters: d.clusters.slice(0, 50).map((c) => ({ t: Number(c.t), b: String(c.b) })) });
    } catch {}
  }

  function stop() {
    liveBacked = null;
    duckTimers.forEach(clearTimeout);
    clearTimeout(rampTimer); // süren kısma dursun: yoksa video, kapatıldıktan sonra kısık kalıyordu (%4,5'te)
    if (userVolume !== null && vid()) setVol(vid(), userVolume);
    duckTarget = 1;
    userVolume = null;
    clearInterval(clockTimer);
    document.removeEventListener('dublaj:audio', onAudio);
    document.dispatchEvent(new CustomEvent('dublaj:audio-stop'));
    document.dispatchEvent(new CustomEvent('dublaj:vol-stop'));
    if (holding) hold(false);
    hideOverlay();
    globalThis.DM?.onStop?.();
    if (factor !== 1) setFactor(1);
    try {
      port?.disconnect();
    } catch {}
    port = null;
  }

  // Bağlantıyı karşı taraf kopardı. İstenen duruşlarda (düğme, başka sekmede başlatma, sayfadan ayrılma) bağlantıyı biz bırakırız ve bu olay
  // gelmez: gelmişse ya motorun belgesi çöktü/kapandı ya da eklenti yenilendi. İkisi ancak biraz sonra, eklentinin kimliğine bakınca ayrılır.
  function lost(p) {
    void chrome.runtime?.lastError;
    if (p !== port) return;
    stop();
    setTimeout(() => !port && globalThis.DM?.onLost?.(!chrome.runtime?.id), 500);
  }
  // Sayfadan ayrılma, yenileme (geri dönülürse sayfa bellekten açılabilir: Türkçe kapalı, videonun sesi kendi düzeyinde olsun)
  window.addEventListener('pagehide', () => port && stop());

  // Video sayfası: eklentiye haber ver, modelleri önceden yüklesin.
  if (/\/watch|\/shorts\/|\/live\//.test(location.pathname) || location.search.includes('v=')) chrome.runtime.sendMessage({ target: 'sw', type: 'yt-page' }).catch(() => {});

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.target !== 'page') return;
    if (msg.type === 'dub-start') start();
    if (msg.type === 'dub-stop') stop();
  });
})();
