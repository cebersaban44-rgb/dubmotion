// Ayarlar: altı bölüm, izleyicinin sorusuna göre. Adresteki #bolum hangisinin açılacağını seçer.
// Ayar değişince yalnız depoya yazılır, motor depoyu kendisi dinler.
import { m, dilKur, dilAdi, listele, yenilikler, YENILIKLER } from './metin.js';
import {
  EKLENTI, depoAdresi, eposta, MAGAZA, SERVISLER, servisBul, ayarOku, ayarYaz, ayarDinle, kurulumYaz, cihazKaydi, anahtarOzeti, anahtarDene, anahtarSil, anahtarlariSil,
  izinAdresi, izinVar, izinIste, izinDinle,
  ayarlariSifirla, eklentiyiKaldir, sonVideo, kullanim, cihaz, seslendir, paketler, paketIndir, paketDuraklat, paketSurdur, paketKaldir, motorDinle,
  kurulumPaketleri, indirmeOzeti, yenileniyor, mb, ceviriDurumu, ceviriIndir, kisayol, kisayolAyari, taniKaydi, taniVarMi, taniSil, surum, ornekSecim, panoOku,
  kaldirmaSayfasiVar, degisiklikAdresi, yenilikSurumu, yenilikGoruldu,
} from './api.js';
import {
  h, u, ikon, yuz, anahtar, sadeAnahtar, bolmeliSatir, katla, tablo, dugme, disBaglanti, cubuk, ikili, kimlik, temaUygula, duyur, yenile,
  dosyaIndir, dosyaAdi, hakYazisi, hataYazisi, anahtarKutusu, yenilikKarti,
} from './parca.js';
import { ONERI, siradaki, ceviriBagli, ozetSatirlari, kaliteBolumu, anahtarAdimlari } from './servis.js';
import { paketAdi, durmaSozu, sureSozu } from './paket.js';
import { altyaziOrnegi } from './sahne.js';

const YEREL_DILLER = ['en', 'ru', 'uk']; // bilgisayarda çalışanlar (tek dinleme dosyası)
const SERVISLI_DILLER = ['es', 'de', 'fr', 'it', 'pt', 'pl'];
// Sıra engine/pitch.js'teki dinleme puanlarını izler ki en beğenilen ses başta olsun (Kadın 1 = F4). Adlar geçici.
const KADIN = ['F4', 'F5', 'F2', 'F3', 'F1'];
const ERKEK = ['M1', 'M3', 'M5', 'M2', 'M4'];
const SORUNLAR = ['kesildi', 'ceviri', 'uymuyor', 'karisti', 'baslamadi', 'baska'];
const INIYOR = ['iniyor', 'sirada', 'dogrulaniyor'];

const BOLUMLER = { genel: genelBolumu, ses: sesBolumu, diller: dillerBolumu, ceviri: ceviriBolumu, gizlilik: gizlilikBolumu, yardim: yardimBolumu };
// Eski adresler (oynatıcı menüsü ve yer imleri) çalışmaya devam eder. #yaziya: servis isteyen dillerden gelen, doğrudan Groq'un grubuna iner.
const ESKI_ADRES = { servisler: 'ceviri', yaziya: 'ceviri', paketler: 'gizlilik', gelismis: 'yardim', hakkinda: 'yardim', sorun: 'yardim' };

const kok = document.getElementById('kok');
const gezinme = document.getElementById('gezinme');

let ayar;
let maske = {}; // servis → '•••• 3f7a'
let izinler = {}; // servis → adresine Chrome izni var mı
let haklar = [];
let paketListe = [];
let kisa = { tus: '', degisir: false };
let taniVar = false;
let kaldirmaSayfasi = false; // kaldırınca bir sayfa açılacak mı
let haber = ''; // güncellemeden sonra bir kez gösterilecek sürüm
let bolum = 'genel';
let soru = null; // onay bekleyen iş
let soruAni = 0;
const sonuclar = {}; // iş → yanında duran son söz
const ceviri = { hal: 'yok', yuzde: 0 }; // Chrome'un Türkçe dosyası
const servis = { denenen: null, sonuc: {}, eklenen: null, kutu: null };
const dinlenen = { id: null, hal: '', hata: '' };
const kontrol = { suruyor: false, olmadi: false };
const bildirim = { ne: null, not: '', video: '', videoAdi: '', kayit: false, sonuc: null };
let sesDeneniyor = false;
let indirmeOlmadi = false;

// ---------------------------------------------------------------- ortak

const yaz = (parca) => {
  Object.assign(ayar, parca);
  return ayarYaz(parca);
};
const ciz = () => (yenilenmeCiz(), yenile(kok, [yenilenme, haber && yenilikKarti(haber, haberiKapat), ...BOLUMLER[bolum]()]));
// Güncelleme ses dosyalarını yeniledi: hangi bölümde olunursa olunsun en üstte, kendiliğinden süren indirme. Kutu kalıcıdır; inerken yalnız içi
// yenilenir ki o sırada yazılan not ya da sürüklenen kaydırıcı bozulmasın.
const yenilenme = h('section', { class: 'kutucuk yenilenme' });
function yenilenmeCiz() {
  yenilenme.hidden = !yenileniyor(ayar, paketListe);
  if (yenilenme.hidden) return yenilenme.replaceChildren();
  const o = indirmeOzeti(kurulumPaketleri(paketListe, ayar.setup.mode));
  const durdu = o.hal === 'hata' || o.hal === 'duraklatildi';
  const [ad, alt] = o.hal === 'hata' ? durmaSozu(o) : [m(o.hal === 'duraklatildi' ? 'ye_durakladi' : 'ye_ad'), m('ye_alt')];
  yenilenme.setAttribute('aria-label', m('ye_ad'));
  yenile(yenilenme, [
    h('p', null, h('b', null, ad)),
    h('p', null, alt),
    cubuk(o.yuzde, m('k_ilerleme'), 6),
    h('div', { class: 'hakkinda' }, h('span', { class: 'ikinci sayi' }, [m('yuzde', { n: o.yuzde }), m('ikisi', { a: mb(o.inen), b: mb(o.toplam) }), sureSozu(o.sn)].filter(Boolean).join(' · ')),
      dugme(m({ hata: 'yenidenDene', duraklatildi: 'surdur' }[o.hal] || 'duraklat'), { tur: durdu ? 'ikincil' : 'yalin', boy: 'kucuk', 'data-odak': 'yenilenme', onclick: durdu ? eksigiIndir : paketDuraklat })),
  ]);
}
function haberiKapat() {
  haber = '';
  yenilikGoruldu();
  ciz();
  kok.querySelector('h1').focus({ preventScroll: true });
}
const cizEger = (...hangileri) => hangileri.includes(bolum) && ciz();
const yazCiz = (parca) => {
  yaz(parca);
  ciz();
};
const odakla = (odak) => kok.querySelector(`[data-odak="${odak}"]`)?.focus();
const bas = (baslik, alt) => h('div', { class: 'bolum-bas' }, h('h1', { tabindex: '-1' }, baslik), alt && h('p', null, alt));
const satir = (baslik, alt, ...sag) => h('div', { class: 'satir' }, ikili(baslik, alt), h('div', { class: 'sag' }, sag));
const zayif = () => ayar.setup?.mode === 'altyazi';
const paket = (id) => paketListe.find((p) => p.id === id);
// Bazı eski ekran kartlarında zorunlu ses paketi büyük olandır (ses-buyuk).
const sesPaketi = () => paketListe.find((p) => /^ses/.test(p.id) && p.required) || paket('ses');

/**
 * Geri alınamayan işler: ilk basışta sorar, ikincide yapar. Çift tıklama onay sayılmasın diye soru en az yarım saniye durur.
 * is() bitince yanında kalacak cümleyi döndürebilir.
 */
