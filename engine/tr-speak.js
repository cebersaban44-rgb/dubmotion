// Türkçe metni seslendirmeye hazırlama: sayı, yüzde, saat, ondalık, sıra sayısı, para ve ölçü
// birimi, sembol ve yaygın kısaltmalar okunduğu gibi yazıya çevrilir. Neden: Enpe bunu kendi içinde yapıyordu (normTr);
// Supertonic'e geçince metin ham gidiyordu ("%74'ü", "14:30", "vb."). Altyazı ve kayıtta yazılış korunur, yalnız ses
// motoruna giden metin değişir. Büyük/küçük harf ve harfler korunur (Supertonic tüm Unicode'u okur).
const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
function u1000(n) {
  const p = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h) p.push(h === 1 ? 'yüz' : ONES[h] + ' yüz');
  if (Math.floor(r / 10)) p.push(TENS[Math.floor(r / 10)]);
  if (r % 10) p.push(ONES[r % 10]);
  return p.join(' ');
}
export function n2w(n) {
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'sıfır';
  const neg = n < 0;
  let rem = Math.floor(Math.abs(n));
  const p = [];
  for (const [s, nm] of [[1e12, 'trilyon'], [1e9, 'milyar'], [1e6, 'milyon'], [1e3, 'bin'], [1, '']]) {
    const q = Math.floor(rem / s);
    rem -= q * s;
    if (!q) continue;
    if (s === 1e3 && q === 1) p.push('bin');
    else p.push((u1000(q) + ' ' + nm).trim());
  }
  return (neg ? 'eksi ' : '') + p.join(' ');
}
// ondalık kısım: baştaki sıfırlar tek tek ("0,05" → "sıfır virgül sıfır beş")
function frac(d) {
  const z = d.match(/^0*/)[0].length;
  return [...Array(z).fill('sıfır'), d.slice(z) ? n2w(+d.slice(z)) : ''].filter(Boolean).join(' ');
}
const lastVowel = (w) => (w.match(/[aeıioöuü](?=[^aeıioöuü]*$)/i) || ['e'])[0].toLowerCase();
// sıra sayısı: "birinci", "dördüncü", "altıncı", "yüzüncü"
export function ordinal(n) {
  let w = n2w(n);
  if (/dört$/.test(w)) w = w.replace(/dört$/, 'dörd');
  const v = lastVowel(w);
  const suf = { a: 'ıncı', ı: 'ıncı', e: 'inci', i: 'inci', o: 'uncu', u: 'uncu', ö: 'üncü', ü: 'üncü' }[v];
  return /[aeıioöuü]$/.test(w) ? w + suf.slice(1) : w + suf;
}
// sayının ardından kesme işaretiyle gelen ek: "74'ü" → "yetmiş dördü" (yalnız "dört" yumuşar: dördü, dörde)
function withSuffix(word, suf) {
  if (!suf) return word;
  if (/[aeıioöuü]/i.test(suf[0]) && /dört$/.test(word)) word = word.replace(/dört$/, 'dörd');
  return word + suf;
}
const UNITS = { km: 'kilometre', kg: 'kilogram', cm: 'santimetre', mm: 'milimetre', m: 'metre', g: 'gram', mg: 'miligram', ml: 'mililitre', l: 'litre', sn: 'saniye', dk: 'dakika', sa: 'saat', mph: 'mil', kmh: 'kilometre', gb: 'gigabayt', mb: 'megabayt', tb: 'terabayt', ghz: 'gigahertz', mhz: 'megahertz', kw: 'kilovat', mah: 'miliamper saat' };
const CUR = { $: 'dolar', '€': 'avro', '£': 'sterlin', '₺': 'lira', '¥': 'yen' };
const ABBR = [
  [/(?<![\p{L}])vb\./giu, 've benzeri'],
  [/(?<![\p{L}])vd\./giu, 've diğerleri'],
  [/(?<![\p{L}])örn\./giu, 'örneğin'],
  [/(?<![\p{L}])bkz\./giu, 'bakınız'],
  [/\bDr\./g, 'Doktor'],
  [/\bProf\./g, 'Profesör'],
  [/(?<![\p{L}])Doç\./gu, 'Doçent'],
  [/\bSn\./g, 'Sayın'],
  [/\bAv\./g, 'Avukat'],
  [/\byy\./g, 'yüzyıl'],
  [/\bM\.Ö\./g, 'milattan önce'],
  [/\bM\.S\./g, 'milattan sonra'],
  [/\bNo\.\s*(?=\d)/g, 'numara '],
  // "vs": büyük harfle başlayan ad öncesinde "karşı" (Fenerbahçe vs Galatasaray), yoksa "vesaire"
  [/\bvs\.?(?=\s+[A-ZÇĞİÖŞÜ])/g, 'karşı'],
  [/\bvs\./gi, 'vesaire'],
];
const SUF = "(?:['’]([a-zçğıöşüâîû]+))?";

