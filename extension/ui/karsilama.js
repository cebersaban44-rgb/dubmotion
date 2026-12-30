// Kurulum: 1) "Başla" → indirme başlar. 2) İndirme sürerken tek soru: "Çeviriyi kim yapsın?" Yanıt tek tıklamadır, kimse beklemez; anahtar
// isteyen aynı ekranda ekler. 3) Kalan indirme ve hız ölçümü. 4) "Hazır. Dinle bak.": ürün konuşur.
// Sayfa istenen anda kapatılabilir: indirme arka planda sürer, açılınca nerede kalındıysa oradan devam edilir.
import { m, dilKur, sayi } from './metin.js';
import {
  EKLENTI, SERVISLER, servisBul, anahtarOzeti, izinVar, panoOku, ayarOku, ayarYaz, ayarDinle, kurulumYaz, cihazKaydi, cihaz, paketler, paketIndir, paketDuraklat, paketSurdur, motorDinle, adres,
  kurulumPaketleri, indirmeOzeti, mb, ceviriServisiVar, ceviriDurumu, ceviriIndir, seslendir, ilkVideo, kisayol, ornekSecim,
} from './api.js';
import { h, ikon, yuz, kapsul, bolmeli, dugme, cubuk, temaUygula, duyur, yenile, anahtarKutusu } from './parca.js';
import { ONERI, siradaki, ceviriBagli, ozetSatirlari, oranli, oranlar, kalite, kaliteBolumu, anahtarAdimlari } from './servis.js';
import { durmaSozu } from './paket.js';
import { altyaziOrnegi } from './sahne.js';

const EN_AZ_BELLEK = 8; // GB: istediğimiz
const BELLEK_SINIRI = 6; // GB: engellediğimiz (sw.js measureDevice ile aynı); 8 GB'lık bilgisayar ekran kartının payı yüzünden 6'ya kadar az görünebilir
const ust = document.getElementById('ust');
const kok = document.getElementById('kok');

let ayar;
let paketListe = [];
let kisa = { tus: '' };
let maske = {}; // bağlı servisler: servis → '•••• 3f7a'
let izinler = {}; // servis → adresine Chrome izni var mı
const s = {
  // bakiliyor · basla · zayif · disk · bakilamadi · secim · servis · iniyor · olcu · yavas · hazir
  adim: 'bakiliyor',
  cihaz: null,
  ceviri: { hal: 'yok', yuzde: 0 }, // Chrome'un Türkçe dosyası: yok · iniyor · hata · var · olmaz (servis gerekir)
  istekOlmadi: false,
  ses: 'bekliyor', // bekliyor · hazirlaniyor · konusuyor · hata · mesgul
  video: '', // acildi · olmadi
  servis: 'gemini', // anahtarı eklenen
  limitli: {}, // servis → anahtarı geçti ama hakkı şu an bitmiş
  olcum: null, // hız ölçümü (bir kez yapılır)
  olculdu: false,
};

const yalnizAltyazi = () => ayar.setup?.mode === 'altyazi';
const hedef = (mode = ayar.setup?.mode) => kurulumPaketleri(paketListe, mode);
const cevirmenYok = () => s.ceviri.hal === 'olmaz';
const asamada = () => s.adim === 'secim' || s.adim === 'servis';
/** Soru bir kez sorulur; yanıtı setup.secim'de durur ('yerel' | 'bulut' (hibrit) | 'sonra'). Çeviri servisi zaten bağlıysa hiç sorulmaz. */
const sorulacak = () => !ayar.setup?.secim && !ceviriBagli(maske);
/** Chrome'un çevirmeni yoksa "yalnız bilgisayarım" diye bir seçenek de yoktur: doğrudan servis seçilir. */
const ilkAdim = () => (cevirmenYok() ? 'servis' : 'secim');
const boyut = (mode) => mb(hedef(mode).reduce((t, p) => t + (p.bytes || 0), 0));

// ---------------------------------------------------------------- çizim