function onayli(kim, yazi, evet, is, ek = {}) {
  if (soru !== kim) return [sonuclar[kim] && h('span', { class: 'ikinci' }, sonuclar[kim]), dugme(yazi, { tur: 'ikincil', boy: 'kucuk', 'data-odak': kim, onclick: () => sor(kim), ...ek })];
  return [
    dugme(m('vazgec'), { boy: 'kucuk', 'data-odak': 'vazgec', onclick: () => ((soru = null), ciz(), odakla(kim)) }),
    dugme(evet, {
      tur: 'birincil', boy: 'kucuk', 'data-odak': kim,
      async onclick() {
        if (Date.now() - soruAni < 500) return;
        soru = null;
        const soz = await is();
        if (soz) {
          sonuclar[kim] = soz;
          duyur(soz);
        }
        ciz();
      },
    }),
  ];
}
function sor(kim) {
  soru = kim;
  soruAni = Date.now();
  delete sonuclar[kim];
  ciz();
}

function gezinmeCiz() {
  gezinme.setAttribute('aria-label', m('ayarlar'));
  yenile(gezinme, h(
    'div',
    { class: 'nav-sabit' },
    h('div', { class: 'nav-ad' }, yuz(32), m('ad')),
    h('div', { class: 'nav-ic' }, Object.keys(BOLUMLER).map((id) => h('a', { href: '#' + id, 'aria-current': bolum === id ? 'page' : null, 'data-odak': 'nav-' + id }, m('b_' + id)))),
  ));
  const gecerli = gezinme.querySelector('[aria-current]');
  const kap = gecerli.parentElement;
  if (kap.scrollWidth > kap.clientWidth) kap.scrollLeft = gecerli.offsetLeft - kap.offsetLeft - (kap.clientWidth - gecerli.offsetWidth) / 2;
}

function bolumeGit() {
  const id = location.hash.slice(1);
  const hedef = ESKI_ADRES[id] || id;
  bolum = Object.hasOwn(BOLUMLER, hedef) ? hedef : 'genel';
  soru = null;
  for (const k of Object.keys(sonuclar)) delete sonuclar[k];
  bolumBasligi();
  gezinmeCiz();
  ciz();
  scrollTo(0, 0);
  if (bolum === 'ceviri') haklariAl();
  if (bolum === 'yardim') videoyuBul();
  bolumdeIn(id);
}
/** Bölümün içindeki başlığa iner; sayfa yeniden kurulduktan sonra bir kez daha çağrılır. */
function bolumdeIn(id) {
  if (id === 'sorun') basligaIn('sorun-bildir');
  if (id === 'yaziya') basligaIn('grup-yazi');
}
const sorunaIn = () => basligaIn('sorun-bildir');
function basligaIn(kim) {
  const b = document.getElementById(kim);
  b?.scrollIntoView({ block: 'start' });
  b?.focus({ preventScroll: true });
}

function gorunumuUygula() {
  dilKur(ayar.uiLang);
  temaUygula(ayar.theme);
}

// ---------------------------------------------------------------- Genel

function genelBolumu() {
  const kip = ayar.autoMode;
  const diller = [...YEREL_DILLER, ...SERVISLI_DILLER].filter((id) => ayar.langs.includes(id));
  return [
    bas(m('b_genel')),
    h(
      'div',
      { class: 'blok', role: 'radiogroup', 'aria-labelledby': 'kip-ad', 'aria-describedby': 'kip-alt' },
      h('div', { class: 'soru', id: 'kip-ad' }, m('g_neZaman')),
      h('p', { class: 'not', id: 'kip-alt' }, m('g_neZamanAlt')),
      ['dugme', 'kanal', 'hepsi'].map((v) => [
        h('label', { class: 'secim' }, h('input', { type: 'radio', name: 'kip', checked: kip === v, 'data-odak': 'kip-' + v, onchange: () => yazCiz({ autoMode: v }) }), m('g_' + v)),
        v === 'hepsi' && kip === v && diller.length > 1 && h(
          'fieldset',
          { class: 'girinti' },
          h('legend', { class: 'ikinci' }, m('g_suDillerde')),
          diller.map((id) =>
            h('label', { class: 'secim' }, h('input', {
              type: 'checkbox', checked: ayar.autoLangs.includes(id),
              onchange: (e) => yaz({ autoLangs: e.target.checked ? [...new Set([...ayar.autoLangs, id])] : ayar.autoLangs.filter((x) => x !== id) }),
            }), dilAdi(id)),
          ),
        ),
      ]),
    ),
    (kip !== 'dugme' || ayar.autoChannels.length > 0) && kanallar(kip),
    anahtar({ ad: m('g_shorts'), alt: m('g_shortsAlt'), acik: ayar.autoShorts, odak: 'shorts', degis: (v) => yaz({ autoShorts: v }) }),
    satir(
      m('g_kisayol'),
      m('g_kisayolAlt'),
      kisa.tus ? h('span', { class: 'tus' }, kisa.tus) : h('span', { class: 'ikinci' }, m('g_kisayolYok')),
      kisa.degisir && dugme(m('g_degistir'), { boy: 'kucuk', 'aria-label': `${m('g_kisayol')}, ${m('g_degistir')}`, 'data-odak': 'kisayol', onclick: kisayolAyari }),
    ),
    bolmeliSatir({
      ad: m('g_gorunum'), secenekler: [['auto', m('g_temaOto')], ['acik', m('g_temaAcik')], ['koyu', m('g_temaKoyu')]], deger: ayar.theme, odak: 'tema',
      degis(v) {
        yaz({ theme: v });
        gorunumuUygula();
      },
    }),
    bolmeliSatir({
      ad: m('g_dil'), secenekler: [['tr', 'Türkçe'], ['en', 'English']], deger: ayar.uiLang === 'en' ? 'en' : 'tr', odak: 'dil',
      degis(v) {
        yaz({ uiLang: v });
        servis.eklenen = servis.kutu = null; // açık kalmış anahtar kutusu eski dilde yazılı
        gorunumuUygula();
        bolumBasligi();
        gezinmeCiz();
        ciz();
      },
    }),
  ];
}
const bolumBasligi = () => (document.title = `${m('b_' + bolum)} · ${m('ad')}` + (EKLENTI ? '' : ` (${m('ornek')})`));

function kanallar(kip) {
  const l = ayar.autoChannels;
  return h(
    'div',
    { class: 'blok' },
    h('div', { class: 'soru' }, m('g_kanallar')),
    kip === 'dugme' && h('p', { class: 'not' }, m('g_kanalBekler')),
    !l.length && h('p', { class: 'not' }, m('g_kanalYok')),
    l.map((k) =>
      h('div', { class: 'kanal' }, h('span', null, k.name || k.id), dugme(m('g_kanalCikar'), {
        boy: 'kucuk', 'aria-label': m('g_kanalCikarEtiket', { ad: k.name || k.id }), 'data-odak': 'kanal-' + k.id,
        onclick: () => yazCiz({ autoChannels: ayar.autoChannels.filter((x) => x.id !== k.id) }),
      })),
    ),
  );
}

// ---------------------------------------------------------------- Ses ve altyazı

function sesBolumu() {
  return [
    bas(m('b_ses')),
    bolmeliSatir({ ad: m('s_nasil'), secenekler: ['ses', 'ikisi', 'altyazi'].map((v) => [v, m('bicim_' + v)]), deger: ayar.view, odak: 'bicim', kapali: zayif() ? ['ses', 'ikisi'] : [], degis: (v) => yazCiz({ view: v }) }),
    zayif() && zayifKutusu(),
    ayar.view !== 'altyazi' && sesAyarlari(),
    h('h2', null, m('s_gorunum')),
    ayar.view === 'ses' ? h('p', { class: 'not cizgili' }, m('s_gorunumKapali')) : altyaziAyarlari(),
  ];
}

