// Dubmotion servis çalışanı: dublajı başlatır/durdurur, ekranların sorularını cevaplar (sözleşme: docs/ARCHITECTURE.md), kalan hakkı sayar.
const slog = (...a) => console.log('[sw]', ...a);
let readyResolve = null;
const sessions = new Map(); // sekme → { state, lang, langName, text }

// Anahtarlar yalnızca uzantının güvenilir bağlamlarında okunur; YouTube sayfası ve içerik betikleri okuyamaz.
chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch?.(() => {});
// autoMode: 'dugme' | 'kanal' | 'hepsi' · view: 'ses' | 'ikisi' | 'altyazi' · subY: altyazının alttan yeri (oran) ya da null
const PREFS = { langs: ['en'], autoMode: 'dugme', autoLangs: ['en'], autoChannels: [], autoShorts: false, view: 'ses', subSize: 'normal', subBg: 'kutu', subColor: 'beyaz', subY: null, subOrig: false, tips: {}, voice: 'auto', trLevel: 100, origLevel: 'kisik', theme: 'auto', uiLang: 'tr' };
const prefs = () => chrome.storage.local.get(PREFS);

// ---------------------------------------------------------------- servis anahtarları
// Depoda şifreli durur: { s: base64(iv + şifreli metin), son: son 4 harf }. Şifreleyen anahtar dışa aktarılamaz ve IndexedDB'dedir (AES-GCM).
// Sınırı: kilidi açan anahtar da aynı Chrome profilindedir. Düz yazı arayan programlara ve yanlışlıkla paylaşmaya karşı korur; profil klasörünün
// tamamını ele geçirene karşı korumaz.
let vaultKey = null;
const vault = () =>
  (vaultKey ||= new Promise((res, rej) => {
    const o = indexedDB.open('kasa', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('k');
    o.onerror = () => rej(o.error);
    o.onsuccess = async () => {
      try {
        const db = o.result;
        const get = () => new Promise((a, b) => { const q = db.transaction('k').objectStore('k').get('aes'); q.onsuccess = () => a(q.result); q.onerror = () => b(q.error); });
        let k = await get();
        if (!k) {
          k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
          await new Promise((a, b) => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').add(k, 'aes'); t.oncomplete = a; t.onerror = t.onabort = () => b(t.error); });
        }
        res(k);
      } catch (e) {
        rej(e);
      }
    };
  }).catch((e) => ((vaultKey = null), Promise.reject(e))));
async function seal(text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vault(), new TextEncoder().encode(text)));
  return { s: btoa(String.fromCharCode(...iv, ...c)), son: text.slice(-4) };
}
async function unseal(v) {
  if (!v || typeof v === 'string') return v || '';
  try {
    const b = Uint8Array.from(atob(v.s), (x) => x.charCodeAt(0));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await vault(), b.slice(12)));
  } catch {
    return ''; // şifre anahtarı kaybolmuş (IndexedDB silinmiş): servis bağlı değil sayılır
  }
}
const openKeys = async (raw) => Object.fromEntries(await Promise.all(Object.entries(raw || {}).map(async ([k, v]) => [k, await unseal(v)])));
async function saveKey(provider, key) {
  const { cloudKeys = {} } = await chrome.storage.local.get('cloudKeys');
  if (key) cloudKeys[provider] = await seal(String(key).trim());
  else delete cloudKeys[provider];
  await chrome.storage.local.set({ cloudKeys, ...(key ? { cloudOn: true } : {}) });
  await clearBad(provider);
  return { ok: true };
}
// Düz yazılmış anahtar bulunursa (eski sürüm, deneme betiği) yerinde şifrelenir.
async function sealPlain(raw) {
  if (!Object.values(raw || {}).some((v) => v && typeof v === 'string')) return false;
  await chrome.storage.local.set({ cloudKeys: Object.fromEntries(await Promise.all(Object.entries(raw).filter(([, v]) => v).map(async ([k, v]) => [k, typeof v === 'string' ? await seal(v) : v]))) });
  return true;
}
chrome.storage.local.get('cloudKeys').then((x) => sealPlain(x.cloudKeys)).catch((e) => slog('anahtar şifrelenemedi', e?.name));

const browserVersion = () => /Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent)?.[1] || '?'; // 32 bitlik sesin hatırlandığı sürüm: tarayıcı güncellenince 16 bitlik yeniden denenir
async function settings() {
  const { cloudOn = true, cloudKeys = {}, setup = {}, voice32 } = await chrome.storage.local.get(['cloudOn', 'cloudKeys', 'setup', 'voice32']);
  const p = await prefs();
  return { ...p, voice32: voice32 === browserVersion(), ramGB: await ramGB(), cloudOn, cloudKeys: await openKeys(cloudKeys), setup: { mode: setup.mode } };
}
async function ramGB() {
  try {
    return Math.round(((await chrome.system.memory.getInfo()).capacity / 2 ** 30) * 10) / 10;
  } catch {
    return null;
  }
}