function ustCiz() {
  yenile(ust, h(
    'div',
    { class: 'bas' },
    h('span', { class: 'ad' }, yuz(32), m('ad')),
    bolmeli({
      ad: m('k_dil'), secenekler: [['tr', 'Türkçe'], ['en', 'English']], deger: ayar.uiLang === 'en' ? 'en' : 'tr', odak: 'dil',
      degis(v) {
        ayarYaz({ uiLang: (ayar.uiLang = v) });
        hepsiniCiz();
      },
    }),
  ));
}
function ciz() {
  kok.classList.toggle('asama', asamada());
  if (asamada()) {
    seritCiz();
    return yenile(kok, [s.adim === 'secim' ? secim() : servisEkle(), serit], 'h1');
  }
  yenile(kok, s.adim === 'hazir' ? hazir() : [tanitim(), h('section', { class: 'kart' }, kart())], 'h1');
}
function hepsiniCiz() {
  kutular.clear(); // yazıları eski dilde kalmasın
  dilKur(ayar.uiLang);
  temaUygula(ayar.theme);
  document.title = m('k_baslik') + (EKLENTI ? '' : ` (${m('ornek')})`);
  ustCiz();
  ciz();
}
function git(adim) {
  if (s.adim === adim) return ciz();
  s.adim = adim;
  ciz();
  if (asamada()) return scrollTo(0, 0); // odak başlığa geçti, ekran okuyucu onu okur
  duyur([...kok.querySelectorAll('.kart h2, .kart p')].slice(0, 2).map((e) => e.textContent).join('. '));
}

// Sese yetmeyen bilgisayarda tanıtım da ses sözü vermez.
const tanitim = () => {
  const on = s.adim === 'zayif' || s.adim === 'yavas' || yalnizAltyazi() ? 'k_hosAltyazi' : 'k_hos';
  return h('div', null, h('h1', { tabindex: '-1' }, m(on)), h('p', { class: 'giris' }, m(on + '1')), h('p', { class: 'giris' }, m(on + '2')));
};
const birincil = (yazi, is) => dugme(yazi, { tur: 'birincil', boy: 'buyuk', ek: 'tam', 'data-odak': 'birincil', onclick: is });
const kartBasi = (hal, baslik, metin) => [yuz(48, hal), h('h2', null, baslik), metin && h('p', null, metin)];

// ---------------------------------------------------------------- ilk ekran: tek kart

function kart() {
  const c = s.cihaz;
  switch (s.adim) {
    case 'bakiliyor':
      return kartBasi('hazirlik', m('k_bakiliyor'), m('k_bakiliyorAlt'));
    case 'basla':
      return [kartBasi('notr', m(cevirmenYok() ? 'k_kartServis' : 'k_kart'), m(cevirmenYok() ? 'k_kartServisAlt' : 'k_kartAlt')), birincil(m('k_basla'), () => basla('yerel')), boyutNotu('yerel'), h('p', { class: 'not' }, m('k_onay'))];
    case 'zayif': {
      const gb = c.ram > 512 ? c.ram / 1024 : c.ram;
      const neden = gb > 0 && gb < BELLEK_SINIRI ? m('k_zayif_bellek', { n: sayi(gb), en: EN_AZ_BELLEK }) : m('k_zayif_kart');
      return [kartBasi('notr', m('k_zayif'), neden), birincil(m('k_altyaziylaBasla'), () => basla('altyazi')), boyutNotu('altyazi'), h('p', { class: 'not' }, m('k_onay'))];
    }
    case 'disk':
      return [kartBasi('sorun', c.needMB > 0 ? m('k_disk', { n: sayi(c.needMB) }) : m('k_diskBilinmez'), m('k_diskAlt')), birincil(m('k_yenidenBak'), bak)];
    case 'bakilamadi':
      return [kartBasi('sorun', m('k_bakilamadi'), m('k_bakilamadiAlt')), birincil(m('yenidenDene'), bak)];
    case 'olcu':
      return kartBasi('hazirlik', m('k_olcu'), m('k_olcuAlt'));
    case 'yavas':
      return [kartBasi('notr', m('k_zayif'), m('k_zayif_hiz')), birincil(m('k_altyaziylaSurdur'), altyaziyaGec)];
    default:
      return indirme();
  }
}
const boyutNotu = (mode) => boyut(mode) > 0 && h('p', { class: 'not' }, m('k_boyut', { n: boyut(mode) }), !['var', 'olmaz'].includes(s.ceviri.hal) && ' ' + m('k_boyutCeviri'));

