// Bulut servislerinin kurulumda ve ayarlarda aynı duran parçaları: önerilen sıra, ne yaptıkları, ölçümler, anahtar alma adımları.
// Sayıların kaynağı kendi ölçümümüz: çeviride 72 ortak cümle, dinlemede 8 video. Haklar: sw.js PER_MIN.
// Ölçüm yenilenince metin.js'teki v_oran_*, v_azYanlis*, v_fark_*, v_hak_*, v_puan_*, v_yanlis_*, v_oran… ve k_hibrit_* birlikte değişir.
import { m } from './metin.js';
import { SERVISLER, servisBul } from './api.js';
import { h, katla, cubuk, disBaglanti } from './parca.js';

/**
 * Eklemeyi önerdiğimiz sıra: önce en yüksek puan, sonra onun hakkı bitince boşluğu dolduran.
 * Kullanım sırası değildir; onu motor seçer (cloud-mt.js MODES, cloud-asr.js ASR_ORDER) ve v_sira_* anlatır.
 */
export const ONERI = ['gemini', 'deepl', 'groq', 'cloudflare'].map(servisBul);
/** Sıradaki öneri; hepsi bağlıysa undefined. maske: anahtarOzeti() */
export const siradaki = (maske) => ONERI.find((s) => !maske[s.id]);
export const ceviriBagli = (maske) => SERVISLER.some((s) => s.cevirir && maske[s.id]);

const ORAN = { gemini: 'v_oran_gemini', deepl: 'v_oran_deepl', groq: 'v_azYanlis', cloudflare: 'v_azYanlis_cloudflare' }; // v_fark_* cümlesindeki sayı; Groq'unki dinlemeden
/** Cümlenin içindeki {oran} kalın yazılır. */
export function oranli(anahtar, oran) {
  const [once, sonra] = m(anahtar).split('{oran}');
  return sonra === undefined ? once : [once, h('b', null, m(oran)), sonra];
}
/** "Denememizde" ve "Ücretsiz hak" satırları. gerek: "Ne gerekir" de yazılsın mı */
export const ozetSatirlari = (s, { gerek = false } = {}) => [
  h('dt', null, m('v_fark')), h('dd', null, oranli('v_fark_' + s.id, ORAN[s.id])),
  h('dt', null, m('v_hak')), h('dd', null, m('v_hak_' + s.id)),
  gerek && [h('dt', null, m('v_gerek')), h('dd', null, m('v_gerek_' + s.id))],
];

/**
 * Bir işin kalite tablosu: sayı, resmi ve bilgisayara göre fark. En iyisi başta, bilgisayar en sondadır.
 * Resim yalnız süstür (ekran okuyucu sayıyı okur): puan çubuktur, yanlış kelimeler tek tek noktadır; çubuk olsaydı uzunu iyi sanılırdı.
 */
function olcek(is, servisler, { sutun, sayi, resim, fark }) {
  const satir = (id) => {
    const yerel = id === 'yerel';
    const deger = m(sayi + id);
    return h(
      'tr',
      { class: yerel ? 'yerel' : null },
      h('th', { scope: 'row' }, yerel ? m('v_bilgisayar') : servisBul(id).ad),
      h('td', null, h('div', { class: 'deger' }, h('b', { class: 'sayi' }, deger), resim(parseInt(deger, 10)))),
      h('td', null, yerel ? [h('span', { 'aria-hidden': 'true' }, '–'), h('span', { class: 'gizli' }, m('v_oranTemel'))] : fark(id)),
    );
  };
  return h(
    'table',
    { class: 'olcek' },
    h('caption', null, m('v_g_' + is), h('small', null, m('v_olcu_' + is))),
    h('thead', null, h('tr', null, ['v_oranKim', sutun, 'v_oranFark'].map((b) => h('th', { scope: 'col' }, m(b))))),
    h('tbody', null, [...servisler, 'yerel'].map(satir)),
  );
}
const noktalar = (n) => h('span', { class: 'noktalar', 'aria-hidden': 'true' }, Array.from({ length: n }, () => h('i')));

/** İki işin tabloları yan yana (dar yerde alt alta) ve hep bilgisayarda kalan iş. ses: bu bilgisayar Türkçe ses üretiyor */
export const kalite = ({ ses }) => [
  h(
    'div',
    { class: 'olcekler' },
    olcek('ceviri', ['gemini', 'deepl', 'groq'], { sutun: 'v_oranPuan', sayi: 'v_puan_', resim: (n) => cubuk(n, null, 8), fark: (id) => oranli('v_oranYuksek', 'v_oran_' + id) }),
    olcek('yazi', ['groq', 'cloudflare'], { sutun: 'v_oranYanlis', sayi: 'v_yanlis_', resim: noktalar, fark: (id) => oranli('v_oranAz', ORAN[id]) }),
    ses && h('div', { class: 'son' }, h('b', null, m('v_sesHep')), h('span', null, m('v_sesHepNerede')), h('p', null, m('v_sesHepAlt'))),
  ),
  h('p', { class: 'aciklama' }, m('v_kaliteNot')),
];
/** Açık duran bölüm: kurulumda iki yolun altında, ayarlarda "Bulut servisleri"nin sonunda. */
export const kaliteBolumu = ({ ses, sinif = '' }) =>
  h('section', { class: `kalite ${sinif}`.trim(), 'aria-labelledby': 'kalite-ad' }, h('h2', { id: 'kalite-ad' }, m('v_kaliteBaslik')), h('p', { class: 'aciklama' }, m('v_kaliteAlt')), kalite({ ses }), oranlar());

/** Oranın ne demek olduğunu ve nasıl ölçüldüğünü anlatan katlama. ilk: önce gelenler (tablo sayfada açık durmuyorsa kendisi) */
export const oranlar = (ilk) => katla('oranlar', m('v_oranBaslik'), ilk, ['v_oranAlt', 'v_oranNot', 'v_oranYazi'].map((p) => h('p', { class: 'aciklama' }, m(p))));

/** Anahtar alma adımları; kutusu hemen altında durur. */
export const anahtarAdimlari = (s) =>
  h(
    'ol',
    { class: 'adimlar', role: 'list' },
    h('li', null, h('div', null, m(s.id === 'gemini' ? 'v_adim1_gemini' : 'v_adim1', { servis: s.ad }), h('br'), disBaglanti(m('v_sayfaAc'), s.sayfa, { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'sayfa-' + s.id }))),
    h('li', null, m(s.id === 'cloudflare' ? 'v_adim2_cloudflare' : 'v_adim2', { dugme: s.dugme })),
    h('li', null, m('v_adim3')),
  );