function zayifKutusu() {
  const p = sesPaketi();
  const iniyor = p && INIYOR.includes(p.state);
  return h(
    'div',
    { class: 'kutucuk' },
    h('p', null, m('s_zayif')),
    iniyor && sesDeneniyor
      ? [h('p', { class: 'ikinci' }, m('s_sesIniyor')), cubuk(p.bytes ? (p.got / p.bytes) * 100 : 0, m('s_sesIniyor'))]
      : h(
          'div',
          { class: 'hakkinda' },
          h('span', { class: 'ikinci' }, sesDeneniyor && (indirmeOlmadi || p?.state === 'hata') ? m('z_durdu') : p && p.state !== 'var' ? m('s_yineDeAlt', { n: mb(p.bytes) }) : ''),
          dugme(m('s_yineDeDene'), { boy: 'kucuk', 'data-odak': 'yinede', onclick: sesiDene }),
        ),
  );
}
// "Yine de sesi dene": önce ses dosyası iner, inince biçim sese döner. Sayfa kapanırsa altyazı biçimi olduğu gibi kalır.
async function sesiDene() {
  if (sesPaketi()?.state === 'var') return sesiAc();
  sesDeneniyor = true;
  indirmeOlmadi = !(await paketIndir([sesPaketi().id]))?.ok;
  paketListe = await paketler();
  cizEger('ses');
}
async function sesiAc() {
  sesDeneniyor = false;
  ayar.setup = await kurulumYaz({ mode: 'yerel' });
  yazCiz({ view: 'ses' });
  duyur(m('bicim_ses'));
}

function sesAyarlari() {
  const tek = ayar.voice !== 'auto';
  // Kaydırıcının ortası 100 (olağan): solda onar onar kısılır, sağda beşer beşer 150'ye çıkar.
  const yer = (v) => (v <= 100 ? (v - 100) / 10 : (v - 100) / 5);
  const deger = (y) => (y <= 0 ? 100 + y * 10 : 100 + y * 5);
  return [
    bolmeliSatir({ ad: m('s_konusanlar'), alt: m('s_konusanlarAlt'), secenekler: [['ayri', m('s_ayri')], ['ayni', m('s_ayni')]], deger: tek ? 'ayni' : 'ayri', odak: 'konusanlar', degis: (v) => yazCiz({ voice: v === 'ayni' ? KADIN[0] : 'auto' }) }),
    tek && h('div', { class: 'sesler', role: 'radiogroup', 'aria-label': m('s_sesSec') }, KADIN.flatMap((k, i) => [sesKarti(k, m('s_kadin', { n: i + 1 })), sesKarti(ERKEK[i], m('s_erkek', { n: i + 1 }))])),
    tek && dinlenen.hata && h('div', { class: 'uyari' }, ikon('uyari', 22), h('span', null, dinlenen.hata)),
    kaydirac({ ad: m('s_trDuzey'), deger: yer(ayar.trLevel), kaydet: (y) => yaz({ trLevel: deger(y) }), sozcuk: (y) => (y === 0 ? m('s_olagan') : y === -10 ? m('s_sessiz') : `%${deger(y)}`) }),
    bolmeliSatir({ ad: m('s_orijinal'), alt: ayar.origLevel === 'kapali' && m('s_orijinalKapali'), secenekler: ['kapali', 'kisik', 'orta', 'yuksek'].map((v) => [v, m('or_' + v)]), deger: ayar.origLevel, odak: 'orijinal', degis: (v) => yazCiz({ origLevel: v }) }),
  ];
}

function sesKarti(id, ad) {
  const calan = dinlenen.id === id;
  return h(
    'div',
    { class: 'ses' },
    h('button', { type: 'button', class: 'cal', 'aria-label': m('s_dinleEtiket', { ad }), 'aria-disabled': calan ? 'true' : null, 'data-odak': 'dinle-' + id, onclick: () => dinlet(id) }, calan ? h('span', { class: 'yuz ' + (dinlenen.hal === 'hazirlaniyor' ? 'hazirlik' : '') }, u(24)) : ikon('oynat')),
    h('label', null, h('span', null, ad, calan && h('small', { class: 'ikinci' }, ' · ', m(dinlenen.hal === 'hazirlaniyor' ? 's_hazirlaniyor' : 'k_konusuyor'))), h('input', { type: 'radio', name: 'ses', checked: ayar.voice === id, 'data-odak': 'ses-' + id, onchange: () => yaz({ voice: id }) })),
  );
}
// Motor cümleyi üretip kendisi çalar; ilk seferde birkaç saniye sürebilir. Yenisine basılınca eskisi susar.
async function dinlet(id) {
  if (dinlenen.id === id) return;
  Object.assign(dinlenen, { id, hal: 'hazirlaniyor', hata: '' });
  ciz();
  const c = await seslendir(m('s_ornekCumle'), id);
  if (dinlenen.id !== id) return;
  Object.assign(dinlenen, { id: null, hal: '', hata: c?.ok ? '' : m(c?.error === 'oturum' ? 'k_sesMesgul' : yenileniyor(ayar, paketListe) ? 'ye_dinle' : 'k_sesOlmadi') });
  if (dinlenen.hata) duyur(dinlenen.hata);
  cizEger('ses');
}

function kaydirac({ ad, deger, sozcuk, kaydet }) {
  const id = kimlik('duzey');
  const dolu = h('span', { class: 'kaydirac-dolu', 'aria-hidden': 'true' });
  const soz = h('span', { class: 'ikinci sayi' });
  let zaman = null;
  const girdi = h('input', {
    id, class: 'kaydirac', type: 'range', min: -10, max: 10, step: 1, value: deger,
    oninput() {
      goster();
      clearTimeout(zaman);
      zaman = setTimeout(() => kaydet(Number(girdi.value)), 200); // sürüklerken de duyulsun ama depo boğulmasın
    },
    onchange() {
      clearTimeout(zaman);
      kaydet(Number(girdi.value));
    },
  });
  const goster = () => {
    const v = Number(girdi.value);
    dolu.style.width = `calc(${((v + 10) / 20) * 100} * (1% - 0.2px) + 10px)`;
    soz.textContent = sozcuk(v);
    girdi.setAttribute('aria-valuetext', sozcuk(v));
  };
  goster();
  return h(
    'div',
    { class: 'duzey' },
    h('div', null, h('label', { for: id }, ad), soz),
    h('div', { class: 'kaydirac-kutu' }, h('span', { class: 'kaydirac-yol', 'aria-hidden': 'true' }), h('span', { class: 'kaydirac-orta', 'aria-hidden': 'true' }), dolu, girdi),
    h('div', { class: 'uclar', 'aria-hidden': 'true' }, h('span', null, m('s_dahaKisik')), h('span', null, m('s_dahaYuksek'))),
  );
}

function altyaziAyarlari() {
  const secim = (anahtar_, ad, degerler, on, alt) => bolmeliSatir({ ad, alt, secenekler: degerler.map((v) => [v, m(on + v)]), deger: ayar[anahtar_], odak: anahtar_, degis: (v) => yazCiz({ [anahtar_]: v }) });
  const tasindi = typeof ayar.subY === 'number';
  return [
    altyaziOrnegi(ayar),
    secim('subSize', m('s_boy'), ['kucuk', 'normal', 'buyuk', 'cokbuyuk'], 's_boy_', m('s_boyAlt')),
    secim('subBg', m('s_zemin'), ['kutu', 'golge'], 's_zemin_'),
    secim('subColor', m('s_renk'), ['beyaz', 'sari'], 's_renk_'),
    satir(m('s_yer'), m('s_yerAlt'), tasindi ? dugme(m('s_yerineDondur'), { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'yer', onclick: () => yazCiz({ subY: null }) }) : h('span', { class: 'ikinci' }, m('s_yerOlagan'))),
    anahtar({ ad: m('s_asil'), alt: m('s_asilAlt'), acik: ayar.subOrig, odak: 'asil', degis: (v) => yazCiz({ subOrig: v }) }),
  ];
}