function indirme() {
  const o = indirmeHali();
  const eylem = (yazi, is) => dugme(yazi, { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'eylem', onclick: is });
  if (o.hal === 'bitti') {
    // Bizim dosyalar tamam; Chrome'un Türkçe dosyası ya iniyor ya da yeni bir tıklama istiyor.
    if (cevirmenYok()) return [kartBasi('sorun', m('c_olmaz'), m('c_olmazAlt')), birincil(m('d_servisBagla'), () => git('servis'))];
    if (s.ceviri.hal === 'iniyor') return [kartBasi('hazirlik', m('c_iniyor'), m('c_iniyorAlt')), cubuk(s.ceviri.yuzde, m('k_ilerleme'), 8)];
    return [kartBasi(s.ceviri.hal === 'hata' ? 'sorun' : 'notr', m('c_eksik'), m(s.ceviri.hal === 'hata' ? 'c_hata' : 'c_eksikAlt')), birincil(m(s.ceviri.hal === 'hata' ? 'yenidenDene' : 'indir'), ceviriyiIndir)];
  }
  const [hal, baslik, metin] = {
    iniyor: ['hazirlik', m('k_iniyor'), m('k_iniyorAlt')],
    duraklatildi: ['notr', m('k_duraklatildi'), m('k_koptuAlt')],
    hata: ['sorun', ...durmaSozu(o)],
  }[o.hal];
  return [
    kartBasi(hal, baslik, metin),
    cubuk(o.yuzde, m('k_ilerleme'), 8),
    h('div', { class: 'olcu sayi' }, h('span', null, o.toplam > 0 && m('ikisi', { a: mb(o.inen), b: mb(o.toplam) })), h('span', { class: 'ikinci' }, kalanSure(o))),
    o.hal === 'iniyor' && eylem(m('duraklat'), paketDuraklat),
    o.hal === 'duraklatildi' && eylem(m('surdur'), () => (ceviriyiIndir(), paketSurdur())),
    o.hal === 'hata' && eylem(m('yenidenDene'), () => (ceviriyiIndir(), paketleriIste())),
  ];
}

// Kesin engeller: ekran kartı yok, bellek ya da yer az. Ses dosyası inmeden hız bilinmez, bu yüzden burada söylenmez.
async function bak() {
  git('bakiliyor');
  const [c, liste] = await Promise.all([cihaz(), paketler()]);
  if (liste.length) paketListe = liste;
  s.cihaz = c;
  if (c?.state === 'yetmiyor') ayar.setup = await kurulumYaz({ device: c });
  git({ tahmin: 'basla', uygun: 'basla', sinirda: 'basla', yetmiyor: 'zayif', disk: 'disk' }[c?.state] || 'bakilamadi');
}

/** Tıklamanın içinde çalışır: Chrome'un çeviri dosyası ancak böyle inebilir. mode: 'yerel' | 'altyazi' */
async function basla(mode) {
  ceviriyiIndir();
  ayar.setup = { ...ayar.setup, mode };
  if (mode === 'altyazi') ayarYaz({ view: (ayar.view = 'altyazi') });
  git(sorulacak() ? ilkAdim() : 'iniyor');
  ayar.setup = await kurulumYaz({ mode });
  paketleriIste();
}

async function ceviriyiIndir() {
  if (['var', 'iniyor', 'olmaz'].includes(s.ceviri.hal)) return;
  s.ceviri = { hal: 'iniyor', yuzde: 0 };
  indirmeCiz();
  const sonuc = await ceviriIndir((y) => {
    s.ceviri.yuzde = y;
    indirmeCiz();
  });
  s.ceviri = { hal: sonuc === 'yok' ? 'hata' : sonuc, yuzde: 0 };
  ilerle();
}

async function paketleriIste() {
  s.istekOlmadi = false;
  if (!paketListe.length) paketListe = await paketler();
  const ids = hedef().filter((p) => p.state !== 'var').map((p) => p.id);
  if (!paketListe.length || (ids.length && !(await paketIndir(ids))?.ok)) s.istekOlmadi = true;
  ilerle();
}

/** Özet + ekranda söylenecek hâl; istek hiç başlamadıysa da hata sayılır. */
function indirmeHali() {
  const o = indirmeOzeti(hedef());
  if (s.istekOlmadi) return { ...o, hal: 'hata' };
  return o.hal === 'bekliyor' || o.hal === 'bos' ? { ...o, hal: 'iniyor' } : o;
}