// Aynı anda gelen istekler tek açılışı bekler. (Hata: Chrome yeni açılınca sayfa motoru önden yüklerken kullanıcı hemen basarsa ikinci
// istek "Only a single offscreen document" alıyor, "Türkçe başlatılamadı" çıkıyordu.)
let opening = null;
const ensureOffscreen = () => (opening ||= openOffscreen().finally(() => (opening = null)));
async function openOffscreen() {
  const ctxs = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (ctxs.length) return;
  const ready = new Promise((r) => (readyResolve = r));
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['AUDIO_PLAYBACK', 'WORKERS'],
      justification: 'Türkçe sesi cihaz üzerinde üretip videoyla aynı anda çalmak',
    });
  } catch (e) {
    if (!/single offscreen/i.test(e?.message || '')) throw e; // uyuyup uyanan servis çalışanı: önceki açılış hâlâ sürüyor
  }
  await Promise.race([ready, new Promise((r) => setTimeout(r, 3000))]);
}
const toOff = (m) => chrome.runtime.sendMessage({ target: 'offscreen', ...m }).catch(() => null);
const toPage = (tabId, m) => chrome.tabs.sendMessage(tabId, { target: 'page', ...m }).catch(() => null);
const toUi = (m) => chrome.runtime.sendMessage({ target: 'ui', ...m }).catch(() => null);