// ---------------------------------------------------------------- Diller

function dillerBolumu() {
  const bagliDinleyen = SERVISLER.some((s) => s.dinler && maske[s.id]);
  const acik = bagliDinleyen && ayar.cloudOn;
  return [
    bas(m('b_diller'), m('d_alt')),
    YEREL_DILLER.map((id) => dilSatiri(id, id !== 'en', true)),
    h(
      'div',
      { class: 'grup' },
      h('h2', null, m(acik ? 'd_servisliAcik' : bagliDinleyen ? 'd_servisliKapali' : 'd_servisli')),
      !acik && (bagliDinleyen
        ? dugme(m('d_servisAc'), { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'servis', onclick: () => yazCiz({ cloudOn: true }) })
        : h('a', { class: 'dugme ikincil kucuk', href: '#yaziya', 'data-odak': 'servis' }, m('d_servisBagla'))),
    ),
    SERVISLI_DILLER.map((id) => dilSatiri(id, acik, acik)),
    h('p', { class: 'not cizgili' }, m('d_not')),
  ];
}

const dilSatiri = (id, deneme, kullanilir) =>
  h(
    'div',
    { class: 'dil' + (kullanilir ? '' : ' kapali') },
    h('span', { class: 'ad' }, dilAdi(id)),
    deneme && h('small', null, m('d_deneme')),
    kullanilir && sadeAnahtar({ etiket: dilAdi(id), acik: ayar.langs.includes(id), odak: 'dil-' + id, degis: (v) => dilAc(id, v) }),
  );

/** Açılan dil, "bütün videolarda" seçeneğinin dillerine de girer; kapanan ikisinden de çıkar. */
function dilAc(id, acik) {
  if (acik && id !== 'en' && YEREL_DILLER.includes(id)) ceviriIndir(null, id); // o dilin çeviri dosyası ancak bu tıklamayla inebilir
  const ekle = (l) => (acik ? [...new Set([...l, id])] : l.filter((x) => x !== id));
  yaz({ langs: ekle(ayar.langs), autoLangs: ekle(ayar.autoLangs) });
}

// ---------------------------------------------------------------- Bulut servisleri

// Servisler yaptıkları işe göre iki gruptur; her grubun sonunda işin kaldığı yer, bilgisayarın kendisi durur.
function ceviriBolumu() {
  const bagli = ONERI.some((s) => maske[s.id]);
  const cevirmenYok = ceviri.hal === 'olmaz';
  const eksik = cevirmenYok && !ceviriBagli(maske); // Chrome'un çevirmeni yok, yerine geçecek servis de yok: Türkçe başlayamaz
  return [
    bas(m('b_ceviri'), m(cevirmenYok ? 'v_altYok' : 'v_alt')),
    eksik && h('div', { class: 'kutucuk' }, h('p', null, h('b', null, m('c_olmaz'))), h('p', null, m('c_olmazAlt'))),
    zayif() && h('div', { class: 'kutucuk' }, m('v_sesUretmez')),
    bagli && calismaSecimi(cevirmenYok),
    servisGrubu('ceviri', ['gemini', 'deepl'], cevirmenYok ? [m('v_sonYok'), m('v_sonYokAlt')] : [m('v_sinirYok'), m('v_son_ceviri')]),
    servisGrubu('yazi', ['groq', 'cloudflare'], [m('v_sinirYok'), m('v_son_yazi')]),
    h('div', { class: 'grup-son' }, h('p', { class: 'not' }, m('v_diller')), h('p', { class: 'not' }, m('v_elle'))),
    kaliteBolumu({ ses: !zayif() }),
  ];
}

/** Kurulumdaki iki yolun aynısı. Chrome'un çevirmeni yoksa "yalnız bilgisayarım" diye bir yol da yoktur, servisler yalnız açılıp kapanır. */
const calismaSecimi = (cevirmenYok) =>
  cevirmenYok
    ? anahtar({ ad: m('v_kullanYok'), alt: m('v_kullanYokAlt'), acik: ayar.cloudOn, odak: 'bulut', degis: (v) => yazCiz({ cloudOn: v }) })
    : bolmeliSatir({
        ad: m('v_kullan'), alt: m(ayar.cloudOn ? 'v_kullanAlt' : 'v_kullanKapali'), secenekler: [['hibrit', m('k_yolHibrit')], ['yerel', m('k_yolYerel')]], deger: ayar.cloudOn ? 'hibrit' : 'yerel', odak: 'bulut',
        degis: (v) => yazCiz({ cloudOn: v === 'hibrit' }),
      });

const servisGrubu = (id, servisler, [sinir, alt]) =>
  h(
    'section',
    { 'aria-labelledby': 'grup-' + id },
    h('div', { class: 'grup-bas' }, h('h2', { id: 'grup-' + id, tabindex: '-1', 'data-odak': 'grup-' + id }, m('v_g_' + id)), h('p', null, m(`v_g_${id}Alt`))),
    servisler.map((s) => servisKarti(servisBul(s))),
    h('p', { class: 'not' }, m('v_sira_' + id)),
    h('div', { class: 'son' }, h('b', null, m('v_bilgisayar')), h('span', null, sinir), h('p', null, alt)),
  );

function servisKarti(s) {
  const bagli = Boolean(maske[s.id]);
  const ekleniyor = servis.eklenen === s.id;
  const ilk = !ONERI.some((x) => maske[x.id]);
  const oneri = siradaki(maske) === s;
  return h(
    'article',
    { class: 'servis', 'aria-labelledby': 'servis-' + s.id },
    h(
      'div',
      { class: 'servis-bas' },
      h('div', null, h('h3', { id: 'servis-' + s.id }, s.ad, oneri && h('small', null, ` (${m(ilk ? 'v_onerilen' : 'v_sirada')})`)), h('p', null, m('v_is_' + s.id))),
      bagli
        ? !bozukMu(s) && h('span', { class: ayar.cloudOn ? '' : 'ikinci' }, m(ayar.cloudOn ? 'v_bagli' : 'v_bagliKapali'))
        : !ekleniyor && dugme(m('v_bagla'), { tur: oneri && ilk ? 'birincil' : 'ikincil', boy: 'kucuk', 'aria-label': m('v_baglaEtiket', { servis: s.ad }), 'data-odak': 'bagla-' + s.id, onclick: () => baglamayaBasla(s) }),
    ),
    ekleniyor ? [anahtarAdimlari(s), servis.kutu] : bagli ? bagliServis(s) : h('dl', { class: 'bilgi' }, ozetSatirlari(s, { gerek: true })),
  );
}

// Çalışırken sonradan bozulan anahtar (silinmiş, süresi geçmiş): motor usage cevabında bad: true der.
const bozukMu = (s) => haklar.some((k) => k.provider === s.id && k.bad);