let sonHal = '';
function indirmeCiz() {
  if (s.adim !== 'iniyor' && !asamada()) return;
  const { hal } = indirmeHali();
  if (asamada()) seritCiz(); // yalnız şerit yenilenir: yazılan anahtara ve okunan yazıya dokunulmaz
  else ciz();
  if (sonHal !== hal && (hal === 'hata' || hal === 'duraklatildi')) duyur(hal === 'duraklatildi' ? m('k_duraklatildi') : durmaSozu(indirmeHali()).join('. '));
  sonHal = hal;
}

/** Her indirme adımından sonra: iki indirme de bittiyse kendiliğinden ölçüme, sonra "Hazır"a geçer. */
async function ilerle() {
  if (asamada()) {
    if (s.adim === 'secim' && cevirmenYok()) return git('servis');
    if (indirmeHali().hal === 'bitti' && !yalnizAltyazi() && !olculmus()) olc(); // seçim yapılırken hız da ölçülür, sonra beklenmez
    return indirmeCiz();
  }
  if (s.adim !== 'iniyor') return;
  if (indirmeHali().hal !== 'bitti' || !(s.ceviri.hal === 'var' || (await ceviriServisiVar()))) return indirmeCiz();
  if (s.geciyor) return; // paket haberleri art arda gelir, geçiş bir kez yapılır
  s.geciyor = true;
  if (!ayar.setup.done) ayar.setup = await kurulumYaz({ done: true });
  if (yalnizAltyazi()) return hazirOl();
  if (olculmus()) return hazirOl();
  if (!s.olculdu) git('olcu');
  const c = await olc();
  if (c?.state === 'yetmiyor') return git('yavas');
  hazirOl(); // ölçülemediyse de sürer: ses dosyası burada, sonuç "Yardım"da yeniden denenebilir
}
const olculmus = () => ['uygun', 'sinirda'].includes(cihazKaydi(ayar.setup)?.state);
const olc = () =>
  (s.olcum ||= cihaz().then((c) => {
    s.olculdu = true;
    if (c?.state) ayar.setup = { ...ayar.setup, device: c };
    return (s.cihaz = c);
  }));
async function altyaziyaGec() {
  await ayarYaz({ view: (ayar.view = 'altyazi') });
  ayar.setup = await kurulumYaz({ mode: 'altyazi' });
  hazirOl();
}

// Kalan süre yalnız gerçekten ölçülen hızdan hesaplanır (son 20 saniye).
let hiz = [];
function kalanSure({ hal, inen, toplam }) {
  if (hal !== 'iniyor') return m('k_bekliyor');
  const ilk = hiz[0];
  const son = hiz.at(-1);
  if (!ilk || son.t - ilk.t < 3000 || son.inen <= ilk.inen) return '';
  const sn = ((toplam - inen) * (son.t - ilk.t)) / (son.inen - ilk.inen) / 1000;
  return sn < 60 ? m('k_kalanAz') : m('k_kalanDk', { n: Math.ceil(sn / 60) });
}
function hizYaz({ hal, inen }) {
  if (hal !== 'iniyor') hiz = [];
  else hiz.push({ t: Date.now(), inen });
  while (hiz.length > 2 && hiz.at(-1).t - hiz[0].t > 20000) hiz.shift();
}

// ---------------------------------------------------------------- çeviriyi kim yapsın? (indirme sürerken)

const kutular = new Map(); // servis → anahtar kutusu; servisler arasında gezinirken yazılan kaybolmaz
const serit = h('section', { class: 'serit' });

/** Soruyu yanıtlar. Yanıt bir kez saklanır; sonra kalan indirmeye, o da bittiyse doğrudan "Hazır"a geçilir. */
async function yanitla(yanit) {
  if (!asamada()) return;
  s.adim = 'iniyor';
  ayar.setup = await kurulumYaz({ secim: yanit });
  scrollTo(0, 0);
  await ilerle();
  if (s.adim === 'iniyor') duyur(kok.querySelector('.kart h2')?.textContent || '');
}

