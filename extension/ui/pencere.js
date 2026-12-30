// Araç çubuğu penceresi: bu sekmedeki videoda Türkçe'yi açar, durdurur ve o an işe yarayan iki seçimi sunar.
// Yükseklik içerik kadardır; oynatıcı menüsüyle aynı kelimeleri kullanır.
import { m, dilKur, dilAdi } from './metin.js';
import {
  EKLENTI, SERVISLER, ayarOku, ayarYaz, ayarDinle, durum, kullanim, paketler, dubBaslat, dubDurdur, motorDinle, ac, kurulumPaketleri, kurulumYaz,
  indirmeOzeti, yenileniyor, mb, ceviriDurumu, ceviriIndir, paketIndir, sayfayiYenile, izinVar, yenilikSurumu, yenilikGoruldu,
} from './api.js';
import { durmaSozu, sureSozu } from './paket.js';
import { h, ikon, yuz, kapsul, bolmeli, kimlik, dugme, disBaglanti, cubuk, temaUygula, duyur, yenile, hakYazisi, yenilikKarti } from './parca.js';

const kok = document.getElementById('kok');
let ayar;
let haber = ''; // güncellemeden sonra bir kez gösterilecek sürüm
let tab = null;
let oturum = null;
let yanitYok = false;
let haklar = [];
let paketListe = [];
let ceviri = { hal: 'var', yuzde: 0 };
let mesgul = false; // başlat ya da durdur basıldı, sonuç bekleniyor
let hata = '';
let denendi = false; // bu videoda açılamadığı söylenmişken yine de basıldı: seçenekler oynatıcıda çıkar

const SURUYOR = ['acik', 'altyazi', 'hazirlaniyor', 'dil'];
const suruyor = () => SURUYOR.includes(oturum?.state);
const hazirlaniyor = () => mesgul || oturum?.state === 'hazirlaniyor' || oturum?.state === 'dil';
const kurulumEksik = () => !ayar.setup?.done || oturum?.state === 'kurulum';
const yenilenen = () => yenileniyor(ayar, paketListe);

function yuzHali() {
  if (oturum?.state === 'acik' || oturum?.state === 'altyazi') return 'acik';
  if (oturum?.state === 'sorun' || hata || yanitYok) return 'sorun';
  if (yenilenen()) return { hata: 'sorun', duraklatildi: 'notr' }[indirmeOzeti(kurulumPaketleri(paketListe, ayar.setup.mode)).hal] || 'hazirlik';
  if (kurulumEksik()) {
    const { hal } = indirmeOzeti(kurulumPaketleri(paketListe, ayar.setup?.mode));
    return hal === 'hata' || ceviri.hal === 'hata' || (hal === 'bitti' && ceviri.hal === 'olmaz') ? 'sorun' : hal === 'iniyor' || ceviri.hal === 'iniyor' ? 'hazirlik' : 'notr';
  }
  return hazirlaniyor() ? 'hazirlik' : 'notr';
}

function ciz() {
  yenile(kok, [h('div', { class: 'ust' }, yuz(28, yuzHali()), m('ad')), haber && !kurulumEksik() && !yenilenen() && yenilikKarti(haber, haberiKapat), govde(), ayak()], '.asil .dugme:not(:disabled)');
}
function haberiKapat() {
  haber = '';
  yenilikGoruldu();
  ciz();
}

const baslik = (yazi, alt, dil) => h('div', { class: 'baslik' }, h('h1', { lang: dil, title: yazi }, yazi), alt && h('p', null, alt));
const asil = (yazi, is, ek = {}) => h('div', { class: 'asil' }, dugme(yazi, { tur: 'birincil', ek: 'tam', 'data-odak': 'asil', onclick: is, ...ek }));

