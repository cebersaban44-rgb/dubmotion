// Sayfaların motorla tek bağı: chrome.storage.local ve chrome.runtime mesajları (sözleşme: docs/ARCHITECTURE.md).
// Sayfa eklenti dışında açılırsa (geliştirme sunucusu) aynı çağrılara örnek motor cevap verir; hâli adresteki
// ?ornek=… seçer. Kayıtlı anahtarı sayfalar okuyamaz: motor şifreli saklar, burada yalnız son dört harfi görünür.
import { YENILIKLER, arayuzDili } from './metin.js';

export const EKLENTI = typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);

/** GitHub deposunun adresi, örneğin 'https://github.com/ad/dubmotion'. Boşken bağlantılar ve "GitHub'da gönder" gizli kalır. */
const DEPO_ADRESI = 'https://github.com/cebersaban44-rgb/dubmotion';
export const depoAdresi = () => DEPO_ADRESI || (ornekSecim('depo') ? 'https://github.com/ornek/dubmotion' : '');
/** Sorun bildirilecek e-posta adresi. Boşken "E-postayla gönder" hiçbir yerde görünmez. */
const EPOSTA = 'cebersaban44@gmail.com';
export const eposta = () => EPOSTA || (ornekSecim('eposta') ? 'ornek@example.com' : '');
/** Mağaza sayfası; sonuna /reviews eklenince puanlar açılır. */
export const MAGAZA = 'https://chromewebstore.google.com/detail/neofikkcjkbhlmbfhmnmfjphadbgapak';

// dinler: videonun sesini yazıya döker (motor: cloud-asr.js) · cevirir: metni Türkçeye çevirir (cloud-mt.js)
export const SERVISLER = [
  { id: 'groq', ad: 'Groq', donem: 'simdi', dinler: true, cevirir: true, sayfa: 'https://console.groq.com/keys', dugme: 'Create API Key' },
  { id: 'deepl', ad: 'DeepL', donem: 'ay', dinler: false, cevirir: true, sayfa: 'https://www.deepl.com/your-account/keys', dugme: 'Create key' },
  { id: 'gemini', ad: 'Gemini', donem: 'gun', dinler: false, cevirir: true, sayfa: 'https://aistudio.google.com/apikey', dugme: 'Create API key' },
  { id: 'cloudflare', ad: 'Cloudflare', donem: 'gun', dinler: true, cevirir: false, sayfa: 'https://dash.cloudflare.com/profile/api-tokens', dugme: 'Create Token' },
];
export const servisBul = (id) => SERVISLER.find((s) => s.id === id);

/** Sözleşmedeki depo alanları. cloudKeys burada yok: onu motor yazar, sayfa yalnız aşağıdaki işlevlerle bakar. */
export const VARSAYILAN = {
  langs: ['en'],
  autoMode: 'dugme', // dugme · kanal · hepsi
  autoLangs: ['en'],
  autoChannels: [], // { id, name }
  autoShorts: false,
  view: 'ses', // ses · ikisi · altyazi
  voice: 'auto',
  trLevel: 100, // 0–150
  origLevel: 'kisik', // kapali · kisik · orta · yuksek
  subSize: 'normal', // kucuk · normal · buyuk · cokbuyuk
  subBg: 'kutu', // kutu · golge
  subColor: 'beyaz', // beyaz · sari
  subY: null, // alttan oran (oynatıcıda sürüklenir); null: olağan yeri
  subOrig: false,
  cloudOn: true,
  theme: 'auto',
  uiLang: 'tr',
  setup: { done: false },
  yenileme: false, // kurulumdan sonra eksilen dosyalar iniyor (sw.js renew yazar ve siler)
};

const kopya = (x) => structuredClone(x);
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- depo

const depo = {
  get: (anahtarlar) => (EKLENTI ? chrome.storage.local.get(anahtarlar) : Promise.resolve(ornek().oku(anahtarlar))),
  set: (parca) => (EKLENTI ? chrome.storage.local.set(parca) : Promise.resolve(ornek().yaz(parca))),
};

export async function ayarOku() {
  let kayitli = {};
  try {
    kayitli = await depo.get(Object.keys(VARSAYILAN));
  } catch {}
  return { ...kopya(VARSAYILAN), ...kayitli };
}

/**
 * setup'ı motor da yazar (paketler bitince done, ölçümden sonra device). Bu yüzden hep son hâlin üstüne eklenir;
 * sayfanın elindeki eski kopya motorun yazdığını silemez. Yeni hâli döndürür.
 */
export async function kurulumYaz(parca) {
  const { setup = {} } = await depo.get(['setup']);
  const yeni = { ...setup, ...parca };
  await ayarYaz({ setup: yeni });
  return yeni;
}

/** Son bilgisayar denemesi: { state, gpu, ram, speed } ya da null. */
export const cihazKaydi = (setup) => (typeof setup?.device === 'string' ? { state: setup.device } : setup?.device?.state ? setup.device : null);

