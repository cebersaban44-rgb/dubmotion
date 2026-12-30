// Kurulum: iki ekran, tek karar yok. 1) "Başla" → aynı kartta indirme ve hız ölçümü. 2) "Hazır. Dinle bak.": ürün konuşur.
// Sayfa istenen anda kapatılabilir: indirme arka planda sürer, açılınca nerede kalındıysa oradan devam edilir.
import { m, dilKur, sayi } from './metin.js';
import {
  EKLENTI, ayarOku, ayarYaz, ayarDinle, kurulumYaz, cihazKaydi, cihaz, paketler, paketIndir, paketDuraklat, paketSurdur, motorDinle, adres,
  kurulumPaketleri, indirmeOzeti, mb, ceviriServisiVar, ceviriDurumu, ceviriIndir, seslendir, ilkVideo, kisayol, ornekSecim,
} from './api.js';
import { h, ikon, yuz, kapsul, bolmeli, dugme, cubuk, temaUygula, duyur, yenile } from './parca.js';
import { altyaziOrnegi } from './sahne.js';

const EN_AZ_BELLEK = 6; // GB; sw.js deviceCheck ile aynı
const ust = document.getElementById('ust');
const kok = document.getElementById('kok');

let ayar;
let paketListe = [];
let kisa = { tus: '' };
const s = {
  // bakiliyor · basla · zayif · disk · bakilamadi · iniyor · olcu · yavas · hazir
  adim: 'bakiliyor',
  cihaz: null,
  ceviri: { hal: 'yok', yuzde: 0 }, // Chrome'un Türkçe dosyası: yok · iniyor · hata · var · olmaz (servis gerekir)
  istekOlmadi: false,
  ses: 'bekliyor', // bekliyor · hazirlaniyor · konusuyor · hata · mesgul
  video: '', // acildi · olmadi
};

const yalnizAltyazi = () => ayar.setup?.mode === 'altyazi';
const hedef = (mode = ayar.setup?.mode) => kurulumPaketleri(paketListe, mode);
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
const ciz = () => yenile(kok, s.adim === 'hazir' ? hazir() : [tanitim(), h('section', { class: 'kart' }, kart())], 'h1');
function hepsiniCiz() {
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
  duyur([...kok.querySelectorAll('.kart h2, .kart p')].slice(0, 2).map((e) => e.textContent).join('. '));
}

// Sese yetmeyen bilgisayarda tanıtım da ses sözü vermez.
const tanitim = () => {
  const on = s.adim === 'zayif' || s.adim === 'yavas' || yalnizAltyazi() ? 'k_hosAltyazi' : 'k_hos';
  return h('div', null, h('h1', { tabindex: '-1' }, m(on)), h('p', { class: 'giris' }, m(on + '1')), h('p', { class: 'giris' }, m(on + '2')));
};
const birincil = (yazi, is) => dugme(yazi, { tur: 'birincil', boy: 'buyuk', ek: 'tam', 'data-odak': 'birincil', onclick: is });
const kartBasi = (hal, baslik, metin) => [yuz(48, hal), h('h2', null, baslik), metin && h('p', null, metin)];

// ---------------------------------------------------------------- 1. ekran: tek kart

