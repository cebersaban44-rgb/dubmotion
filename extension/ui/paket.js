// İnen dosyaların arayüzdeki adı. Bilinen kimliklerde iki dilde bizden gelir, yenilerde motorun verdiği yazı.
import { m } from './metin.js';

export function paketAdi(p) {
  const anahtar = 'pk_' + p.id;
  const ad = m(anahtar);
  return ad === anahtar ? p.name || p.id : ad;
}
