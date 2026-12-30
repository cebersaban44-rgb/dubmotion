// Süreye göre kısaltma: Türkçe cümle ayrılan süreye en yüksek hızda bile sığmıyorsa, anlamı koruyan
// giderek daha kısa adaylar üretilir ve sığan ilk aday seçilir. Aday sırası (en sadıktan en kısaya):
//   1) asıl çeviri  2) Türkçede söylem sözcüklerini atma  3) İngilizcede dolgu atıp yeniden çevirme
//   4) + Türkçe atma  5) İngilizcede kaçamak/pekiştirme atıp yeniden çevirme  6) + Türkçe atma
// Süre, seslendirmeden önce hece sayısından tahmin edilir (Türkçede hece = ünlü sayısı); yalnızca seçilen
// aday seslendirilir.

// Sayılar yazıyla okunur ("2024" → "iki bin yirmi dört"): hece tahmini rakamları da saymalı (eskiden 0 sayılıyordu,
// rakamlı cümlelerde süre ~%15 eksik tahmin ediliyordu).
import { isEn, vowels } from './src-lang.js';
const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
function trNum(n) {
  if (n === 0) return 'sıfır';
  const out = [];
  for (const [g, name] of [[1e12, 'trilyon'], [1e9, 'milyar'], [1e6, 'milyon'], [1e3, 'bin']]) {
    const q = Math.floor(n / g);
    if (q) out.push(q === 1 && g === 1e3 ? 'bin' : trNum(q) + ' ' + name);
    n %= g;
  }
  const h = Math.floor(n / 100);
  if (h) out.push((h > 1 ? ONES[h] : '') + 'yüz');
  n %= 100;
  out.push(TENS[Math.floor(n / 10)] + ONES[n % 10]);
  return out.join(' ');
}
const spellNumbers = (t) =>
  t.replace(/%\s*(?=\d)/g, 'yüzde ').replace(/\d+/g, (d) => (d.length > 15 ? d.replace(/\d/g, (x) => trNum(+x) + ' ') : trNum(+d)) + ' ');
export const syllables = (t) => (spellNumbers(t).toLowerCase().match(/[aeıioöuüâîû]/g) || []).length;

// (Kelime sınırı sonda da gerekli: eskiden "just" "justify"ın başını, "um" "umbrella"nın başını siliyordu:
// "They will justify it" → "They will ify it" → çeviri "Eğer bunu yapacaklar".)
// "you know" / "i mean" yalnız virgülle ya da cümle ucuyla ayrıldığında dolgudur; "as you know" bütün olarak atılır (canlı haber:
// "As you know, we meet…" → "As we meet…" → "gibi, çok önemli bir zamanda buluşuruz"). "Do you know him", "what I mean" anlamlıdır.
// "kind of" / "sort of" yalnız pekiştirme olarak ("it's kind of hard"); "what kind of car", "a sort of map" kalır.
const PHRASE = /(^|[,.;:!?…–—-]\s*)(?:and |but |so )?(?:as )?(?:you know|i mean)\s*(?:,\s*|(?=[.;:!?…–—]|$))/gi;
const KINDOF = /(?<!\b(?:a|an|the|what|which|this|that|these|those|some|any|every|each|same|other|another|one|two|all|many|different|new|only|right|of|no|his|her|my|your|our|their|its|certain|special|similar)\s)\b(?:kind|sort) of\b\s*/gi;
const FILLERS = /\b(?:um+|uh+|erm|basically|actually|literally|really|just)\b\s*|\b(?:like|so|well|okay|ok),\s*|\bright\?\s*/gi;
export const srcSyllables = (t) => (isEn() ? syllables(t) : Math.max(1, vowels(t) + (t.match(/\d/g) || []).length * 2));
const cleanOther = (t) => t.replace(/\[[^\]]*\]/g, ' ').replace(/[♪♫]+/g, ' ').replace(/\s+/g, ' ').trim(); // İngilizce dışı: yalnız etiketler
export function stripFillers(t) {
  if (!isEn()) return t;
  return (
    tidyEn(
      t
        .replace(/,\s*(like|you know|i mean|so|well|okay|ok|right),\s*/gi, ' ')
        .replace(PHRASE, '$1')
        .replace(KINDOF, '')
        .replace(FILLERS, '')
        .replace(/\b(\w+)(?:[,-]?\s+\1\b)+/gi, '$1'), // Whisper'ın yazdığı tekrarlar: "the the", "I, I"
    ) || t
  );
}