function kart() {
  const c = s.cihaz;
  switch (s.adim) {
    case 'bakiliyor':
      return kartBasi('hazirlik', m('k_bakiliyor'), m('k_bakiliyorAlt'));
    case 'basla':
      return [kartBasi('notr', m('k_kart'), m('k_kartAlt')), birincil(m('k_basla'), () => basla('yerel')), boyutNotu('yerel'), h('p', { class: 'not' }, m('k_onay'))];
    case 'zayif': {
      const gb = c.ram > 512 ? c.ram / 1024 : c.ram;
      const neden = gb > 0 && gb < EN_AZ_BELLEK ? m('k_zayif_bellek', { n: sayi(gb), en: EN_AZ_BELLEK }) : m('k_zayif_kart');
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
const boyutNotu = (mode) => boyut(mode) > 0 && h('p', { class: 'not' }, m('k_boyut', { n: boyut(mode) }));

function indirme() {
  const o = indirmeHali();
  const eylem = (yazi, is) => dugme(yazi, { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'eylem', onclick: is });
  if (o.hal === 'bitti') {
    // Bizim dosyalar tamam; Chrome'un Türkçe dosyası ya iniyor ya da yeni bir tıklama istiyor.
    if (s.ceviri.hal === 'olmaz') return [kartBasi('sorun', m('c_olmaz'), m('c_olmazAlt')), h('a', { class: 'dugme birincil buyuk tam', href: adres('ayarlar', 'ceviri'), target: '_blank', 'data-odak': 'birincil' }, m('d_servisBagla'))];
    if (s.ceviri.hal === 'iniyor') return [kartBasi('hazirlik', m('c_iniyor'), m('c_iniyorAlt')), cubuk(s.ceviri.yuzde, m('k_ilerleme'), 8)];
    return [kartBasi(s.ceviri.hal === 'hata' ? 'sorun' : 'notr', m('c_eksik'), m(s.ceviri.hal === 'hata' ? 'c_hata' : 'c_eksikAlt')), birincil(m(s.ceviri.hal === 'hata' ? 'yenidenDene' : 'indir'), ceviriyiIndir)];
  }
  const [hal, baslik, metin] = {
    iniyor: ['hazirlik', m('k_iniyor'), m('k_iniyorAlt')],
    duraklatildi: ['notr', m('k_duraklatildi'), m('k_koptuAlt')],
    hata: ['sorun', m(navigator.onLine === false ? 'k_koptu' : 'k_durdu'), m('k_koptuAlt')],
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
  git('iniyor');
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
  if (s.adim !== 'iniyor') return;
  const { hal } = indirmeHali();
  ciz();
  if (sonHal !== hal && (hal === 'hata' || hal === 'duraklatildi')) duyur(kok.querySelector('h2').textContent);
  sonHal = hal;
}

/** Her indirme adımından sonra: iki indirme de bittiyse kendiliğinden ölçüme, sonra "Hazır"a geçer. */
async function ilerle() {
  if (s.adim !== 'iniyor') return;
  if (indirmeHali().hal !== 'bitti' || !(s.ceviri.hal === 'var' || (await ceviriServisiVar()))) return indirmeCiz();
  if (s.geciyor) return; // paket haberleri art arda gelir, geçiş bir kez yapılır
  s.geciyor = true;
  if (!ayar.setup.done) ayar.setup = await kurulumYaz({ done: true });
  if (yalnizAltyazi()) return hazirOl();
  if (['uygun', 'sinirda'].includes(cihazKaydi(ayar.setup)?.state)) return hazirOl(); // daha önce ölçülmüş
  git('olcu');
  const c = await cihaz();
  s.cihaz = c;
  if (c?.state === 'yetmiyor') return git('yavas');
  hazirOl(); // ölçülemediyse de sürer: ses dosyası burada, sonuç "Yardım"da yeniden denenebilir
}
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

// ---------------------------------------------------------------- 2. ekran: hazır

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
      h('a', { class: 'dugme yalin kucuk iyilestir', href: adres('ayarlar', 'ceviri') }, m('k_iyilestir'), ikon('sag', 18)),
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
    if (s.adim !== 'iniyor') return;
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
ayarDinle((parca) => {
  if (!ayar) return;
  const { anahtarlar, ...yeni } = parca;
  Object.assign(ayar, yeni);
  if ('uiLang' in yeni || 'theme' in yeni) hepsiniCiz();
  if (anahtarlar || 'cloudOn' in yeni) ilerle(); // çeviri servisi bu arada öteki sekmede bağlandıysa
});
addEventListener('online', indirmeCiz);
addEventListener('offline', indirmeCiz);

ayar = await ayarOku();
hepsiniCiz();
[paketListe, s.ceviri.hal, kisa] = await Promise.all([paketler(), ceviriDurumu(), kisayol()]);
if (s.ceviri.hal === 'iniyor') s.ceviri.hal = 'yok'; // Chrome bizim izleyemediğimiz bir indirme yapıyor; tıklama onu izlenir kılar
// Sayfa yenilense de Chrome kendi indirmesini sürdürür: bitince kişi boşuna "İndir"e basmasın, kurulum kendiliğinden ilerlesin.
setInterval(async () => {
  if (s.adim !== 'iniyor' || !['yok', 'hata'].includes(s.ceviri.hal) || (await ceviriDurumu()) !== 'var') return;
  s.ceviri = { hal: 'var', yuzde: 100 };
  ilerle();
}, 2000);

// Kaldığı yerden: "Başla"ya basılmışsa kart indirmeden, her şey bitmişse ikinci ekrandan açılır.
// (İndirilenler ayarlardan silindiyse baştan başlar; kendiliğinden 250 MB inmez.)
const kalan = indirmeOzeti(hedef());
if (ayar.setup?.mode && (kalan.inen > 0 || kalan.hal !== 'bekliyor')) {
  s.adim = 'iniyor';
  if (kalan.hal === 'bekliyor') paketleriIste();
  else ilerle();
} else if (ornekSecim('adim') === 'indirme') basla('yerel');
else bak();