function govde() {
  if (yanitYok) return baslik(m('p_yanitYok'), m('p_yanitYokAlt'));
  if (yenilenen()) return yenileme();
  if (kurulumEksik()) return kurulum();
  if (tab?.reload) return [baslik(m('p_eski'), m('p_eskiAlt')), asil(m('p_yenile'), () => (sayfayiYenile(tab.id), EKLENTI && window.close()))];
  if (!tab?.youtube || !tab.video) {
    return [baslik(m('p_yok'), m('p_yokAlt')), h('div', { class: 'resim' }, kapsul()), h('div', { class: 'asil' }, disBaglanti(m('youtubeAc'), 'https://www.youtube.com/', { tur: 'birincil', ek: 'tam', simge: false, 'data-odak': 'asil' }))];
  }
  const alt = [tab.mini && m('p_mini'), oturum?.lang && suruyor() && m('p_dil', { dil: dilAdi(oturum.lang, oturum.langName) })].filter(Boolean).join(' · ');
  return [baslik(tab.title || 'YouTube', alt, oturum?.lang), eylem(), secimler(), hak()];
}

function eylem() {
  const hal = oturum?.state || 'kapali';
  const hataSatiri = hata && h('div', { class: 'uyari' }, ikon('uyari'), h('span', null, hata));
  if (suruyor()) {
    const alt = { dil: m('p_dilBakiliyor'), hazirlaniyor: m('p_ilkAcilis') }[hal];
    return h(
      'div',
      { class: 'asil' },
      h(
        'div',
        { class: 'calisan' },
        h('span', null, m({ acik: 'p_acik', altyazi: 'p_altyaziAcik' }[hal] || 'p_hazirlaniyor')),
        dugme(m('p_durdur'), { tur: 'ikincil', disabled: mesgul, 'data-odak': 'asil', onclick: () => calistir(() => dubDurdur(tab.id), 'p_durmadi') }),
      ),
      alt && h('p', { class: 'uyari ikinci' }, alt),
      hataSatiri,
    );
  }
  const yazi = mesgul ? 'p_baslatiliyor' : hal === 'sorun' ? 'yenidenDene' : ayar.view === 'altyazi' ? 'p_izle' : 'p_dinle';
  return h(
    'div',
    { class: 'asil' },
    (hal === 'sorun' || hal === 'olmaz') && h('div', { class: 'uyari once' }, ikon('uyari'), h('span', null, oturum.text || m(hal === 'sorun' ? 'p_sorun' : 'p_olmaz'))),
    dugme(m(yazi), { tur: 'birincil', ek: 'tam', disabled: mesgul, 'data-odak': 'asil', onclick: () => ((denendi = hal === 'olmaz'), calistir(() => dubBaslat(tab.id), 'p_baslamadi')) }),
    hal === 'olmaz' && denendi && !mesgul && h('p', { class: 'uyari' }, m('p_oynaticiyaBak')),
    hal === 'kapali' && oturum?.text && h('p', { class: 'uyari' }, `${oturum.text} ${m('p_yanitla')}`),
    hataSatiri,
  );
}

// Biçim hep, "Orijinal ses" yalnız duyulacak bir şey varken.
function secimler() {
  if (oturum?.state === 'olmaz' || oturum?.state === 'sorun') return null;
  const blok = (ad, secim, not) => {
    const id = kimlik('blok');
    return h('div', { class: 'blok' }, h('span', { id }, ad), bolmeli({ adKimlik: id, ...secim }), not && h('p', null, not));
  };
  const zayif = ayar.setup?.mode === 'altyazi';
  return [
    blok(m('bicim'), {
      secenekler: ['ses', 'ikisi', 'altyazi'].map((v) => [v, m('bicim_' + v)]), deger: ayar.view, odak: 'bicim', kapali: zayif ? ['ses', 'ikisi'] : [],
      degis(v) {
        ayarYaz({ view: (ayar.view = v) });
        ciz();
      },
    }, zayif && m('p_sesYok')),
    suruyor() &&
      ayar.view !== 'altyazi' &&
      blok(m('orijinal'), { secenekler: ['kapali', 'kisik', 'orta', 'yuksek'].map((v) => [v, m('or_' + v)]), deger: ayar.origLevel, odak: 'orijinal', degis: (v) => ayarYaz({ origLevel: (ayar.origLevel = v) }) }),
  ];
}