// ---------------------------------------------------------------- dublajı başlat / durdur
// Aç-kapa yarışı: başlatma birkaç adımdır; arada "kapat" gelirse yarım kalan başlatma sürmez (eskiden 8 sn sonra kendiliğinden başlıyordu).
const wanted = new Map(); // sekme → son başlatma isteği
let startSeq = 0;
// Teknik kayda yalnız videonun adresi girer: arama sözü, oynatma listesi gibi ekler çıkarılır.
const videoUrl = (u) => {
  try {
    const x = new URL(u);
    const v = x.searchParams.get('v');
    return x.origin + (v ? '/watch?v=' + v : /^\/(shorts|live)\//.test(x.pathname) ? x.pathname : '/');
  } catch {
    return '';
  }
};
async function begin(tab, { langs, auto } = {}) {
  // Kendiliğinden başlatma, başka sekmede süren Türkçeyi susturmaz.
  if (auto && [...sessions.keys()].some((id) => id !== tab.id)) return { ok: false, error: 'mesgul' };
  const seq = ++startSeq;
  wanted.set(tab.id, seq);
  const off_ = () => wanted.get(tab.id) !== seq;
  for (const id of sessions.keys()) if (id !== tab.id) await end(id); // aynı anda tek sekme
  const { setup = {} } = await chrome.storage.local.get('setup');
  if (!(await off('ready', { mode: setup.mode }))) {
    if (!setup.done) return { ok: false, error: 'kurulum' };
    const r = await renew(!auto); // kurulum bitmişti, dosyalar yenileniyor: sayfa yüzdeyi gösterir, hazır olunca kendiliğinden yeniden ister
    return { ok: false, error: r ? 'yenileniyor' : 'hata', ...r };
  }
  const st = await settings();
  if (langs?.length) st.langs = langs;
  if (off_()) return { ok: false, error: 'iptal' };
  await toOff({ type: 'tab-muted', tabId: tab.id, muted: !!(await chrome.tabs.get(tab.id).catch(() => tab)).mutedInfo?.muted });
  await toOff({ type: 'start', streamId: null, info: { url: videoUrl(tab.url) }, settings: st });
  if (off_()) return { ok: false, error: 'iptal' };
  await toPage(tab.id, { type: 'dub-start' });
  return { ok: true };
}
async function end(tabId) {
  wanted.delete(tabId);
  setSession(tabId, { state: 'kapali' });
  await toPage(tabId, { type: 'dub-stop' });
  await toOff({ type: 'stop' });
  return { ok: true };
}
// Türkçe ses sekmeden değil arka plandan çalar: Chrome'da sekme susturulunca o da sussun. Dinleyici en üstte eklenir ki uyumuş servis çalışanı da
// uyansın (oturumlar yalnız bellekte, uykudan sonra bilinmez); Türkçe kapalıyken kaldırılır, yoksa her sekmenin her yüklenişi bizi uyandırırdı.
const onMuted = (tabId, ch) => void (ch.mutedInfo && toOff({ type: 'tab-muted', tabId, muted: ch.mutedInfo.muted }));
const watchMute = (on) => chrome.tabs.onUpdated[on ? 'addListener' : 'removeListener'](onMuted);
watchMute(true);
chrome.storage.session.get('dinleniyor').then((x) => x.dinleniyor || sessions.size || watchMute(false));
function setSession(tabId, s) {
  if (s.state === 'kapali') sessions.delete(tabId);
  else sessions.set(tabId, s);
  watchMute(sessions.size > 0);
  chrome.storage.session.set({ dinleniyor: sessions.size > 0 });
  const on = s.state === 'acik' || s.state === 'altyazi';
  const f = on ? 'simge-acik' : 'simge';
  chrome.action.setIcon({ tabId, path: { 16: `icons/${f}-16.png`, 32: `icons/${f}-32.png` } }).catch(() => {});
  toUi({ type: 'session', tabId, session: s });
}
chrome.tabs.onRemoved.addListener((id) => {
  if (!sessions.has(id)) return;
  setSession(id, { state: 'kapali' });
  toOff({ type: 'stop' });
});
chrome.commands?.onCommand.addListener(async (c, tab) => {
  if (c === 'dublaj-ac-kapa' && tab?.id) toPage(tab.id, { type: 'toggle' });
});
// Yarım kalan indirme Chrome açılınca kendiliğinden sürsün (arka plan belgesi açılınca kuyruğu kendi okur).
chrome.runtime.onStartup.addListener(async () => {
  const { setup = {}, yenileme } = await chrome.storage.local.get(['setup', 'yenileme']);
  if (yenileme) renew().catch(() => {});
  else if (setup.mode && !setup.done) off('packs').catch(() => {});
});
// Kurulumu bitmiş kişide zorunlu bir dosya eksikse bu "kurulum bitmedi" değildir: güncelleme dosyaları yenilemiştir (1.0.0'da eklentinin
// içindeydiler, 1.0.1'den beri iniyorlar) ya da depo silinmiştir. İndirme kendiliğinden başlar, ekranlar "Ses dosyaları yenileniyor" der.
// Depodaki 'yenileme' iş bitene kadar durur: sayfalar ona bakar, Chrome ve YouTube sayfası açılınca indirme ondan sürer.
const missing = (l, mode) => l.filter((p) => p.required && p.state !== 'var' && !(mode === 'altyazi' && /^ses/.test(p.id)));
/** Eksik yoksa null, varsa { hal: 'iniyor' | 'duraklatildi' | 'hata', yuzde, sn, neden, yerMB }. press: kullanıcı istedi, duraklatılmış indirme de sürer. */
async function renew(press) {
  const { setup = {}, yenileme } = await chrome.storage.local.get(['setup', 'yenileme']);
  let l = setup.done ? await off('packs') : null;
  if (!l) return null;
  let need = missing(l, setup.mode);
  if (!need.length) {
    if (yenileme) await chrome.storage.local.remove('yenileme');
    return null;
  }
  if (!yenileme) await chrome.storage.local.set({ yenileme: true });
  const is = (...states) => need.some((p) => states.includes(p.state));
  if (press ? is('yok', 'hata', 'duraklatildi') : is('yok') && !is('duraklatildi')) {
    await off('pack-get', { ids: need.map((p) => p.id) });
    l = (await off('packs')) || l;
    need = missing(l, setup.mode);
  }
  const all = l.filter((p) => p.required && !(setup.mode === 'altyazi' && /^ses/.test(p.id)));
  const [bytes, got] = ['bytes', 'got'].map((k) => all.reduce((n, p) => n + p[k], 0));
  const speed = Math.max(0, ...need.map((p) => p.hiz || 0));
  const stuck = need.find((p) => p.state === 'hata');
  return { hal: is('iniyor', 'dogrulaniyor') ? 'iniyor' : stuck ? 'hata' : is('duraklatildi') ? 'duraklatildi' : 'iniyor', yuzde: Math.min(99, Math.floor((100 * got) / bytes)), sn: speed ? Math.ceil((bytes - got) / speed) : null, neden: stuck?.neden, yerMB: stuck?.yerMB };
}
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const { setup = {} } = await chrome.storage.local.get('setup');
  if (reason === 'update' && setup.done) return void renew().catch(() => {});
  if (reason !== 'install' || setup.done || setup.opened) return;
  await chrome.storage.local.set({ setup: { ...setup, done: false, opened: true } });
  openPage('karsilama');
});
// Kaldırınca Chrome'un açtığı sayfa: neyin ters gittiğini söylemek isteyen için. Adreste yalnız sürüm vardır, başka hiçbir şey gitmez.
const SITE = 'https://cebersaban44-rgb.github.io/dubmotion/';
const SITE_ACIK = true; // false: hiçbir şey açılmaz, ayarlardaki cümlesi de görünmez
const uninstallPage = async () => {
  const { uiLang } = await prefs();
  await chrome.runtime.setUninstallURL(SITE_ACIK ? `${SITE}${uiLang === 'en' ? 'en/uninstalled/' : 'kaldirildi/'}?v=${chrome.runtime.getManifest().version}` : '');
};
chrome.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
  uninstallPage().catch(() => {});
  // Haberi görülen son sürüm (ui/api.js yenilikSurumu bakar). Yeni kuran, kurduğu sürümü görmüş sayılır: ona haber hiç çıkmaz.
  const { yenilik } = await chrome.storage.local.get('yenilik');
  if (reason === 'install') await chrome.storage.local.set({ yenilik: { gorulen: chrome.runtime.getManifest().version } });
  else if (reason === 'update' && previousVersion && !yenilik) await chrome.storage.local.set({ yenilik: { gorulen: previousVersion } });
});
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.uiLang) uninstallPage().catch(() => {});
});
const openPage = (page, section) => chrome.tabs.create({ url: chrome.runtime.getURL(`ui/${page === 'karsilama' ? 'karsilama' : 'ayarlar'}.html${section ? '#' + section : ''}`) });