// Kendi yazdığımız değerin değişiklik olayı sayfaya geri dönmesin (kaydırıcı sürüklenirken geriye zıplamasın).
const yazdiklarim = [];
export async function ayarYaz(parca) {
  const t = Date.now();
  for (const [k, v] of Object.entries(parca)) yazdiklarim.push({ k, j: JSON.stringify(v), t });
  await depo.set(parca);
}
function benimMi(k, deger) {
  const simdi = Date.now();
  while (yazdiklarim.length && simdi - yazdiklarim[0].t > 2000) yazdiklarim.shift();
  const i = yazdiklarim.findIndex((y) => y.k === k && y.j === JSON.stringify(deger));
  if (i < 0) return false;
  yazdiklarim.splice(i, 1);
  return true;
}

/** Ayar başka yerden (oynatıcı menüsü, öteki sekme) değişince çağrılır. Anahtar değiştiyse yalnız { anahtarlar: true } gelir. */
export function ayarDinle(islev) {
  if (!EKLENTI) return;
  chrome.storage.onChanged.addListener((degisen, alan) => {
    if (alan !== 'local') return;
    const parca = {};
    for (const [k, { newValue }] of Object.entries(degisen)) {
      if (benimMi(k, newValue)) continue;
      if (k === 'cloudKeys') parca.anahtarlar = true;
      else if (k in VARSAYILAN) parca[k] = newValue === undefined ? kopya(VARSAYILAN[k]) : newValue;
    }
    if (Object.keys(parca).length) islev(parca);
  });
}

// ---------------------------------------------------------------- anahtarlar

// Kurulumda yalnız YouTube izni istenir; servis adresinin izni, o servis bağlanırken istenir. Gemini'ye gerekmez.
const IZIN = { groq: 'api.groq.com', deepl: 'api-free.deepl.com', cloudflare: 'api.cloudflare.com' };
export const izinAdresi = (servis) => IZIN[servis] || '';
const izin = (servis) => ({ origins: [`https://${IZIN[servis]}/*`] });
const izinliMi = () => EKLENTI && Boolean(chrome.permissions);
/** Tıklama işleyicisinde, ilk beklemeden önce çağrılmalı: Chrome izni ancak tıklamanın içinde sorar. true: izin var */
export function izinIste(servis) {
  if (!IZIN[servis]) return Promise.resolve(true);
  if (!izinliMi()) return Promise.resolve(ornekSecim() !== 'izin-yok');
  return chrome.permissions.request(izin(servis)).catch(() => false);
}
export async function izinVar(servis) {
  if (!IZIN[servis]) return true;
  if (!izinliMi()) return ornekSecim() !== 'izin-yok' && Boolean((await anahtarlar())[servis]);
  return chrome.permissions.contains(izin(servis)).catch(() => false);
}
export function izinDinle(islev) {
  if (!izinliMi()) return;
  chrome.permissions.onAdded.addListener(islev);
  chrome.permissions.onRemoved.addListener(islev);
}
const izniBirak = (servis) => IZIN[servis] && izinliMi() && chrome.permissions.remove(izin(servis)).catch(() => {}); // deneme paketinde izin kalıcıdır, bırakılamaz

// cloudKeys[servis] = { s: şifreli, son: 'son dört harf' }
async function anahtarlar() {
  try {
    return (await depo.get(['cloudKeys'])).cloudKeys || {};
  } catch {
    return {};
  }
}

/** { groq: '•••• 3f7a' }: yalnız bağlı servisler. */
export async function anahtarOzeti() {
  const k = await anahtarlar();
  return Object.fromEntries(SERVISLER.filter((s) => k[s.id]).map((s) => [s.id, `•••• ${k[s.id].son || ''}`.trim()]));
}

/** Çeviri yapabilen bir servis bağlı ve açık mı? (Cloudflare yalnız konuşmayı anlar.) */
export async function ceviriServisiVar() {
  const [k, { cloudOn = true }] = await Promise.all([anahtarlar(), depo.get(['cloudOn'])]);
  return cloudOn && SERVISLER.some((s) => s.cevirir && k[s.id]);
}

/** Yeni anahtarı ya da (anahtar verilmezse) kayıtlı olanı dener: { ok, error }. */
export async function anahtarDene(servis, anahtar) {
  const c = await mesaj('key-test', anahtar ? { provider: servis, key: anahtar } : { provider: servis }, 30000);
  return c ? { ok: c.ok === true, error: c.ok ? undefined : c.error || 'gecersiz' } : { ok: false, error: 'baglanti' };
}

/**
 * Yalnız kullanıcı "Kabul et ve bağla"ya basınca çağrılır: neyin nereye gittiğini gördüğü tarih de saklanır. Anahtarı motor
 * şifreleyip saklar. Anahtar eklemek bulut servislerini de açar. Kaydedilemezse hata fırlatır.
 */