function bagliServis(s) {
  const kayit = haklar.find((k) => k.provider === s.id);
  const izinsiz = Boolean(izinAdresi(s.id)) && izinler[s.id] === false;
  const bozuk = bozukMu(s);
  const hak = ayar.cloudOn && kayit && !izinsiz && !bozuk ? hakYazisi({ ...kayit, connected: true }) : null;
  const sonuc = servis.sonuc[s.id];
  const deneniyor = servis.denenen === s.id;
  const silme = 'sil-' + s.id;
  return [
    hak && h('div', null, h('div', { class: 'hak' }, h('span', { class: 'ikinci' }, m('h_baslik')), h('span', null, hak.yazi)), typeof hak.yuzde === 'number' && cubuk(hak.yuzde, null, 6), hak.alt && h('p', { class: 'hak-alt' }, hak.alt), s.id === 'gemini' && !hak.bitti && !hak.ilk && h('p', { class: 'hak-alt' }, m('v_hakNot_gemini'))),
    bozuk && h('div', { class: 'ekle-izin' }, yuz(32, 'sorun'), h('span', null, h('b', null, m('v_bozuk'))), dugme(m('v_yeniAnahtar'), { tur: 'birincil', boy: 'kucuk', 'aria-label': m('v_yeniEtiket', { servis: s.ad }), 'data-odak': 'yeni-' + s.id, onclick: () => baglamayaBasla(s) })),
    izinsiz && !bozuk && h('div', { class: 'ekle-izin' }, h('span', null, m(s.id === 'groq' ? 'a_izinHak' : 'a_izin')), dugme(m('a_izinVer'), { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'izin-' + s.id, onclick: () => izinIste(s.id).then(izinleriOku) })),
    sonuc && h('div', { class: 'uyari' }, ikon(sonuc.iyi ? 'tamam' : 'uyari', 22), h('span', null, sonuc.yazi)),
    katla(
      'servis-' + s.id,
      m('v_ayrinti'),
      h('dl', { class: 'bilgi' }, ozetSatirlari(s), h('dt', null, m('v_neGider')), h('dd', null, m('v_gider_' + s.id)), h('dt', null, m('v_kayitli')), h('dd', { class: 'sayi' }, maske[s.id]), (kayit?.raw || []).map((r) => [h('dt', null, String(r.label)), h('dd', { class: 'sayi' }, String(r.value))])),
      h('p', { class: 'not' }, m('v_sapma')),
      h(
        'div',
        { class: 'islemler' },
        dugme(m(deneniyor ? 'a_deneniyor' : 'v_dene'), { boy: 'kucuk', 'aria-label': m('v_deneEtiket', { servis: s.ad }), 'aria-disabled': deneniyor ? 'true' : null, 'data-odak': 'dene-' + s.id, onclick: () => !deneniyor && dene(s) }),
        soru === silme
          ? onayli(silme, '', m('v_silSor'), () => sil(s))
          : dugme(m('v_sil'), { boy: 'kucuk', 'aria-label': m('v_silEtiket', { servis: s.ad }), 'data-odak': silme, onclick: () => sor(silme) }),
      ),
    ),
  ];
}

function baglamayaBasla(s) {
  servis.eklenen = s.id;
  delete servis.sonuc[s.id];
  // Kutu bir kez kurulur; sayfa yeniden çizilse de yazılan kaybolmaz.
  servis.kutu = anahtarKutusu({
    servis: s.id,
    izinli: izinler[s.id],
    async sonuc(limit) {
      servis.eklenen = servis.kutu = null;
      ayar.cloudOn = true;
      servis.sonuc[s.id] = limit ? { iyi: false, yazi: hataYazisi('limit').join(' ') } : { iyi: true, yazi: m('v_baglandi', { servis: s.ad }) };
      maske = await anahtarOzeti();
      await izinleriOku();
      odakla('kat-servis-' + s.id);
      duyur(servis.sonuc[s.id].yazi);
      haklariAl();
    },
    vazgec() {
      servis.eklenen = servis.kutu = null;
      ciz();
      odakla((maske[s.id] ? 'yeni-' : 'bagla-') + s.id);
    },
  });
  ciz();
  odakla('sayfa-' + s.id);
}

async function dene(s) {
  servis.denenen = s.id;
  delete servis.sonuc[s.id];
  ciz();
  const c = await anahtarDene(s.id);
  servis.denenen = null;
  if (c.error === 'gecersiz') { // kayıtlı anahtar artık geçmiyor: kart sorun hâline geçer
    haklar = [...haklar.filter((k) => k.provider !== s.id), { provider: s.id, connected: true, left: null, bad: true, raw: [] }];
    cizEger('ceviri');
    return duyur(m('v_bozuk'));
  }
  servis.sonuc[s.id] = c.ok ? { iyi: true, yazi: m('a_calisiyor') } : { iyi: false, yazi: c.error === 'limit' ? `${m('h_bittiSimdi')}. ${m('h_onsuz')}` : hataYazisi(c.error).join(' ') };
  cizEger('ceviri');
  duyur(servis.sonuc[s.id].yazi);
  haklariAl();
}

async function sil(s) {
  if (!(await anahtarSil(s.id))) {
    servis.sonuc[s.id] = { iyi: false, yazi: m('z_silinemedi') };
    return;
  }
  delete servis.sonuc[s.id];
  maske = await anahtarOzeti();
  await izinleriOku();
  duyur(m('v_silindi', { servis: s.ad }));
  setTimeout(() => odakla('bagla-' + s.id));
}

async function izinleriOku() {
  izinler = Object.fromEntries(await Promise.all(SERVISLER.map(async (s) => [s.id, await izinVar(s.id)])));
  cizEger('ceviri');
}

async function haklariAl() {
  if (!Object.keys(maske).length) return;
  haklar = await kullanim();
  cizEger('ceviri');
}

// ---------------------------------------------------------------- Gizlilik ve depolama

function gizlilikBolumu() {
  const bagli = SERVISLER.filter((s) => maske[s.id]);
  const inik = paketListe.reduce((t, p) => t + (p.state === 'var' ? p.bytes || 0 : 0), 0);
  const istege = paket('whisper-en');
  return [
    bas(m('b_gizlilik')),
    h(
      'div',
      { class: 'giden-kutu' },
      bagli.length && ayar.cloudOn ? [h('b', null, m('z_var')), h('ul', { class: 'giden', role: 'list' }, bagli.map((s) => h('li', null, m('z_ozet_' + s.id))))] : m(bagli.length ? 'z_kapali' : 'z_yok'),
    ),
    katla('tablo', m('z_tablo'), gidenTablosu(), h('p', { class: 'not' }, m('z_mikrofon'))),
    taniVar && satir(m('z_kayit'), m('z_kayitAlt'), onayli('kayit', m('z_kayitSil'), m('z_evetSil'), async () => {
      await taniSil();
      taniVar = false;
      duyur(m('z_kayitSilindi'));
    })),
    bagli.length > 0 && satir(m('z_anahtarSil'), m('z_anahtarSilAlt', { liste: listele(bagli.map((s) => s.ad)) }), onayli('anahtarlar', m('z_sil'), m('z_evetSil'), async () => {
      const tamam = await anahtarlariSil();
      maske = await anahtarOzeti();
      haklar = [];
      servis.sonuc = {};
      if (!tamam) return m('z_silinemedi');
      duyur(m('z_anahtarSilindi'));
    })),
    h('h2', null, m('z_depolama')),
    inenler(inik),
    istege && istegeBagli(istege),
    satir(m('z_sifirla'), m('z_sifirlaAlt'), onayli('sifirla', m('z_sifirlaDugme'), m('z_evetSifirla'), async () => {
      await ayarlariSifirla();
      ayar = await ayarOku();
      gorunumuUygula();
      return m('z_sifirlandi');
    })),
    satir(m('z_kaldir'), [inik ? m('z_kaldirAlt', { n: mb(inik) }) : m('z_kaldirAltKisa'), kaldirmaSayfasi && m('z_kaldirSayfa')].filter(Boolean).join(' '), dugme(m('kaldir') + '…', { tur: 'ikincil', boy: 'kucuk', 'aria-label': m('z_kaldir'), 'data-odak': 'kaldir', onclick: eklentiyiKaldir })),
  ];
}

