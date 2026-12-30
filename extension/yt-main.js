// YouTube sayfasının ana dünyasında (MAIN world) çalışır: oynatıcının altyazı listesini okur ve
// İngilizce altyazıyı json3 olarak getirir. Doğrudan istek boş dönerse, altyazıyı oynatıcıya
// açtırıp oynatıcının kendi isteğinin yanıtını pasif olarak yakalar, sonra eski CC durumuna döner.
// Bu dosya eklenti yetkisi taşımaz; sonucu sayfa olayıyla (CustomEvent) köprü betiğine iletir.
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const DENEME = false; // #dublaj-… deneme anahtarları (docs/ARCHITECTURE.md)

  // Kalıcı ve pasif dinleyici: sayfa yüklenirken (YouTube kendi fetch/XHR referanslarını saklamadan
  // önce) kurulur; oynatıcının indirdiği her altyazı yanıtını video+dil anahtarıyla saklar.
  const captionCache = new Map();
  const keyOf = (url) => {
    try {
      const u = new URL(url, location.origin);
      if (u.pathname !== '/api/timedtext') return null;
      // Otomatik çeviri altyazısı (ör. lang=en&tlang=pl) İngilizce değildir.
      if (u.searchParams.get('tlang')) return null;
      return `${u.searchParams.get('v')}|${(u.searchParams.get('lang') || '').toLowerCase().slice(0, 2)}|${u.searchParams.get('kind') === 'asr' ? 'asr' : 'manual'}`;
    } catch {
      return null;
    }
  };
  const record = (key, text) => {
    try {
      const j = typeof text === 'string' ? JSON.parse(text) : text;
      if (Array.isArray(j?.events) && j.events.length) captionCache.set(key, j);
    } catch {}
  };
  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === 'string' ? input : input?.url;
    const req = nativeFetch.call(this, input, init);
    const key = url && keyOf(url);
    if (key) req.then((r) => r.clone().text()).then((t) => record(key, t)).catch(() => {});
    return req;
  };
  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const key = url && keyOf(String(url));
    if (key) this.addEventListener('load', () => record(key, this.responseType === 'json' ? this.response : this.responseText), { once: true });
    return nativeOpen.call(this, method, url, ...rest);
  };
  const cached = (videoId, track) => {
    const lang = (track.languageCode || '').toLowerCase().slice(0, 2);
    const kind = track.kind === 'asr' ? 'asr' : 'manual';
    return captionCache.get(`${videoId}|${lang}|${kind}`) || captionCache.get(`${videoId}|${lang}|${kind === 'asr' ? 'manual' : 'asr'}`) || null;
  };
  // Etkin oynatıcı: Shorts sayfasında #shorts-player — orada #movie_player'ın videosu boş, oynatıcı yanıtı
  // (altyazı listesi) yok; Shorts'ta dublajın hiç çalışmamasının nedeni buydu. Diğer sayfalarda #movie_player.
  const playerEl = () => (location.pathname.startsWith('/shorts/') && document.getElementById('shorts-player')) || document.getElementById('movie_player');
  const player = playerEl;
  const videoIdNow = () => new URL(location.href).searchParams.get('v') || (location.pathname.match(/^\/(?:shorts|live)\/([\w-]{6,})/) || [])[1] || '';

  function playerResponse(videoId) {
    const p = player();
    const a = p && typeof p.getPlayerResponse === 'function' ? p.getPlayerResponse() : null;
    if (a?.videoDetails?.videoId === videoId) return a;
    const b = window.ytInitialPlayerResponse;
    if (b?.videoDetails?.videoId === videoId) return b;
    return null; // eldeki yanıt başka videonun: onunla karar verilmez (müzik videosundan habere geçince haber "müzik" sayılıyordu)
  }
  // Sayfa içi geçişte yeni videonun yanıtı geç gelir; ön reklam sürerken hiç gelmeyebilir: reklam boyunca beklenir.
  async function waitResponse(videoId) {
    for (let i = 0; i < 40 || (i < 1200 && playerEl()?.classList.contains('ad-showing')); i++) {
      const r = playerResponse(videoId);
      if (r) return r;
      if (videoIdNow() && videoIdNow() !== videoId) return null; // başka videoya geçildi
      await sleep(150);
    }
    return null;
  }

  // Sıra: elle yazılmış İngilizce altyazı → YouTube'un otomatik altyazısı → TV yayını altyazısı (CC1/DTVCC).
  // TV yayını altyazıları çoğunlukla canlı yazılır: konuşmadan 1–3 sn geride gelir ve tamamı büyük harftir;
  // otomatik altyazının kelime zamanları ise konuşmaya oturur.
  function pickTrack(tracks) {
    const en = tracks.filter((t) => /^en\b/i.test(t.languageCode || ''));
    const name = (t) => t.name?.simpleText || t.name?.runs?.map((r) => r.text).join('') || '';
    const broadcast = (t) => /\b(DTV)?CC\d\b/i.test(name(t));
    if (DENEME && location.hash.includes('dublaj-live')) return null; // test: altyazısız (canlı) modu zorla
    if (DENEME && location.hash.includes('dublaj-asr')) return en.find((t) => t.kind === 'asr') || null; // test: otomatik altyazıyı zorla
    return en.find((t) => t.kind !== 'asr' && !broadcast(t)) || en.find((t) => t.kind === 'asr') || en.find((t) => t.kind !== 'asr') || null;
  }

  async function direct(track) {
    try {
      const u = new URL(track.baseUrl, location.origin);
      u.searchParams.set('fmt', 'json3');
      const r = await fetch(u.href, { credentials: 'include' });
      const text = await r.text();
      if (!text) return null;
      const j = JSON.parse(text);
      return Array.isArray(j.events) && j.events.length ? j : null;
    } catch {
      return null;
    }
  }

  // Oynatıcıya altyazıyı geçici olarak açtır; oynatıcının kendi isteğinin yanıtı kalıcı dinleyiciye
  // düşer. Sonra kullanıcının önceki CC durumuna dönülür.
  async function viaPlayer(track, videoId) {
    if (cached(videoId, track)) return cached(videoId, track);
    const p = player();
    // Reklam sırasında oynatıcı altyazı modülünü açmıyor: reklamın bitmesini bekle (en fazla 30 sn).
    for (let i = 0; i < 150 && playerEl()?.classList.contains('ad-showing'); i++) await sleep(200);
    let before = null;
    try {
      before = p?.getOption?.('captions', 'track') || null;
      p?.loadModule?.('captions');
      p?.setOption?.('captions', 'track', { languageCode: track.languageCode, kind: track.kind, vssId: track.vssId });
      for (let i = 0; i < 80 && !cached(videoId, track); i++) await sleep(100);
    } finally {
      try {
        if (before && before.languageCode) p?.setOption?.('captions', 'track', before);
        else p?.unloadModule?.('captions');
      } catch {}
    }
    return cached(videoId, track);
  }

  // Videonun dili için YouTube'un kendi bilgisi: özgün ses izi (yalnız çok izli videoda) ve otomatik altyazıların dilleri.
  // "orig" kimliği ".4" ile biter ya da adında "original" geçer; ".3" / ".10" YouTube'un dublajıdır.
  // Kategori yalnız "Music" ise müzik videosu sayılır (röportaj da bu kategoride olabilir: kullanıcı "Yine de başlat" der).
  const isMusic = (resp) => resp?.microformat?.playerMicroformatRenderer?.category === 'Music';
  // Videonun kendi Türkçe sesi: 'insan' (yayıncının dublajı) | 'otomatik' (YouTube'un yapay dublajı) | null
  function trTrackKind(resp) {
    const a = (resp?.streamingData?.adaptiveFormats || []).map((f) => f.audioTrack).find((x) => /^tr\b/i.test(x?.id || '') && !/\.4$/.test(x.id));
    if (a) return a.isAutoDubbed ? 'otomatik' : 'insan';
    try {
      return turkishTrack(playerEl()) ? 'insan' : null;
    } catch {
      return null;
    }
  }
  // Şu an çalan ses izi Türkçe mi? (YouTube, izleyicinin diline göre Türkçe izi kendiliğinden seçebiliyor.)
  const trackIsTurkish = () => {
    try {
      return /^tr\b/i.test(trackInfo(playerEl()?.getAudioTrack?.())?.id || '');
    } catch {
      return false;
    }
  };
  function langSignals(resp, tracks) {
    const asr = [...new Set(tracks.filter((t) => t.kind === 'asr').map((t) => t.languageCode))];
    const au = (resp?.streamingData?.adaptiveFormats || []).map((f) => f.audioTrack).filter(Boolean);
    let orig = au.find((a) => /\.4$/.test(a.id || '') || /original/i.test(a.displayName || ''))?.id || null;
    if (!orig) {
      try {
        for (const t of playerEl()?.getAvailableAudioTracks?.() || []) {
          const i = trackInfo(t);
          if (i && (/\.4$/.test(i.id || '') || /original|orijinal|oryginal/i.test(i.name || ''))) orig = i.id;
        }
      } catch {}
    }
    return { orig: orig ? String(orig).split('.')[0] : null, asr, music: isMusic(resp), trTrack: trTrackKind(resp), trNow: trackIsTurkish() };
  }

  const channelOf = (resp) => (resp?.videoDetails?.channelId ? { id: resp.videoDetails.channelId, name: resp.videoDetails.author || '' } : null);

  async function load(videoId) {
    const resp = await waitResponse(videoId);
    const tracks = resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const track = pickTrack(tracks);
    const sig = langSignals(resp, tracks);
    const channel = channelOf(resp);
    const title = resp?.videoDetails?.title || '';
    const live = resp?.videoDetails?.isLive ? { dvr: !!resp.videoDetails.isLiveDvrEnabled } : null;
    if (!track) return { videoId, sig, channel, live, title, ok: false, reason: tracks.length ? 'no-english-track' : 'no-captions', languages: tracks.map((t) => t.languageCode) };
    const json = cached(videoId, track) || (await direct(track)) || (await viaPlayer(track, videoId));
    if (!json) return { videoId, sig, channel, live, title, ok: false, reason: 'fetch-failed', kind: track.kind };
    return { videoId, sig, channel, live, title, ok: true, lang: track.languageCode, kind: track.kind === 'asr' ? 'asr' : 'manual', events: json.events };
  }

  // Oynatıcının ses ayarı (kaydırıcı 0–100 ve sessiz): Türkçe ses de kullanıcının ses ayarını izlesin. Oynatıcı
  // API'si yalnızca ana dünyada var; değişince köprüye sayfa olayıyla bildirilir.
  let volTimer = 0;
  let lastVol = '';
  // Orijinal ses izi: YouTube'un otomatik dublajı videoya 5–50 ses izi ekleyebiliyor; tarayıcı/hesap dili İngilizce
  // değilse dublajlı iz varsayılan çalabilir (tanıyıcımız İngilizce yerine başka dil dinler, kullanıcıya YouTube'un
  // kendi dublajı çalar). İz bilgisinin alan adı YouTube'un küçültülmüş kodunda değişken ("Vb" gibi): alan adına
  // değil, isDefault taşıyan nesneye bakılır. DİKKAT: isDefault "orijinal" demek değil, YouTube'un bu
  // izleyici için seçtiği iz; Türkçe profilde MrBeast videosunda Türkçe dublaj izi isDefault=true geldi. Orijinal iz
  // şu işaretlerle tanınır: ham kimliğin base64 parçasında "original" ("dubbed" değil), adında "original/orijinal",
  // ya da kimliğin ".4" ile bitmesi (dublaj ".3").
  const trackInfo = (t) => {
    if (!t) return null;
    for (const k of Object.keys(t)) {
      const v = t[k];
      if (v && typeof v === 'object' && 'isDefault' in v && 'id' in v) return v;
    }
    return null;
  };
  let lastTrack = '';
  let userTrack = null; // dublaj başlamadan önce çalan iz { videoId, track }: durunca geri verilir
  function isOrig(t) {
    if (!t) return false;
    const raw = String(t.id || '');
    const b64 = raw.includes(';') ? raw.split(';')[1] : '';
    let dec = '';
    try {
      dec = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4));
    } catch {}
    const info = trackInfo(t);
    if (/original/.test(dec)) return true;
    if (/dubbed/.test(dec)) return false;
    return /original|orijinal|oryginal|originale|origine/i.test(info?.name || '') || /\.4$/.test(info?.id || '');
  }
  // Videonun kendi Türkçe ses izi (yayıncının dublajı ya da YouTube'un otomatik dublajı), özgün ses Türkçe değilse
  const turkishTrack = (p) => (p?.getAvailableAudioTracks?.() || []).find((t) => /^tr\b/i.test(trackInfo(t)?.id || '') && !isOrig(t)) || null;
  function ensureOriginalAudio(p) {
    try {
      const tracks = p.getAvailableAudioTracks?.() || [];
      if (tracks.length < 2) return tracks.length ? 'tek' : '';
      const cur = p.getAudioTrack?.();
      const ci = trackInfo(cur);
      if (isOrig(cur)) return `orijinal:${ci?.id}/${tracks.length}`;
      const orig = tracks.find(isOrig);
      if (!orig) return `bulunamadı:${ci?.id}/${tracks.length}`;
      const vid = p.getVideoData?.()?.video_id || null;
      if (userTrack?.videoId !== vid) userTrack = { videoId: vid, track: cur };
      p.setAudioTrack(orig);
      return `değişti:${ci?.id}→${trackInfo(orig)?.id}/${tracks.length}`;
    } catch (e) {
      return 'hata:' + e.message;
    }
  }
  document.addEventListener('dublaj:vol-start', () => {
    clearInterval(volTimer);
    lastVol = '';
    lastTrack = '';
    let tick = 0;
    volTimer = setInterval(() => {
      const p = playerEl();
      if (!p || typeof p.getVolume !== 'function') return;
      if (tick++ % 8 === 0) lastTrack = ensureOriginalAudio(p) || lastTrack; // 2 sn'de bir (YouTube sonradan değiştirebilir)
      const s = JSON.stringify({ v: p.getVolume(), m: !!p.isMuted(), a: lastTrack });
      if (s !== lastVol) {
        lastVol = s;
        document.dispatchEvent(new CustomEvent('dublaj:vol', { detail: s }));
      }
    }, 250);
  });
  document.addEventListener('dublaj:vol-stop', () => {
    clearInterval(volTimer);
    // İzleyicinin seçtiği ses izi geri verilir (aynı videodaysa)
    try {
      const p = playerEl();
      if (userTrack && p?.getVideoData?.()?.video_id === userTrack.videoId) p.setAudioTrack(userTrack.track);
    } catch {}
    userTrack = null;
  });
  // "Videonun kendi Türkçe sesini aç"
  document.addEventListener('dublaj:tr-track', () => {
    try {
      const p = playerEl();
      const t = turkishTrack(p);
      if (t) p.setAudioTrack(t);
    } catch {}
  });

  // Canlı yayın: izleyiciyi canlı uçtan biraz geriye al (yayıncıların "gecikmeli yayın"ı gibi). Böylece ses, oynatılmadan önce elde olur
  // ve dublaj normal videodaki gibi senkron çalışır. Geri sarma kapalıysa oynatıcının kendi tamponuyla yetinilir.
  document.addEventListener('dublaj:live-back', (e) => {
    const back = e.detail?.back ?? 30; // 0: yalnız ne kadar geride olduğunu söyle
    let r = { ok: false };
    try {
      const p = playerEl();
      const s = p.getProgressState?.() || {};
      const end = s.seekableEnd ?? 0;
      const to = Math.max(s.seekableStart ?? 0, end - back);
      if (!back) r = { ok: !!end, behind: Math.round(end - s.current) };
      else if (end && s.current > to + 4) p.seekTo(to, true);
      if (back) r = { ok: end - to >= 12, behind: Math.round(end - Math.min(s.current, to)), room: Math.round(end - (s.seekableStart ?? 0)) };
    } catch (err) {
      r.error = String(err).slice(0, 80);
    }
    document.dispatchEvent(new CustomEvent('dublaj:live', { detail: JSON.stringify(r) }));
  });

  // Dublaj başlamadan: kanal ve dil bilgisi (kendiliğinden başlatma kararı için; altyazı indirilmez)
  document.addEventListener('dublaj:info-request', async (e) => {
    const videoId = e.detail?.videoId || videoIdNow();
    const resp = await waitResponse(videoId);
    const tracks = resp?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    document.dispatchEvent(new CustomEvent('dublaj:info', { detail: JSON.stringify({ videoId, channel: channelOf(resp), sig: langSignals(resp, tracks) }) }));
  });

  document.addEventListener('dublaj:captions-request', async (e) => {
    const videoId = e.detail?.videoId || videoIdNow();
    let result;
    try {
      result = await load(videoId);
    } catch (err) {
      result = { videoId, ok: false, reason: 'error', error: String(err) };
    }
    document.dispatchEvent(new CustomEvent('dublaj:captions', { detail: JSON.stringify(result) }));
  });
})();