export async function anahtarKaydet(servis, anahtar) {
  if (!(await mesaj('key-save', { provider: servis, key: anahtar }, 15000))?.ok) throw new Error('kayit');
  const { consent = {} } = await depo.get(['consent']);
  await ayarYaz({ cloudOn: true, consent: { ...consent, [servis]: new Date().toISOString() } });
}

export async function anahtarSil(servis) {
  if (!(await mesaj('key-remove', { provider: servis }, 15000))?.ok) return false;
  const { consent = {} } = await depo.get(['consent']);
  const kalan = { ...consent };
  delete kalan[servis];
  await ayarYaz({ consent: kalan });
  await izniBirak(servis);
  return true;
}
/** true: hepsi silindi */
export async function anahtarlariSil() {
  let hepsi = true;
  for (const servis of Object.keys(await anahtarOzeti())) hepsi = (await anahtarSil(servis)) && hepsi; // sırayla: her biri aynı kayda yazar
  return hepsi;
}

export async function panoOku() {
  if (!EKLENTI) return 'ornek-anahtar-0000-3f7a';
  return (await navigator.clipboard.readText()).trim();
}

// ---------------------------------------------------------------- mesajlar

async function mesaj(type, ek = {}, sure = 0) {
  try {
    const cevap = EKLENTI ? chrome.runtime.sendMessage({ ...ek, target: 'sw', type }) : ornek().mesaj(type, ek);
    return (await (sure ? Promise.race([cevap, bekle(sure)]) : cevap)) ?? null;
  } catch {
    return null; // Motor yanıt vermedi; sayfa bunu kendi diliyle söyler.
  }
}

export const durum = () => mesaj('ui-state', {}, 5000);
export const dubBaslat = (tabId) => mesaj('dub-start', { tabId });
export const dubDurdur = (tabId) => mesaj('dub-stop', { tabId });
export const cihaz = () => mesaj('device-check', {}, 90000);
/** Cümleyi motor üretip kendisi çalar; cevap ses bitince gelir: { ok, speed } · { ok: false, error: 'oturum' } · null */
export const seslendir = (text, voice) => mesaj('demo', { text, voice }, 90000);
export const ilkVideo = () => mesaj('first-video', {}, 10000);
export const sayfayiYenile = (tabId) => (EKLENTI ? chrome.tabs.reload(tabId) : location.reload());
export const kullanim = async () => dizi(await mesaj('usage', {}, 15000));
export const paketler = async () => dizi(await mesaj('packs', {}, 10000));
export const paketIndir = (ids) => mesaj('pack-get', { ids });
export const paketDuraklat = () => mesaj('pack-pause');
export const paketSurdur = () => mesaj('pack-resume');
export const paketKaldir = (id) => mesaj('pack-remove', { id });
const dizi = (x) => (Array.isArray(x) ? x : []);

/** Motorun kendiliğinden gönderdikleri: { paketler(liste), oturum(tabId, session), konusuyor() } (sonuncusu isteğe bağlı, bkz. NOT.md) */
export function motorDinle({ paketler: p, oturum, konusuyor }) {
  const al = (msg) => {
    if (msg?.target !== 'ui') return;
    if (msg.type === 'packs') p?.(dizi(msg.packs));
    if (msg.type === 'session') oturum?.(msg.tabId, msg.session);
    if (msg.type === 'demo') konusuyor?.();
  };
  if (EKLENTI) chrome.runtime.onMessage.addListener(al);
  else ornek().dinle(al);
}

/** Eklenti sayfasını açar; pencereden çağrılınca pencere kapanır. */
export async function ac(page, section) {
  if (EKLENTI) return mesaj('open', { page, section });
  location.href = adres(page, section);
}

/** Eklentinin kendi sayfaları arasındaki bağlantı (örnek kipte ?ornek, ?tema, ?dil korunur). */
export const adres = (sayfa, bolum) => sayfa + '.html' + (EKLENTI ? '' : location.search) + (bolum ? '#' + bolum : '');

/**
 * Ayarlar varsayılana döner. Kalanlar: setup (inenler durur), anahtarlar, bulut anahtarı kapalıysa kapalı hâli (sıfırlamak
 * kimsenin sesini yeniden dışarı göndermesin) ve arayüz dili. Sese yetmeyen bilgisayarda biçim yalnız altyazı kalır.
 */
export async function ayarlariSifirla() {
  const { setup, yenileme, cloudOn, uiLang, ...ayarlar } = kopya(VARSAYILAN);
  const { setup: kurulum } = await depo.get(['setup']);
  if (kurulum?.mode === 'altyazi') ayarlar.view = 'altyazi';
  await ayarYaz(ayarlar);
}

/** Chrome kendi onay penceresini açar; vazgeçilirse hata döner ve hiçbir şey olmaz. */
export const eklentiyiKaldir = () => (EKLENTI ? chrome.management.uninstallSelf({ showConfirmDialog: true }).catch(() => {}) : undefined);

