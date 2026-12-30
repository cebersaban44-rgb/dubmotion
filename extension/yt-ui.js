// Oynatıcı içi arayüz: "Türkçe" kapsülü, menüsü, bildirimler, hazırlık kapsülü ve Türkçe altyazı.
// Motoru tanımaz: durumu yt-bridge.js'ten (aynı yalıtılmış dünya, globalThis.DM) ve servis çalışanından (sw.js) alır. Kendi gölge
// ağacında çizilir. Kurallar: YouTube'un hiçbir düğmesinin üstüne binme; aynı anda tek panel; menüde en çok beş satır, sıra hiç değişmez.
(() => {
  const DM = (globalThis.DM = globalThis.DM || {});
  const ask = (type, extra = {}) => {
    try {
      return chrome.runtime.sendMessage({ target: 'sw', type, ...extra }).catch(() => null);
    } catch {
      return Promise.resolve({ gone: true }); // eklenti güncellendi ya da kapatıldı: bu sekme yenilenmeli
    }
  };

  // ---------------------------------------------------------------- sayfa: hangi yüzeydeyiz
  const $ = (s, r = document) => r.querySelector(s);
  const onShorts = () => location.pathname.startsWith('/shorts/');
  const isVideoPage = () => /^\/(watch|shorts\/|live\/)/.test(location.pathname);
  const player = () => (onShorts() && document.getElementById('shorts-player')) || document.getElementById('movie_player');
  const isMini = (p) => !isVideoPage() && !!p && (p.classList.contains('ytp-player-minimized') || !!p.closest('ytd-miniplayer[active], ytd-miniplayer-player-container, .ytdMiniplayerComponentHost'));
  const surface = () => {
    const p = player();
    return !p || !p.clientWidth ? null : onShorts() ? 'shorts' : isVideoPage() ? 'izle' : isMini(p) ? 'mini' : null;
  };
  const inAd = (p = player()) => !!p?.classList.contains('ad-showing');
  const visibleRect = (e) => {
    const q = e?.getBoundingClientRect();
    return q && q.width > 1 && q.height > 1 && q.bottom > 0 && q.top < innerHeight ? q : null;
  };
  const shortsBar = () => [...document.querySelectorAll('reel-action-bar-view-model')].find((b) => visibleRect(b)) || null;

  // ---------------------------------------------------------------- durum
  const ui = {
    state: 'kapali', // kapali · dil · hazirlaniyor · acik · altyazi · olmaz · kurulum · yenileniyor · sorun
    why: null, // olmaz/sorun/kurulum/yenileniyor'un nedeni (note() ile aynı biçim)
    lang: null, langName: '', auto: false, started: false, since: 0,
    panel: null, note: null, pct: null, holdAt: 0, liveEdge: false,
    prefs: { langs: ['en'], autoMode: 'dugme', autoChannels: [], autoShorts: false, view: 'ses', origLevel: 'kisik', trLevel: 100, subSize: 'normal', subBg: 'kutu', subColor: 'beyaz', subY: null, subOrig: false, uiLang: 'tr', tips: {} },
    video: null,
  };
  const running = () => ['dil', 'hazirlaniyor', 'acik', 'altyazi'].includes(ui.state);
  const preparing = () => ui.state === 'dil' || ui.state === 'hazirlaniyor';
  const subsOn = () => running() && (ui.prefs.view !== 'ses' || ui.state === 'altyazi');

  // ---------------------------------------------------------------- arayüz dili (metinler Türkçe yazılır, çizimde çevrilir)
  const EN = {
    'Türkçe': 'Turkish', 'Hazırlanıyor': 'Getting ready', 'Reklamdan sonra': 'After the ad', 'Altyazı': 'Subtitles', 'Zaten Türkçe': 'Already Turkish', 'Bu videoda yok': 'Not for this video', 'Kurulum': 'Setup', 'Durdu': 'Stopped',
    'Türkçe dinle': 'Listen in Turkish', 'Türkçeyi kapat': 'Turn Turkish off', 'Vazgeç': 'Cancel', 'Türkçe menüsü': 'Turkish menu', 'Kapat': 'Close', 'Geri': 'Back',
    'Kapalı': 'Off', 'Açık': 'On', 'Canlıdasın': 'You’re live', 'Reklam bitince başlar': 'Starts after the ad', 'Yalnız altyazı': 'Subtitles only',
    'Biçim': 'Mode', 'Ses': 'Voice', 'Ses ve altyazı': 'Both', 'Orijinal ses': 'Original audio', 'Kısık': 'Low', 'Orta': 'Medium', 'Yüksek': 'High', 'Bu kanalda hep başlat': 'Always start on this channel', 'Shorts’u hep Türkçe aç': 'Always play Shorts in Turkish',
    'Ses, altyazı ve dil': 'Voice, subtitles and language', 'Türkçe sesin düzeyi': 'Turkish voice level', 'Altyazı boyu': 'Subtitle size', 'Küçük': 'Small', 'Normal': 'Normal', 'Büyük': 'Large', 'Çok büyük': 'Huge', 'Orijinal cümle de görünsün': 'Show the original line too', 'Videonun dili': 'Video language', 'Otomatik': 'Automatic', 'Ayarlar': 'Settings', 'Sorun bildir': 'Report a problem', 'Deneme aşamasında': 'Experimental', 'Altyazıyı sürükleyerek taşıyabilirsin.': 'You can drag the subtitles to move them.',
    'İngilizce': 'English', 'İspanyolca': 'Spanish', 'Almanca': 'German', 'Fransızca': 'French', 'İtalyanca': 'Italian', 'Portekizce': 'Portuguese', 'Rusça': 'Russian', 'Ukraynaca': 'Ukrainian', 'Lehçe': 'Polish',
    'Türkçe açık': 'Turkish is on', 'Türkçe altyazı açık': 'Turkish subtitles are on', 'Türkçe kapalı': 'Turkish is off', 'Türkçe hazırlanıyor': 'Preparing Turkish', 'Buradan hazırlanıyor': 'Preparing from here', 'Beklemeden oynat': 'Play now', 'Beklenenden uzun sürüyor.': 'This is taking longer than expected.',
    'Bu video zaten Türkçe.': 'This video is already in Turkish.', 'Dil yanlış': 'Wrong language', 'Bu videonun kendi Türkçe sesi var.': 'This video has its own Turkish audio.', 'Bu video kendi Türkçe sesiyle oynuyor.': 'This video is already playing its own Turkish audio.', 'Onu aç': 'Play that', 'Dubmotion ile dinle': 'Use Dubmotion', 'Müzikte dublaj kapalı.': 'Dubbing is off for music.', 'Yine de dinle': 'Listen anyway', 'Videonun dilini anlayamadım.': 'I couldn’t tell the video’s language.', 'Dili seç': 'Choose it', 'Servis bağla': 'Add a service', 'Düzelt': 'Fix it', 'Bu yayının sesi önceden gelmiyor, Türkçe yetişemez.': 'This stream’s audio arrives too late for Turkish.',
    'Bu tarayıcının kendi çevirmeni yok. Ücretsiz bir çeviri servisi bağla.': 'This browser has no translator of its own. Connect a free translation service.', 'Türkçe çeviri paketi eksik. Tarayıcın bir kez indirecek.': 'The Turkish translation pack is missing. Your browser downloads it once.', 'İndir': 'Download', 'Çeviri paketi iniyor.': 'Downloading the translation pack.', 'Çeviri paketi inmedi. İnternet bağlantını kontrol et.': 'The translation pack didn’t download. Check your connection.', 'Yeniden dene': 'Try again',
    'Bilgisayarın Türkçe sese yetişemiyor.': 'Your computer can’t keep up with the Turkish voice.', 'Altyazıya geç': 'Switch to subtitles', 'Türkçe ses durdu.': 'The Turkish voice stopped.', 'Türkçe başlatılamadı.': 'Turkish couldn’t start.', 'Dubmotion yeniden başladı. Sayfayı yenile.': 'Dubmotion restarted. Reload the page.', 'Sayfayı yenile': 'Reload', 'Kurulum bitmedi.': 'Setup isn’t finished.', 'Kuruluma dön': 'Back to setup', 'Ses dosyaları yenileniyor': 'Voice files are being renewed', 'Ses dosyaları yenileniyor. Bitince Türkçe kendiliğinden başlar.': 'Voice files are being renewed. Turkish starts by itself when they’re ready.', 'Devam et': 'Continue', 'Bu bilgisayarın ekran kartı sese yetmiyor. Türkçe altyazı gösteriliyor.': 'This computer’s graphics card can’t produce the voice. Showing Turkish subtitles.',
    'Canlıya döndün. Türkçe 30 saniye geriden gelir.': 'You’re back at live. Turkish runs 30 seconds behind.', '30 saniye geri al': 'Go back 30 seconds', 'Türkçe açık. Orijinal sesi buradan ayarlayabilirsin.': 'Turkish is on. You can adjust the original audio here.', 'Türkçe beklenmedik şekilde durdu.': 'Turkish stopped unexpectedly.', 'Türkçe durdu, kendiliğinden düzelmedi.': 'Turkish stopped and couldn’t recover on its own.', 'Yeniden başlat': 'Restart', 'Çeviri şu an zayıf: tarayıcının Türkçe paketi inmemiş.': 'Translation is weak right now: the browser’s Turkish pack is missing.', 'Türkçe paketi iniyor. Dublaj bu arada sürer.': 'Downloading the Turkish pack. Dubbing continues meanwhile.',
  };
  const isEn = () => ui.prefs.uiLang === 'en'; // ürün Türkçe dinlemek isteyenler için: tarayıcının dili ne olursa olsun varsayılan Türkçe
  const _ = (t) => (typeof t === 'string' && isEn() ? EN[t] || t : t);
  const LANGS = [['en', 'İngilizce'], ['ru', 'Rusça'], ['uk', 'Ukraynaca'], ['es', 'İspanyolca'], ['de', 'Almanca'], ['fr', 'Fransızca'], ['it', 'İtalyanca'], ['pt', 'Portekizce'], ['pl', 'Lehçe']];
  const cap = (s) => (s ? s[0].toLocaleUpperCase('tr') + s.slice(1) : s);
  const langName = (code, tr) => {
    if (!isEn()) return cap(tr || LANGS.find((l) => l[0] === code)?.[1] || code || '');
    try {
      return new Intl.DisplayNames(['en'], { type: 'language' }).of(code);
    } catch {
      return code || '';
    }
  };
  const fromLang = () => { // "İngilizceden"
    const n = langName(ui.lang || 'en', ui.langName);
    if (isEn()) return 'from ' + n;
    const v = (n.match(/[aeıioöuü]/gi) || ['e']).pop().toLowerCase();
    return n + ('aıou'.includes(v) ? 'dan' : 'den');
  };

  // ---------------------------------------------------------------- çizim yardımcıları
  const CSS = `
:host{all:initial;font-family:"YouTube Noto",Roboto,Arial,sans-serif;--tq:#55D3C9;--sari:#F2B84B;--k:rgba(12,15,16,.78);--p:rgba(18,21,22,.97);color:#fff;color-scheme:dark;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box}button,input{font:inherit;color:inherit}button{border:0;background:none;padding:0;margin:0;cursor:pointer}
:focus-visible{outline:2px solid #fff;outline-offset:2px}
.kapsul{display:flex;align-items:center;height:40px;padding:4px;border-radius:20px;background:rgba(0,0,0,.3);transition:background .2s}
.kapsul.koyu{background:var(--k)}.kapsul.soluk{background:rgba(12,15,16,.55)}.kapsul.soluk .tr{opacity:.72}
.tr{position:relative;display:flex;align-items:center;gap:6px;height:32px;padding:0 6px 0 8px;border-radius:16px;font-size:14px;font-weight:500;line-height:1;white-space:nowrap;text-shadow:0 0 2px rgba(0,0,0,.5)}
.ok{display:grid;place-items:center;width:26px;height:32px;border-radius:16px}
.tr:hover,.ok:hover{background:rgba(255,255,255,.1)}
.yazi{position:relative;padding:7px 0}
.cizgi{position:absolute;left:0;right:0;bottom:1px;height:2px;border-radius:1px;background:transparent;overflow:hidden}
.cizgi i{display:block;height:100%;width:0;background:#fff;transition:width .3s}
.ilerleme .cizgi{background:rgba(255,255,255,.35)}.tam .cizgi i{width:100%;background:var(--tq)}.iki .cizgi{background:linear-gradient(90deg,var(--tq) 0 62%,transparent 62% 72%,var(--tq) 72%)}.saricizgi .cizgi{background:var(--sari)}
.u{flex:none;overflow:visible}.u .n{fill:#fff;transition:fill .16s}.u .n+.n{transition-delay:.12s}
.turkuaz .u .n{fill:var(--tq)}.sari .u .n{fill:var(--sari)}.sira .u .n{animation:goz 1.2s infinite}.sira .u .n+.n{animation-delay:.6s}
@keyframes goz{0%,49%{opacity:1}50%,100%{opacity:.28}}
.dar .yazi{display:none}.dar .tr{padding:0 4px 0 6px}
.ipucu{position:absolute;bottom:calc(100% + 14px);left:50%;transform:translateX(-50%);display:none;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;background:var(--k);font-size:13px;font-weight:500;text-shadow:none;pointer-events:none;white-space:nowrap}
.ipucu kbd{font:inherit;font-size:11px;padding:2px 5px;border:1px solid rgba(255,255,255,.35);border-radius:4px}
.tr:hover .ipucu,.tr:focus-visible .ipucu{display:flex}.acikpanel .ipucu{display:none!important}
/* Shorts sütunu */
.sh{display:flex;flex-direction:column;align-items:center;width:48px;margin-bottom:8px;position:relative;color:var(--yt,#fff)}
.sh .daire{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:var(--ytz,rgba(255,255,255,.1))}
.sh .daire:hover{filter:brightness(1.25)}.sh.turkuaz .daire{background:rgba(85,211,201,.16);box-shadow:inset 0 0 0 1px rgba(85,211,201,.5)}
.sh .u path{stroke:currentColor}.sh .u .n{fill:currentColor}.sh.turkuaz .u .n{fill:var(--tqs,var(--tq))}.sh.sari .u .n{fill:var(--sari)}
.sh .ad{position:relative;margin-top:4px;padding-bottom:4px;font-size:12px;font-weight:500;line-height:18px;white-space:nowrap}
.sh.turkuaz .ad::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;border-radius:1px;background:var(--tqs,var(--tq))}
.sh .ok2{position:absolute;right:-6px;top:30px;display:none;place-items:center;width:22px;height:22px;border-radius:50%;background:#2A2F31;color:#fff;box-shadow:0 0 0 2px var(--ytb,#0f0f0f)}
.sh:hover .ok2,.sh.turkuaz .ok2,.sh:focus-within .ok2,.sh.acikpanel .ok2{display:grid}
/* mini oynatıcı */
.mini{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--k);opacity:0;transition:opacity .15s}.mini.gor,.mini:focus-visible{opacity:1}
/* paneller */
.panel{position:absolute;width:320px;max-width:calc(100% - 24px);overflow:auto;overscroll-behavior:contain;padding:8px 0;border-radius:12px;background:var(--p);box-shadow:0 8px 28px rgba(0,0,0,.45);font-size:14px;line-height:20px;pointer-events:auto;scrollbar-width:thin;scrollbar-color:#4A5357 transparent;animation:gel .16s cubic-bezier(.2,0,0,1)}
@keyframes gel{from{opacity:0;transform:translateY(4px)}}
.panel>*{flex:none}
.satir{display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:4px 16px;text-align:left}
button.satir:hover,label.satir:hover{background:rgba(255,255,255,.08)}
.satir .g{flex:1;min-width:0}.satir small,.alt2{display:block;font-size:12px;line-height:16px;color:#AAB1B3}.satir .d{color:#AAB1B3;font-size:13px}
.ayrac{height:1px;margin:4px 16px;background:rgba(255,255,255,.12)}
.ray{flex:none;position:relative;width:36px;height:20px;border-radius:10px;background:rgba(255,255,255,.3);transition:background .16s}.ray::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .16s cubic-bezier(.2,0,0,1)}
[aria-checked=true] .ray{background:#fff}[aria-checked=true] .ray::after{transform:translateX(16px);background:#15181A}[aria-checked=true] .ray.v{background:var(--tq)}
.blok{padding:6px 16px 8px}.blok .ust{display:flex;justify-content:space-between;margin-bottom:6px}
.bol{display:flex;padding:2px;border-radius:9px;background:rgba(255,255,255,.12)}
.bol label{flex:1 1 auto;position:relative;display:grid;place-items:center;height:32px;padding:0 6px;border-radius:7px;font-size:13px;font-weight:500;color:#D3D8D9;cursor:pointer;white-space:nowrap}
.bol input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}.bol label:has(:checked){background:#F2F4F4;color:#15181A}.bol label:has(:focus-visible){outline:2px solid #fff;outline-offset:1px}.bol label:has(:disabled){opacity:.4}
.kay{width:100%;height:24px;margin:0;accent-color:#F2F4F4}
.alt{display:flex;justify-content:space-between;padding:2px 8px}.alt button{padding:8px;border-radius:8px;font-size:13px;color:#D3D8D9}.alt button:hover{background:rgba(255,255,255,.08);color:#fff}
.bas{display:flex;align-items:center;gap:8px;padding:0 8px;height:40px;font-weight:500}.bas button{display:grid;place-items:center;width:32px;height:32px;border-radius:50%}.bas button:hover{background:rgba(255,255,255,.1)}
.neden{padding:8px 16px 4px;font-size:14px}.eylem{display:flex;flex-wrap:wrap;gap:8px;padding:8px 16px}
.b1,.b2{height:36px;padding:0 16px;border-radius:18px;font-size:14px;font-weight:500;white-space:nowrap}.b1{background:#F2F4F4;color:#15181A}.b1:hover{background:#fff}.b2{color:#fff}.b2:hover{background:rgba(255,255,255,.12)}
.radyo{appearance:none;width:18px;height:18px;margin:0;border:2px solid #AAB1B3;border-radius:50%}.radyo:checked{border:5px solid #fff}
.grupadi{padding:8px 16px 2px;font-size:12px;color:#AAB1B3}
/* ekran okuyucuya */
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
/* bildirim */
.not{position:absolute;display:flex;align-items:center;gap:8px;max-width:min(460px,calc(100% - 24px));min-height:48px;padding:4px 4px 4px 16px;border-radius:24px;background:var(--p);box-shadow:0 6px 22px rgba(0,0,0,.4);font-size:14px;line-height:20px;pointer-events:auto;animation:gel .16s cubic-bezier(.2,0,0,1)}
.not p{margin:0;padding:6px 0;text-wrap:pretty}.not .b1{height:40px;border-radius:20px}.not .x{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%}.not .x:hover{background:rgba(255,255,255,.1)}.not.kat{flex-wrap:wrap;border-radius:16px;padding:8px 8px 10px 16px}.not.kat p{flex:1 1 calc(100% - 60px)}.not.kat .x{order:1}.not.kat .b1,.not.kat .b2{order:2}
/* hazırlık */
.hazir{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:14px;height:56px;padding:0 8px 0 18px;border-radius:28px;background:rgba(12,15,16,.86);box-shadow:0 6px 22px rgba(0,0,0,.4);pointer-events:auto;white-space:nowrap;font-size:15px;font-weight:500;animation:sol .16s}
@keyframes sol{from{opacity:0}}
.hazir .bant{width:150px;height:3px;margin-top:6px;border-radius:2px;background:rgba(255,255,255,.3);overflow:hidden}.hazir .bant i{display:block;height:100%;background:var(--tq);transition:width .3s}
.hazir button{height:40px;padding:0 16px;border-radius:20px;background:rgba(255,255,255,.16);font-size:14px;font-weight:500}.hazir button:hover{background:rgba(255,255,255,.26)}
.hazir.kucuk .bant{width:100px}.hazir.kucuk button{padding:0 12px}
/* altyazı */
.sat{position:absolute;left:0;right:0;display:flex;flex-direction:column;align-items:center;gap:.12em;padding:0 10%;text-align:center;pointer-events:none;transition:bottom .12s,opacity .12s}
.sat div{max-width:100%;line-height:1.5;text-wrap:balance}.sat .o{font-size:.76em}
.sat span{padding:.12em .4em;border-radius:.2em;background:rgba(8,8,8,.75);-webkit-box-decoration-break:clone;box-decoration-break:clone;font-weight:500;pointer-events:auto;cursor:grab;user-select:none}
.sat .o span{font-weight:400;color:rgba(255,255,255,.82)}.sat.golge span{background:none;text-shadow:0 0 .12em #000,0 0 .3em #000,0 .06em .12em #000}.sat.sarirenk .t{color:#FFE14D}.sat.tasi span{cursor:grabbing}
:host(.kucuk) .sat span{pointer-events:none}
@media (prefers-reduced-motion:reduce){*,*::after{animation:none!important;transition:none!important}}`;
  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'on') for (const [t, f] of Object.entries(v)) e.addEventListener(t, f);
      else if (k === 'class') e.className = v;
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, /^aria-(label|valuetext)$/.test(k) ? _(v) : v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(_(c));
    return e;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (size, parts, w = 2) => {
    const s = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    for (const p of parts) {
      const e = document.createElementNS(NS, p.r ? 'circle' : 'path');
      for (const [k, v] of Object.entries(p.r ? { ...p, class: 'n' } : { d: p.d, stroke: 'currentColor', 'stroke-width': p.w || w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) e.setAttribute(k, v);
      s.append(e);
    }
    return s;
  };
  const mark = (size) => {
    const s = svg(size, [{ d: 'M7 10.5v4a5 5 0 0 0 10 0v-4', w: 2.5 }, { cx: 7, cy: 5.75, r: 1.9 }, { cx: 17, cy: 5.75, r: 1.9 }]);
    s.setAttribute('class', 'u');
    return s;
  };
  const icon = (d, size = 20) => svg(size, [{ d }], 1.9);
  const I = { yukari: 'M7 14l5-5 5 5', sag: 'M10 7l5 5-5 5', sol: 'M14 7l-5 5 5 5', x: 'M7 7l10 10M17 7L7 17' };
  const shadow = (id, style) => {
    const h = document.createElement('div');
    h.id = id;
    h.style.cssText = style;
    const r = h.attachShadow({ mode: 'open' });
    const st = document.createElement('style');
    st.textContent = CSS;
    r.append(st);
    // Tıklamalar ve bizim kullandığımız tuşlar oynatıcıya geçmez; öteki kısayollar (f, k, m, c…) YouTube'da çalışmaya devam eder.
    const ours = [' ', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    for (const t of ['keydown', 'keyup', 'keypress']) h.addEventListener(t, (e) => ours.includes(e.key) && e.stopPropagation());
    for (const t of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'wheel']) h.addEventListener(t, (e) => e.composedPath()[0] !== h && e.stopPropagation(), { passive: true });
    return h;
  };

  // ---------------------------------------------------------------- yerleşim
  let btn = null; // düğmenin evi (kumanda çubuğu, Shorts sütunu ya da katman)
  let layer = null; // oynatıcının üstündeki katman: bildirim, hazırlık, altyazı, menü
  let side = null; // Shorts menüsü oynatıcının dışında açılır (gövdeye sabit katman)
  let where = '';
  const Z = 62;
  function mount() {
    const s = surface();
    const p = s && player();
    if (!s) {
      btn?.remove();
      layer?.remove();
      side?.remove();
      btn = layer = side = null;
      where = '';
      return;
    }
    if (!layer?.isConnected || layer.parentElement !== p) {
      layer?.remove();
      layer = shadow('dubmotion-katman', `position:absolute;inset:0;z-index:${Z};pointer-events:none`);
      layer.shadowRoot.append(el('div', { class: 'sr', role: 'status', 'aria-live': 'polite' }));
      p.append(layer);
      watchPlayer(p);
    }
    if (s === 'shorts' && !side?.isConnected) {
      side = shadow('dubmotion-yan', 'position:fixed;inset:0;z-index:2100;pointer-events:none');
      document.body.append(side);
    } else if (s !== 'shorts' && side) {
      side.remove();
      side = null;
    }
    let home = 'katman';
    let anchor = null;
    if (s === 'izle') {
      const right = $('.ytp-right-controls', p);
      if (right && p.clientWidth >= 520) (home = 'cubuk'), (anchor = right);
    } else if (s === 'shorts') {
      const bar = shortsBar();
      const q = bar?.getBoundingClientRect();
      if (bar && (q.top - 78 > 56 || btn?.parentElement === bar)) (home = 'sutun'), (anchor = bar);
    }
    const parent = home === 'cubuk' ? anchor.parentElement : home === 'sutun' ? anchor : layer.shadowRoot;
    const right = btn?.isConnected && (home === 'katman' ? btn.getRootNode() === parent : btn.parentElement === parent) && where === s + home;
    if (!right) {
      btn?.remove();
      where = s + home;
      const css = home === 'cubuk' ? 'display:block;flex:none;height:40px;margin:8px 8px 0 0;position:relative;z-index:59'
        : home === 'sutun' ? 'display:block;flex:none' : s === 'shorts' ? 'position:absolute;right:68px;top:16px;pointer-events:auto' : s === 'mini' ? 'position:absolute;left:48px;top:4px;z-index:70;pointer-events:auto' : 'position:absolute;left:12px;top:12px;pointer-events:auto';
      btn = shadow('dubmotion-dugme', css);
      if (home === 'cubuk') parent.insertBefore(btn, anchor);
      else if (home === 'sutun') parent.prepend(btn);
      else parent.append(btn);
      drawButton(true);
      draw();
      btn.addEventListener('pointerenter', warm);
      btn.addEventListener('focusin', warm);
    }
    fit();
  }
  let warmed = 0; // düğmenin üstüne gelince motor ısınmaya başlar
  const warm = () => Date.now() - warmed > 60000 && ((warmed = Date.now()), ask('yt-page', { warm: true }));
  // Menü açıkken ve küçük oynatıcıda (orada YouTube'un katmanı her şeyin üstünü örtüyor) öne geçer.
  const lift = () => {
    const mini = where.startsWith('mini');
    layer.style.zIndex = (ui.panel && !side) || mini ? 2400 : Z;
    layer.classList.toggle('kucuk', mini);
  };
  const kind = () => (where === 'shortssutun' ? 'sutun' : where.startsWith('mini') ? 'mini' : 'kapsul');

  // Oynatıcı değişince (kumanda gizlendi, boyut değişti, reklam başladı) yerler yeniden hesaplanır
  let mo = null;
  let ro = null;
  function watchPlayer(p) {
    mo?.disconnect();
    ro?.disconnect();
    let adWas = inAd(p);
    mo = new MutationObserver(() => {
      const ad = inAd(p);
      if (ad !== adWas) {
        adWas = ad;
        drawButton();
        draw();
      }
      fit();
    });
    mo.observe(p, { attributes: true, attributeFilter: ['class'] });
    ro = new ResizeObserver(() => fit());
    ro.observe(p);
  }

  // Alttan kaç piksel YouTube'un: kumanda çubuğu (izleme) ya da kanal bilgisi (Shorts)
  function floor(p, forSubs) {
    const h = p.clientHeight;
    if (onShorts()) {
      const q = p.getBoundingClientRect();
      const m = [...document.querySelectorAll('yt-reel-metapanel-view-model, ytd-reel-player-overlay-renderer #metadata-container, .metadata-container')].map(visibleRect).find((x) => x && x.left < q.right && x.right > q.left && x.top > q.top + h * 0.4);
      return m && m.top < q.bottom ? q.bottom - m.top + 16 : 24;
    }
    if (forSubs && p.classList.contains('ytp-autohide') && !p.classList.contains('paused-mode')) return Math.max(12, h * 0.02);
    const c = visibleRect($('.ytp-chrome-bottom', p));
    return c ? Math.max(0, p.getBoundingClientRect().bottom - c.top) + 10 : 66;
  }
  function fit() {
    const p = player();
    if (!p || !layer) return;
    lift();
    const r = layer.shadowRoot;
    const base = p.getBoundingClientRect();
    btn?.shadowRoot.querySelector('.kapsul')?.classList.toggle('dar', p.clientWidth < 560);
    const b = btn?.getBoundingClientRect();
    const fl = floor(p, false);
    const rightGap = b && where === 'izlecubuk' ? Math.max(12, base.right - b.right) : 12;
    const n = r.querySelector('.not');
    if (n) {
      n.style.bottom = fl + 'px';
      n.style.right = Math.min(rightGap, Math.max(12, p.clientWidth - n.offsetWidth - 12)) + 'px';
    }
    const pn = (side || layer).shadowRoot.querySelector('.panel');
    if (pn) {
      if (side) {
        const bar = b && b.width ? b : base;
        const room = innerWidth - bar.right;
        if (room >= 324) Object.assign(pn.style, { left: bar.right + 12 + 'px', right: 'auto', top: Math.max(64, Math.min(bar.top - 40, innerHeight - pn.offsetHeight - 16)) + 'px', bottom: 'auto', width: '300px', maxHeight: innerHeight - 80 + 'px' });
        else Object.assign(pn.style, { left: Math.max(8, base.left + 12) + 'px', right: 'auto', top: 'auto', bottom: innerHeight - base.bottom + fl + 'px', width: Math.min(300, base.width - 24) + 'px', maxHeight: base.height - fl - 72 + 'px' });
      } else {
        const top = where === 'izlekatman';
        Object.assign(pn.style, top ? { left: '12px', right: 'auto', top: '60px', bottom: 'auto', maxHeight: p.clientHeight - 72 + 'px' } : { right: Math.min(rightGap, Math.max(12, p.clientWidth - 332)) + 'px', bottom: fl + 'px', maxHeight: p.clientHeight - fl - 12 + 'px' });
      }
    }
    r.querySelector('.hazir')?.classList.toggle('kucuk', p.clientWidth < 520);
    const s = r.querySelector('.sat');
    if (s) {
      const k = { kucuk: 0.75, normal: 1, buyuk: 1.35, cokbuyuk: 1.75 }[ui.prefs.subSize] || 1;
      s.style.fontSize = Math.max(14, Math.min((p.clientHeight * 16) / 360, p.clientWidth * 0.052) * k).toFixed(1) + 'px';
      const low = Math.max(floor(p, true), n && !n.hidden ? fl + n.offsetHeight + 8 : 0);
      s.style.bottom = (ui.prefs.subY !== null && Number.isFinite(ui.prefs.subY) ? Math.max(low, Math.min(p.clientHeight - s.offsetHeight - 8, ui.prefs.subY * p.clientHeight)) : low) + 'px';
      s.style.opacity = ui.panel && !side && pn && pn.getBoundingClientRect().left < s.querySelector('.t span')?.getBoundingClientRect().right ? 0.25 : 1;
    }
  }

  // ---------------------------------------------------------------- düğme
  // Tek durum tablosu: [yazı, noktalar, çizgi, zemin, ipucu]
  function look() {
    const ad = preparing() && inAd();
    if (ad) return ['Reklamdan sonra', 'sira', '', 'koyu', 'Vazgeç'];
    switch (ui.state) {
      case 'dil':
      case 'hazirlaniyor': return ['Hazırlanıyor', 'sira', 'ilerleme', 'koyu', 'Vazgeç'];
      case 'acik': return ['Türkçe', 'turkuaz', 'tam', 'koyu', 'Türkçeyi kapat'];
      case 'altyazi': return ['Altyazı', 'turkuaz', 'iki', 'koyu', 'Türkçeyi kapat'];
      case 'olmaz': if (ui.why?.key === 'kendi-sesi') return ['Türkçe', '', '', '', ui.why.text]; // Türkçesi var, yalnız bizimki değil
        return [ui.why?.key === 'zaten' ? 'Zaten Türkçe' : 'Bu videoda yok', '', '', 'soluk', ui.why?.text || 'Bu videoda yok'];
      case 'kurulum': return ['Kurulum', '', 'ilerleme', 'koyu', 'Kurulum bitmedi.'];
      case 'yenileniyor': return [(kind() === 'sutun' ? '' : (isEn() ? 'Renewing' : 'Yenileniyor') + ' ') + percent(files?.yuzde ?? 0), { hata: 'sari', duraklatildi: '' }[files?.hal] ?? 'sira', 'ilerleme', 'koyu', 'Vazgeç'];
      case 'sorun': return ['Durdu', 'sari', 'saricizgi', 'koyu', ui.why?.text || 'Türkçe ses durdu.'];
      default: return ['Türkçe', '', '', '', 'Türkçe dinle'];
    }
  }
  function drawButton(rebuild) {
    if (!btn) return;
    const r = btn.shadowRoot;
    const [text, dots, line, bg, tip] = look();
    let g = r.querySelector('.kok');
    if (!g || rebuild) {
      g?.remove();
      if (kind() === 'sutun') {
        g = el('div', { class: 'kok sh' }, el('button', { type: 'button', class: 'daire ana', on: { click: toggle } }, mark(26)), el('span', { class: 'ad' }), el('button', { type: 'button', class: 'ok2 menu', 'aria-label': 'Türkçe menüsü', 'aria-haspopup': 'true', on: { click: () => open(ui.panel ? null : 'ana') } }, icon(I.sag, 16)));
      } else if (kind() === 'mini') g = el('button', { type: 'button', class: 'kok mini ana', on: { click: toggle } }, mark(20));
      else {
        g = el('div', { class: 'kok kapsul' }, el('button', { type: 'button', class: 'tr ana', on: { click: toggle } }, mark(24), el('span', { class: 'yazi' }, el('b', { style: 'font-weight:inherit' }), el('span', { class: 'cizgi' }, el('i'))), el('span', { class: 'ipucu', 'aria-hidden': 'true' }, el('span', { class: 'im' }), el('kbd'))),
          el('button', { type: 'button', class: 'ok menu', 'aria-label': 'Türkçe menüsü', 'aria-haspopup': 'true', on: { click: () => open(ui.panel ? null : 'ana') } }, icon(I.yukari, 20)));
      }
      r.append(g);
      if (kind() === 'sutun') theme(g);
    }
    const base = kind() === 'sutun' ? 'kok sh' : kind() === 'mini' ? 'kok mini ana' : 'kok kapsul';
    const keep = g.classList.contains('dar') ? ' dar' : '';
    g.className = [base, dots, kind() === 'kapsul' ? line + ' ' + bg : '', ui.panel ? 'acikpanel' : ''].join(' ') + keep;
    g.dataset.durum = ui.state; // deneme betikleri buradan okur
    const main = g.matches('.ana') ? g : g.querySelector('.ana');
    main.setAttribute('aria-pressed', String(running() || !!files));
    main.setAttribute('aria-label', _(tip) + (running() ? '' : ''));
    g.querySelector('.menu')?.setAttribute('aria-expanded', String(!!ui.panel));
    const t = g.querySelector('.yazi b') || g.querySelector('.ad');
    const label = kind() === 'sutun' && ui.state === 'olmaz' ? 'Türkçe' : text;
    if (t && t.textContent !== _(label)) t.textContent = _(label);
    const im = g.querySelector('.im');
    if (im) im.textContent = _(tip);
    const kb = g.querySelector('kbd'); // kullanıcının gerçek kısayolu (servis çalışanı söyler); yoksa hiç gösterilmez
    if (kb) kb.hidden = !(kb.textContent = ui.prefs.shortcut || '');
    const bar = g.querySelector('.cizgi i');
    if (bar) bar.style.width = line === 'ilerleme' ? Math.round(files ? files.yuzde : 100 * (ui.pct ?? 0.08)) + '%' : '';
  }
  // Shorts sütunu açık temada da YouTube'un renklerini izler
  function theme(g) {
    const dark = document.documentElement.hasAttribute('dark');
    const set = dark ? { '--yt': '#fff', '--ytz': 'rgba(255,255,255,.1)', '--ytb': '#0f0f0f', '--tqs': '#55D3C9' } : { '--yt': '#0f0f0f', '--ytz': 'rgba(0,0,0,.05)', '--ytb': '#fff', '--tqs': '#0A7670' };
    for (const [k, v] of Object.entries(set)) g.style.setProperty(k, v);
  }

  // ---------------------------------------------------------------- menü
  const setPref = (o) => {
    Object.assign(ui.prefs, o);
    ask('set-prefs', { prefs: o });
    fit();
  };
  const onoff = (label, sub, checked, fn, v) => el('button', { type: 'button', role: 'switch', class: 'satir', 'aria-checked': String(!!checked), on: { click: (e) => (e.currentTarget.setAttribute('aria-checked', String(!checked)), fn(!checked)) } }, el('span', { class: 'g' }, label, sub ? el('small', {}, sub) : null), el('span', { class: 'ray' + (v ? ' v' : '') }));
  const seg = (name, label, opts, val, fn, off = []) => el('div', { class: 'blok', role: 'radiogroup', 'aria-label': label }, el('div', { class: 'ust' }, el('span', {}, label)), el('div', { class: 'bol' }, opts.map(([k, t]) => {
    const i = el('input', { type: 'radio', name, disabled: off.includes(k), 'aria-label': t, on: { change: () => fn(k) } });
    i.checked = k === val;
    return el('label', {}, i, t);
  })));
  const go = (label, value, fn) => el('button', { type: 'button', class: 'satir', on: { click: fn } }, el('span', { class: 'g' }, label), value ? el('span', { class: 'd' }, value) : null, icon(I.sag, 18));
  const foot = () => el('div', { class: 'alt' }, el('button', { type: 'button', on: { click: () => (open(null), ask('open', { page: 'ayarlar' })) } }, 'Ayarlar'), el('button', { type: 'button', on: { click: () => (open(null), report()) } }, 'Sorun bildir'));
  const report = () => ask('open', { page: 'ayarlar', section: 'sorun' });
  const status = () => {
    if (!running()) return 'Kapalı';
    if (preparing()) return inAd() ? 'Reklam bitince başlar' : 'Hazırlanıyor';
    if (ui.liveEdge) return 'Canlıdasın';
    const back = Math.max(10, Math.round((DM.behind || 30) / 10) * 10); // canlıdan gerçekte ne kadar geride
    const far = isEn() ? (back < 90 ? `${back} seconds behind live` : `${Math.round(back / 60)} minutes behind live`) : back < 90 ? `canlıdan ${back} saniye geride` : `canlıdan ${Math.round(back / 60)} dakika geride`;
    return _(ui.state === 'altyazi' ? 'Yalnız altyazı' : 'Açık') + (ui.video?.live ? ', ' + far : ' · ' + fromLang());
  };

  // Menünün tek tablosu: hangi satır ne zaman görünür. Sıra hiç değişmez.
  function menuMain() {
    const p = el('div', { class: 'panel', role: 'group', 'aria-label': 'Türkçe menüsü' });
    if (['olmaz', 'sorun', 'kurulum', 'yenileniyor'].includes(ui.state) && ui.why) { // engel, bekleme ve hata: yalnız nedeni ve çözümü
      p.append(el('div', { class: 'neden' }, ui.why.text), el('div', { class: 'eylem' }, (ui.why.actions || []).map(([t, f], i) => el('button', { type: 'button', class: i ? 'b2' : 'b1', on: { click: () => (open(null), f()) } }, t))), el('div', { class: 'ayrac' }), foot());
      return p;
    }
    const on = running();
    const view = ui.state === 'altyazi' ? 'altyazi' : ui.prefs.view;
    const ch = ui.video?.channel;
    const fav = !!ch && ui.prefs.autoMode !== 'dugme' && ui.prefs.autoChannels.some((c) => c.id === ch.id);
    p.append(
      onoff('Türkçe', status(), on, toggleKeep, true),
      el('div', { class: 'ayrac' }),
      seg('bicim', 'Biçim', [['ses', 'Ses'], ['ikisi', 'Ses ve altyazı'], ['altyazi', 'Yalnız altyazı']], view, (k) => (setPref({ view: k }), showSub(null))),
      ...(on && view !== 'altyazi' && !(preparing() && inAd()) ? [seg('orj', 'Orijinal ses', [['kapali', 'Kapalı'], ['kisik', 'Kısık'], ['orta', 'Orta'], ['yuksek', 'Yüksek']], ui.prefs.origLevel, (k) => setPref({ origLevel: k }))] : []),
      ...(onShorts()
        ? [onoff('Shorts’u hep Türkçe aç', '', ui.prefs.autoShorts, (v) => setPref({ autoShorts: v }))]
        : ch && !ui.video?.music
          ? [onoff('Bu kanalda hep başlat', '', fav, (v) => setPref({ autoChannels: v ? [...ui.prefs.autoChannels.filter((c) => c.id !== ch.id), ch] : ui.prefs.autoChannels.filter((c) => c.id !== ch.id), ...(v && ui.prefs.autoMode === 'dugme' ? { autoMode: 'kanal' } : {}) }))]
          : []),
      go('Ses, altyazı ve dil', '', () => open('ince')),
      el('div', { class: 'ayrac' }),
      foot(),
    );
    return p;
  }
  const head = (t, back) => el('div', { class: 'bas' }, el('button', { type: 'button', 'aria-label': 'Geri', on: { click: () => open(back) } }, icon(I.sol)), t);
  function menuFine() {
    const lv = el('span', { class: 'd' }, `%${ui.prefs.trLevel}`);
    const r = el('input', { type: 'range', class: 'kay', min: 0, max: 150, step: 10, value: ui.prefs.trLevel, 'aria-label': 'Türkçe sesin düzeyi', on: { input: (e) => (lv.textContent = `%${e.target.value}`), change: (e) => setPref({ trLevel: +e.target.value }) } });
    return el('div', { class: 'panel', role: 'group', 'aria-label': 'Ses, altyazı ve dil' }, head('Ses, altyazı ve dil', 'ana'),
      el('div', { class: 'blok' }, el('div', { class: 'ust' }, el('span', {}, 'Türkçe sesin düzeyi'), lv), r),
      seg('boy', 'Altyazı boyu', [['kucuk', 'Küçük'], ['normal', 'Normal'], ['buyuk', 'Büyük'], ['cokbuyuk', 'Çok büyük']], ui.prefs.subSize, (k) => setPref({ subSize: k })),
      onoff('Orijinal cümle de görünsün', '', ui.prefs.subOrig, (v) => (setPref({ subOrig: v }), drawSub())),
      el('div', { class: 'ayrac' }),
      go('Videonun dili', ui.lang ? langName(ui.lang, ui.langName) : 'Otomatik', () => open('dil')));
  }
  function menuLang() {
    const row = ([k, n]) => {
      const i = el('input', { type: 'radio', class: 'radyo', name: 'vdil', on: { change: () => (open(null), note(null), k ? force(k) : auto()) } });
      i.checked = k ? forcedLang === k : !forcedLang;
      return el('label', { class: 'satir' }, i, el('span', { class: 'g' }, k ? langName(k, n) : _('Otomatik') + (ui.lang && !forcedLang ? ` (${langName(ui.lang, ui.langName)})` : '')));
    };
    return el('div', { class: 'panel', role: 'group', 'aria-label': 'Videonun dili' }, head('Videonun dili', 'ince'), row([null, '']), row(LANGS[0]), el('div', { class: 'grupadi' }, 'Deneme aşamasında'), LANGS.slice(1).map(row));
  }
  function open(which, keys) {
    // Aynı anda tek panel: YouTube'un ayar menüsü açıksa önce o kapanır.
    if (which && !ui.panel) $('.ytp-settings-button[aria-expanded="true"]', player())?.click();
    if (which && !ui.video?.channel) DM.videoInfo?.().then((v) => v && v.videoId === DM.videoId?.() && DM.setVideo({ ...ui.video, channel: v.channel, music: !!v.sig?.music }));
    const had = ui.panel;
    ui.panel = which;
    drawButton();
    draw();
    if (which) (side || layer)?.shadowRoot.querySelector('.panel button, .panel input')?.focus({ preventScroll: true });
    else if (had) (keys || onShorts() ? btn?.shadowRoot.querySelector('.menu') || btn?.shadowRoot.querySelector('.ana') : player())?.focus?.({ preventScroll: true }); // klavyeyle kapatan düğmeye döner; fareyle kapatanın boşluk tuşu yine videoyu durdurur
  }
  const ours = (e) => e.composedPath().some((x) => x === layer || x === btn || x === side);
  // Menü açıkken dışarı tıklamak yalnız menüyü kapatır; videoyu durdurmaz (YouTube'un kendi menüsü de böyle).
  let eat = 0;
  document.addEventListener('pointerdown', (e) => {
    if (!ui.panel || ours(e)) return;
    open(null);
    if (e.target.closest?.('.html5-video-container, .html5-main-video') || e.target === player()) eat = Date.now();
  }, true);
  for (const t of ['mousedown', 'mouseup', 'click']) window.addEventListener(t, (e) => {
    if (Date.now() - eat > 700) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (t === 'click') eat = 0;
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !(ui.panel || (ui.note && ours(e)))) return;
    if (ui.panel) {
      e.stopPropagation(); // tam ekrandan çıkmasın, yalnız menü kapansın
      open(ui.panel === 'dil' ? 'ince' : ui.panel === 'ince' ? 'ana' : null, true);
    } else note(null);
  }, true);

  // ---------------------------------------------------------------- bildirim
  // n: { key, text, actions: [[etiket, işlev], …], ms, live } — reklamda ve YouTube menüsü açıkken bekler. live: yazısı sürekli değişir (yüzde);
  // kutu yeniden kurulmaz ve ekran okuyucu her değişikliği okumaz
  let noteTimer = 0;
  function note(n) {
    clearTimeout(noteTimer);
    ui.note = n;
    draw();
  }
  const close = () => note(null);
  const canShow = () => !inAd() && !$('.ytp-settings-button[aria-expanded="true"]', player()) && !ui.panel;

  // ---------------------------------------------------------------- çizim (katman)
  let drawn = '';
  function draw() {
    const r = layer?.shadowRoot;
    if (!r) return;
    const pr = (side || layer).shadowRoot;
    // menü: yalnız içeriği değiştiren bir şey olunca yeniden kurulur; kullanıcı içindeyken satırlar zıplamaz
    const sig = ui.panel ? JSON.stringify([ui.panel, ui.state, ui.why?.key, status(), !!ui.video?.channel, inAd(), isEn()]) : '';
    if (sig !== drawn || (ui.panel && !pr.querySelector('.panel'))) {
      const old = pr.querySelector('.panel');
      const again = !!old && !!ui.panel;
      const idx = again ? [...old.querySelectorAll('button,input')].indexOf(pr.activeElement) : -1;
      old?.remove();
      if (ui.panel) {
        const p = ui.panel === 'dil' ? menuLang() : ui.panel === 'ince' ? menuFine() : menuMain();
        if (again && drawn && JSON.parse(drawn)[0] === ui.panel) p.style.animation = 'none';
        pr.append(p);
        if (idx >= 0) p.querySelectorAll('button,input')[idx]?.focus({ preventScroll: true });
      }
      drawn = sig;
    }
    lift();
    // bildirim
    const n = r.querySelector('.not');
    if (!ui.note || !canShow()) n?.remove();
    else if (n && ui.note.live && n.dataset.live === ui.note.live) n.querySelector('p').textContent = ui.note.text;
    else if (!n || n.dataset.k !== ui.note.text) {
      n?.remove();
      const x = ui.note;
      const box = el('div', { class: 'not' + ((x.actions?.length || 0) > 1 || _(x.text).length > 44 ? ' kat' : ''), role: x.live ? null : 'status', 'data-k': x.text, 'data-live': x.live }, el('p', {}, x.text), (x.actions || []).map(([t, f], i) => el('button', { type: 'button', class: i ? 'b2' : 'b1', on: { click: () => (note(null), f()) } }, t)), el('button', { type: 'button', class: 'x', 'aria-label': 'Kapat', on: { click: close } }, icon(I.x)));
      r.append(box);
      if (x.ms) noteTimer = setTimeout(() => ui.note === x && note(null), x.ms);
    }
    drawHold();
    drawSub();
    fit();
  }

  // Hazırlık: görüntüyü karartmaz, YouTube'un düğmelerini örtmez. İlk 0,6 sn hiç görünmez; sarmada ancak 3 sn'yi geçerse çıkar.
  let holdTimer = 0;
  function drawHold() {
    const r = layer?.shadowRoot;
    if (!r) return;
    const h = r.querySelector('.hazir');
    const wait = ui.started ? 3000 : 600;
    const age = Date.now() - ui.holdAt;
    const show = ui.pct !== null && !inAd() && age >= wait && !$('video', player())?.ended;
    clearTimeout(holdTimer);
    if (ui.pct !== null && age < wait) holdTimer = setTimeout(drawHold, wait - age + 10);
    if (!show) return h?.remove();
    if (!h) r.append(el('div', { class: 'hazir sira', role: 'status' }, mark(28), el('div', {}, ui.started ? 'Buradan hazırlanıyor' : 'Türkçe hazırlanıyor', el('div', { class: 'bant' }, el('i'))), el('button', { type: 'button', on: { click: () => DM.skipHold?.() } }, 'Beklemeden oynat')));
    r.querySelector('.hazir .bant i').style.width = Math.round(100 * ui.pct) + '%';
    fit();
  }

  // ---------------------------------------------------------------- altyazı
  let sub = null; // { t, o }
  let subTimers = [];
  const MAX = 84; // iki satır × 42 harf
  function split(t) { // uzun cümle anlamlı yerden bölünür, parçalar süreyi paylaşır
    const out = [];
    let s = t.trim();
    while (s.length > MAX) {
      const cut = s.slice(0, MAX + 1);
      const i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '), cut.lastIndexOf('; '), cut.lastIndexOf(', '));
      const k = i > MAX * 0.4 ? i + 1 : cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : MAX;
      out.push(s.slice(0, k).trim());
      s = s.slice(k).trim();
    }
    return [...out, s];
  }
  function showSub(m) {
    subTimers.forEach(clearTimeout);
    subTimers = [];
    if (!m?.text) return (sub = null), drawSub();
    const a = split(m.text);
    const b = m.en ? split(m.en) : [];
    const total = m.text.length;
    let at = 0;
    a.forEach((t, i) => {
      const o = b.length <= 1 ? b[0] || null : b[Math.min(b.length - 1, Math.floor((i * b.length) / a.length))];
      const set = () => ((sub = { t, o }), drawSub());
      if (!i) set();
      else subTimers.push(setTimeout(set, at));
      at += (m.dur * 1000 * t.length) / total;
    });
    subTimers.push(setTimeout(() => ((sub = null), drawSub()), Math.max(700, m.dur * 1000 + 250)));
  }
  const ccOn = () => $('.ytp-subtitles-button', player())?.getAttribute('aria-pressed') === 'true';
  function drawSub() {
    const r = layer?.shadowRoot;
    if (!r) return;
    let s = r.querySelector('.sat');
    if (!sub || !subsOn() || inAd()) return s?.remove();
    const orig = ui.prefs.subOrig || ccOn() ? sub.o : null; // YouTube'un altyazısı açıksa orijinal cümle bizim altyazımızın üstünde görünür
    if (!s) {
      s = el('div', { class: 'sat' }, el('div', { class: 'o', lang: 'en' }, el('span')), el('div', { class: 't', lang: 'tr' }, el('span')));
      s.addEventListener('pointerdown', drag);
      s.addEventListener('dblclick', () => setPref({ subY: null }));
      r.append(s);
    }
    s.className = 'sat' + (ui.prefs.subBg === 'golge' ? ' golge' : '') + (ui.prefs.subColor === 'sari' ? ' sarirenk' : '');
    s.querySelector('.o').hidden = !orig;
    s.querySelector('.o').style.display = orig ? '' : 'none';
    s.querySelector('.o span').textContent = orig || '';
    s.querySelector('.t span').textContent = sub.t;
    fit();
  }
  function drag(e) {
    const p = player();
    const s = e.currentTarget;
    const y0 = e.clientY;
    const from = parseFloat(s.style.bottom) || 0;
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.abs(ev.clientY - y0) < 5) return;
      moved = true;
      s.classList.add('tasi');
      ui.prefs.subY = Math.max(0, Math.min(0.88, (from + y0 - ev.clientY) / p.clientHeight));
      fit();
    };
    const up = () => {
      removeEventListener('pointermove', move, true);
      removeEventListener('pointerup', up, true);
      s.classList.remove('tasi');
      if (moved) setPref({ subY: ui.prefs.subY });
      else if (e.detail < 2) $('video', p)?.click(); // altyazıya tıklamak videoya tıklamak gibidir
    };
    addEventListener('pointermove', move, true);
    addEventListener('pointerup', up, true);
  }

  // ---------------------------------------------------------------- eylemler
  let forced = null; // bir kez "yine de" denen şey: dil kodu, 'muzik', 'kendi'
  let forcedLang = null; // kullanıcının bu video için seçtiği dil
  // Türkçe, altyazı düğmesi gibi açık kalan bir seçimdir: araya Türkçe ya da müzik videosu girerse bekler, sonraki uygun videoda sürer.
  let carry = false;
  const RELOAD = { key: 'yenile', text: 'Dubmotion yeniden başladı. Sayfayı yenile.', actions: [['Sayfayı yenile', () => location.reload()]] };
  const RESTART = [['Yeniden başlat', () => start()], ['Sorun bildir', report]];
  async function start(extra = {}) {
    endWait();
    note(null);
    set({ state: 'dil', auto: !!extra.auto, why: null });
    const r = await ask('dub-start', { ...extra, mini: surface() === 'mini' });
    if (r?.ok || ui.state !== 'dil' || r?.error === 'iptal') return;
    if (r?.error === 'mesgul') return set({ state: 'kapali' }); // başka sekmede Türkçe sürüyor: kendiliğinden başlatma onu susturmaz
    if (r?.gone || r === null) return stopWith('sorun', RELOAD);
    if (r?.error === 'yenileniyor') return waitFiles(extra, r);
    if (r?.error === 'kurulum') return stopWith('kurulum', { key: 'kurulum', text: 'Kurulum bitmedi.', actions: [['Kuruluma dön', () => ask('open', { page: 'karsilama' })]] });
    stopWith('sorun', { key: 'baslamadi', text: 'Türkçe başlatılamadı.', actions: [['Yeniden dene', () => start()], ['Sorun bildir', report]] });
  }

  // Ses dosyaları yenileniyor (sw.js renew): basan geri çevrilmez. Ne kadar kaldığını görür, dosyalar hazır olunca Türkçe kendiliğinden başlar.
  // Kendiliğinden başlatmada yalnız düğme değişir, bildirim çıkmaz.
  let files = null; // { extra, hal, yuzde, timer }
  const percent = (n) => (isEn() ? `${n}%` : `%${n}`);
  function filesText(r) {
    const en = isEn();
    if (r.hal === 'duraklatildi') return en ? 'The download of the voice files is paused.' : 'Ses dosyalarının indirmesi duraklatılmış.';
    if (r.hal === 'hata') {
      return {
        sunucu: en ? 'The site the voice files come from isn’t responding right now. We’ll try again shortly.' : 'Ses dosyalarının durduğu site şu an yanıt vermiyor. Birazdan yeniden denenecek.',
        disk: en ? `There’s no room for the voice files. They need about ${r.yerMB} MB of free space.` : `Ses dosyalarına yer yok. Yaklaşık ${r.yerMB} MB boş yer gerekiyor.`,
        bozuk: en ? 'The voice files arrive damaged. A security program or your network may be blocking them.' : 'Ses dosyaları bozuk geliyor. Güvenlik programın ya da ağın engelliyor olabilir.',
      }[r.neden] || (en ? 'The voice files can’t be reached. The download continues when your connection is back.' : 'Ses dosyalarına ulaşılamıyor. Bağlantı gelince indirme devam eder.');
    }
    const min = Math.ceil((r.sn || 0) / 60);
    const when = !min ? (en ? 'when they’re ready' : 'Bitince') : r.sn < 60 ? (en ? 'in less than a minute' : 'Bir dakikadan kısa sürede') : en ? `in about ${min} min` : `Yaklaşık ${min} dakika sonra`;
    return en ? `Voice files are being renewed, ${percent(r.yuzde)}. Turkish starts by itself ${when}.` : `Ses dosyaları yenileniyor, ${percent(r.yuzde)}. ${when} Türkçe kendiliğinden başlar.`;
  }
  function waitFiles(extra, r) {
    endWait();
    const w = (files = { extra, hal: '', yuzde: 0 });
    set({ state: 'yenileniyor', why: { key: 'dosya', text: 'Ses dosyaları yenileniyor. Bitince Türkçe kendiliğinden başlar.', actions: [['Vazgeç', toggle]] } });
    const show = (r) => {
      const changed = w.hal !== r.hal;
      Object.assign(w, { hal: r.hal, yuzde: r.yuzde });
      const again = { hata: ['Yeniden dene', () => poll(true)], duraklatildi: ['Devam et', () => poll(true)] }[r.hal];
      if (!extra.auto && (changed || ui.note?.key === 'dosya')) note({ key: 'dosya', live: r.hal, text: filesText(r), actions: again ? [again] : [] }); // kapatılan bildirim yalnız durum değişince geri gelir
      drawButton();
    };
    const poll = async (press) => {
      clearTimeout(w.timer);
      const r = await ask('renewal', { press });
      if (files !== w) return;
      if (r?.gone) return endWait(), stopWith('sorun', RELOAD);
      if (r?.hal === 'bitti') return endWait(), start(extra);
      if (r?.hal) show(r);
      clearTimeout(w.timer); // düğmeye basınca iki soru üst üste gelebilir; tek sıra sürer
      w.timer = setTimeout(poll, 2000);
    };
    show(r);
    w.timer = setTimeout(poll, 2000);
  }
  function endWait() {
    clearTimeout(files?.timer);
    files = null;
    if (ui.note?.key === 'dosya') note(null);
  }
  /** Beklemekten vazgeçildi; indirme arka planda sürer. */
  function giveUpWait() {
    endWait();
    set({ state: 'kapali', why: null });
  }
  function stopWith(state, why, quiet) {
    set({ state: quiet ? 'kapali' : state, why: quiet ? null : why, pct: null });
    if (!quiet) note(why);
  }
  function toggle() {
    if (ui.panel) open(null);
    carry = false;
    if (running()) {
      ask('dub-stop');
      note(null);
      set({ state: 'kapali', pct: null, why: null });
    } else if (files) giveUpWait();
    else if (ui.state === 'olmaz' && ui.why) note(ui.why);
    else start();
  }
  const toggleKeep = () => { // menünün içinden: menü açık kalır
    carry = false;
    if (running()) {
      ask('dub-stop');
      note(null);
      set({ state: 'kapali', pct: null, why: null });
    } else if (files) giveUpWait();
    else start();
  };
  function force(what) {
    forced = what;
    if (LANGS.some((l) => l[0] === what)) forcedLang = what;
    if (DM.active?.()) DM.forceLang(what);
    else start();
  }
  function auto() {
    forced = forcedLang = null;
    if (DM.active?.()) DM.forceLang('auto');
  }
  function set(o) {
    const before = ui.state;
    Object.assign(ui, o);
    if (o.state && o.state !== before) {
      if (!running()) (ui.started = false), (ui.liveEdge = false);
      if (o.state === 'acik' || o.state === 'altyazi') {
        ui.started = true;
        forced = null;
        if (!ui.prefs.tips?.acik && ui.prefs.view === 'ses') {
          setPref({ tips: { ...ui.prefs.tips, acik: 1 } });
          note({ key: 'ipucu', text: 'Türkçe açık. Orijinal sesi buradan ayarlayabilirsin.', ms: 6000 });
        } else if (ui.note?.key === 'uzun') note(null);
      }
      if (preparing() && !(before === 'dil' || before === 'hazirlaniyor')) ui.since = Date.now();
      const say = { hazirlaniyor: 'Türkçe hazırlanıyor', acik: 'Türkçe açık', altyazi: 'Türkçe altyazı açık', yenileniyor: 'Ses dosyaları yenileniyor', kapali: 'Türkçe kapalı' }[ui.state];
      const sr = layer?.shadowRoot.querySelector('.sr');
      if (sr && say && before !== ui.state) sr.textContent = _(say);
      ask('session', { session: { state: ui.state, lang: ui.lang, langName: ui.langName, text: _(ui.why?.text || '') } });
    }
    drawButton();
    draw();
  }

  // Dil kapısının ve oturumun bildirdikleri (offscreen → köprü → burası)
  DM.onLang = (m) => {
    const now = DM.videoId?.();
    if (m.videoId && now && m.videoId !== now && m.why !== 'bozuk') return; // önceki videonun haberi (motorun bozulması videoya bağlı değil)
    const name = langName(m.lang, m.name);
    const en = isEn();
    if (m.state === 'uygun') return set({ state: 'hazirlaniyor', lang: m.lang, langName: m.name, why: null });
    if (m.state === 'dinleniyor') return set({ state: 'dil' });
    if (m.state === 'yalniz-altyazi') {
      if (m.why === 'cihaz') note({ key: 'cihaz', text: 'Bu bilgisayarın ekran kartı sese yetmiyor. Türkçe altyazı gösteriliyor.', ms: 8000 });
      return;
    }
    if (m.state === 'yavas') return note({ key: 'yavas', text: 'Bilgisayarın Türkçe sese yetişemiyor.', actions: [['Altyazıya geç', () => setPref({ view: 'altyazi' })]] });
    if (forced === 'muzik' || forced === 'kendi') {
      if (m.state === 'muzik' || m.state === 'kendi-sesi') return DM.forceLang(m.state === 'muzik' ? 'muzik' : 'kendi');
      forced = null;
    }
    if (forced && !['cihaz', 'hata', 'ceviri', 'servis-gerek'].includes(m.state)) return DM.forceLang(forced);
    const pickLang = ['Dil yanlış', () => open('dil')];
    const T = {
      zaten: ['olmaz', 'Bu video zaten Türkçe.', [pickLang]],
      'kendi-sesi': m.now ? ['olmaz', 'Bu video kendi Türkçe sesiyle oynuyor.', [['Dubmotion ile dinle', () => force('kendi')]]] : ['olmaz', 'Bu videonun kendi Türkçe sesi var.', [['Onu aç', () => document.dispatchEvent(new CustomEvent('dublaj:tr-track'))], ['Dubmotion ile dinle', () => force('kendi')]]],
      desteklenmiyor: ['olmaz', en ? `This video is in ${name}. We can’t translate it yet.` : `Bu video ${name}. Bu dili henüz çeviremiyoruz.`, [pickLang]],
      kapali: ['kapali', en ? `This video is in ${name}, which is experimental.` : `Bu video ${name}, deneme aşamasında.`, [['Yine de dinle', () => (setPref({ langs: [...new Set([...ui.prefs.langs, m.lang])] }), force(m.lang))]]],
      'servis-gerek': ['olmaz', en ? `${name} needs a free service.` : `${name} için ücretsiz bir servis gerekiyor.`, [['Servis bağla', () => ask('open', { page: 'ayarlar', section: 'yaziya' })]]],
      'emin-degil': ['kapali', 'Videonun dilini anlayamadım.', [['Dili seç', () => open('dil')]]],
      muzik: ['olmaz', 'Müzikte dublaj kapalı.', [['Yine de dinle', () => force('muzik')]]],
      canli: ['olmaz', 'Bu yayının sesi önceden gelmiyor, Türkçe yetişemez.', []],
      // Brave'de tarayıcının çevirmeni hiç yok: inecek paket de yok, tek yol bir servis (tarayici-test.mjs)
      ceviri: m.lang && m.lang !== 'en'
        ? ['olmaz', en ? `${name} needs a free translation service.` : `${name} için ücretsiz bir çeviri servisi gerekiyor.`, [['Servis bağla', () => ask('open', { page: 'ayarlar', section: 'ceviri' })]]]
        : 'Translator' in globalThis
        ? ['kurulum', 'Türkçe çeviri paketi eksik. Tarayıcın bir kez indirecek.', [['İndir', getMtPack]]]
        : ['kurulum', 'Bu tarayıcının kendi çevirmeni yok. Ücretsiz bir çeviri servisi bağla.', [['Servis bağla', () => ask('open', { page: 'ayarlar', section: 'ceviri' })]]],
      hata: m.why === 'bozuk' ? ['sorun', 'Türkçe durdu, kendiliğinden düzelmedi.', RESTART] : ['sorun', ui.started ? 'Türkçe ses durdu.' : 'Türkçe başlatılamadı.', [['Yeniden dene', () => start()], ['Sorun bildir', report]]],
    }[m.state];
    if (!T) return;
    ask('dub-stop');
    Object.assign(ui, { lang: m.lang || null, langName: m.name || '' });
    stopWith(T[0], { key: m.state, text: T[1], actions: T[2], ms: T[2].length ? 0 : 6000 }, ui.auto && !['hata', 'ceviri'].includes(m.state)); // kendiliğinden başlatmada uyarı çıkmaz
  };
  // Chrome'un çeviri paketi: indirme yalnız kullanıcı tıklamasıyla başlatılabiliyor.
  function getMtPack() {
    note({ key: 'iniyor', text: 'Çeviri paketi iniyor.' });
    const p = 'Translator' in self ? Translator.create({ sourceLanguage: 'en', targetLanguage: 'tr' }) : Promise.reject(new Error('yok'));
    p.then((t) => (t.destroy?.(), start()), () => stopWith('kurulum', { key: 'ceviri', text: 'Çeviri paketi inmedi. İnternet bağlantını kontrol et.', actions: [['Yeniden dene', getMtPack]] }));
  }
  DM.onLiveEdge = (back) => {
    if (!running()) return;
    ui.liveEdge = true;
    note({ key: 'canli', text: 'Canlıya döndün. Türkçe 30 saniye geriden gelir.', actions: [['30 saniye geri al', () => ((ui.liveEdge = false), back())]] });
  };
  DM.onLiveBack = () => (ui.liveEdge = false);
  DM.onState = (s) => running() && ['hazirlaniyor', 'acik', 'altyazi'].includes(s) && set({ state: s });
  DM.onHold = (pct) => { // null: hazırlık bitti
    if (pct === null && ui.pct === null) return;
    if (pct !== null && ui.pct === null) ui.holdAt = Date.now();
    ui.pct = pct;
    drawButton();
    drawHold();
  };
  DM.onSub = showSub;
  DM.onVideo = (v) => { // başka videoya geçildi: önceki videonun hiçbir izi kalmaz
    carry = running();
    Object.assign(ui, { video: v, lang: null, langName: '', why: null, started: false, liveEdge: false, pct: null });
    forced = forcedLang = null;
    showSub(null);
    note(null);
    set({ state: running() ? 'dil' : 'kapali' });
  };
  DM.setVideo = (v) => ((ui.video = v), draw());
  DM.onStop = () => {
    showSub(null);
    if (running()) set({ state: 'kapali', pct: null });
    else if (files) giveUpWait(); // başka sekmede Türkçe başlatıldı
    else DM.onHold(null);
  };
  // Motorla bağlantı kendiliğinden koptu (köprü söyler). gone: eklenti yenilendi ya da kapandı; bu sekmedeki düğme sayfa yenilenmeden çalışamaz.
  DM.onLost = (gone) => {
    if (running()) return; // bu arada yeniden başlatıldı
    stopWith('sorun', gone ? RELOAD : { key: 'koptu', text: 'Türkçe beklenmedik şekilde durdu.', actions: RESTART });
  };
  DM.note = (text, buttons) => note({ key: 'kopru', text, actions: buttons });
  DM.closeNote = close;

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m?.target !== 'page') return;
    if (m.type === 'where') { // araç çubuğu penceresi soruyor: hangi video, kaçıncı saniye
      const v = $('video', player());
      const mini = surface() === 'mini';
      reply({ id: isVideoPage() || mini ? DM.videoId?.() || null : null, mini, t: v ? Math.floor(v.currentTime) : null, title: mini ? $('.ytdMiniplayerInfoBarTitle, ytd-miniplayer .title')?.textContent?.trim() || '' : '' });
      return;
    }
    if (m.type === 'prefs') {
      const same = JSON.stringify({ ...ui.prefs, ...m.prefs }) === JSON.stringify(ui.prefs); // kendi değişikliğimizin yankısı: menü yeniden kurulmaz, odak kaybolmaz
      Object.assign(ui.prefs, m.prefs);
      if (same) return;
      drawn = ui.panel ? '' : drawn;
      drawButton();
      draw();
    }
    if (m.type === 'toggle') toggle(); // klavye kısayolu
    if (m.type === 'ui-start') {
      if (!running()) start();
      reply({ ok: true });
    }
    const n = { groq: 'Groq', gemini: 'Gemini', deepl: 'DeepL', cloudflare: 'Cloudflare' }[m.provider] || '';
    if (m.type === 'quota-out') note({ key: 'hak', text: isEn() ? `Your ${n} allowance has run out for now. Turkish continues.` : `${n} hakkın şimdilik bitti. Türkçe sürüyor.`, ms: 8000 });
    if (m.type === 'key-bad') {
      note({ key: 'anahtar', text: isEn() ? `Your ${n} key no longer works. Turkish continues.` : `${n} anahtarın artık çalışmıyor. Türkçe sürüyor.`, actions: [['Düzelt', () => ask('open', { page: 'ayarlar', section: 'ceviri' })]] });
    }
  });

  // ---------------------------------------------------------------- sayfa geçişleri ve kendiliğinden başlatma
  let seen = null;
  async function tick() {
    mount();
    const id = isVideoPage() ? new URLSearchParams(location.search).get('v') || location.pathname.split('/')[2] || '' : seen;
    if (id !== seen) {
      seen = id;
      if (files && !files.extra.auto) Object.assign(ui, { video: null, lang: null, langName: '' }); // dosyaları bekleyen: hazır olunca o an açık olan videoda başlar
      else if (!running()) {
        endWait();
        // önceki videodan hiçbir şey kalmaz: engel düğmeyi kilitlemesin, kanal anahtarı yanlış kanalı kaydetmesin
        Object.assign(ui, { why: null, video: null, lang: null, langName: '' });
        forced = forcedLang = null;
        note(null);
        set({ state: 'kapali' });
      }
      if (id) autoStart(id);
    }
    if (preparing() && !inAd()) {
      if (Date.now() - ui.since > 30000 && !ui.note) note({ key: 'uzun', text: 'Beklenenden uzun sürüyor.', actions: [['Vazgeç', toggle]] });
    } else if (inAd()) ui.since = Date.now(); // reklam süresi beklemeden sayılmaz
    if (ui.note && !layer?.shadowRoot.querySelector('.not') && canShow()) draw();
    if (ui.panel) fit();
    // Küçük oynatıcı kapatıldıysa ya da videosuz sayfaya geçildiyse oturum da biter.
    if (!surface() && !isVideoPage()) carry = false;
    if ((running() || files) && !surface()) {
      if (++gone >= 8) (gone = 0), toggle();
    } else gone = 0;
  }
  let gone = 0;
  let waiting = null;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !waiting) return;
    const id = waiting;
    waiting = null;
    if (id === seen && !running()) autoStart(id);
  });
  async function autoStart(id) {
    const p = await ask('prefs');
    if (p && !p.gone) Object.assign(ui.prefs, p);
    drawButton();
    if (p?.firstVideo) return void start(); // kurulumun sonunda "İlk videoyu Türkçe izle"
    if (running() || files || seen !== id) return;
    if (carry) return void start({ auto: true });
    if (document.visibilityState !== 'visible') return void (waiting = id); // arka sekmede başlamaz; sekme öne gelince denenir
    if (onShorts()) return void (ui.prefs.autoShorts && start({ auto: true }));
    if (ui.prefs.autoMode === 'dugme') return;
    const v = await DM.videoInfo?.();
    if (!v || seen !== id || running()) return;
    ui.video = { ...ui.video, ...v };
    const fav = v.channel && ui.prefs.autoChannels.some((c) => c.id === v.channel.id);
    if (fav || ui.prefs.autoMode === 'hepsi') start({ auto: true, langs: fav ? ui.prefs.langs : ui.prefs.autoLangs });
  }
  // Menü açıkken oynatıcı kendi düğmelerini gizlemesin (kapsülümüz de orada)
  setInterval(() => {
    const p = ui.panel && !side ? player() : null;
    if (!p) return;
    const q = p.getBoundingClientRect();
    p.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: q.x + q.width - 60 - (Date.now() % 2), clientY: q.y + q.height - 60 }));
  }, 1000);
  // Mini oynatıcıda düğme yalnız üzerine gelince ya da Türkçe açıkken görünür
  document.addEventListener('pointermove', (e) => {
    if (kind() !== 'mini' || !btn) return;
    const q = player()?.getBoundingClientRect();
    btn.shadowRoot.querySelector('.mini')?.classList.toggle('gor', !!q && e.clientX > q.left && e.clientX < q.right && e.clientY > q.top && e.clientY < q.bottom);
  }, { passive: true });
  // Türkçe altyazımız görünürken YouTube'un altyazısı gizlenir; orijinal cümleyi biz üstte gösteririz (iki altyazı çakışmasın).
  const hideCc = document.createElement('style');
  hideCc.textContent = '.dubmotion-altyazi .ytp-caption-window-container{visibility:hidden!important}';
  document.documentElement.append(hideCc);
  setInterval(() => document.documentElement.classList.toggle('dubmotion-altyazi', subsOn() && !inAd() && (ui.state === 'acik' || ui.state === 'altyazi')), 400);
  setInterval(tick, 500);
  tick();
})();