// "Yalnız bulut" diye bir yol yoktur: servis bağlıyken de hakkı bitince ya da yanıt vermeyince iş bilgisayara kalır (hibrit).
function secim() {
  const yer = (simge, yazi) => h('span', null, ikon(simge, 24), yazi);
  const satirlar = (kim) => h('dl', null, ['ceviri', 'sure', 'giden'].map((k) => h('div', null, h('dt', null, m('k_r_' + k)), h('dd', null, oranli(`k_${kim}_${k}`, 'k_hibrit_oran')))));
  const yolKarti = (kim, baslik, akis, yazi, tur, is, not) =>
    h(
      'section',
      { class: 'panel yol', 'aria-labelledby': 'yol-' + kim },
      h('h2', { id: 'yol-' + kim }, baslik),
      h('p', { class: 'akis' }, akis),
      satirlar(kim),
      dugme(yazi, { tur, boy: 'buyuk', ek: 'tam', 'data-odak': 'yol-' + kim, 'aria-describedby': 'yol-not-' + kim, onclick: is }),
      h('p', { class: 'not', id: 'yol-not-' + kim }, not),
    );
  return [
    asamaBasi(m('k_yol'), [m('k_yolAlt'), ' ', h('a', { href: '#kalite-ad', class: 'atla', 'data-odak': 'kalite' }, m('v_kaliteBaslik'))], yalnizAltyazi() && m('k_yolAltyazi')),
    h(
      'div',
      { class: 'yollar' },
      yolKarti('hibrit', [m('k_yolHibrit'), h('small', null, ` (${m('k_onerilen')})`)], [yer('bulut', m('k_onceBulut')), ikon('sag'), yer('bilgisayar', m('k_sonraYerel'))], m('k_anahtarEkle'), 'birincil', () => git('servis'), m('k_anahtarNedir')),
      yolKarti('yerel', m('k_yolYerel'), yer('bilgisayar', m('k_hepYerel')), m('k_yerelDevam'), 'ikincil', () => yanitla('yerel'), m('k_yerelSonra')),
    ),
    kaliteBolumu({ ses: !yalnizAltyazi(), sinif: 'panel' }),
  ];
}
const asamaBasi = (baslik, ...altlar) => h('div', { class: 'asama-bas' }, h('h1', { tabindex: '-1' }, baslik), altlar.filter(Boolean).map((a) => h('p', { class: 'giris' }, a)));

// Solda bütün servisler, sağda seçilenin adımları ve kutusu. Çıkış hep aynı yerde: bağlamadan da tek tıkla geçilir.
function servisEkle() {
  const yok = cevirmenYok();
  const bagli = SERVISLER.some((x) => maske[x.id]);
  const secili = servisBul(s.servis);
  return [
    yok ? asamaBasi(m('k_cevirmenYok'), m('k_cevirmenYokAlt'), yalnizAltyazi() && m('v_sesUretmez')) : asamaBasi(m('k_servisSec'), m('k_servisSecAlt')),
    h(
      'div',
      { class: 'ekleme' },
      h('div', { class: 'sol' }, h('div', { class: 'servisler', role: 'radiogroup', 'aria-label': m('k_servisler') }, ONERI.map(servisSecenegi)), oranlar(kalite({ ses: false }))),
      sirala(h('section', { class: 'panel', 'aria-labelledby': 'panel-ad' }, maske[secili.id] ? baglandi(secili) : [h('h2', { id: 'panel-ad' }, m('k_ekle', { servis: secili.ad })), h('p', { class: 'not' }, m('k_anahtarNedir')), anahtarAdimlari(secili), kutu(secili)]), secili, 1),
    ),
    h(
      'div',
      { class: 'cikis' },
      !yok && !bagli && dugme(m('k_geri'), { 'data-odak': 'geri', onclick: () => git('secim') }),
      ceviriBagli(maske) || (bagli && !yok)
        ? !maske[secili.id] && dugme(m('surdur'), { tur: 'ikincil', 'data-odak': 'cikis', onclick: () => yanitla('bulut') })
        : dugme(m(yok ? 'k_simdiDegil' : 'k_yerelDevam'), { tur: 'ikincil', 'data-odak': 'cikis', 'aria-describedby': yok ? 'cikis-not' : null, onclick: () => yanitla(yok ? 'sonra' : 'yerel') }),
      yok && !ceviriBagli(maske) && h('p', { class: 'not', id: 'cikis-not' }, m('k_simdiDegilAlt')),
    ),
  ];
}

/** Dar pencerede kutu, seçilen servisin hemen altına iner (yalnız görünen sıra; geniş pencerede etkisizdir). */
function sirala(el, x, ek = 0) {
  el.style.order = ONERI.indexOf(x) * 2 + ek;
  return el;
}