// Ayar değişince çalışan motora ve açık sayfalara bildir.
chrome.storage.onChanged.addListener(async (ch, area) => {
  if (area === 'local' && ch.diag && !Object.keys(ch.diag.newValue || {}).length) toOff({ type: 'forget' }); // kayıt silindi
  if (area !== 'local' || !Object.keys(ch).some((k) => k in PREFS || k === 'cloudOn' || k === 'cloudKeys')) return;
  if (ch.cloudKeys?.newValue && (await sealPlain(ch.cloudKeys.newValue).catch(() => false))) return; // şifrelenmiş hâli bu dinleyiciyi yeniden çağırır
  const ctxs = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (ctxs.length) toOff({ type: 'settings', settings: await settings() });
  const p = await prefs();
  for (const t of await chrome.tabs.query({ url: 'https://www.youtube.com/*' })) toPage(t.id, { type: 'prefs', prefs: p });
});

// ---------------------------------------------------------------- kalan hak
// Motor her bulut isteğinden sonra bildirir (type 'use'). Groq kalan isteği kendisi söyler ve azar azar geri verir; DeepL ayrı adresten
// kesin sayı verir; Gemini ve Cloudflare hiçbir şey söylemez, biz sayarız (tahmini).
// Kurulumdan sonra açılan ilk video: kısa, tek konuşmacı, net İngilizce, elle yazılmış altyazılı
const FIRST_VIDEO = 'https://www.youtube.com/watch?v=arj7oStGLkU';
const PER_MIN = { asrReq: 1.9, chars: 860, mtReq: 0.9, neurons: 46.63 }; // bir dakikalık videonun ortalama tüketimi (kendi ölçümlerimiz, fiyat listesi)
const GEMINI = { gemini_flash: 20, gemini_lite: 500 };
const pacificDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
const utcDay = () => new Date().toISOString().slice(0, 10);
const ownerOf = (id) => (id.startsWith('cf') ? 'cloudflare' : id.split('_')[0]);
const clearBad = (provider) => (useQueue = useQueue.then(async () => {
  const { usage = {} } = await chrome.storage.local.get('usage');
  for (const id of Object.keys(usage)) if (ownerOf(id) === provider) delete usage[id].bad;
  await chrome.storage.local.set({ usage });
}).catch(() => {}));
let useQueue = Promise.resolve();
const recordUse = (items) =>
  (useQueue = useQueue.then(async () => {
    const { usage = {} } = await chrome.storage.local.get('usage');
    for (const it of items) {
      const u = (usage[it.id] ||= {});
      const day = it.id.startsWith('gemini') ? pacificDay() : utcDay();
      if (u.day !== day) Object.assign(u, { day, req: 0, sec: 0, chars: 0, out: false });
      u.req += it.req || 0;
      u.sec += it.sec || 0;
      u.chars += it.chars || 0;
      if (Number.isFinite(it.rem)) Object.assign(u, { rem: it.rem, limit: it.limit || u.limit || 100, at: Date.now() });
      if (it.out) u.out = true; // servis "günlük hak bitti" dedi
      if (it.bad && !u.bad) { // servis anahtarı kabul etmiyor (silinmiş, süresi dolmuş): izleyene bir kez söylenir, kartta yazar
        u.bad = Date.now();
        for (const id of sessions.keys()) toPage(id, { type: 'key-bad', provider: ownerOf(it.id) });
      }
    }
    // Hak video ortasında bittiyse izleyene günde bir kez söylenir (eskiden çeviri sessizce değişiyordu).
    const today = utcDay();
    const done = { groq: ['groq_turbo', 'groq_large'].every((k) => usage[k] && groqLeft(usage[k]) < 1), deepl: !!usage.deepl?.out };
    usage.told ||= {};
    for (const [provider, over] of Object.entries(done)) {
      if (!over || usage.told[provider] === today || !items.some((x) => ownerOf(x.id) === provider)) continue;
      usage.told[provider] = today;
      for (const id of sessions.keys()) toPage(id, { type: 'quota-out', provider });
    }
    await chrome.storage.local.set({ usage });
  }).catch(() => {}));
