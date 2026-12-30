// İnen dosyaların arayüzdeki adı ve indirmenin sözleri: kurulum, pencere ve ayarlar aynı cümleleri kullanır.
import { m } from './metin.js';

// Bilinen kimliklerde ad iki dilde bizden gelir, yenilerde motorun verdiği yazı.
export function paketAdi(p) {
  const anahtar = 'pk_' + p.id;
  const ad = m(anahtar);
  return ad === anahtar ? p.name || p.id : ad;
}

/** Duran indirmenin nedeni ve ne olacağı: [başlık, açıklama]. o: indirmeOzeti() */
export function durmaSozu({ neden, yerMB }) {
  if (neden === 'disk') return [m('i_disk'), m('i_diskAlt', { n: yerMB })];
  if (neden === 'bozuk') return [m('k_durdu'), m('i_bozuk')];
  if (neden === 'sunucu') return [m('k_durdu'), m('i_sunucu')];
  return [m(navigator.onLine === false ? 'k_koptu' : 'k_durdu'), m(neden ? 'i_baglanti' : 'k_koptuAlt')];
}
/** Ölçülen hıza göre kalan süre; bilinmiyorsa ''. */
export const sureSozu = (sn) => (sn === null || sn === undefined ? '' : sn < 60 ? m('k_kalanAz') : m('k_kalanDk', { n: Math.ceil(sn / 60) }));