function servisSecenegi(x) {
  const yetmez = cevirmenYok() && !x.cevirir && !ceviriBagli(maske); // tek başına Türkçeyi başlatamaz
  const oneri = siradaki(maske) === x;
  const im = maske[x.id] ? m('v_bagli') : oneri && !yetmez ? m(ONERI.some((y) => maske[y.id]) ? 'v_sirada' : 'v_onerilen') : '';
  const secenek = h('input', {
    type: 'radio', name: 'servis', checked: s.servis === x.id, disabled: yetmez, 'data-odak': 'sec-' + x.id, 'aria-describedby': 'ozet-' + x.id,
    onchange() {
      s.servis = x.id;
      ciz();
    },
  });
  return sirala(
    h(
      'div',
      { class: 'servis-sec' + (yetmez ? ' yetmez' : '') },
      h('label', null, secenek, h('span', null, h('b', null, x.ad), im && h('small', null, ` (${im})`))),
      h('div', { class: 'ozet', id: 'ozet-' + x.id }, h('p', null, m('v_is_' + x.id), yetmez && ' ' + m('k_tekBasinaYetmez')), h('dl', { class: 'bilgi' }, ozetSatirlari(x))),
    ),
    x,
  );
}

function kutu(x) {
  if (!kutular.has(x.id)) {
    kutular.set(x.id, anahtarKutusu({
      servis: x.id,
      izinli: izinler[x.id],
      async sonuc(limit) {
        kutular.delete(x.id);
        s.limitli[x.id] = limit;
        maske = await anahtarOzeti();
        if (s.adim !== 'servis') return; // bu arada "yalnız bilgisayarım" denmiş: anahtar yine de kayıtlı
        s.servis = x.id;
        ciz();
        kok.querySelector('#panel-ad')?.focus();
      },
    }));
  }
  return kutular.get(x.id);
}

function baglandi(x) {
  const yok = cevirmenYok();
  const limit = s.limitli[x.id];
  const digerCeviri = SERVISLER.some((y) => y !== x && y.cevirir && maske[y.id]);
  const yeni = siradaki(maske);
  const alt = limit ? (yok && x.cevirir && !digerCeviri ? 'k_bagliLimitOlmaz' : 'k_bagliLimitAlt') : yok && !digerCeviri ? 'k_bagliAltOlmaz' : 'k_bagliAlt';
  return [
    h('div', { class: 'bagli-bas' }, ikon(limit ? 'uyari' : 'tamam', 28), h('h2', { id: 'panel-ad', tabindex: '-1' }, m(limit ? 'k_bagliLimit' : 'k_bagli', { servis: x.ad }))),
    h('p', null, m(alt)),
    dugme(m('surdur'), { tur: 'birincil', boy: 'buyuk', ek: 'tam', 'data-odak': 'cikis', onclick: () => yanitla('bulut') }),
    yeni && h(
      'div',
      { class: 'yedek' },
      h('h3', null, m('k_yedek')),
      h('p', null, m('k_neden_' + yeni.id)),
      dugme(m('k_ekle', { servis: yeni.ad }), {
        tur: 'ikincil', boy: 'kucuk', 'data-odak': 'yedek',
        onclick() {
          s.servis = yeni.id;
          ciz();
          kok.querySelector(`[data-odak="sec-${yeni.id}"]`)?.focus();
        },
      }),
    ),
  ];
}