const groqLeft = (u) => (Number.isFinite(u?.rem) ? Math.min(u.limit, u.rem + (Date.now() - u.at) / (86400e3 / u.limit)) : 100);
async function deeplUsage(key) {
  const r = await fetch('https://api-free.deepl.com/v2/usage', { headers: { Authorization: 'DeepL-Auth-Key ' + key } });
  if (!r.ok) throw Object.assign(new Error('deepl'), { status: r.status });
  return r.json();
}
// n: kalan dakika, tam: dolu hakkın dakikası (çubuk için). İki saatten azsa dakika, çoksa saat yazılır; hep aşağı yuvarlanır.
const mins = (n, exact, tam) => {
  const h = (tam ?? n) >= 240 && n >= 120;
  return { value: h ? Math.floor(n / 60) : Math.floor(n / 5) * 5, full: tam ? (h ? tam / 60 : tam) : undefined, unit: h ? 'saat' : 'dk', exact };
};
async function usage() {
  const { usage: U = {}, cloudKeys = {}, cloudOn = true } = await chrome.storage.local.get(['usage', 'cloudKeys', 'cloudOn']);
  const K = await openKeys(cloudKeys);
  const g = (id, day) => (U[id]?.day === day ? U[id] : {});
  const out = [];
  {
    // Groq kalan hakkı ancak bir istekten sonra söyler; söylemediği model dolu varsayılır ve sonuç "tahmini" olur (105 → 50 dk zıplamasının nedeni buydu).
    const a = groqLeft(U.groq_turbo);
    const b = groqLeft(U.groq_large);
    out.push({ provider: 'groq', connected: !!K.groq, left: K.groq ? mins((a + b) / PER_MIN.asrReq, Number.isFinite(U.groq_turbo?.rem) && Number.isFinite(U.groq_large?.rem), 200 / PER_MIN.asrReq) : null, resets: null, raw: [{ label: 'whisper-large-v3-turbo', value: `${Math.floor(a)} / ${U.groq_turbo?.limit || 100}` }, { label: 'whisper-large-v3', value: `${Math.floor(b)} / ${U.groq_large?.limit || 100}` }] });
  }
  {
    let left = null;
    let raw = [];
    if (K.deepl && cloudOn !== false) { // servisler kapalıyken hiçbir servise soru gitmez
      try {
        const d = await deeplUsage(K.deepl);
        left = mins(Math.max(0, d.character_limit - d.character_count) / PER_MIN.chars, true, d.character_limit / PER_MIN.chars);
        raw = [{ label: 'karakter', value: `${d.character_count.toLocaleString('tr')} / ${d.character_limit.toLocaleString('tr')}` }];
      } catch {}
    }
    out.push({ provider: 'deepl', connected: !!K.deepl, left, resets: null, raw });
  }
  {
    const d = pacificDay();
    const n = Object.entries(GEMINI).map(([id, lim]) => [id, g(id, d).out ? 0 : Math.max(0, lim - (g(id, d).req || 0)), lim]);
    out.push({ provider: 'gemini', connected: !!K.gemini, left: K.gemini ? mins(n.reduce((s, x) => s + x[1], 0) / PER_MIN.mtReq, false, 520 / PER_MIN.mtReq) : null, resets: null, raw: n.map(([id, l, lim]) => ({ label: id === 'gemini_flash' ? 'Gemini 3 Flash' : 'Gemini 3.1 Flash-Lite', value: `${l} / ${lim}` })) });
  }
  {
    const u = [g('cf_turbo', utcDay()), g('cf_nova3', utcDay())];
    const spent = u.reduce((s, x) => s + ((x.sec || 0) / 60) * PER_MIN.neurons, 0);
    const l = u.some((x) => x.out) ? 0 : Math.max(0, 10000 - spent);
    out.push({ provider: 'cloudflare', connected: !!K.cloudflare, left: K.cloudflare ? mins(l / PER_MIN.neurons, false, 10000 / PER_MIN.neurons) : null, resets: null, raw: [{ label: 'nöron', value: `~${Math.round(l)} / 10000` }] });
  }
  for (const o of out) o.bad = o.connected && Object.entries(U).some(([id, u]) => u.bad && ownerOf(id) === o.provider);
  return out;
}
const leftText = (l) => (l ? `yaklaşık ${l.value} ${l.unit}${l.exact ? '' : ' (tahmini)'}` : null);

