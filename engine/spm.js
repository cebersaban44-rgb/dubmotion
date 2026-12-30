// Küçük SentencePiece okuyucusu (yalnız unigram türü, QuickMT'nin iki sözlüğü için): .model dosyasını (protobuf) okur; metni parçalara böler, parçaları metne çevirir.
// Kuralların kaynağı: google/sentencepiece (normalizer.cc, unigram_model.cc). Python kitaplığıyla birebir aynı sonuç beklenir.
const YAZ = new TextEncoder();
const OKU = new TextDecoder();
const TUR = { normal: 1, bilinmeyen: 2, denetim: 3, kullanici: 4, bayt: 6 };

function* alanlar(b, i, son) {
  const vi = () => { let r = 0, k = 1; for (;;) { const c = b[i++]; r += (c & 127) * k; if (c < 128) return r; k *= 128; } };
  while (i < son) {
    const t = vi(), tip = t & 7;
    if (tip === 0) yield [t >> 3, vi()];
    else if (tip === 5) { yield [t >> 3, i]; i += 4; }
    else if (tip === 1) i += 8;
    else if (tip === 2) { const n = vi(); yield [t >> 3, i, i + n]; i += n; }
    else throw new Error('SentencePiece dosyası okunamadı');
  }
}
const uzunluk = (c) => (c < 0x80 ? 1 : c < 0xe0 ? 2 : c < 0xf0 ? 3 : 4); // TextEncoder çıktısı hep geçerli UTF-8