/** Aşama açıkken indirmenin durumu: tek satır, sayfanın altında. Hiçbir düğmeyi kilitlemez. */
function seritCiz() {
  const o = indirmeHali();
  const ceviriGerek = !cevirmenYok() && !ceviriBagli(maske);
  const eylem = (yazi, is) => dugme(yazi, { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'eylem', onclick: is });
  const sayilar = [o.toplam > 0 && m('ikisi', { a: mb(o.inen), b: mb(o.toplam) }), o.hal === 'iniyor' && kalanSure(o)].filter(Boolean).join(' · ');
  let hal, baslik, alt, sag, yuzde = o.yuzde;
  if (o.hal === 'iniyor') [hal, baslik, alt, sag] = ['hazirlik', m('k_serit'), sayilar, dugme(m('duraklat'), { boy: 'kucuk', 'data-odak': 'eylem', onclick: paketDuraklat })];
  else if (o.hal === 'duraklatildi') [hal, baslik, alt, sag] = ['notr', m('k_duraklatildi'), sayilar, eylem(m('surdur'), () => (ceviriyiIndir(), paketSurdur()))];
  else if (o.hal === 'hata') [hal, baslik, alt, sag] = ['sorun', ...durmaSozu(o), eylem(m('yenidenDene'), () => (ceviriyiIndir(), paketleriIste()))];
  else if (ceviriGerek && s.ceviri.hal === 'iniyor') [hal, baslik, alt, yuzde] = ['hazirlik', m('c_iniyor'), m('c_iniyorAlt'), s.ceviri.yuzde];
  else if (ceviriGerek && s.ceviri.hal !== 'var') [hal, baslik, alt, sag, yuzde] = [s.ceviri.hal === 'hata' ? 'sorun' : 'notr', m('c_eksik'), m(s.ceviri.hal === 'hata' ? 'c_hata' : 'c_eksikAlt'), eylem(m(s.ceviri.hal === 'hata' ? 'yenidenDene' : 'indir'), ceviriyiIndir), null];
  else [hal, baslik, alt, yuzde] = ['notr', m('k_seritBitti'), !yalnizAltyazi() && !cevirmenYok() && m('k_seritBittiAlt'), null];
  serit.setAttribute('aria-label', m('k_ilerleme'));
  yenile(serit, [
    h('div', { class: 'serit-ic' }, yuz(32, hal), h('div', { class: 'ikili' }, h('span', null, baslik), alt && h('span', { class: 'alt sayi' }, alt)), sag),
    yuzde !== null && cubuk(yuzde, m('k_ilerleme')),
  ]);
}

// ---------------------------------------------------------------- son ekran: hazır

function hazirOl() {
  s.adim = 'hazir';
  ciz();
  scrollTo(0, 0);
  kok.querySelector('h1').focus({ preventScroll: true });
  if (!yalnizAltyazi()) konus();
}

async function konus() {
  if (s.ses === 'hazirlaniyor' || s.ses === 'konusuyor') return;
  s.ses = 'hazirlaniyor';
  ciz();
  const c = await seslendir(m('k_cumle'));
  s.ses = c?.ok ? 'bekliyor' : c?.error === 'oturum' ? 'mesgul' : 'hata';
  if (s.adim !== 'hazir') return;
  ciz();
  if (s.ses !== 'bekliyor') duyur(sesYazisi());
}
const sesYazisi = () => ({ hazirlaniyor: m('k_sesHazirlaniyor'), konusuyor: m('k_konusuyor'), hata: m('k_sesOlmadi'), mesgul: m('k_sesMesgul') })[s.ses] || '';

function hazir() {
  const altyazi = yalnizAltyazi();
  const mesgul = s.ses === 'hazirlaniyor' || s.ses === 'konusuyor';
  const video = { acildi: 'k_ilkVideoAcildi', olmadi: 'k_ilkVideoOlmadi' }[s.video];
  return [
    h(
      'div',
      null,
      h('h1', { tabindex: '-1' }, m(altyazi ? 'k_hazirAltyazi' : 'k_hazir')),
      !['hata', 'mesgul'].includes(s.ses) && h('p', { class: 'giris' }, m(altyazi ? 'k_hazirAltyaziAlt' : 'k_hazirAlt')),
      cihazKaydi(ayar.setup)?.state === 'sinirda' && !altyazi && h('p', { class: 'giris' }, m('k_sinirda')),
      h(
        'div',
        { class: 'eylemler' },
        dugme(m('k_ilkVideo'), { tur: 'birincil', boy: 'buyuk', 'data-odak': 'birincil', onclick: videoAc }),
        !altyazi && dugme('', { tur: 'ikincil', boy: 'buyuk', 'data-odak': 'dinle', 'aria-disabled': mesgul ? 'true' : null, onclick: konus }, ikon('oynat', 20), m('k_yenidenDinle')),
      ),
      video && h('p', { class: 'durum' }, m(video)),
      h('div', { class: 'sonra' }, h('div', null, m('k_sonra'), kisa.tus && h('small', null, m('k_kisayol', { tus: kisa.tus }))), kapsul()),
      h('a', { class: 'dugme yalin kucuk iyilestir', href: adres('ayarlar', 'ceviri') }, m(ceviriBagli(maske) ? 'b_ceviri' : 'k_servisEkle'), ikon('sag', 18)),
      h('p', { class: 'yapay' }, m(altyazi ? 'k_yapayAltyazi' : 'k_yapay')),
    ),
    altyazi
      ? altyaziOrnegi(ayar)
      : h(
          'div',
          { class: 'konusan' },
          yuz(168, s.ses === 'konusuyor' ? 'acik' : s.ses === 'hazirlaniyor' ? 'hazirlik' : 'notr'),
          h('p', { lang: 'tr' }, m('k_cumle')),
          h('small', null, sesYazisi()),
        ),
  ];
}