const SITES = { groq: 'https://api.groq.com/*', deepl: 'https://api-free.deepl.com/*', cloudflare: 'https://api.cloudflare.com/*' }; // isteğe bağlı izinler
async function keyTest(provider, key) {
  const k = String(key || (await unseal((await chrome.storage.local.get('cloudKeys')).cloudKeys?.[provider])) || '').trim(); // anahtar verilmediyse kayıtlı olan denenir
  const R = {
    groq: () => fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + k } }),
    deepl: () => fetch('https://api-free.deepl.com/v2/usage', { headers: { Authorization: 'DeepL-Auth-Key ' + k } }),
    gemini: () => fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': k } }),
    cloudflare: () => fetch('https://api.cloudflare.com/client/v4/user/tokens/verify', { headers: { Authorization: 'Bearer ' + k } }),
  }[provider];
  if (!R || k.length < 10) return { ok: false, error: 'gecersiz' };
  try {
    const r = await R();
    if (r.status === 429 || r.status === 456) return { ok: false, error: 'limit' };
    if (!r.ok) return { ok: false, error: 'gecersiz' };
    const full = { groq: () => mins(200 / PER_MIN.asrReq, true), gemini: () => mins(520 / PER_MIN.mtReq, false), cloudflare: () => mins(10000 / PER_MIN.neurons, false) }[provider];
    if (provider === 'deepl') {
      const d = await r.json();
      return { ok: true, left: mins((d.character_limit - d.character_count) / PER_MIN.chars, true) };
    }
    return { ok: true, left: full() };
  } catch {
    // DeepL ve Cloudflare site izni olmadan tarayıcıya yanıt vermiyor; Groq çalışır ama kalan hakkını okutmaz.
    const site = SITES[provider];
    return { ok: false, error: site && !(await chrome.permissions.contains({ origins: [site] })) ? 'izin' : 'baglanti' };
  }
}