// Sorun bildirirken: son bakılan video. Ayarlar kendi sekmesinde açıldığı için motor "etkin sekme" olarak burayı görebilir;
// o zaman en son bakılan YouTube sekmesinin adı ve adresi okunur (dakika yalnız motordan gelir).
export async function sonVideo() {
  const { tab } = (await durum()) || {};
  let v = tab?.video && tab.url ? tab : null;
  if (!v && EKLENTI) {
    const l = await chrome.tabs.query({ url: ['https://www.youtube.com/watch*', 'https://www.youtube.com/shorts/*', 'https://www.youtube.com/live/*'] }).catch(() => []);
    const t = l.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    if (t) v = { url: t.url, title: (t.title || '').replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '') };
  }
  return v ? { ad: v.title || '', baglanti: kisaAdres(v.url, v.t) } : null;
}
/** Oynatma listesi ve izleme ekleri atılır; yalnız video ve dakikası kalır. */
export function kisaAdres(url, t) {
  const u = new URL(url);
  const v = u.searchParams.get('v');
  const kisa = u.origin + u.pathname + (v ? '?v=' + encodeURIComponent(v) : '');
  return t > 0 ? `${kisa}${v ? '&' : '?'}t=${Math.floor(t)}s` : kisa;
}

/** Kaldırınca bir sayfa açılacak mı? Yalnız motor bilir (sw.js SITE_ACIK). */
export const kaldirmaSayfasiVar = async () => (await mesaj('site', {}, 5000))?.kaldirma === true;

// ---------------------------------------------------------------- paketler: ortak hesap

/** Kurulumda inmesi gerekenler. Yalnız altyazı kipinde ses paketi gerekmez. */
export const kurulumPaketleri = (liste, mode) => liste.filter((p) => p.required && !(mode === 'altyazi' && /^ses/.test(p.id)));

/** Kurulum bitmişti, güncelleme dosyaları yeniledi: "kurulum bitmedi" denmez, inerken yüzde gösterilir. */
export const yenileniyor = (ayar, liste) => Boolean(ayar.setup?.done && ayar.yenileme) && kurulumPaketleri(liste, ayar.setup.mode).some((p) => p.state !== 'var');

/** { toplam, inen, yuzde, sn: kalan saniye ya da null, neden, yerMB, hal: 'bos' | 'bekliyor' | 'iniyor' | 'duraklatildi' | 'hata' | 'bitti' } */
export function indirmeOzeti(liste) {
  const toplam = liste.reduce((t, p) => t + (p.bytes || 0), 0);
  const inen = liste.reduce((t, p) => t + (p.state === 'var' ? p.bytes || 0 : Math.min(p.got || 0, p.bytes || 0)), 0);
  const var_ = (...h) => liste.some((p) => h.includes(p.state));
  let hal = 'bekliyor';
  if (!liste.length) hal = 'bos';
  else if (liste.every((p) => p.state === 'var')) hal = 'bitti';
  else if (var_('iniyor', 'dogrulaniyor')) hal = 'iniyor';
  else if (var_('hata')) hal = 'hata';
  else if (var_('duraklatildi')) hal = 'duraklatildi';
  else if (var_('sirada')) hal = 'iniyor';
  const hiz = Math.max(0, ...liste.map((p) => p.hiz || 0));
  const { neden, yerMB } = liste.find((p) => p.state === 'hata') || {};
  return { toplam, inen, hal, neden, yerMB, sn: hal === 'iniyor' && hiz ? Math.ceil((toplam - inen) / hiz) : null, yuzde: hal === 'bitti' ? 100 : toplam ? Math.min(99, Math.floor((inen / toplam) * 100)) : 0 };
}

export const mb = (bayt) => (bayt > 0 ? Math.max(1, Math.round(bayt / 1e6)) : 0);

// ---------------------------------------------------------------- Chrome'un çeviri dosyası

// İndirme yalnız kullanıcının tıklamasıyla başlayabilir; bu yüzden motor değil sayfa indirir.
const ceviriVar = () => EKLENTI && 'Translator' in self;
/** Tarayıcının çevirmeni yoksa ya da açılamıyorsa: kendi çeviri modelimiz listede varsa öbür dosyalarla birlikte iner (ayrıca tıklama istemez), yoksa servis gerekir. */
const kendiCevirmen = async () => ((await paketler()).some((p) => p.id === 'ceviri') ? 'var' : 'olmaz');

/** 'var' | 'yok' | 'iniyor' | 'olmaz' */
export async function ceviriDurumu(kaynak = 'en') {
  if (!EKLENTI) return ornek().ceviri;
  if (!ceviriVar()) return kaynak === 'en' ? kendiCevirmen() : 'olmaz'; // modelimiz yalnız İngilizceden çevirir
  try {
    const a = await Translator.availability({ sourceLanguage: kaynak, targetLanguage: 'tr' });
    const hal = { available: 'var', downloadable: 'yok', downloading: 'iniyor' }[a];
    if (hal) return hal;
  } catch {}
  return kaynak === 'en' ? kendiCevirmen() : 'olmaz';
}