async function videoAc() {
  const c = await ilkVideo();
  s.video = c?.ok ? 'acildi' : 'olmadi';
  ciz();
  duyur(m(c?.ok ? 'k_ilkVideoAcildi' : 'k_ilkVideoOlmadi'));
}

// ---------------------------------------------------------------- başlangıç

motorDinle({
  paketler(liste) {
    if (!ayar) return;
    paketListe = liste;
    if (s.adim !== 'iniyor' && !asamada()) return;
    s.istekOlmadi = false;
    hizYaz(indirmeHali());
    ilerle();
  },
  konusuyor() {
    if (s.ses !== 'hazirlaniyor' || s.adim !== 'hazir') return;
    s.ses = 'konusuyor';
    ciz();
  },
});
ayarDinle(async (parca) => {
  if (!ayar) return;
  const { anahtarlar, ...yeni } = parca;
  Object.assign(ayar, yeni);
  if ('uiLang' in yeni || 'theme' in yeni) hepsiniCiz();
  if (anahtarlar) {
    maske = await anahtarOzeti();
    if (s.adim === 'secim') ciz();
  }
  if (anahtarlar || 'cloudOn' in yeni) ilerle(); // çeviri servisi bu arada öteki sekmede bağlandıysa
});
addEventListener('online', indirmeCiz);
addEventListener('offline', indirmeCiz);

ayar = await ayarOku();
hepsiniCiz();
[paketListe, s.ceviri.hal, kisa, maske] = await Promise.all([paketler(), ceviriDurumu(), kisayol(), anahtarOzeti()]);
izinler = Object.fromEntries(await Promise.all(SERVISLER.map(async (x) => [x.id, await izinVar(x.id)])));
if (s.ceviri.hal === 'iniyor') s.ceviri.hal = 'yok'; // Chrome bizim izleyemediğimiz bir indirme yapıyor; tıklama onu izlenir kılar
// Sayfa yenilense de Chrome kendi indirmesini sürdürür: bitince kişi boşuna "İndir"e basmasın, kurulum kendiliğinden ilerlesin.
setInterval(async () => {
  if ((s.adim !== 'iniyor' && !asamada()) || !['yok', 'hata'].includes(s.ceviri.hal) || (await ceviriDurumu()) !== 'var') return;
  s.ceviri = { hal: 'var', yuzde: 100 };
  ilerle();
}, 2000);

// Kaldığı yerden: "Başla"ya basılmışsa sorudan (yanıtlandıysa indirmeden), her şey bitmişse son ekrandan açılır.
// (İndirilenler ayarlardan silindiyse baştan başlar; kendiliğinden 250 MB inmez.)
const kalan = indirmeOzeti(hedef());
const ornekAdim = ornekSecim('adim');
if (ayar.setup?.mode && (kalan.inen > 0 || kalan.hal !== 'bekliyor')) {
  s.adim = sorulacak() ? ilkAdim() : 'iniyor';
  if (asamada()) ciz();
  if (kalan.hal === 'bekliyor') paketleriIste();
  else ilerle();
} else if (['indirme', 'secim', 'servis'].includes(ornekAdim)) {
  if (ornekAdim === 'indirme') ayar.setup = { ...ayar.setup, secim: 'yerel' };
  basla(ornekSecim() === 'zayif' ? 'altyazi' : 'yerel');
} else bak();

// Örnek kip: ?adim=servis kutuyu açar, &servis=deepl başka servisi seçer, &dene=1 örnek anahtarı yapıştırıp bağlar (sonucu ?ornek= seçer).
if (ornekAdim === 'servis') {
  s.servis = servisBul(ornekSecim('servis'))?.id || s.servis;
  git('servis');
  ciz();
  if (ornekSecim('dene')) {
    kutu(servisBul(s.servis)).querySelector('input').value = await panoOku();
    kutu(servisBul(s.servis)).requestSubmit();
  }
}