export function speakableTr(text) {
  let s = String(text || '');
  for (const [re, w] of ABBR) s = s.replace(re, w);
  // binlik ayırıcı "1.299" / "1.000.000" (Türkçe yazımda nokta)
  s = s.replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (m) => m.replace(/\./g, ''));
  // boşlukla ayrılmış binlik: "300 000" (tek boşlukta yalnız "000" ya da en az iki grup; "3 300 kişi" gibi belirsizler kalır)
  s = s.replace(/\b\d{1,3}(?:[\u00a0\u202f]\d{3})+\b|\b\d{1,3}(?: \d{3}){2,}\b|\b\d{1,3} 000\b/g, (m) => m.replace(/\s/g, ''));
  // boyut: "28x28" → "28 çarpı 28"
  s = s.replace(/(\d)\s?[x×]\s?(?=\d)/gi, '$1 çarpı ');
  // para: "$5", "5$", "€20", "20 TL"
  s = s.replace(new RegExp(`([$€£₺¥])\\s?(\\d+(?:[.,]\\d+)?)${SUF}`, 'g'), (_, c, n, suf) => withSuffix(num(n) + ' ' + CUR[c], suf));
  s = s.replace(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s?([$€£₺¥])${SUF}`, 'g'), (_, n, c, suf) => withSuffix(num(n) + ' ' + CUR[c], suf));
  // yüzde: "%74'ü", "% 3,5"
  s = s.replace(new RegExp(`%\\s?(\\d+(?:,\\d+)?)${SUF}`, 'g'), (_, n, suf) => withSuffix('yüzde ' + num(n), suf));
  // saat: "14:30'da"
  s = s.replace(new RegExp(`\\b(\\d{1,2}):(\\d{2})${SUF}`, 'g'), (_, h, m, suf) => withSuffix(n2w(+h) + (m === '00' ? '' : ' ' + n2w(+m)), suf));
  // derece: "25°C", "25 °"
  s = s.replace(/(\d+(?:,\d+)?)\s?°\s?[CF]?/g, (_, n) => num(n) + ' derece');
  s = s.replace(/(\d+(?:,\d+)?)\s?km\/sa?\b/gi, (_, n) => num(n) + ' kilometre'); // km/s = kilometre/saat
  // ölçü birimi: "65 km'ye", "3 kg"
  s = s.replace(new RegExp(`\\b(\\d+(?:,\\d+)?)\\s?(${Object.keys(UNITS).join('|')})\\b${SUF}`, 'gi'), (_, n, u, suf) => withSuffix(num(n) + ' ' + UNITS[u.toLowerCase()], suf));
  // sıra sayısı: "3. sırada" (rakam + nokta + küçük harfle devam)
  s = s.replace(/\b(\d{1,4})\.(?=\s+[a-zçğıöşü])/g, (_, n) => ordinal(+n));
  // harfe bitişik sayı: "S26" → "S yirmi altı", "3D" → "üç D" (ek almış sayılar kesme işaretiyle ayrılır, etkilenmez)
  s = s.replace(/(?<=\p{L})(\d+)/gu, ' $1').replace(/(\d+)(?=\p{L})/gu, '$1 ');
  // ondalık ve düz sayı (ekiyle)
  s = s.replace(new RegExp(`\\b(\\d+(?:,\\d+)?)${SUF}`, 'g'), (_, n, suf) => withSuffix(num(n), suf));
  s = s.replace(/\s&\s/g, ' ve ').replace(/(\S)\s?\+\s?(\S)/g, '$1 artı $2').replace(/\s=\s/g, ' eşittir ');
  return s.replace(/\s+/g, ' ').trim();
}
function num(n) {
  const [a, b] = String(n).split(',');
  if (a.length > 12) return [...a].map((d) => n2w(+d)).join(' ');
  return n2w(+a) + (b !== undefined ? ' virgül ' + frac(b) : '');
}