/** Tıklama işleyicisinin içinde, beklemeden önce çağrılmalı. ilerleme(yuzde) 0–100. Sonuç: 'var' | 'yok' | 'olmaz' */
export async function ceviriIndir(ilerleme, kaynak = 'en') {
  if (!EKLENTI) return ornek().ceviriIndir(ilerleme);
  if (!ceviriVar()) return ceviriDurumu(kaynak);
  try {
    const cevirmen = await Translator.create({
      sourceLanguage: kaynak,
      targetLanguage: 'tr',
      monitor(izle) {
        izle.addEventListener('downloadprogress', (e) => ilerleme?.(Math.round(e.loaded * 100)));
      },
    });
    cevirmen.destroy?.();
    return 'var';
  } catch {
    return (await ceviriDurumu(kaynak)) === 'olmaz' ? 'olmaz' : 'yok';
  }
}

// ---------------------------------------------------------------- tarayıcıdan okunanlar

export const surum = () => (EKLENTI ? chrome.runtime.getManifest().version : '1.0.2');

/** Bütün değişiklikler, arayüzün dilinde; depo adresi yoksa ''. */
export const degisiklikAdresi = () => depoAdresi() && `${depoAdresi()}/blob/main/CHANGELOG${arayuzDili() === 'en' ? '' : '.tr'}.md`;

// yenilik = { gorulen, acilan, an }: haberi görülen son sürüm (motor yazar), ekranda duran haber ve ilk göründüğü an.
const surumSirasi = (a, b) => a.localeCompare(b, 'en', { numeric: true });
/**
 * Güncellemeden sonra gösterilecek haberin sürümü ya da ''. Haber kapatılınca bir daha çıkmaz; kapatılmazsa ilk göründükten bir gün
 * sonra kendiliğinden kalkar. Yeni kuranda gorulen zaten kurduğu sürümdür.
 */
export async function yenilikSurumu() {
  const { yenilik } = await depo.get(['yenilik']).catch(() => ({}));
  if (!yenilik?.gorulen) return '';
  const yeni = Object.keys(YENILIKLER).filter((v) => surumSirasi(v, yenilik.gorulen) > 0 && surumSirasi(v, surum()) <= 0).sort(surumSirasi).at(-1);
  if (!yeni) return '';
  if (yenilik.acilan !== yeni) depo.set({ yenilik: { ...yenilik, acilan: yeni, an: Date.now() } });
  else if (Date.now() - yenilik.an > 864e5) return yenilikGoruldu(), '';
  return yeni;
}
export const yenilikGoruldu = () => depo.set({ yenilik: { gorulen: surum() } });

/** Kısayolun gerçek tuşu; manifestte komut yoksa tasarımdaki Alt + T gösterilir ve değiştirilemez. */
export async function kisayol() {
  if (!EKLENTI) return { tus: 'Alt + T', degisir: true };
  let liste = [];
  try {
    liste = (await chrome.commands?.getAll?.()) || [];
  } catch {}
  const k = liste.find((x) => x.name !== '_execute_action') || liste[0];
  if (!k) return { tus: 'Alt + T', degisir: false };
  return { tus: (k.shortcut || '').replace(/\s*\+\s*/g, ' + '), degisir: true };
}
export const kisayolAyari = () => EKLENTI && chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });

/**
 * Teknik kayıt metni ya da kayıt yoksa null. Ayarların anahtar bölümü hiç yazılmaz; anahtara benzeyen her yazı (silinmiş ya da
 * değiştirilmiş eski anahtarlar da) örtülür.
 */
export async function taniKaydi() {
  const { diag } = await depo.get(['diag']);
  if (!diag || !Object.keys(diag).length) return null;
  return JSON.stringify({ sessions: diag }, (k, v) => (k === 'cloudKeys' || k === 'consent' ? undefined : typeof v === 'string' ? v.replace(ANAHTAR_BICIMI, '[anahtar]') : v), 1);
}
const ANAHTAR_BICIMI = /gsk_\w{16,}|AIza[\w-]{20,}|AQ\.[\w-]{20,}|cf(?:ut|at|k)_[\w-]{16,}|hf_\w{16,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?::fx)?|Bearer\s+\S+/gi;
export const taniVarMi = async () => Object.keys((await depo.get(['diag'])).diag || {}).length > 0;
export const taniSil = () => ayarYaz({ diag: {} });

// ================================================================ örnek motor (yalnız eklenti dışında)

let ornekMotor = null;
const ornek = () => (ornekMotor ??= ornekKur());