// ---------------------------------------------------------------- konuşma olmayan bilgi
// Altyazılardaki ses etiketleri seslendirilmez (işitme engelliler için altyazı kuralları: Netflix, DCMP; TED yuvarlak
// parantez kullanır; YouTube otomatik altyazısı [Music], [Applause]). Genel kurallar:
//  - köşeli parantez içi her zaman etikettir (ses ya da ekrandaki yazı); ♪ arası şarkı sözüdür; *...* etikettir;
//  - yuvarlak parantez içi, tamamı büyük harfse ("(LAUGHS)") ya da en çok 4 kelime olup özne/yüklem içermiyorsa
//    ("(Laughter)", "(audience laughing)", "(in Spanish)") etikettir; "(and I mean this)" gibi konuşma kalır;
//  - satır başındaki konuşmacı adı ("JOHN:", ">> NARRATOR:") atılır.
// (Altyazı ayrıştırmasındaki eşi: extension/yt-bridge.js; içerik betiği bu modülü içe aktaramıyor.)
const TAG_FUNC = /\b(i|you|we|he|she|they|it|it's|that's|there's|what's|i'm|you're|we're|they're|is|are|was|were|am|be|do|does|did|don't|didn't|can't|have|has|had|will|would|can|could|should|not|my|your|our|their|this|that)\b/i;
function tagParen(inner) {
  const t = inner.trim();
  if (!t) return true;
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 2 && letters === letters.toUpperCase()) return true;
  return t.split(/\s+/).length <= 4 && !TAG_FUNC.test(t) && !/\d/.test(t);
}
export function stripTagsEn(s) {
  return s
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[♪♫][^♪♫]*(?:[♪♫]|$)/g, ' ')
    .replace(/\*[^*]{1,60}\*/g, ' ')
    .replace(/\(([^)]{0,60})\)/g, (m, inner) => (tagParen(inner) ? ' ' : m))
    .replace(/(^|>>)\s*[A-Z][A-Z.'\-]+(?:\s[A-Z][A-Z.'\-]+){0,2}:\s+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