const eksikler = () => kurulumPaketleri(paketListe, ayar.setup?.mode).filter((p) => p.state !== 'var');
const ceviriEksik = () => ceviri.hal === 'yok' || ceviri.hal === 'hata';

// Toplam görünür, adlar katlamanın içindedir. Üstteki satır yalnız bir şey eksikse ya da inerken çıkar.
function inenler(inik) {
  const o = indirmeOzeti(kurulumPaketleri(paketListe, ayar.setup?.mode));
  const kur = eksikler().length > 0 && !yenileniyor(ayar, paketListe); // yenilenenler sayfanın başındaki kutuda
  let alt = '';
  let sag = null;
  const indirDugmesi = () => dugme(m('z_eksikIndir'), { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'eksik', onclick: eksigiIndir });
  if (kur && o.hal === 'iniyor') {
    alt = m('z_iniyor', { a: mb(o.inen), b: mb(o.toplam) });
    sag = [cubuk(o.yuzde, m('k_ilerleme')), dugme(m('duraklat'), { boy: 'kucuk', 'data-odak': 'eksik', onclick: paketDuraklat })];
  } else if (kur && o.hal === 'duraklatildi') {
    alt = m('z_duraklatildi');
    sag = dugme(m('surdur'), { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'eksik', onclick: paketSurdur });
  } else if (ceviri.hal === 'iniyor') {
    alt = m('c_iniyor');
    sag = cubuk(ceviri.yuzde, m('k_ilerleme'));
  } else if (kur || ceviriEksik()) {
    alt = kur && o.neden ? durmaSozu(o).join('. ') : m(indirmeOlmadi || o.hal === 'hata' || ceviri.hal === 'hata' ? 'z_durdu' : 'z_eksik');
    sag = indirDugmesi();
  }
  const durum = (p) => m(p.state === 'var' ? 'pk_inik' : p.required && !(zayif() && /^ses/.test(p.id)) ? 'pk_eksik' : 'pk_yok');
  return [
    sag && satir(alt, kur && o.hal !== 'bitti' ? '' : m('c_eksikAlt'), sag),
    !paketListe.length ? h('p', { class: 'not cizgili' }, m('z_inenlerYok')) : katla(
      'paketler',
      m('z_inenler', { n: mb(inik) }),
      h(
        'ul',
        { class: 'liste', role: 'list' },
        paketListe.filter((p) => p.id !== 'whisper-en' || p.state === 'var').map((p) => h('li', null, h('span', null, paketAdi(p)), h('span', { class: 'ikinci sayi' }, m('megabayt', { n: mb(p.bytes) })), h('span', { class: 'ikinci' }, durum(p)))),
        !paket('ceviri') && h('li', null, h('span', null, m('pk_ceviri')), h('span', { class: 'ikinci' }, m('pk_chrome')), h('span', { class: 'ikinci' }, m({ var: 'pk_inik', olmaz: 'pk_olmaz' }[ceviri.hal] || 'pk_eksik'))),
      ),
      inik > 0 && satir(m('z_inenSil'), m('z_inenSilAlt', { n: mb(inik) }), onayli('inenler', m('z_sil'), m('z_evetSil'), () => inenleriSil(inik), { 'aria-label': m('z_inenSil') })),
      !inik && sonuclar.inenler && h('p', { class: 'not cizgili' }, sonuclar.inenler),
    ),
  ];
}
/** Her dosya tek tek silinir; kurulum yarım sayılır ki pencere ve oynatıcı neyin eksik olduğunu söyleyebilsin. */
async function inenleriSil(inik) {
  if (paketListe.some((p) => INIYOR.includes(p.state))) await paketDuraklat();
  for (const p of paketListe) if (p.state !== 'yok' || p.got > 0) await paketKaldir(p.id);
  paketListe = await paketler();
  if (eksikler().length) ayar.setup = await kurulumYaz({ done: false });
  const acilan = inik - paketListe.reduce((t, p) => t + (p.state === 'var' ? p.bytes || 0 : 0), 0);
  return acilan > 0 ? m('z_inenSilindi', { n: mb(acilan) }) : m('z_silinemedi');
}
async function eksigiIndir() {
  delete sonuclar.inenler;
  if (ceviriEksik()) ceviriyiIndir();
  const ids = eksikler().map((p) => p.id);
  if (!ids.length) return;
  indirmeOlmadi = !(await paketIndir(ids))?.ok;
  paketListe = await paketler();
  cizEger('gizlilik', 'yardim');
}
async function ceviriyiIndir() {
  Object.assign(ceviri, { hal: 'iniyor', yuzde: 0 });
  cizEger('gizlilik', 'yardim');
  const sonuc = await ceviriIndir((y) => {
    ceviri.yuzde = y;
    cizEger('gizlilik');
  });
  ceviri.hal = sonuc === 'yok' ? 'hata' : sonuc;
  cizEger('gizlilik', 'yardim');
}

function istegeBagli(p) {
  const ad = m('z_istege');
  const n = { n: mb(p.bytes) };
  if (p.state === 'var') {
    return satir(ad, soru === 'whisper' ? m('z_istegeSor') : m('z_istegeVar', n), onayli('whisper', m('kaldir'), m('z_evetKaldir'), async () => {
      await paketKaldir(p.id);
      paketListe = await paketler();
    }, { 'aria-label': m('z_kaldirEtiket', { ad }) }));
  }
  if (INIYOR.includes(p.state)) return satir(ad, m('z_iniyor', { a: mb(p.got), b: mb(p.bytes) }), cubuk(p.bytes ? (p.got / p.bytes) * 100 : 0, ad), dugme(m('duraklat'), { boy: 'kucuk', 'data-odak': 'whisper', onclick: paketDuraklat }));
  const durdu = p.state === 'hata' || p.state === 'duraklatildi';
  return satir(ad, durdu ? (p.state === 'hata' ? durmaSozu(p).join('. ') : m('z_duraklatildi')) : m('z_istegeYok', n), dugme(m(durdu ? 'surdur' : 'indir'), {
    tur: 'ikincil', boy: 'kucuk', 'aria-label': `${ad}, ${m(durdu ? 'surdur' : 'indir')}`, 'data-odak': 'whisper',
    async onclick() {
      if (p.state === 'duraklatildi') await paketSurdur();
      else await paketIndir([p.id]);
      paketListe = await paketler();
      cizEger('gizlilik');
    },
  }));
}

const gidenTablosu = () => {
  const bagliyken = (id) => m('z_acikken', { servis: servisBul(id).ad });
  return tablo(
    [m('z_neZaman'), m('z_neGider'), m('z_nereye')],
    [
      [m('z_yerel'), m('z_hicbirSey'), m('z_hicbirYere')],
      [m('z_inerken'), m('z_inerkenNe'), 'Hugging Face'],
      [bagliyken('groq'), m('z_t_groq'), 'Groq'],
      [bagliyken('deepl'), m('z_t_metin'), 'DeepL'],
      [bagliyken('gemini'), m('z_t_metin'), 'Google'],
      [bagliyken('cloudflare'), m('z_t_ses'), 'Cloudflare'],
      [m('z_sorun'), m('z_sorunNe'), [depoAdresi() && 'GitHub', eposta() && m('z_eposta')].filter(Boolean).join(' / ') || m('z_dosya')],
    ],
    ['32%', '44%', '24%'],
  );
};

// ---------------------------------------------------------------- Yardım