/** Adresteki ?ornek= değeri; sayfalar ?adim= gibi yalnız örnek kipte geçerli seçimler için de bunu kullanır. */
export const ornekSecim = (ad = 'ornek') => (EKLENTI ? '' : new URLSearchParams(location.search).get(ad) || '');

function ornekKur() {
  const hal = ornekSecim();
  const adim = ornekSecim('adim');
  const karsilamada = /karsilama/.test(location.pathname);
  const kurulumda = karsilamada || ['kurulum', 'kurulum-durdu'].includes(hal);
  const indirme = ornekSecim('indirme'); // yarim · durdu · bitti: ekran görüntüsü için duran indirme
  const inik = !kurulumda || ['olcu', 'hazir', 'altyazi'].includes(adim) || indirme === 'bitti';
  const zayif = hal === 'zayif' || adim === 'altyazi';
  const bagli = ['hak-bitti', 'ilk', 'servisli', 'servis-kapali', 'anahtar-bozuk'].includes(hal);
  const baglilar = ornekSecim('bagli').split(',').filter(servisBul); // ?bagli=gemini,deepl: hangi servisler bağlı görünsün
  let bozuk = hal === 'anahtar-bozuk';
  const kart = { state: zayif ? 'yetmiyor' : hal === 'sinirda' ? 'sinirda' : 'uygun', gpu: zayif ? 'Intel UHD Graphics 620' : 'NVIDIA GeForce GTX 1650', ram: 16 };
  const kayit = {
    ...kopya(VARSAYILAN),
    autoMode: { kanal: 'kanal', hepsi: 'hepsi' }[hal] || 'dugme',
    autoChannels: ['kanal', 'kanal-bekler'].includes(hal) ? [{ id: 'UC-1', name: 'Northside Talks' }, { id: 'UC-2', name: 'Slow Science' }] : [],
    langs: hal === 'hepsi' ? ['en', 'ru'] : hal === 'servisli' ? ['en', 'es'] : ['en'],
    autoLangs: hal === 'hepsi' ? ['en', 'ru'] : ['en'],
    view: zayif || hal === 'yalniz-altyazi' || hal === 'altyazi' ? 'altyazi' : hal === 'ikisi' ? 'ikisi' : 'ses',
    subY: hal === 'ikisi' ? 0.4 : null,
    subOrig: hal === 'ikisi',
    voice: hal === 'tek-ses' ? 'F4' : 'auto',
    cloudOn: hal !== 'servis-kapali',
    cloudKeys: bagli ? { groq: { s: 'ornek', son: '3f7a' }, ...(hal === 'ilk' ? {} : { deepl: { s: 'ornek', son: '91c2' } }) } : Object.fromEntries(baglilar.map((id) => [id, { s: 'ornek', son: '3f7a' }])),
    consent: {},
    setup: !kurulumda ? { done: true, mode: zayif ? 'altyazi' : 'yerel', device: kart } : inik ? { done: true, mode: zayif ? 'altyazi' : 'yerel', ...(['secim', 'servis'].includes(adim) ? {} : { secim: 'yerel' }), ...(adim === 'olcu' ? {} : { device: kart }) } : { done: false },
    theme: { acik: 'acik', koyu: 'koyu' }[ornekSecim('tema')] || 'auto',
    uiLang: ornekSecim('dil') === 'en' ? 'en' : 'tr',
    yenileme: ['yenileniyor', 'yenileme-durdu'].includes(hal), // güncelleme ses dosyalarını yenilemiş
    diag: { 1767052800000: { note: 'örnek kayıt' } },
    ...(ornekSecim('yenilik') ? { yenilik: { gorulen: '1.0.0' } } : {}), // ?yenilik=1: 1.0.0'dan yeni güncellenmiş gibi
  };

  const paket = (id, mbayt, required, state) => ({ id, name: id, bytes: mbayt * 1e6, got: state === 'var' ? mbayt * 1e6 : 0, state, required });
  const ilk = inik ? 'var' : 'yok';
  const liste = [
    paket('ses', 203, true, zayif || hal === 'dosya-eksik' ? 'yok' : ilk),
    paket('yardimci', 12, true, ilk),
    paket('dinleme-en', 39, true, ilk),
    paket('whisper-en', 326, false, 'yok'),
  ];
  const dinleyenler = [];
  const duyur = (msg) => dinleyenler.forEach((d) => d({ target: 'ui', ...msg }));
  const paketDuyur = () => duyur({ type: 'packs', packs: kopya(liste) });

  let sayac = null;
  let hataOldu = false;
  const yuru = () => {
    if (sayac) return;
    sayac = setInterval(() => {
      const kontrolde = liste.find((p) => p.state === 'dogrulaniyor');
      const p = kontrolde || liste.find((x) => x.state === 'iniyor') || liste.find((x) => x.state === 'sirada');
      if (!p) {
        clearInterval(sayac);
        sayac = null;
        return;
      }
      if (kontrolde) p.state = 'var';
      else {
        p.state = 'iniyor';
        p.got = Math.min(p.bytes, p.got + 5e6);
        if (hal === 'indirme-hata' && !hataOldu && p.got > p.bytes * 0.55) {
          hataOldu = true;
          p.state = 'hata';
          liste.forEach((x) => x.state === 'sirada' && (x.state = 'hata'));
        } else if (p.got >= p.bytes) p.state = 'dogrulaniyor';
      }
      if (liste.every((x) => !x.required || x.state === 'var' || (kayit.setup.mode === 'altyazi' && /^ses/.test(x.id)))) kayit.setup = { ...kayit.setup, done: true };
      paketDuyur();
    }, 250);
  };
  if (hal === 'kurulum' || hal === 'kurulum-durdu') {
    liste[0].state = hal === 'kurulum' ? 'iniyor' : 'hata';
    liste[0].got = 118e6;
    liste[1].state = liste[2].state = hal === 'kurulum' ? 'sirada' : 'hata';
    kayit.setup.mode = 'yerel';
    if (hal === 'kurulum') setTimeout(yuru, 0);
  }

  if (kayit.yenileme) {
    Object.assign(liste[0], { got: 86e6, hiz: 2e6, ...(hal === 'yenileniyor' ? { state: 'iniyor' } : { state: 'hata', neden: 'sunucu', yeniden: true }) });
    if (hal === 'yenileniyor') setTimeout(yuru, 0);
  }

  if (karsilamada && (indirme === 'yarim' || indirme === 'durdu')) {
    liste[0].got = 118e6;
    liste.forEach((p) => p.required && (p.state = indirme === 'yarim' ? 'iniyor' : 'hata'));
    kayit.setup.mode = zayif ? 'altyazi' : 'yerel';
  }

  const oturumlar = {
    kapali: { state: 'kapali', lang: 'en', langName: 'İngilizce', text: '' },
    dil: { state: 'dil', lang: null, langName: '', text: '' },
    hazirlaniyor: { state: 'hazirlaniyor', lang: 'en', langName: 'İngilizce', text: '' },
    acik: { state: 'acik', lang: 'en', langName: 'İngilizce', text: '' },
    'hak-bitti': { state: 'acik', lang: 'en', langName: 'İngilizce', text: '' },
    mini: { state: 'acik', lang: 'en', langName: 'İngilizce', text: '' },
    ikisi: { state: 'acik', lang: 'en', langName: 'İngilizce', text: '' },
    altyazi: { state: 'altyazi', lang: 'en', langName: 'İngilizce', text: '' },
    olmaz: { state: 'olmaz', lang: 'tr', langName: 'Türkçe', text: kayit.uiLang === 'en' ? 'This video is already in Turkish.' : 'Bu video zaten Türkçe.' },
    sorun: { state: 'sorun', lang: 'en', langName: 'İngilizce', text: '' },
  };
  let oturum = oturumlar[hal] || oturumlar.kapali;
  const oturumYap = (yeni) => {
    oturum = yeni;
    duyur({ type: 'session', tabId: 1, session: kopya(oturum) });
  };

  const kalan = {
    groq: hal === 'ilk' ? { value: 105, unit: 'dk', exact: false, full: 105.3 } : { value: hal === 'hak-bitti' ? 0 : 60, unit: 'dk', exact: true, full: 105.3 },
    deepl: { value: 14, unit: 'saat', exact: true, full: 19 },
    gemini: { value: 9, unit: 'saat', exact: false, full: 9.6 },
    cloudflare: { value: 210, unit: 'dk', exact: false, full: 214 },
  };
  const ham = {
    groq: [{ label: 'whisper-large-v3-turbo', value: hal === 'hak-bitti' ? '0 / 100' : '43 / 100' }, { label: 'whisper-large-v3', value: '71 / 100' }],
    deepl: [{ label: 'karakter', value: '131.000 / 500.000' }],
    gemini: [{ label: 'Gemini 3 Flash', value: '20 / 20' }, { label: 'Gemini 3.1 Flash-Lite', value: '500 / 500' }],
    cloudflare: [{ label: 'nöron', value: '~10000 / 10000' }],
  };

  const cevaplar = {
    'ui-state': () => {
      if (hal === 'yanit-yok') return null;
      const yok = hal === 'youtube-degil';
      const eksik = kayit.setup.done && ['ceviri-eksik', 'ceviri-olmaz'].includes(hal);
      return {
        tab: { id: 1, youtube: !yok, video: !yok, mini: hal === 'mini', reload: hal === 'eski', url: yok ? null : 'https://www.youtube.com/watch?v=ornek123456&list=PL1&pp=x', t: yok ? null : 252, title: yok ? '' : 'What your brain does while you sleep', channel: null },
        session: yok ? { state: 'kapali' } : kopya(kayit.setup.done && !eksik ? oturum : { ...oturum, state: 'kurulum' }),
      };
    },
    'dub-start': async () => {
      await bekle(300);
      if (hal === 'yenile') return { ok: false, error: 'yenile' };
      oturumYap(oturumlar.hazirlaniyor);
      setTimeout(() => oturum.state === 'hazirlaniyor' && oturumYap(kayit.view === 'altyazi' ? oturumlar.altyazi : oturumlar.acik), 2500);
      return { ok: true };
    },
    'dub-stop': () => {
      oturumYap(oturumlar.kapali);
      return { ok: true };
    },
    'key-test': async () => {
      await bekle(hal === 'anahtar-uzun' ? 25000 : 1200);
      const error = { 'anahtar-hata': 'gecersiz', 'baglanti-yok': 'baglanti', 'anahtar-limit': 'limit' }[hal];
      return error ? { ok: false, error } : { ok: true, left: null };
    },
    'key-save': ({ provider, key }) => {
      if (hal === 'kayit-hata') return { ok: false };
      if (provider === 'groq') bozuk = false;
      kayit.cloudKeys = { ...kayit.cloudKeys, [provider]: { s: 'ornek', son: key.slice(-4) } };
      return { ok: true };
    },
    'key-remove': ({ provider }) => {
      delete kayit.cloudKeys[provider];
      return { ok: true };
    },
    usage: () => SERVISLER.map(({ id }) => ({ provider: id, connected: Boolean(kayit.cloudKeys[id]), left: kayit.cloudKeys[id] && !(id === 'groq' && bozuk) ? kalan[id] : null, bad: id === 'groq' && bozuk && Boolean(kayit.cloudKeys.groq), resets: null, raw: ham[id] })),
    'device-check': async () => {
      const sesVar = liste[0].state === 'var';
      await bekle(sesVar ? 2400 : 900);
      if (hal === 'yanit-yok') return null;
      const bos = { freeMB: hal === 'disk' ? 120 : 52000, needMB: 300 };
      if (hal === 'zayif') return { ...bos, state: 'yetmiyor', gpu: null, ram: 8 };
      if (hal === 'bellek') return { ...bos, state: 'yetmiyor', gpu: 'NVIDIA GeForce GTX 1050', ram: 4 };
      if (hal === 'disk') return { ...bos, state: 'disk', gpu: kart.gpu, ram: 16 };
      if (!sesVar) return { ...bos, state: 'tahmin', gpu: kart.gpu, ram: 16 };
      const sonuc = { ...bos, ...kart, state: { yavas: 'yetmiyor', sinirda: 'sinirda' }[hal] || 'uygun', speed: { yavas: 0.9, sinirda: 0.5 }[hal] || 0.2 };
      kayit.setup = { ...kayit.setup, device: sonuc };
      return sonuc;
    },
    demo: async () => {
      await bekle(1800);
      if (hal === 'ses-hata') return null;
      if (hal === 'ses-mesgul') return { ok: false, error: 'oturum' };
      duyur({ type: 'demo' });
      await bekle(3200);
      return { ok: true, speed: 0.2 };
    },
    'first-video': () => ({ ok: hal !== 'video-hata' }),
    site: () => ({ kaldirma: Boolean(ornekSecim('site')) }), // ?site=1: kaldırma sayfası yayındaymış gibi
    packs: () => kopya(liste),
    'pack-get': ({ ids }) => {
      liste.forEach((p) => ids.includes(p.id) && p.state !== 'var' && (p.state = 'sirada'));
      paketDuyur();
      yuru();
      return { ok: true };
    },
    'pack-pause': () => {
      liste.forEach((p) => ['iniyor', 'sirada'].includes(p.state) && (p.state = 'duraklatildi'));
      paketDuyur();
      return { ok: true };
    },
    'pack-resume': () => {
      liste.forEach((p) => p.state === 'duraklatildi' && (p.state = 'sirada'));
      yuru();
      return { ok: true };
    },
    'pack-remove': ({ id }) => {
      liste.forEach((p) => p.id === id && Object.assign(p, { state: 'yok', got: 0 }));
      paketDuyur();
      return { ok: true };
    },
  };

  return {
    oku: (anahtarlar) => kopya(Object.fromEntries(anahtarlar.filter((k) => k in kayit).map((k) => [k, kayit[k]]))),
    yaz: (parca) => void Object.assign(kayit, kopya(parca)),
    mesaj: async (type, ek) => cevaplar[type]?.(ek) ?? null,
    dinle: (d) => dinleyenler.push(d),
    ceviri: hal === 'ceviri-olmaz' ? 'olmaz' : (kurulumda && !inik && !indirme) || hal === 'ceviri-eksik' ? 'yok' : 'var',
    async ceviriIndir(ilerleme) {
      for (let y = 0; y <= 100; y += 10) {
        ilerleme?.(y);
        await bekle(hal === 'ceviri-uzun' ? 2500 : 200);
        if (hal === 'ceviri-hata' && y === 50) return 'yok';
      }
      return (this.ceviri = 'var');
    },
  };
}
