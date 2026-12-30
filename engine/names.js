// İngilizce ad ve kısaltmaların Türkçe okunuşu. Ölçüm: Türkçe kliplerin %15'inde çeviride olduğu gibi
// kalan İngilizce ad/terim var (NASA, Arsenal, Manchester City, Jeremy, iPhone, BMW, mph); ses modeli bunları Türkçe
// harf kurallarıyla okuyordu ("Manchester" → "man-cı-hes-ter"). Profesyonel yol: okunuş sözlüğü + sözlükte olmayana kural.
//  - Yalnızca İngilizce kaynakta da aynen geçen ve büyük harfle başlayan (ad) ya da tamamı büyük harf (kısaltma)
//    kelimeler değişir; "video", "normal" gibi küçük harfli ortak kelimeler Türkçe okunur.
//  - Sözlük: CMU Pronouncing Dictionary → Türkçe harfler (models/lexicon/en-tr-okunus.json).
//  - Kısaltma: okunabiliyorsa kelime gibi (NASA → nasa), değilse İngilizce harf adlarıyla (BMW → bi em dabılyu).
//  - Yalnızca seslendirilen metin değişir; altyazı ve kayıtlar yazılışı korur.
const LETTER = { a: 'ey', b: 'bi', c: 'si', d: 'di', e: 'i', f: 'ef', g: 'ci', h: 'eyç', i: 'ay', j: 'cey', k: 'key', l: 'el', m: 'em', n: 'en', o: 'o', p: 'pi', q: 'kyu', r: 'ar', s: 'es', t: 'ti', u: 'yu', v: 'vi', w: 'dabılyu', x: 'eks', y: 'vay', z: 'zi' };
const UNIT = { mph: 'mil', mah: 'miliamper saat', kwh: 'kilovat saat', gb: 'gigabayt', mb: 'megabayt', tb: 'terabayt', ghz: 'gigahertz', mhz: 'megahertz', fps: 'kare' };

// Sözlükte olmayan İngilizce kelime için kaba kural (yazılıştan)
export function ruleSpell(w) {
  return w
    .toLowerCase()
    .replace(/ph/g, 'f')
    .replace(/sh/g, 'ş')
    .replace(/ch/g, 'ç')
    .replace(/th/g, 't')
    .replace(/ck/g, 'k')
    .replace(/ee|ea/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/j/g, 'c')
    .replace(/wh|w/g, 'v')
    .replace(/x/g, 'ks')
    .replace(/q/g, 'k')
    .replace(/y$/g, 'i')
    .replace(/([bcdfgklmnprstvz])\1/g, '$1');
}

function acronym(w, lex) {
  const l = w.toLowerCase();
  if (UNIT[l]) return UNIT[l];
  if (lex?.[l] && /^(nasa|fifa|nato|oppo|unesco|unicef|opec|asean)$/.test(l)) return lex[l];
  // okunabilir: en az 4 harf, ünlü var, üç ünsüz yan yana değil, iki ünsüzle başlamıyor
  if (l.length >= 4 && /[aeiou]/.test(l) && !/[^aeiou]{3}/.test(l) && !/^[^aeiou]{2}/.test(l)) return l;
  return [...l].map((c) => LETTER[c] || c).join(' ');
}

export function speakForeign(tr, en, lex) {
  if (!tr || !en) return tr;
  const enToks = new Set((en.match(/[A-Za-z][A-Za-z'\-]*/g) || []).map((t) => t.replace(/'s$/, '')));
  return tr.replace(/[A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü\-]*(?='|’|\b)/g, (tok) => {
    if (/[çğıöşüÇĞİÖŞÜ]/.test(tok) || !enToks.has(tok)) return tok;
    const isAcr = tok.length >= 2 && tok === tok.toUpperCase() && /[A-Z]/.test(tok);
    if (isAcr) return acronym(tok, lex);
    if (UNIT[tok.toLowerCase()]) return UNIT[tok.toLowerCase()];
    if (!/^[A-Z]/.test(tok) && !/^i[A-Z]/.test(tok)) return tok; // küçük harfli ortak kelime: Türkçe okunur
    const l = tok.toLowerCase();
    return (lex && lex[l]) || ruleSpell(tok);
  });
}

// Sözlük oturumlar arasında bir kez yüklenir (2,6 MB JSON)
let lexP = null;
export function loadLexicon(url = '/models/lexicon/en-tr-okunus.json') {
  if (!lexP) lexP = fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return lexP;
}