// ---------------------------------------------------------------- bilgisayar kontrolü ve paketler
// Ekran kartının okunur adı (WebGPU yalnız "nvidia turing" gibi aile adı veriyor)
function gpuName() {
  try {
    const g = new OffscreenCanvas(1, 1).getContext('webgl');
    const r = g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    return (r.match(/ANGLE \([^,]+, (.+?)(?: \(0x|\s+Direct3D|,)/) || [])[1]?.trim() || null;
  } catch {
    return null;
  }
}
// Ses paketi inmeden yalnız karta bakılır ("tahmin"); indikten sonra gerçek ses modeliyle hız ölçülür.
let checking = null; // sayfa ve arka plan aynı anda isterse tek ölçüm
const deviceCheck = () => (checking ||= measureDevice().finally(() => (checking = null)));
// İnecekler ve büyük bir dosya birleştirilirken bir süre gereken fazlalık (Chrome'da 300 MB, çeviri modeli de inen Brave'de 650 MB)
const spaceNeeded = (packs) => {
  let sum = 0;
  let peak = 0;
  for (const p of packs) {
    if (!p.required || p.state === 'var') continue;
    peak = Math.max(peak, sum + Math.max(p.bytes, p.yer || 0) - p.got);
    sum += p.bytes - p.got;
  }
  return Math.ceil(peak / 1048576 / 50) * 50;
};
async function measureDevice() {
  const packs = (await off('packs')) || [];
  const out = { state: 'yetmiyor', gpu: null, ram: await ramGB(), freeMB: null, needMB: spaceNeeded(packs) };
  try {
    const e = await navigator.storage.estimate();
    out.freeMB = Math.round((e.quota - e.usage) / 1048576);
  } catch {}
  const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (!a || a.isFallbackAdapter || a.info?.isFallbackAdapter) return out;
  out.gpu = gpuName() || [a.info?.vendor, a.info?.architecture].filter(Boolean).join(' ') || 'var';
  out.f16 = a.features.has('shader-f16');
  if (out.ram && out.ram < 6) return out; // istenen 8 GB'dır; Windows onu ekran kartının payı yüzünden 6'ya kadar az gösterebilir
  if (out.freeMB !== null && out.freeMB < out.needMB) return { ...out, state: 'disk' };
  if (packs.find((p) => /^ses/.test(p.id) && p.required)?.state !== 'var') return { ...out, state: 'tahmin' };
  const b = await toOff({ type: 'bench', settings: await settings() }); // gerçek ses modeliyle: 1 sn konuşma kaç sn'de üretiliyor
  // Ölçüm yapılamadıysa (arka plan belgesi kapandı, motor başka bir nedenle yüklenmedi) "yetmiyor" denmez ve kaydedilmez: sonra yeniden ölçülür.
  if (typeof b?.speed !== 'number' && !/GPU_YOK|FP32_YOK|WebGPU|adapter/i.test(b?.error || '')) return { ...out, state: 'tahmin' };
  out.speed = b?.speed ?? null;
  out.state = out.speed === null ? 'yetmiyor' : out.speed <= 0.35 ? 'uygun' : out.speed <= 0.6 ? 'sinirda' : 'yetmiyor';
  const { setup = {} } = await chrome.storage.local.get('setup');
  await chrome.storage.local.set({ setup: { ...setup, device: out } });
  return out;
}
// Paketler offscreen'de iner (engine/packs.js). Zorunlu paketler tamamlanınca kurulum biter.
const PACK_NAMES = { ses: 'Türkçe ses', yardimci: 'Yardımcı dosyalar', 'dinleme-en': 'İngilizce, Rusça, Ukraynaca dinleme', 'whisper-en': 'İngilizcede daha iyi anlama', ceviri: 'Türkçe çeviri' };
// Bu bilgisayarda gerekmeyen ses ve çeviri paketleri hiç gösterilmez (çeviri: yalnız tarayıcının çevirmeni yoksa gerekir, engine/packs.js).
const named = (l) => (l || []).filter((p) => !/^(ses|ceviri$)/.test(p.id) || p.required || p.state !== 'yok').map((p) => ({ ...p, name: PACK_NAMES[p.id] || p.id }));
// Motora soru. Belge yeni açılırken henüz dinlemiyor olabilir: yanıt hiç gelmediyse (undefined) yeniden sorulur, en çok ~12 sn.
// (Eskiden bu, "kurulum yok" sayılıyordu: Chrome yeni açılınca basan kişi yanlışlıkla "Kurulum bitmedi" görüyordu.) null = motor "olmadı" dedi.
async function off(type, extra = {}) {
  await ensureOffscreen();
  for (let k = 0; k < 48; k++) {
    const r = await chrome.runtime.sendMessage({ target: 'offscreen', type, ...extra }).catch(() => undefined);
    if (r !== undefined) return r;
    await new Promise((d) => setTimeout(d, 250));
    if (k % 8 === 7) await ensureOffscreen().catch(() => {}); // motor sayfası bu arada kapandıysa yeniden açılır
  }
  return null;
}

// ---------------------------------------------------------------- mesajlar
async function activeTab() {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  // Soran, kendi ayar sayfamızsa (sorun bildir): en son bakılan YouTube videosu
  if (t?.url?.startsWith(chrome.runtime.getURL(''))) return (await chrome.tabs.query({ url: 'https://www.youtube.com/*' })).filter(isVideo).sort((a, b) => b.lastAccessed - a.lastAccessed)[0] || t;
  return t || null;
}
const isYt = (t) => /^https:\/\/www\.youtube\.com\//.test(t?.url || '');
const isVideo = (t) => /^https:\/\/www\.youtube\.com\/(watch\?|shorts\/|live\/)/.test(t?.url || '');
const PAGE_OK = new Set(['dub-start', 'dub-stop', 'prefs', 'set-prefs', 'open', 'usage-left', 'session', 'yt-page', 'open-options', 'renewal']); // içerik betiğinin sorabildikleri
const PAGE_PREFS = new Set(['view', 'origLevel', 'trLevel', 'langs', 'autoMode', 'autoChannels', 'autoShorts', 'subSize', 'subY', 'subOrig', 'tips']);
const API = {
  'ui-state': async () => {
    const t = await activeTab();
    const w = isYt(t) ? await toPage(t.id, { type: 'where' }) : null; // video YouTube'un küçük oynatıcısında olabilir; adres onu göstermez
    const url = w?.id ? `https://www.youtube.com/watch?v=${w.id}` : isVideo(t) ? t.url : null;
    return { tab: { id: t?.id ?? null, youtube: isYt(t), video: isVideo(t) || !!w?.mini, mini: !!w?.mini, reload: isYt(t) && !w, url, t: w?.t ?? null, title: w?.title || (t?.title || '').replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, ''), channel: null }, session: sessions.get(t?.id) || { state: 'kapali' } };
  },
  'dub-start': async (m, tab) => {
    const t = tab || (m.tabId ? await chrome.tabs.get(m.tabId) : await activeTab());
    if (!isYt(t) || (tab && !isVideo(t) && !m.mini)) return { ok: false, error: 'video-yok' };
    if (!tab) return toPage(t.id, { type: 'ui-start' }).then((r) => (r?.ok ? r : { ok: false, error: 'yenile' })); // pencereden: düğmeyle aynı yoldan
    return begin(t, m);
  },
  'dub-stop': async (m, tab) => (chrome.storage.local.remove('firstVideo'), end(tab?.id ?? m.tabId ?? (await activeTab())?.id)),
  prefs: async (m, tab) => {
    const { firstVideo } = await chrome.storage.local.get('firstVideo');
    // İzin burada harcanmaz, Türkçe başlayınca ya da kullanıcı kapatınca silinir (session, dub-stop). (Hata: yeni bir Chrome'da YouTube sayfayı
    // tema ve çerez seçimi yüzünden kendisi yeniliyor; izin ilk yüklenişte bitince ilk video Türkçe başlamıyordu.)
    const now = !!firstVideo && Date.now() - firstVideo < 180000 && new URL(tab?.url || 'x:').searchParams.get('v') === new URL(FIRST_VIDEO).searchParams.get('v');
    const shortcut = (await chrome.commands.getAll().catch(() => [])).find((c) => c.name === 'dublaj-ac-kapa')?.shortcut || '';
    return { ...(await prefs()), firstVideo: now, shortcut };
  },
  'set-prefs': async (m, tab) => {
    await chrome.storage.local.set(Object.fromEntries(Object.entries(m.prefs || {}).filter(([k]) => (tab ? PAGE_PREFS.has(k) : k in PREFS))));
    return { ok: true };
  },
  session: (m, tab) => {
    if (tab) setSession(tab.id, m.session);
    if (['acik', 'altyazi'].includes(m.session?.state)) chrome.storage.local.set({ lastUse: Date.now() }), chrome.storage.local.remove('firstVideo');
    return { ok: true };
  },
  open: (m) => (openPage(m.page, m.section), { ok: true }),
  'open-options': () => (openPage('ayarlar'), { ok: true }),
  site: () => ({ kaldirma: SITE_ACIK }), // ayarlar: "Ardından bir sayfa açılır" yazılsın mı
  'usage-left': async () => {
    const u = (await usage()).filter((x) => x.connected && x.left);
    const a = u.find((x) => x.provider === 'groq') || u.find((x) => x.provider === 'cloudflare') || u[0];
    return { text: a ? leftText(a.left) : null };
  },
  usage: () => usage(),
  'key-test': (m) => keyTest(m.provider, m.key),
  'key-save': (m) => saveKey(m.provider, m.key),
  'key-remove': (m) => saveKey(m.provider, null),
  'device-check': () => deviceCheck(),
  demo: (m) => off('demo', { text: m.text, voice: m.voice }), // Türkçe sesi duyurur: karşılamanın sonu ve ayarlarda "Dinle"
  'first-video': async () => {
    await chrome.storage.local.set({ firstVideo: Date.now() }); // yalnız bu ilk video kendiliğinden başlar (yt-ui.js sorar)
    await chrome.tabs.create({ url: FIRST_VIDEO });
    return { ok: true };
  },
  packs: async () => named(await off('packs')),
  'pack-get': (m) => off('pack-get', { ids: m.ids }),
  'pack-pause': () => off('pack-pause'),
  'pack-resume': () => off('pack-resume'),
  'pack-remove': (m) => off('pack-remove', { id: m.id }),
  renewal: async (m) => (await renew(!!m.press)) || { hal: 'bitti' }, // bekleyen YouTube sayfası iki saniyede bir sorar
  voice32: async () => (await chrome.storage.local.set({ voice32: browserVersion() }), { ok: true }),
  'packs-changed': async (m) => {
    toUi({ type: 'packs', packs: named(m.packs) });
    const { setup = {}, yenileme } = await chrome.storage.local.get(['setup', 'yenileme']);
    if (!missing(m.packs, setup.mode).length) {
      if (yenileme) await chrome.storage.local.remove('yenileme');
      if (!setup.done) {
        await chrome.storage.local.set({ setup: { ...setup, done: true } });
        if (setup.mode !== 'altyazi') deviceCheck().catch(() => {}); // karşılama sayfası kapalı olsa da hız ölçülür
      }
    }
    return { ok: true };
  },
  wipe: async () => (await chrome.storage.local.remove(['cloudKeys', 'usage', 'diag']), { ok: true }),
  use: (m) => (recordUse(m.items || []), { ok: true }),
  'offscreen-ready': () => (readyResolve?.(), { ok: true }),
  // Motor ancak kullanılacağı belli olunca önceden yüklenir: son 30 dk'da Türkçe dinlendiyse sayfa açılınca, değilse düğmenin üstüne gelince.
  // (Eskiden her video sayfasında yükleniyordu; hiç basılmasa da GB'larca bellek tutuyordu.)
  'yt-page': async (m) => {
    const { lastUse = 0, yenileme } = await chrome.storage.local.get(['lastUse', 'yenileme']);
    if (yenileme && (await renew())) return { ok: true };
    if ((m.warm || Date.now() - lastUse < 30 * 60000) && (await off('ready', { mode: (await chrome.storage.local.get('setup')).setup?.mode }))) await toOff({ type: 'preload', settings: await settings() });
    return { ok: true };
  },
  idle: async () => (await chrome.offscreen.closeDocument().catch(() => {}), { ok: true }),
  diag: async (m) => {
    if (!m.key || !m.data) return { ok: false };
    const { diag = {} } = await chrome.storage.local.get('diag'); // son 5 oturumun tanı kaydı
    if (m.data.diag) Object.assign(m.data.diag, { version: chrome.runtime.getManifest().version, ramGB: await ramGB() });
    diag[m.key] = m.data;
    const keys = Object.keys(diag).sort();
    while (keys.length > 5) delete diag[keys.shift()];
    await chrome.storage.local.set({ diag });
    return { ok: true };
  },
};
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.target !== 'sw' || !API[msg.type]) return;
  const own = (sender.url || '').startsWith(chrome.runtime.getURL(''));
  const tab = own ? null : sender.tab || null;
  if (!own && !PAGE_OK.has(msg.type)) return;
  Promise.resolve(API[msg.type](msg, tab)).then(reply, (e) => (slog(msg.type, String(e)), reply({ ok: false, error: 'hata' })));
  return true;
});