export function spmKur(baytlar) {
  const b = new Uint8Array(baytlar);
  const g = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parca = [];
  let tablo = null, onBosluk = true, bosluklariAt = true, kacis = true, baytYedek = false;
  for (const [no, a, z] of alanlar(b, 0, b.length)) {
    if (no === 1) {
      const p = { ad: '', puan: 0, tur: 1 };
      for (const [n, x, y] of alanlar(b, a, z)) {
        if (n === 1) p.ad = OKU.decode(b.subarray(x, y));
        else if (n === 2) p.puan = g.getFloat32(x, true);
        else if (n === 3) p.tur = x;
      }
      parca.push(p);
    } else if (no === 2) {
      for (const [n, x] of alanlar(b, a, z)) {
        if (n === 3 && x !== 1) throw new Error('yalnız unigram SentencePiece destekleniyor');
        if (n === 24 && x) throw new Error('boşluğu sona koyan SentencePiece desteklenmiyor');
        if (n === 35) baytYedek = !!x;
      }
    } else if (no === 3) {
      for (const [n, x, y] of alanlar(b, a, z)) {
        if (n === 2) tablo = b.slice(x, y);
        else if (n === 3) onBosluk = !!x;
        else if (n === 4) bosluklariAt = !!x;
        else if (n === 5) kacis = !!x;
      }
    }
  }
  if (!bosluklariAt || !kacis || !onBosluk || !baytYedek) throw new Error('beklenmeyen SentencePiece ayarı');

  // Parça ağacı: düğüm*256+bayt → düğüm. Bilinmeyen ve denetim parçaları metinde aranmaz.
  const dal = new Map();
  const uc = [-1];
  const baytNo = new Int32Array(256);
  let enAz = Infinity, bilinmeyen = 0;
  parca.forEach((p, no) => {
    if (p.tur === TUR.bilinmeyen) bilinmeyen = no;
    if (p.tur === TUR.bayt) baytNo[parseInt(p.ad.slice(3, 5), 16)] = no;
    if (p.tur === TUR.kullanici) throw new Error('kullanıcı tanımlı parça desteklenmiyor');
    if (p.tur !== TUR.normal) return;
    enAz = Math.min(enAz, p.puan);
    let d = 0;
    for (const c of YAZ.encode(p.ad)) {
      const k = d * 256 + c;
      let s = dal.get(k);
      if (s === undefined) { s = uc.length; uc.push(-1); dal.set(k, s); }
      d = s;
    }
    uc[d] = no;
  });
  const bilinmeyenPuan = Math.fround(enAz - 10);

  // Normalleştirme tablosu: [ağacın bayt boyu][çift dizili ağaç (Darts)][sonu 0 olan karşılıklar]
  let agac = null, karsilik = null;
  if (tablo?.length) {
    const n = new DataView(tablo.buffer).getUint32(0, true);
    agac = new Uint32Array(tablo.slice(4, 4 + n).buffer);
    karsilik = tablo.subarray(4 + n);
  }
  const ofset = (u) => (u >>> 10) << ((u & 512) >>> 6);
  // i'deki en uzun kuralı uygular: [karşılığı (baytlar), tüketilen bayt]
  function birim(m, i) {
    if (agac) {
      let d = 0, boy = 0, deger = 0;
      d ^= ofset(agac[0]);
      for (let k = i; k < m.length; k++) {
        const c = m[k];
        d ^= c;
        const u = agac[d];
        if ((u & 0x800000ff) >>> 0 !== c) break;
        d ^= ofset(u);
        if ((u >>> 8) & 1) { boy = k - i + 1; deger = agac[d] & 0x7fffffff; }
      }
      if (boy) { let s = deger; while (karsilik[s]) s++; return [karsilik.subarray(deger, s), boy]; }
    }
    const n = uzunluk(m[i]);
    return [m.subarray(i, i + n), n];
  }
  function normal(metin) {
    const m = YAZ.encode(metin);
    const y = [];
    let i = 0;
    const bosluk = () => y.push(0xe2, 0x96, 0x81); // ▁
    while (i < m.length) { const [s, n] = birim(m, i); if (!(s.length === 1 && s[0] === 32)) break; i += n; }
    if (i >= m.length) return y;
    bosluk();
    let oncekiBosluk = true;
    while (i < m.length) {
      const [s, n] = birim(m, i);
      let k = 0;
      while (oncekiBosluk && s[k] === 32) k++;
      if (k < s.length) {
        for (; k < s.length; k++) s[k] === 32 ? bosluk() : y.push(s[k]);
        oncekiBosluk = s[s.length - 1] === 32;
      }
      i += n;
    }
    while (y.length >= 3 && y[y.length - 1] === 0x81 && y[y.length - 2] === 0x96 && y[y.length - 3] === 0xe2) y.length -= 3;
    return y;
  }
  /** Metin → parça numaraları (en olası bölünme; sözlükte olmayan karakter baytlarına ayrılır). */
  function bol(metin) {
    const m = normal(metin);
    const N = m.length;
    const puan = new Float32Array(N + 1), geri = new Int32Array(N + 1).fill(-1), no = new Int32Array(N + 1);
    for (let i = 0; i < N; ) {
      const n = uzunluk(m[i]), taban = puan[i];
      let tek = false;
      for (let d = 0, k = i; k < N; ) {
        d = dal.get(d * 256 + m[k++]);
        if (d === undefined) break;
        if (uc[d] < 0) continue;
        const p = Math.fround(parca[uc[d]].puan + taban);
        if (geri[k] < 0 || p > puan[k]) { puan[k] = p; geri[k] = i; no[k] = uc[d]; }
        if (k - i === n) tek = true;
      }
      if (!tek) {
        const k = i + n, p = Math.fround(bilinmeyenPuan + taban);
        if (geri[k] < 0 || p > puan[k]) { puan[k] = p; geri[k] = i; no[k] = bilinmeyen; }
      }
      i += n;
    }
    const y = [];
    for (let k = N; k > 0; k = geri[k]) {
      if (no[k] === bilinmeyen) for (let j = k - 1; j >= geri[k]; j--) y.push(baytNo[m[j]]);
      else y.push(no[k]);
    }
    return y.reverse();
  }
  /** Parça numaraları → metin. */
  function birlestir(nolar) {
    let y = '';
    let ham = [];
    const dok = () => {
      for (let i = 0; i < ham.length; ) { // geçersiz her bayt için bir U+FFFD
        const n = uzunluk(ham[i]);
        const s = ham[i] >= 0x80 && ham[i] < 0xc0 ? '\ufffd' : OKU.decode(Uint8Array.from(ham.slice(i, i + n)));
        if (s.includes('\ufffd')) { y += '\ufffd'; i++; } else { y += s; i += n; }
      }
      ham = [];
    };
    for (const k of nolar) {
      const p = parca[k];
      if (p.tur === TUR.bayt) { ham.push(parseInt(p.ad.slice(3, 5), 16)); continue; }
      dok();
      if (p.tur === TUR.denetim) continue;
      let s = k === bilinmeyen ? ' \u2047 ' : p.ad;
      if (!y && s[0] === '▁') s = s.slice(1);
      y += s.replaceAll('▁', ' ');
    }
    dok();
    return y;
  }
  return { bol, birlestir, normal: (t) => OKU.decode(Uint8Array.from(normal(t))), boy: parca.length, parca };
}