// Yalnız bağlı servis varsa, tek satır: çalışmayan anahtar her şeyden önce söylenir.
function hak() {
  if (!ayar.cloudOn) return null;
  const bozuk = SERVISLER.find((x) => haklar.some((k) => k.provider === x.id && k.connected && k.bad));
  if (bozuk) return h('button', { type: 'button', class: 'dugme yalin bozuk', 'data-odak': 'bozuk', onclick: () => git('ayarlar', 'ceviri') }, ikon('uyari'), h('span', null, m('p_anahtarBozuk', { servis: bozuk.ad })), ikon('sag', 18));
  const s = SERVISLER.find((x) => haklar.some((k) => k.provider === x.id && k.connected));
  const y = s && hakYazisi(haklar.find((k) => k.provider === s.id));
  return y && h('div', { class: 'hak' }, h('span', { class: 'ikinci' }, m('h_servis', { servis: s.ad })), h('span', null, y.yazi));
}

function kurulum() {
  const o = indirmeOzeti(kurulumPaketleri(paketListe, ayar.setup?.mode));
  if (ayar.setup?.mode && o.hal === 'bitti' && ceviri.hal === 'olmaz') return [baslik(m('c_olmaz'), m('c_olmazAlt')), asil(m('d_servisBagla'), () => git('ayarlar', 'ceviri'))];
  if (ayar.setup?.mode && o.hal === 'bitti' && ['yok', 'iniyor', 'hata'].includes(ceviri.hal)) {
    // Bizim dosyalar tamam, Chrome'un Türkçe dosyası eksik: indirme ancak tıklamayla başlar.
    if (ceviri.hal === 'iniyor') return [baslik(m('c_iniyor'), m('c_iniyorAlt')), h('div', { class: 'asil' }, cubuk(ceviri.yuzde, m('k_ilerleme'), 6))];
    return [baslik(m('c_eksik'), m('c_eksikAlt')), asil(m(ceviri.hal === 'hata' ? 'yenidenDene' : 'indir'), ceviriyiIndir), ceviri.hal === 'hata' && h('div', { class: 'uyari' }, ikon('uyari'), h('span', null, m('c_hata')))];
  }
  const alt = o.hal === 'hata' && o.neden ? durmaSozu(o)[1] : m({ iniyor: 'p_kurulumIniyor', hata: 'p_kurulumDurdu', duraklatildi: 'p_kurulumDuraklatildi' }[o.hal] || 'p_kurulumBekliyor');
  const basladi = ayar.setup?.mode && o.hal !== 'bitti' && (o.inen > 0 || o.hal === 'iniyor');
  return [
    baslik(m('p_kurulum'), alt),
    basladi && h('div', { class: 'asil' }, cubuk(o.yuzde, m('k_ilerleme'), 6), h('div', { class: 'inen sayi' }, m('ikisi', { a: mb(o.inen), b: mb(o.toplam) }))),
    asil(m('p_kurulumaDon'), () => git('karsilama')),
  ];
}

// Güncelleme ses dosyalarını yeniledi: indirme kendiliğinden sürer, burada yalnız ne kadar kaldığı görünür.
function yenileme() {
  const o = indirmeOzeti(kurulumPaketleri(paketListe, ayar.setup.mode));
  const [ad, alt] = o.hal === 'hata' ? durmaSozu(o) : [m(o.hal === 'duraklatildi' ? 'ye_durakladi' : 'ye_ad'), m('ye_alt')];
  const videoda = tab?.youtube && tab.video && !tab.reload;
  const bekliyor = oturum?.state === 'yenileniyor';
  return [
    baslik(ad, alt),
    h(
      'div',
      { class: 'asil' },
      cubuk(o.yuzde, m('k_ilerleme'), 6),
      h('div', { class: 'inen sayi' }, [m('yuzde', { n: o.yuzde }), m('ikisi', { a: mb(o.inen), b: mb(o.toplam) }), sureSozu(o.sn)].filter(Boolean).join(' · ')),
      bekliyor && h('p', { class: 'uyari ikinci' }, m('p_yenilenBekler')),
      hata && h('div', { class: 'uyari' }, ikon('uyari'), h('span', null, hata)),
    ),
    videoda && !bekliyor && asil(m('p_yenilenBasla'), () => calistir(() => dubBaslat(tab.id), 'p_baslamadi'), { disabled: mesgul }),
    (o.hal === 'hata' || o.hal === 'duraklatildi') && h('div', { class: 'asil' }, dugme(m(o.hal === 'hata' ? 'yenidenDene' : 'surdur'), {
      tur: 'ikincil', ek: 'tam', 'data-odak': 'indirme', onclick: () => paketIndir(kurulumPaketleri(paketListe, ayar.setup.mode).map((p) => p.id)),
    })),
  ];
}