// Çeviriden sonra ikinci süzgeç: çevirmenin koruduğu etiketler ("(Gülüşmeler)", "[Müzik]").
export function stripTagsTr(s) {
  const out = s
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[♪♫]/g, ' ')
    .replace(/\*[^*]{1,60}\*/g, ' ')
    .replace(/\(([^)]{0,60})\)/g, (m, inner) => (inner.trim().split(/\s+/).length <= 3 ? ' ' : m))
    .replace(/\s+([,.?!])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out || s;
}
// Yalnızca dolgu ya da onay sözünden oluşan birim seslendirilmez; orijinal ses kısılmadan duyulur (Netflix Türkçe
// rehberi: herkesin anladığı tek başına ünlemler çevrilmez). "Yes", "No", "Thank you" gibi anlamlı tek sözler kalır.
// Tek başına "you": Whisper'ın sessizlikte uydurduğu bilinen çıktı.
// Tek başına gelen "Yeah/Okay/Right/Alright/Oh/Wow" konuşmada çoğu kez
// cevaptır ("Kostüm aynı mı?" – "Yeah." = "Evet."); atlanınca dinleyene cümle kaçmış gibi geliyordu (son testlerde
// yalnız "Yeah." 81 kez atlanmıştı). Artık yalnızca duraklama sesleri ve tek başına anlamsız söylem sözcükleri atlanır.
const FILLER_ONLY = /^(?:(?:uh+|um+|uhm|erm?|ah+|hmm+|mm+|mhm|mm-hmm|uh-huh|huh|like|so|well|you know|i mean)[\s,.!?…-]*)+$/i;
export function isNonContent(t) {
  if (!isEn()) return !/[\p{L}\p{N}]/u.test(cleanOther(t || ''));
  const s = stripTagsEn(t || '').replace(/[^\p{L}\p{N}' -]/gu, ' ').replace(/\s+/g, ' ').trim();
  return !s || FILLER_ONLY.test(s) || /^you$/i.test(s);
}

// Her cümleye uygulanan hafif temizlik (çeviriden önce): sesli duraklamalar, konuşma dili kısaltmaları ve
// çevirmenin yanlış anladığı birkaç kalıp. Anlam taşıyan sözcüklere dokunmaz.
const SPOKEN = [
  [/\b(um+|uh+|erm+|mm-?hmm|uh-?huh|hmm+)\b[,.]?\s*/gi, ''],
  [/^(you know|i mean),\s*/i, ''],
  [/,\s*(you know|i mean),\s*/gi, ', '],
  [/,\s*like,\s*/gi, ' '],
  [/\bgonna\b/gi, 'going to'],
  [/\bwanna\b/gi, 'want to'],
  [/\bgotta\b/gi, 'have to'],
  [/\bkinda\b/gi, 'kind of'],
  [/\bsorta\b/gi, 'sort of'],
  [/\by'all\b/gi, 'you all'],
  [/(^|\s)'cause\b/gi, '$1because'],
  [/\bdisinfo\b/gi, 'disinformation'],
  [/\bwalk (me|us|you) through\b/gi, 'explain to $1'],
  [/^sure([.!,])/i, 'Of course$1'],
  [/^yeah([.!,])/i, 'Yes$1'],
  [/^nope([.!,])/i, 'No$1'],
];
// Tanıyıcı her ses parçasının ilk kelimesini büyük harfle yazıyor; parça cümle ortasında başlayınca cümle içinde
// "you probably Have in your" gibi büyük harfler kalıyor (çevirmen bunu yeni cümle sanıyor). Cümle sonu olmayan bir
// kelimeden sonra gelen yaygın kelimeler küçük harfe çevrilir (özel adlar bu listede olmadığı için dokunulmaz).
const COMMON = new Set('a an the and but or so because if when while then than that this these those it its it\'s is are was were be been being have has had do does did done go goes going went get got make made take took see saw know knew think thought say said want wanted need like just really very also only even still now here there what which who where why how all some any no not more most other one two first new good great right well yes yeah okay ok so we you they he she my your our their his her me us them to of in on at for with from by about as into up out over after before again never always every each many much can could will would should may might must let lets let\'s look come came give gave put use used work feel find found tell told call try keep start show turn back down off way thing things time people'.split(' '));
function fixMidCaps(s) {
  const w = s.split(' ');
  for (let i = 1; i < w.length; i++) {
    if (/[.?!:]["')\]]*$/.test(w[i - 1])) continue;
    const bare = w[i].replace(/[^A-Za-z']/g, '');
    if (bare.length > 1 && bare[0] === bare[0].toUpperCase() && bare.slice(1) === bare.slice(1).toLowerCase() && COMMON.has(bare.toLowerCase())) w[i] = w[i].replace(bare, bare.toLowerCase());
  }
  return w.join(' ');
}

export function normalizeEn(t) {
  if (!isEn()) return cleanOther(t);
  let s = fixMidCaps(stripTagsEn(t));
  for (const [re, to] of SPOKEN) s = s.replace(re, to);
  return tidyEn(s) || (isNonContent(t) ? '' : t);
}

// Daha ileri: kaçamak ve pekiştirme sözleri, ara sözler, baştaki bağlaç benzeri sözcükler.
// ("I think so", "I guess not" gibi kısa cevaplarda kalıp anlamın kendisidir; silinmez: eskiden "So." kalıyordu.)
const HEDGES = /\b(i think|i guess|i believe|i'd say|you see|of course|in fact|as you can see|as you know|in other words|at the end of the day|to be honest|if you will|so to speak|pretty much|more or less|a little bit|a bit|very|quite|pretty|totally|absolutely|definitely|certainly|obviously|simply|essentially|currently|actually)\b(?![\s,]+(?:so|not)\b)( that\b)?,?\s*/gi;
export function condenseEn(t) {
  if (!isEn()) return t;
  let s = stripFillers(t)
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/,\s*which [^,.;]{3,80},/gi, '') // ara açıklama: ", which was built in 1990,"
    .replace(/\s+--\s+[^-]{1,60}?\s+--\s+/g, ' ')
    .replace(HEDGES, '')
    .replace(/^(and|so|well|now|okay|alright|then|also)\b,?\s*/i, '')
    .replace(/\b(think|say|said|know|knew|believe|mean|realize|realized|see|saw|hope|feel|felt) that\b/gi, '$1')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\b(is|are|am)\s+going\s+to\b/gi, 'will')
    .replace(/\b(that|which) (is|are) (\w+ing)\b/gi, '$3');
  return tidyEn(s) || t;
}

function tidyEn(s) {
  s = s
    .replace(/\s+([,.?!])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*([.?!])/g, '$1') // silinen sözden kalan ",?" → "?"
    .replace(/(^|\s)-\s*[.?!]+/g, '') // içi boşalan konuşma satırı: "-Obviously." → "-."
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,.;:!?\s]+/, '') // baştan silinen sözden kalan nokta: "Okay. Oh" → ". Oh"
    .replace(/,\s*$/, '.')
    .trim();
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

// Türkçe: anlam taşımayan söylem sözcükleri ve uzun kalıplar. Sözcük sınırı Türkçe harflerle çalışsın diye
// \b yerine boşluk/başlangıç kullanılır.
const TR_LEAD = /^(ve|yani|peki|şimdi|aslında|işte|tamam|evet)[,]?\s+/iu;
const TR_DROP = /(^|\s)(gerçekten|aslında|tabii ki|elbette|açıkçası|temelde|kesinlikle|aslen|esasen|oldukça)(?=[\s,.!?]|$)/giu;
const VOICELESS = /[çfhkpsşt]$/u;
function adverb(word) {
  // "hızlı bir şekilde" → "hızlıca" (ünlü uyumu: kalın → ca, ince → ce; sert ünsüzden sonra ça/çe)
  const v = (word.match(/[aeıioöuü](?=[^aeıioöuü]*$)/u) || [''])[0];
  const front = 'eiöü'.includes(v);
  const c = VOICELESS.test(word) ? 'ç' : 'c';
  return word + c + (front ? 'e' : 'a');
}
// "-mektedir/-maktadır/-mekte" → "-iyor": incelemektedir → inceliyor, kullanılmaktadır → kullanılıyor.
const HARM = { a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü' };
function iyor(stem) {
  if (stem === 'et' || stem.endsWith(' et')) stem = stem.slice(0, -1) + 'd'; // ediyor
  if (stem === 'git') stem = 'gid';
  let dropped = '';
  if (/[aeıioöuü]$/u.test(stem)) {
    dropped = stem.slice(-1);
    stem = stem.slice(0, -1);
  }
  const v = (stem.match(/[aeıioöuü](?=[^aeıioöuü]*$)/u) || [dropped || 'e'])[0];
  return stem + HARM[v] + 'yor';
}
export function compressTr(t) {
  let s = t
    .replace(TR_LEAD, '')
    // cümle başındaki kişi zamiri (fiil kişiyi zaten taşıyor): "Biz bunu yaptık." → "Bunu yaptık."
    .replace(/^(ben|biz|sen|siz)\s+(?=\S+\s+\S)/iu, '')
    .replace(/(\p{L}+)(mekte|makta)(d[ıi]r)?(?=[\s,.!?]|$)/gu, (m, stem) => iyor(stem))
    .replace(/(^|\s)her şeyden önce,?(?=\s)/giu, '$1önce')
    .replace(/(^|\s)(\p{L}+) bir şekilde(?=[\s,.!?]|$)/gu, (m, p, w) => p + adverb(w))
    .replace(TR_DROP, '$1')
    .replace(/\s+([,.?!])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,\s]+/, '')
    .trim();
  // Cümle neredeyse boşaldıysa ("Kesinlikle." → ".") kısaltma yok: tek sözcüklük yanıt da anlam taşır.
  if (!/\p{L}/u.test(s) || syllables(s) < Math.max(2, 0.35 * syllables(t))) return t;
  return s[0].toLocaleUpperCase('tr') + s.slice(1);
}

// Adaylar (tekrarlar ayıklanır). translate: İngilizce → Türkçe.
export async function candidates(en, tr0, translate, need) {
  const out = [{ tr: tr0, how: 'asıl' }];
  // Çok kısalan aday anlam kaybetmiş olabilir: aslının üçte birinden az heceli adaylar alınmaz.
  const add = (tr, how) => tr && /\p{L}/u.test(tr) && syllables(tr) >= 0.35 * syllables(tr0) && !out.some((c) => c.tr === tr) && out.push({ tr, how });
  add(compressTr(tr0), 'tr-kısa');
  if (need(out)) return out;
  const e1 = stripFillers(en);
  if (e1 !== en) {
    const t1 = await translate(e1);
    add(t1, 'en-dolgu');
    add(compressTr(t1), 'en-dolgu+tr-kısa');
    if (need(out)) return out;
  }
  const e2 = condenseEn(en);
  if (e2 !== en && e2 !== e1) {
    const t2 = await translate(e2);
    add(t2, 'en-yoğun');
    add(compressTr(t2), 'en-yoğun+tr-kısa');
  }
  return out;
}
