// Oturumun kaynak dili. İngilizceye özel kurallar (dolgu sözcükleri, konuşma dili kısaltmaları, sahte büyük harf) yalnız
// İngilizcede çalışır: "um" İngilizcede dolgu, Portekizcede "bir" demektir. Aynı anda tek oturum olduğu için modül düzeyinde tutulur.
export const SRC = { lang: 'en' };
export const setSrc = (l) => (SRC.lang = l || 'en');
export const isEn = () => SRC.lang === 'en';
const EN_WORD = /[a-z0-9]/i;
const ANY_WORD = /[\p{L}\p{N}]/u;
export const hasWord = (w) => (isEn() ? EN_WORD : ANY_WORD).test(w);
// Kaynak metnin hece sayısı (≈ ünlü sayısı), Latin aksanlı ve Kiril ünlüler dahil
export const vowels = (t) => (t.toLowerCase().match(/[aeıioöuüâîûáàãåäéèêëęąíìïóòôõúùýœæøаеёиоуыэюяіїє]/g) || []).length;