function yardimBolumu() {
  const tamam = paketListe.length > 0 && !eksikler().length && !ceviriEksik();
  const cevap = (kim, ...ek) => katla('y-' + kim, m('y_' + kim), h('div', { class: 'cevap' }, h('p', null, m(`y_${kim}Alt`)), ek));
  const kayit = cihazKaydi(ayar.setup);
  const son = kontrol.suruyor ? m('y_kontrolSurer') : kontrol.olmadi ? m('y_kontrolOlmadi') : kayit ? [m('y_kontrol_' + kayit.state), kayit.gpu && m('y_kontrolKart', { ad: kayit.gpu })].filter(Boolean).join(' ') : m('y_kontrolYok');
  return [
    bas(m('b_yardim')),
    cevap('baslamiyor', paketListe.length > 0 && !yenileniyor(ayar, paketListe) && (tamam ? h('p', null, m('y_kurulumTamam')) : dugme(m('z_eksikIndir'), { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'eksik', onclick: () => (eksigiIndir(), (location.hash = '#gizlilik')) }))),
    cevap('takiliyor', ayar.view === 'altyazi' ? h('p', null, m('y_altyaziyaGecildi')) : dugme(m('y_altyaziyaGec'), {
      tur: 'ikincil', boy: 'kucuk', 'data-odak': 'altyaziya',
      onclick() {
        yazCiz({ view: 'altyazi' });
        duyur(m('y_altyaziyaGecildi'));
      },
    })),
    cevap('ceviri', !Object.keys(maske).length && h('a', { class: 'dugme ikincil kucuk', href: '#ceviri' }, m('b_ceviri'))),
    cevap('yavas'),
    cevap('dugme'),
    satir(m('y_kontrol'), son, dugme(m('y_deneDugme'), { tur: 'ikincil', boy: 'kucuk', disabled: kontrol.suruyor, 'aria-label': m('y_kontrol'), 'data-odak': 'kontrol', onclick: kontrolEt })),
    sorunBildir(),
    hakkinda(),
  ];
}

async function kontrolEt() {
  Object.assign(kontrol, { suruyor: true, olmadi: false });
  ciz();
  const c = await cihaz();
  kontrol.suruyor = false;
  kontrol.olmadi = !['tahmin', 'uygun', 'sinirda', 'yetmiyor', 'disk'].includes(c?.state);
  if (!kontrol.olmadi && !(c.state === 'tahmin' && cihazKaydi(ayar.setup))) ayar.setup = await kurulumYaz({ device: c }); // ses dosyası yenilenirken yalnız karta bakılır; eski ölçüm silinmez
  cizEger('yardim');
  duyur(m(kontrol.olmadi ? 'y_kontrolOlmadi' : 'y_kontrol_' + c.state));
}

// ---------------------------------------------------------------- sorun bildir

// Sorun bildirirken hangi tarayıcı olduğu da yazar: "Brave 159", "Microsoft Edge 159", "Google Chrome 159"
const tarayici = () => {
  const b = (navigator.userAgentData?.brands || []).filter((x) => !/not.?a.?brand/i.test(x.brand.replace(/[^a-z]/gi, '')));
  const x = b.find((y) => y.brand !== 'Chromium') || b[0];
  return x ? `${x.brand} ${x.version}` : `Chrome ${/Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent)?.[1] || ''}`;
};
const surumler = () => `Dubmotion ${surum()}, ${tarayici()}`;
const bilgisayar = () => {
  const c = cihazKaydi(ayar.setup);
  return [c?.gpu, c?.ram && `${Math.round(c.ram)} GB`].filter(Boolean).join(', ');
};

function sorunBildir() {
  const basligi = (yazi) => h('h2', { id: 'sorun-bildir', tabindex: '-1', 'data-odak': 'sorun-baslik' }, yazi);
  if (bildirim.sonuc) {
    const [ad, ...cumleler] = bildirim.sonuc;
    return [
      basligi(ad),
      cumleler.map((c) => h('p', { class: 'ikinci' }, c)),
      h('div', { class: 'gonder' }, dugme(m('r_yeni'), {
        tur: 'ikincil', boy: 'kucuk', 'data-odak': 'yeni',
        onclick() {
          Object.assign(bildirim, { ne: null, not: '', video: '', videoAdi: '', kayit: false, sonuc: null });
          videoyuBul();
          ciz();
          sorunaIn();
        },
      })),
    ];
  }
  const yollar = [depoAdresi() && 'github', eposta() && 'eposta', 'dosya'].filter(Boolean).map((yol, i) =>
    dugme(m('r_' + yol), { tur: i ? 'ikincil' : 'birincil', boy: 'kucuk', disabled: !bildirim.ne, 'data-odak': yol, onclick: () => gonder(yol) }));
  return [
    basligi(m('r_baslik')),
    h(
      'fieldset',
      null,
      h('legend', { class: 'form-ad' }, m('r_neOldu')),
      h('div', { class: 'sorunlar' }, SORUNLAR.map((id) =>
        h('label', { class: 'secim' }, h('input', {
          type: 'radio', name: 'sorun', checked: bildirim.ne === id, 'data-odak': 'sorun-' + id,
          onchange() {
            bildirim.ne = id;
            for (const d of yollar) d.disabled = false;
          },
        }), m('r_' + id)),
      )),
    ),
    h('label', { class: 'form-ad', for: 'sorun-not' }, m('r_not')),
    h('textarea', { id: 'sorun-not', class: 'alan', rows: 3, placeholder: m('r_notOrnek'), value: bildirim.not, 'data-odak': 'sorun-not', oninput: (e) => (bildirim.not = e.target.value) }),
    h('label', { class: 'form-ad', for: 'sorun-video' }, m('r_video'), h('small', null, [bildirim.videoAdi && `“${bildirim.videoAdi}”.`, m('r_videoAlt')].filter(Boolean).join(' '))),
    h('input', { id: 'sorun-video', class: 'alan', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: m('r_videoOrnek'), value: bildirim.video, 'data-odak': 'sorun-video', oninput: (e) => (bildirim.video = e.target.value) }),
    taniVar && h('label', { class: 'isaretli' }, h('input', { type: 'checkbox', checked: bildirim.kayit, onchange: (e) => (bildirim.kayit = e.target.checked) }), ikili(m('r_kayit'), m('r_kayitAlt'))),
    h('p', { class: 'not' }, m('r_eklenen', { liste: [surumler(), bilgisayar()].filter(Boolean).join(', ') })),
    h('div', { class: 'gonder' }, yollar),
    depoAdresi() && h('p', { class: 'not' }, m('r_githubAlt')),
    eposta() && h('p', { class: 'not' }, m('r_epostaAlt')),
  ];
}

/** Son bakılan videonun adı ve o anki dakikasıyla adresi; kullanıcı elle bir şey yazdıysa dokunulmaz. */
async function videoyuBul() {
  const v = await sonVideo();
  if (!v || bildirim.video || bildirim.sonuc) return;
  Object.assign(bildirim, { video: v.baglanti, videoAdi: v.ad });
  cizEger('yardim');
}