const ayak = () => h('div', { class: 'ayak' }, dugme(m('ayarlar'), { 'data-odak': 'ayarlar', onclick: () => git('ayarlar') }), dugme(m('yardim'), { 'data-odak': 'yardim', onclick: () => git('ayarlar', 'yardim') }));

async function git(sayfa, bolum) {
  await ac(sayfa, bolum);
  if (EKLENTI) window.close();
}

async function ceviriyiIndir() {
  ceviri = { hal: 'iniyor', yuzde: 0 };
  ciz();
  const sonuc = await ceviriIndir((y) => ((ceviri.yuzde = y), ciz()));
  ceviri = { hal: sonuc === 'yok' ? 'hata' : sonuc, yuzde: 0 };
  if (ceviri.hal !== 'hata' && oturum?.state === 'kurulum') oturum = { state: 'kapali' }; // eksik giderildi, düğme yeniden denenebilir
  ciz();
}

let bekleme = 0;
async function calistir(is, hataMetni) {
  mesgul = true;
  hata = '';
  ciz();
  const c = await is();
  if (c?.error === 'yenile') tab.reload = true; // sayfa eklentiden önce açılmış: "Sayfayı yenile" gösterilir
  if (tab.reload) return bitir('');
  // Başlatma sayfada sürer; sonucu "session" bildirir. Hiç haber gelmezse söylenir.
  if (c?.ok && !suruyor() && mesgul) bekleme = setTimeout(() => bitir(m(hataMetni)), 5000);
  else bitir(c?.ok ? '' : m(hataMetni));
}
function bitir(yeniHata) {
  clearTimeout(bekleme);
  mesgul = false;
  hata = yeniHata;
  if (hata) duyur(hata);
  ciz();
}

async function eksikleriOku() {
  if (!kurulumEksik() && !ayar.yenileme) return;
  [paketListe, ceviri.hal] = await Promise.all([paketler(), ceviriDurumu()]);
  // Paketler hiçbir sayfa açık değilken bittiyse kurulum tamam sayılır.
  if (!ayar.setup?.done && ayar.setup?.mode && indirmeOzeti(kurulumPaketleri(paketListe, ayar.setup.mode)).hal === 'bitti') ayar.setup = await kurulumYaz({ done: true });
}

motorDinle({
  async oturum(tabId, session) {
    if (!ayar || tabId !== tab?.id) return;
    const once = oturum?.state;
    oturum = session;
    if (session.state === 'kurulum') await eksikleriOku();
    bitir('');
    if (once === session.state) return;
    if (session.state === 'acik') duyur(m('p_acik'));
    if (session.state === 'altyazi') duyur(m('p_altyaziAcik'));
    if (['sorun', 'olmaz'].includes(session.state)) duyur(session.text || m(session.state === 'sorun' ? 'p_sorun' : 'p_olmaz'));
  },
  async paketler(liste) {
    if (!ayar) return;
    paketListe = liste;
    if (!ayar.setup?.done && ayar.setup?.mode && indirmeOzeti(kurulumPaketleri(liste, ayar.setup.mode)).hal === 'bitti') ayar.setup = await kurulumYaz({ done: true });
    ciz();
  },
});
ayarDinle((parca) => {
  if (!ayar) return;
  Object.assign(ayar, parca);
  if (parca.yenileme) return void eksikleriOku().then(ciz); // yenileme bu pencere açıkken başladı
  ciz();
});

[ayar, haber] = await Promise.all([ayarOku(), yenilikSurumu()]);
dilKur(ayar.uiLang);
temaUygula(ayar.theme);
if (!EKLENTI) document.title += ` (${m('ornek')})`;
const d = await durum();
yanitYok = !d;
if (d) ({ tab, session: oturum } = d);
await eksikleriOku();
ciz();
if (!kurulumEksik() && tab?.video && ayar.cloudOn) {
  // İzin verilmemiş servisin hakkı okunamaz: sayı yerine hiçbir şey gösterilmez.
  const izinler = Object.fromEntries(await Promise.all(SERVISLER.map(async (s) => [s.id, await izinVar(s.id)])));
  haklar = (await kullanim()).filter((k) => izinler[k.provider] || k.bad);
  ciz();
}
