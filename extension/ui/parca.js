// Üç sayfanın ortak parçaları: öğe kurucu, simgeler, ürünün yüzü (ü), anahtar, bölmeli seçim, katlama, ilerleme, anahtar kutusu.
// Metinler hep metin düğümü olarak eklenir; hiçbir yerde HTML yazısı yorumlanmaz.
import { m, sayi, yenilikler } from './metin.js';
import { servisBul, anahtarDene, anahtarKaydet, panoOku, izinIste, izinAdresi, degisiklikAdresi, yenilikGoruldu } from './api.js';

/** h('button', { class: 'dugme', onclick: f, 'aria-label': '…' }, 'yazı', öğe) */
export function h(etiket, ozellik, ...cocuklar) {
  const el = document.createElement(etiket);
  let deger;
  for (const [k, v] of Object.entries(ozellik || {})) {
    if (v === undefined || v === null) continue;
    if (k.startsWith('aria-')) el.setAttribute(k, String(v));
    else if (v === false) continue;
    else if (k === 'class') el.className = v;
    else if (k === 'value') deger = v; // seçenekler ve sınırlar kurulduktan sonra
    else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'open') el[k] = true;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...cocuklar.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  if (deger !== undefined) el.value = deger;
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(etiket, ozellik, ...cocuklar) {
  const el = document.createElementNS(SVG, etiket);
  for (const [k, v] of Object.entries(ozellik || {})) el.setAttribute(k, v);
  el.append(...cocuklar.flat());
  return el;
}

const yol = (d, ek) => ['path', { d, ...ek }];
const SIMGE = {
  tamam: [yol('M5 12.5l4.5 4.5L19 7.5')],
  uyari: [['circle', { cx: 12, cy: 12, r: 8.5 }], yol('M12 7.8v5M12 16v.2')],
  disari: [yol('M9.5 5H5v14h14v-4.5M13.5 5H19v5.5M19 5l-8.5 8.5')],
  yapistir: [['rect', { x: 5.5, y: 5.5, width: 13, height: 14, rx: 2 }], yol('M9 5.5v-1.5h6v3h-6z')],
  yukari: [yol('M7 14.5l5-5 5 5')],
  asagi: [yol('M7 9.5l5 5 5-5')],
  sag: [yol('M9.5 7l5 5-5 5')],
  oynat: [yol('M8 5.5v13l10.5-6.5z', { fill: 'currentColor' })],
  kapat: [yol('M7 7l10 10M17 7L7 17')],
  bulut: [yol('M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 11.6 3.5 3.5 0 0 0 7 18.5z')],
  bilgisayar: [['rect', { x: 3.5, y: 5, width: 17, height: 11.5, rx: 1.75 }], yol('M12 16.5V20M8.5 20h7')],
};
export const ikon = (ad, boyut = 20) =>
  svg(
    'svg',
    { class: 'ikon', 'aria-hidden': 'true', width: boyut, height: boyut, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    SIMGE[ad].map(([e, o]) => svg(e, o)),
  );

/**
 * Ürünün yüzü: gülen ü. İki noktası her yerde aynı dört şeyi söyler:
 * notr (beyaz) · hazirlik (sırayla yanar) · acik (turkuaz: Türkçe şu an açık, başka hiçbir şey için kullanılmaz) · sorun (sarı).
 */
export function yuz(boy = 28, hal = 'notr') {
  const el = h('span', { class: `yuz ${hal}`, 'aria-hidden': 'true' }, u(Math.round(boy * 0.72)));
  el.style.width = el.style.height = boy + 'px';
  return el;
}
/** İşaretin kendisi, zeminsiz. */
export const u = (boy) =>
  svg(
    'svg',
    { class: 'u', width: boy, height: boy, viewBox: '0 0 24 24', fill: 'none' },
    svg('path', { d: 'M7 10.5v4a5 5 0 0 0 10 0v-4', stroke: 'currentColor', 'stroke-width': 2.5 }),
    svg('circle', { class: 'n', cx: 7, cy: 5.75, r: 1.9 }),
    svg('circle', { class: 'n', cx: 17, cy: 5.75, r: 1.9 }),
  );

/** Oynatıcıdaki düğmenin resmi: "bu düğmeyi ara" demek için. */
export const kapsul = () => h('span', { class: 'kapsul', 'aria-hidden': 'true' }, u(24), h('b', null, m('dugmeAdi')), ikon('yukari', 18));

let sira = 0;
export const kimlik = (on) => `${on}-${++sira}`;

/** Başlık ve küçük açıklaması. */
export const ikili = (baslik, alt, ek = {}) => h('span', { class: 'ikili', ...ek }, h('span', null, baslik), alt && h('span', { class: 'alt' }, alt));

/** Açma kapama satırı; kendi hâlini kendisi çevirir. */
export function anahtar({ ad, alt, acik, degis, odak }) {
  const a = kimlik('ad');
  const b = kimlik('alt');
  return h(
    'button',
    { type: 'button', role: 'switch', class: 'anahtar', 'aria-checked': Boolean(acik), 'aria-labelledby': a, 'aria-describedby': alt ? b : null, 'data-odak': odak, onclick: cevir(degis) },
    h('span', { class: 'ikili' }, h('span', { id: a }, ad), alt && h('span', { class: 'alt', id: b }, alt)),
    h('span', { class: 'ray', 'aria-hidden': 'true' }, h('span', { class: 'topuz' })),
  );
}
/** Yanında yazısı olmayan anahtar (dil satırları). */
export const sadeAnahtar = ({ etiket, acik, degis, odak }) =>
  h(
    'button',
    { type: 'button', role: 'switch', class: 'anahtar sade', 'aria-checked': Boolean(acik), 'aria-label': etiket, 'data-odak': odak, onclick: cevir(degis) },
    h('span', { class: 'ray', 'aria-hidden': 'true' }, h('span', { class: 'topuz' })),
  );
const cevir = (degis) => (e) => {
  const yeni = e.currentTarget.getAttribute('aria-checked') !== 'true';
  e.currentTarget.setAttribute('aria-checked', String(yeni));
  degis(yeni);
};

/** Birkaç seçenekten biri: yan yana düğmeler (içi gerçek seçenek düğmesi, ok tuşlarıyla gezilir). secenekler: [değer, yazı] */
export function bolmeli({ ad, adKimlik, secenekler, deger, degis, odak, kapali = [] }) {
  const grup = kimlik('bolme');
  return h(
    'div',
    { class: 'bol', role: 'radiogroup', 'aria-label': adKimlik ? null : ad, 'aria-labelledby': adKimlik },
    secenekler.map(([v, yazi]) =>
      h('label', null, h('input', { type: 'radio', name: grup, checked: v === deger, disabled: kapali.includes(v), 'data-odak': `${odak}-${v}`, onchange: () => degis(v) }), h('span', null, yazi)),
    ),
  );
}
/** Solda adı ve açıklaması, sağda bölmeli seçim. */
export function bolmeliSatir({ ad, alt, ...secim }) {
  const a = kimlik('ad');
  return h('div', { class: 'satir' }, h('div', { class: 'ikili' }, h('span', { id: a }, ad), alt && h('span', { class: 'alt' }, alt)), bolmeli({ adKimlik: a, ...secim }));
}

// Açık katlamalar hatırlanır ki sayfa yeniden çizilince kapanmasın.
const acikKatlar = new Set();
/** Kapalı duran ayrıntı: başlığına basınca açılır. */
export const katla = (kim, baslik, ...ic) =>
  h(
    'details',
    { class: 'katla', open: acikKatlar.has(kim), ontoggle: (e) => (e.currentTarget.open ? acikKatlar.add(kim) : acikKatlar.delete(kim)) },
    h('summary', { 'data-odak': 'kat-' + kim }, h('span', null, baslik), ikon('asagi')),
    h('div', { class: 'katla-ic' }, ic),
  );

/** Dar pencerede kendi içinde yana kayan tablo. oranlar: sütun genişlikleri */
export function tablo(basliklar, satirlar, oranlar) {
  return h(
    'div',
    { class: 'tablo-kutu', tabindex: '0', role: 'group', 'aria-label': basliklar.join(', ') },
    h(
      'table',
      { class: 'tablo' },
      h('thead', null, h('tr', null, basliklar.map((b, i) => h('th', { scope: 'col', width: oranlar[i] }, b)))),
      h('tbody', null, satirlar.map(([ilk, ...kalan]) => h('tr', null, h('th', { scope: 'row' }, ilk), kalan.map((k) => h('td', null, k))))),
    ),
  );
}

/** tur: birincil | ikincil | yalin; boy: kucuk | (boş) | buyuk */
export const dugme = (yazi, { tur = 'yalin', boy = '', ek = '', ...ozellik } = {}, ...cocuklar) =>
  h('button', { type: 'button', class: ['dugme', tur, boy, ek].filter(Boolean).join(' '), ...ozellik }, yazi, ...cocuklar);

/** Dışarıya, yeni sekmede açılan bağlantı. */
export const disBaglanti = (yazi, href, { tur = 'yalin', boy = '', ek = '', simge = true, ...ozellik } = {}) =>
  h(
    'a',
    { class: ['dugme', tur, boy, ek].filter(Boolean).join(' '), href, target: '_blank', rel: 'noopener noreferrer', ...ozellik },
    yazi,
    simge && ikon('disari', 18),
    h('span', { class: 'gizli' }, `(${m('yeniSekme')})`),
  );

/** etiket verilirse ekran okuyucuya ilerleme olarak okunur, verilmezse yalnız süstür. */
export function cubuk(yuzde, etiket, kalinlik = 4) {
  const y = Math.max(0, Math.min(100, Math.round(yuzde)));
  const dolu = h('span');
  dolu.style.width = y + '%';
  const el = h('div', etiket ? { class: 'cubuk', role: 'progressbar', 'aria-label': etiket, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': y } : { class: 'cubuk', 'aria-hidden': 'true' }, dolu);
  el.style.height = kalinlik + 'px';
  return el;
}

/** Güncellemeden sonra pencerenin ve ayarların başında bir kez duran haber (api.js yenilikSurumu). kapat(): kartı kaldırır */
export function yenilikKarti(surum, kapat) {
  const id = kimlik('yenilik');
  return h(
    'section',
    { class: 'yenilik', 'aria-labelledby': id },
    h('div', { class: 'yenilik-bas' }, h('b', { id }, m('n_yeni', { surum })), dugme('', { boy: 'kucuk', 'aria-label': m('n_yeniKapat'), 'data-odak': 'yenilik', onclick: kapat }, ikon('kapat'))),
    h('ul', { role: 'list' }, yenilikler(surum).map((cumle) => h('li', null, cumle))),
    degisiklikAdresi() && disBaglanti(m('n_butunListe'), degisiklikAdresi(), { boy: 'kucuk', onclick: yenilikGoruldu }),
  );
}

export const temaUygula = (tema) => {
  if (tema === 'acik' || tema === 'koyu') document.documentElement.dataset.tema = tema;
  else delete document.documentElement.dataset.tema;
};

let duyuruZamani = null;
/** Sonucu ekran okuyucuya bildirir; aynı kutu hep sayfada durur ki değişiklik okunabilsin. */
export function duyur(yazi) {
  let kutu = document.getElementById('duyuru');
  if (!kutu) document.body.append((kutu = h('div', { id: 'duyuru', class: 'gizli', role: 'status' })));
  kutu.textContent = '';
  clearTimeout(duyuruZamani);
  setTimeout(() => (kutu.textContent = yazi), 50);
  duyuruZamani = setTimeout(() => (kutu.textContent = ''), 5000); // sayfada gezinen biri eski duyuruyla karşılaşmasın
}

// İndirme sürerken sayfa saniyede birkaç kez yeniden çizilir. Basılı tutulan düğme o anda değişirse tıklama kaybolur;
// bu yüzden basılıyken gelen çizim bırakılana kadar bekler.
let basili = false;
const bekleyen = new Map();
const birak = () =>
  setTimeout(() => {
    basili = false;
    for (const [kap, ayrinti] of [...bekleyen]) yenile(kap, ...ayrinti);
  });
if (globalThis.addEventListener && globalThis.document) {
  addEventListener('pointerdown', (e) => e.button === 0 && (basili = true), true);
  addEventListener('keydown', (e) => e.key === ' ' && (basili = true), true);
  addEventListener('click', () => (basili = false), true); // tıklama işleyicisinin kendi çizimi hemen olsun
  for (const olay of ['pointerup', 'pointercancel', 'keyup']) addEventListener(olay, birak, true);
  // Yalnız pencerenin kendisi odağı yitirince: düğmeye basmak bir önceki öğenin odağını alır, o "blur" basışın bittiği anlamına gelmez.
  addEventListener('blur', (e) => e.target === globalThis && birak());
}

/** İçeriği yeniden kurar; odak aynı data-odak değerli öğeye (yoksa yedeğe) geri döner. */
export function yenile(kap, icerik, yedekOdak) {
  if (basili) return void bekleyen.set(kap, [icerik, yedekOdak]);
  bekleyen.delete(kap);
  const eski = kap.contains(document.activeElement) ? document.activeElement : null;
  const iz = eski?.dataset?.odak;
  kap.replaceChildren(...[icerik].flat(3).filter(Boolean));
  if (!eski) return;
  const yeni = iz && kap.querySelector(`[data-odak="${CSS.escape(iz)}"]:not(:disabled)`);
  (yeni || (yedekOdak && kap.querySelector(yedekOdak)))?.focus({ preventScroll: true });
}

export function dosyaIndir(ad, metin) {
  const a = h('a', { href: URL.createObjectURL(new Blob([metin], { type: 'application/json' })), download: ad });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const dosyaAdi = (on) => `${on}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;

// ---------------------------------------------------------------- kalan hak

/**
 * { yazi, alt, bitti, yuzde } ya da servis bağlı değilse null. Motor bilmediği hakkı dolu sayıp "tahmini" der (exact: false);
 * dolu görünen tahmini hak, daha hiç kullanılmamış demektir: sayı yerine bu yazılır.
 */
export function hakYazisi(k) {
  const s = servisBul(k?.provider);
  if (!s || !k.connected) return null;
  const { left } = k;
  if (!left || typeof left.value !== 'number') return { yazi: m('h_alinamadi'), alt: '' };
  if (!left.exact && left.full > 0 && left.value / left.full > 0.93) return { yazi: m('h_ilk'), alt: '', ilk: true };
  const alt = yenilenme(k, s);
  if (left.value <= 0) return { yazi: m({ simdi: 'h_bittiSimdi', ay: 'h_bittiAy' }[s.donem] || 'h_bittiGun'), bitti: true, yuzde: 0, alt: `${m('h_onsuz')} ${alt}` };
  const sure = m(left.unit === 'saat' ? 'h_saat' : 'h_dk', { n: sayi(left.value) });
  const hak = m({ simdi: 'h_simdi', ay: 'h_ay' }[s.donem] || 'h_gun', { sure });
  return { yazi: left.exact === false ? m('h_tahmini', { hak }) : hak, yuzde: left.full > 0 ? Math.min(100, (left.value / left.full) * 100) : null, alt };
}
function yenilenme({ resets }, s) {
  const an = typeof resets === 'number' || /^\d{4}-\d\d-\d\dT/.test(resets || '') ? new Date(resets) : null;
  if (an && !Number.isNaN(an.getTime())) {
    const bugun = an.toDateString() === new Date().toDateString();
    const bicim = new Intl.DateTimeFormat(document.documentElement.lang, bugun ? { timeStyle: 'short' } : { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    return m('h_yen_zaman', { zaman: bicim.format(an) });
  }
  return m('h_yen_' + s.id);
}

// ---------------------------------------------------------------- anahtar kutusu

const HATA = { gecersiz: ['a_gecersiz', 'a_gecersizAlt'], baglanti: ['a_baglanti', 'a_baglantiAlt'], limit: ['a_limit', 'a_limitAlt'], kayit: ['a_kayit', 'a_kayitAlt'], izin: ['a_izin'] };
export const hataYazisi = (tur) => (HATA[tur] || HATA.gecersiz).map((k) => m(k));

/**
 * Anahtar ekleme: yapıştır → neyin nereye gideceğini oku → "Kabul et ve bağla" → Chrome'un izin sorusu → deneme → kayıt.
 * Çalışırsa (ya da yalnız hakkı bitmişse) onay tarihiyle birlikte kaydedilir. İzin verilmezse DeepL ve Cloudflare bağlanmaz;
 * Groq bağlanır, yalnız kalan hakkı okunamaz. izinli: adrese zaten izin var, Chrome sormayacak. sonuc(limitMi) · vazgec() (verilmezse
 * "Vazgeç" düğmesi çıkmaz: çıkış yolu sayfanın kendisindedir)
 */
export function anahtarKutusu({ servis, izinli, sonuc, vazgec }) {
  const id = kimlik('anahtar');
  const { ad } = servisBul(servis);
  let suruyor = false;

  const kutu = h('input', { id, class: 'alan ortulu', type: 'text', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-describedby': id + '-sonuc', 'data-odak': 'kutu-' + servis });
  const bagla = h('button', { type: 'submit', class: 'dugme birincil kucuk', 'data-odak': 'kabul-' + servis }, m('v_kabul'));
  const alt = h('div', { id: id + '-sonuc', class: 'kutu-sonuc', role: 'status' });
  const temiz = () => {
    kutu.classList.remove('yanlis');
    kutu.removeAttribute('aria-invalid');
    alt.replaceChildren();
  };
  function hata(tur) {
    const [kalin, ince = ''] = hataYazisi(tur);
    if (tur === 'gecersiz') {
      kutu.classList.add('yanlis');
      kutu.setAttribute('aria-invalid', 'true');
    }
    // İzin sorusu ancak yeni bir tıklamayla yinelenebilir; bu düğme formu baştan gönderir.
    alt.replaceChildren(ikon('uyari', 22), h('span', null, h('b', null, kalin), ' ', ince), tur === 'izin' ? h('button', { type: 'submit', class: 'dugme yalin kucuk' }, m('yenidenDene')) : '');
  }

  async function dene(e) {
    e.preventDefault();
    if (suruyor) return;
    const key = kutu.value.trim();
    if (!key) {
      alt.replaceChildren(h('span', null, m('a_bos')));
      return kutu.focus();
    }
    // Panodan yanlışlıkla gelen bir yazı servise gönderilmesin: anahtarda boşluk olmaz.
    if (key.length < 8 || key.length > 300 || /\s/.test(key)) return hata('gecersiz');
    suruyor = true;
    bagla.setAttribute('aria-disabled', 'true');
    temiz();
    alt.replaceChildren(h('span', { class: 'ikinci' }, m('a_deneniyor')));
    const izinVerildi = await izinIste(servis); // bu satırdan önce hiç beklenmez, yoksa Chrome soramaz
    const izinsiz = !izinVerildi && servis !== 'groq';
    const c = izinsiz ? { ok: false, error: 'izin' } : await anahtarDene(servis, key);
    if (c.error === 'izin' && servis === 'groq') Object.assign(c, { ok: true, error: undefined }); // denenemedi ama çalışır
    let kayitOldu = c.ok || c.error === 'limit'; // 'limit': servis anahtarı tanıdı, yalnız hakkı bitmiş
    if (kayitOldu) kayitOldu = await anahtarKaydet(servis, key).then(() => true, () => false);
    suruyor = false;
    bagla.removeAttribute('aria-disabled');
    if (!kayitOldu) return hata(c.ok || c.error === 'limit' ? 'kayit' : c.error);
    kutu.value = '';
    sonuc(c.error === 'limit');
  }
  const yapistir = async () => {
    try {
      const metin = await panoOku();
      if (!metin) throw new Error('bos');
      kutu.value = metin;
      temiz();
      bagla.focus();
    } catch {
      kutu.focus();
      alt.replaceChildren(h('span', { class: 'ikinci' }, m('a_elle')));
    }
  };
  kutu.addEventListener('input', temiz);

  return h(
    'form',
    { class: 'kutu', novalidate: true, onsubmit: dene },
    h('label', { for: id }, m('a_etiket', { servis: ad })),
    h('div', { class: 'kutu-sira' }, kutu, dugme(m('a_yapistir'), { tur: 'ikincil', boy: 'kucuk', 'data-odak': 'yapistir-' + servis, onclick: yapistir })),
    h('div', { class: 'gider' }, h('b', null, m('v_neGider')), h('p', null, m('v_gider_' + servis)), h('p', null, m('v_gider_ortak'))),
    izinAdresi(servis) && !izinli && h('p', { class: 'izin' }, m('a_izinSatiri', { adres: izinAdresi(servis) })),
    h('div', { class: 'kutu-sira' }, bagla, vazgec && dugme(m('vazgec'), { boy: 'kucuk', 'data-odak': 'vazgec', onclick: vazgec })),
    alt,
  );
}