/** yol: 'github' | 'eposta' | 'dosya' */
async function gonder(yol) {
  const kayit = bildirim.kayit ? await taniKaydi().catch(() => null) : null;
  const ne = m('r_' + bildirim.ne);
  if (yol === 'github') {
    // Alan adları depodaki formların kimlikleridir; yanlış çevirinin formu ayrıdır ve cümleyi sorar.
    const ceviriMi = bildirim.ne === 'ceviri';
    const alanlar = !ceviriMi
      ? { template: 'bug.yml', title: `[Problem] ${ne}`, what: [ne, bildirim.not.trim()].filter(Boolean).join('\n\n'), video: bildirim.video.trim(), version: surumler(), computer: bilgisayar() }
      : { template: 'translation.yml', title: `[Turkish] ${ne}`, turkish: bildirim.not.trim(), video: bildirim.video.trim(), version: surum() };
    const sorgu = new URLSearchParams(Object.entries(alanlar).filter(([, v]) => v));
    window.open(`${depoAdresi()}/issues/new?${sorgu}`, '_blank', 'noopener');
    if (kayit) dosyaIndir(dosyaAdi('dubmotion-kayit'), kayit);
    bildirim.sonuc = [m('r_githubSonuc'), m('r_githubSonucAlt'), kayit && m(ceviriMi ? 'r_githubKayitCeviri' : 'r_githubKayit')].filter(Boolean);
  } else if (yol === 'eposta') {
    const { baglanti, kisaldi } = epostaBaglantisi(ne);
    location.href = baglanti; // sayfa yerinde kalır, e-posta uygulaması açılır
    if (kayit) dosyaIndir(dosyaAdi('dubmotion-kayit'), kayit); // mailto dosya taşıyamaz: iner, isteyen ekler
    bildirim.sonuc = [m('r_epostaSonuc'), m('r_epostaSonucAlt', { adres: eposta() }), kisaldi && m('r_epostaKisa'), kayit && m('r_epostaKayit')].filter(Boolean);
  } else {
    const govde = { tarih: new Date().toISOString(), surum: surumler(), bilgisayar: bilgisayar(), sorun: bildirim.ne, sorunMetni: ne, not: bildirim.not, videoAdi: bildirim.video.trim() ? bildirim.videoAdi : '', video: bildirim.video.trim(), kayit: kayit ? JSON.parse(kayit) : null };
    dosyaIndir(dosyaAdi('dubmotion-sorun'), JSON.stringify(govde, null, 1));
    bildirim.sonuc = [m('r_dosyaSonuc'), eposta() ? m('r_dosyaSonucEposta', { adres: eposta() }) : m(depoAdresi() ? 'r_dosyaSonucDepo' : 'r_dosyaSonucAlt')];
  }
  ciz();
  sorunaIn();
}

/** Formda görünenler, düz yazı olarak. Windows 2.000 harften uzun bağlantıyı açmaz: sığmazsa notun sonu kesilir ve bu söylenir. */
function epostaBaglantisi(ne) {
  const kur = (not) => {
    const govde = [ne, not, bildirim.video.trim(), [surumler(), bilgisayar()].filter(Boolean).join('\r\n')].filter(Boolean).join('\r\n\r\n');
    return `mailto:${eposta()}?subject=${encodeURIComponent(`Dubmotion: ${ne}`)}&body=${encodeURIComponent(govde + '\r\n')}`;
  };
  const harfler = [...bildirim.not.trim()];
  let n = harfler.length;
  while (n > 0 && kur(harfler.slice(0, n).join('')).length > 1900) n -= 20;
  const kisaldi = n < harfler.length;
  return { baglanti: kur(kisaldi ? harfler.slice(0, Math.max(0, n)).join('') + '…' : harfler.join('')), kisaldi };
}

// ---------------------------------------------------------------- hakkında

async function baglantiyiKopyala() {
  const oldu = await navigator.clipboard.writeText(MAGAZA).then(() => true, () => false);
  sonuclar.baglanti = m(oldu ? 'n_kopyalandi' : 'n_kopyalanmadi');
  cizEger('yardim');
  duyur(sonuclar.baglanti);
}

const hakkinda = () => [
  h('h2', null, m('n_baslik')),
  h(
    'div',
    { class: 'satir' },
    ikili(m('n_surum', { surum: surum() }), m('n_surumAlt')),
    depoAdresi() && h('div', { class: 'sag' }, disBaglanti(m('n_kaynak'), depoAdresi(), { boy: 'kucuk' })),
  ),
  satir(
    m('n_magaza'),
    m('n_magazaAlt'),
    sonuclar.baglanti && h('span', { class: 'ikinci' }, sonuclar.baglanti),
    disBaglanti(m('n_puan'), MAGAZA + '/reviews', { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'puan' }),
    dugme(m('n_kopyala'), { boy: 'kucuk', 'data-odak': 'kopyala', onclick: baglantiyiKopyala }),
  ),
  h('p', { class: 'not cizgili' }, m('n_yapay')),
  katla(
    'yenilikler',
    m('n_yenilikler'),
    Object.keys(YENILIKLER).map((v) => h('p', { class: 'surum' }, h('b', null, v), ' ', yenilikler(v).join(' '))),
    degisiklikAdresi() && disBaglanti(m('n_butunListe'), degisiklikAdresi(), { boy: 'kucuk' }),
  ),
  // Kaynak: THIRD_PARTY_NOTICES.md
  katla(
    'lisanslar',
    m('n_lisanslar'),
    h('p', { class: 'ikinci' }, m('n_sesLisansi')),
    h('p', { class: 'not' }, m('n_kod')),
    tablo(
      [m('n_ad'), m('n_neIcin'), m('n_lisans')],
      [
        ['Supertonic 3', m('n_m_ses'), 'OpenRAIL-M'],
        ['tinyasr, tinylid', m('n_m_anlama'), 'Apache-2.0'],
        ['Whisper small.en', m('n_m_whisper'), 'Apache-2.0'],
        ['WeSpeaker ResNet34-LM', m('n_m_konusan'), 'CC BY 4.0'],
        ['Silero VAD', m('n_m_vad'), 'MIT'],
        ['CMUdict', m('n_m_adlar'), 'BSD'],
        ['ONNX Runtime Web', m('n_m_calistirma'), 'MIT'],
        ['Transformers.js', m('n_m_calistirma'), 'Apache-2.0'],
      ],
      ['36%', '42%', '22%'],
    ),
  ),
];

// ---------------------------------------------------------------- başlangıç

motorDinle({
  paketler(liste) {
    if (!ayar) return;
    paketListe = liste;
    if (sesDeneniyor && sesPaketi()?.state === 'var') return void sesiAc();
    yenilenmeCiz();
    cizEger('gizlilik');
    if (sesDeneniyor) cizEger('ses');
  },
  konusuyor() {
    if (!dinlenen.id) return;
    dinlenen.hal = 'konusuyor';
    cizEger('ses');
  },
});

ayarDinle(async ({ anahtarlar, ...parca }) => {
  if (!ayar) return;
  Object.assign(ayar, parca);
  if (anahtarlar) maske = await anahtarOzeti();
  if (parca.yenileme) paketListe = await paketler();
  if ('uiLang' in parca || 'theme' in parca) {
    gorunumuUygula();
    gezinmeCiz();
  }
  ciz();
});

[ayar, haber] = await Promise.all([ayarOku(), yenilikSurumu()]);
gorunumuUygula();
addEventListener('hashchange', bolumeGit);
bolumeGit();

[maske, paketListe, kisa, ceviri.hal, taniVar, kaldirmaSayfasi] = await Promise.all([anahtarOzeti(), paketler(), kisayol(), ceviriDurumu(), taniVarMi(), kaldirmaSayfasiVar()]);
await izinleriOku();
izinDinle(izinleriOku);
ciz();
if (bolum === 'ceviri') haklariAl();
bolumdeIn(location.hash.slice(1));
// Örnek kip: ?servis=gemini kutuyu açar, &dene=1 örnek anahtarı yapıştırıp bağlar (sonucu ?ornek= seçer).
if (bolum === 'ceviri' && servisBul(ornekSecim('servis'))) {
  baglamayaBasla(servisBul(ornekSecim('servis')));
  if (ornekSecim('dene')) {
    servis.kutu.querySelector('input').value = await panoOku();
    servis.kutu.requestSubmit();
  }
}

// Kısayol Chrome'un kendi sayfasında değişir, hak başka sekmede harcanır: geri dönünce tazele.
addEventListener('focus', async () => {
  const yeni = await kisayol();
  if (yeni.tus !== kisa.tus) {
    kisa = yeni;
    cizEger('genel');
  }
  if (bolum === 'ceviri') haklariAl();
});
