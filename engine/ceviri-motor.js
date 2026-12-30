// İngilizce → Türkçe çeviri motoru (QuickMT en→tr, 195 milyon ağırlık, 8 bit), tek işlemci iş parçacığında. Model dosyaları: tools/make-translation-model.py.
// Mimari: 8 katmanlı kodlayıcı, 2 katmanlı çözücü, 1024 boyut, 8 baş, ReLU, önden normalleştirme, sinüs konum tablosu. Hesap: ceviri-cekirdek.js.
// Hesap ve arama kuralları CTranslate2'ninkilerle aynıdır (her satır kendi ölçeğiyle 8 bite yuvarlanır; ışın araması, puan/uzunluk).
import { cekirdekKur } from './ceviri-cekirdek.js';
import { spmKur } from './spm.js';

const SON = 3, BAS = 2; // </s>, <s> (kimlik = SentencePiece numarası + 1; 0 bilinmeyen)
const KAYNAK_EN = 128; // bir seferde en çok kaynak parçası (~90 kelime); uzunu cümle/virgül/boşluk yerinden bölünür
const HEDEF_EN = 224;
const ISIN_EN = 5;
const SURE = 12000; // ms; bir istek en çok bu kadar + bir bölüm sürer (offscreen 20 sn'de çalışanı kapatıyor)

/** oku(ad) → Response. Dönüş: { cevir(metin, {isin}), bellek, ... } */
export async function motorKur(oku) {
  const al = async (ad) => {
    const r = await oku(ad);
    if (!r.ok) throw new Error(`çeviri modeli dosyası yok: ${ad} (HTTP ${r.status})`);
    return r;
  };
  const model = await (await al('model.json')).json();
  const { boyut: D, bas: H, kodlayici: KK, cozucu: CK, sozluk: Z, konum: KONUM } = model.yapi;
  if (KONUM < Math.max(KAYNAK_EN + 1, HEDEF_EN)) throw new Error('konum tablosu kısa');
  const [kaynak, hedef] = [spmKur(await (await al('src.spm.model')).arrayBuffer()), spmKur(await (await al('tgt.spm.model')).arrayBuffer())];

  // Bellek bir kez ayrılır, büyümez: önce ağırlıklar (dosyadaki dizilişiyle), sonra çalışma alanları.
  const TABAN = 1024;
  let uc = TABAN + model.dosya['agirlik.bin'].bayt;
  const ayir = (bayt) => { const a = (uc = Math.ceil(uc / 64) * 64); uc += bayt; return a; };
  const S1 = KAYNAK_EN + 1, HB = D / H; // baş başına boyut
  const X = ayir(S1 * D * 4), N = ayir(S1 * D * 4), Q = ayir(S1 * 4 * D * 2), Y = ayir(S1 * 4 * D * 4), ATT = ayir(S1 * D * 4), OLC = ayir(S1 * 4), SKOR = ayir((HEDEF_EN + 4) * 4);
  const CKV = Array.from({ length: CK }, () => ayir(S1 * 2 * D * 4)); // çapraz dikkat anahtar+değerleri: cümle başına bir kez
  const OKV = Array.from({ length: CK }, () => ayir(HEDEF_EN * ISIN_EN * 2 * D * 4)); // çözücünün kendi geçmişi: [adım][ışın][K|V]
  const LOG = ayir(ISIN_EN * Z * 4);
  const bellek = new WebAssembly.Memory({ initial: Math.ceil(uc / 65536) });
  const B8 = new Int8Array(bellek.buffer), F = new Float32Array(bellek.buffer);
  const k = await cekirdekKur(bellek);

  // Ağırlıklar indirme/önbellek akışından doğrudan yerine yazılır; ayrı bir kopya oluşmaz.
  {
    const U = new Uint8Array(bellek.buffer), n = model.dosya['agirlik.bin'].bayt, r = (await al('agirlik.bin')).body.getReader();
    let o = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      if (o + value.length > n) throw new Error('çeviri modeli dosyası beklenenden büyük');
      U.set(value, TABAN + o);
      o += value.length;
    }
    if (o !== n) throw new Error(`çeviri modeli dosyası eksik (${o}/${n} bayt)`);
  }
  const A = Object.fromEntries(Object.entries(model.harita).map(([ad, o]) => [ad, TABAN + o]));

  // ---- yapı taşları
  const nicele = (kaynakAdr, n, adet) => { for (let i = 0; i < adet; i++) F[OLC / 4 + i] = 1 / k.nicele(kaynakAdr + i * n * 4, n, Q + i * n * 2); };
  const dogrusal = (ad, cikis, satir, giris, adet) => k.carp(A[ad], A[ad + '.o'], Q, OLC, cikis, satir, giris, adet);
  const normla = (ad, girdi, cikti, adet) => { for (let i = 0; i < adet; i++) k.norm(girdi + i * D * 4, cikti + i * D * 4, A[ad + '.g'], A[ad + '.b'], D); };
  const ekle = (girdi, adet) => k.topla(X, girdi, adet * D);
  function gomme(ad, no, konum, cikti) {
    const w = A[ad] + no * D, c = F[A[ad + '.o'] / 4 + no] * Math.sqrt(D), p = A.konum / 4 + konum * D, y = cikti / 4;
    for (let i = 0; i < D; i++) F[y + i] = B8[w + i] * c + F[p + i];
  }
  // SKOR'daki n puanı olasılığa çevirir (dörde tamamlayan boşluklar sıfır olasılık alır).
  const olasilik = (n) => { let m = n; while (m & 3) F[SKOR / 4 + m++] = -1e9; k.yumusak(SKOR, m); };
  const KOK = 1 / Math.sqrt(HB);
  function ileri(on, adet) {
    normla(on + '.norm', X, N, adet);
    nicele(N, D, adet);
    dogrusal(on + '.0', Y, 4 * D, D, adet);
    k.relu(Y, adet * 4 * D);
    nicele(Y, 4 * D, adet);
    dogrusal(on + '.1', N, D, 4 * D, adet);
    ekle(N, adet);
  }
  const cikisEkle = (ad, adet) => { nicele(ATT, D, adet); dogrusal(ad, N, D, D, adet); ekle(N, adet); };

  function kodla(nolar) {
    const S = nolar.length;
    nolar.forEach((no, i) => gomme('e.gomme', no, i, X + i * D * 4));
    for (let l = 0; l < KK; l++) {
      const on = `e${l}.oz`;
      normla(on + '.norm', X, N, S);
      nicele(N, D, S);
      dogrusal(on + '.0', Y, 3 * D, D, S);
      F.fill(0, ATT / 4, ATT / 4 + S * D);
      const adim = 3 * D * 4;
      for (let h = 0; h < H; h++) {
        const b = h * HB * 4;
        for (let i = 0; i < S; i++) {
          k.puan(Y + i * adim + b, Y + D * 4 + b, adim, S, HB, SKOR, KOK);
          olasilik(S);
          k.karis(SKOR, Y + 2 * D * 4 + b, adim, S, HB, ATT + i * D * 4 + b);
        }
      }
      cikisEkle(on + '.1', S);
      ileri(`e${l}.ileri`, S);
    }
    normla('e.norm', X, N, S);
    nicele(N, D, S);
    for (let l = 0; l < CK; l++) dogrusal(`d${l}.capraz.1`, CKV[l], 2 * D, D, S);
  }

  // Bir adım: her ışının son parçası → sonraki parçanın puanları (LOG). soy[b][t]: b ışınının t adımındaki geçmişi hangi sırada duruyor.
  const SATIR = 2 * D * 4;
  function adim(t, son, soy, S) {
    const B = son.length;
    son.forEach((no, b) => gomme('d.gomme', no, t, X + b * D * 4));
    for (let l = 0; l < CK; l++) {
      let on = `d${l}.oz`;
      normla(on + '.norm', X, N, B);
      nicele(N, D, B);
      dogrusal(on + '.0', Y, 3 * D, D, B);
      F.fill(0, ATT / 4, ATT / 4 + B * D);
      const yer = (b, u) => OKV[l] + (u * ISIN_EN + b) * SATIR;
      for (let b = 0; b < B; b++) F.copyWithin(yer(b, t) / 4, Y / 4 + b * 3 * D + D, Y / 4 + (b + 1) * 3 * D);
      for (let b = 0; b < B; b++) {
        for (let h = 0; h < H; h++) {
          const o = h * HB * 4, q = Y + b * 3 * D * 4 + o, y = ATT + b * D * 4 + o;
          for (let u = 0; u <= t; u++) k.puan(q, yer(soy[b][u], u) + o, 0, 1, HB, SKOR + u * 4, KOK);
          olasilik(t + 1);
          for (let u = 0; u <= t; u++) k.karis(SKOR + u * 4, yer(soy[b][u], u) + D * 4 + o, 0, 1, HB, y);
        }
      }
      cikisEkle(on + '.1', B);
      on = `d${l}.capraz`;
      normla(on + '.norm', X, N, B);
      nicele(N, D, B);
      dogrusal(on + '.0', Y, D, D, B);
      F.fill(0, ATT / 4, ATT / 4 + B * D);
      for (let b = 0; b < B; b++) {
        for (let h = 0; h < H; h++) {
          const o = h * HB * 4;
          k.puan(Y + b * D * 4 + o, CKV[l] + o, SATIR, S, HB, SKOR, KOK);
          olasilik(S);
          k.karis(SKOR, CKV[l] + D * 4 + o, SATIR, S, HB, ATT + b * D * 4 + o);
        }
      }
      cikisEkle(on + '.2', B);
      ileri(`d${l}.ileri`, B);
    }
    normla('d.norm', X, N, B);
    nicele(N, D, B);
    dogrusal('d.cikis', LOG, Z, D, B);
    for (let b = 0; b < B; b++) k.topla(LOG + b * Z * 4, A['d.cikis.sapma'], Z);
  }

  // En iyi n aday: [{p, b, no}], puana göre azalan.
  function adaylar(puanlar, n) {
    const y = [];
    let esik = -Infinity;
    for (let b = 0; b < puanlar.length; b++) {
      const a = LOG + b * Z * 4, m = k.enbuyuk(a, Z), c = puanlar[b] - m - Math.log(k.ustopla(a, Z, m)), o = a / 4;
      for (let i = 0; i < Z; i++) {
        const p = F[o + i] + c;
        if (!(p > esik)) continue;
        let j = y.length < n ? y.push(null) - 1 : n - 1;
        while (j > 0 && y[j - 1].p < p) { y[j] = y[j - 1]; j--; }
        y[j] = { p, b, no: i };
        if (y.length === n) esik = y[n - 1].p;
      }
    }
    return y;
  }
  // Dizinin sonunda arka arkaya kaç kez aynı öbek (en çok 8 parça) var: [kez, öbek boyu]
  function tekrar(d, son = d.length) {
    let en = [1, 0];
    for (let p = 1; p <= 8 && p * 2 <= son; p++) {
      let n = p;
      while (n < son && d[son - 1 - n] === d[son - 1 - n + p]) n++;
      const kez = Math.floor(n / p);
      if (kez > en[0]) en = [kez, p];
    }
    return en;
  }

  function birCumle(nolar, B) {
    const kay = [...nolar, SON], S = kay.length;
    kodla(kay);
    let kaynakTekrar = 1;
    for (let i = 2; i <= nolar.length; i++) kaynakTekrar = Math.max(kaynakTekrar, tekrar(nolar, i)[0]);
    const enCok = Math.min(HEDEF_EN, 2 * S + 24); // takılırsa burada biter (240 cümlede en uzun çeviri kaynağın 1,7 katı)
    let canli = [{ d: [], p: 0, soy: [0] }];
    const biten = [];
    for (let t = 0; t < enCok; t++) {
      adim(t, canli.map((h) => (t ? h.d[t - 1] : BAS)), canli.map((h) => h.soy), S);
      const ad = adaylar(canli.map((h) => h.p), 2 * B);
      const yeni = [];
      let yedek = B;
      for (let i = 0; i < B; i++) {
        let a = ad[i];
        if (a.no === SON || t === enCok - 1) {
          biten.push({ d: a.no === SON ? canli[a.b].d : [...canli[a.b].d, a.no], p: a.p });
          while (yedek < 2 * B && ad[yedek].no === SON) yedek++;
          if (yedek < 2 * B) a = ad[yedek++];
        }
        yeni.push(a);
      }
      if (biten.length >= B) break;
      canli = yeni.map((a, i) => ({ d: [...canli[a.b].d, a.no], p: a.p, soy: [...canli[a.b].soy.slice(0, t), a.b, i] }));
      const [kez, boy] = tekrar(canli[0].d);
      if (kez >= 4 + kaynakTekrar) { // aynı öbeği yineleyip duruyor: bir kez bırak, bitir
        if (!biten.length) biten.push({ d: canli[0].d.slice(0, canli[0].d.length - (kez - 1) * boy), p: 0 });
        break;
      }
    }
    return biten.map((h) => ({ d: h.d, p: h.p / Math.max(1, h.d.length) })).reduce((a, b) => (b.p > a.p ? b : a));
  }

  // Sınırı aşan metni ortaya en yakın cümle sonundan, yoksa virgülden, yoksa boşluktan ikiye böler.
  function bolumle(metin) {
    const nolar = kaynak.bol(metin).map((x) => x + 1);
    if (nolar.length <= KAYNAK_EN) return nolar.length ? [nolar] : [];
    const orta = metin.length / 2;
    for (const re of [/[.!?…]["')\]]*\s+/g, /[,;:]\s+/g, /\s+/g]) {
      const y = [...metin.matchAll(re)].map((m) => m.index + m[0].length).filter((i) => i > metin.length * 0.1 && i < metin.length * 0.9);
      if (y.length) { const i = y.reduce((a, b) => (Math.abs(b - orta) < Math.abs(a - orta) ? b : a)); return [...bolumle(metin.slice(0, i)), ...bolumle(metin.slice(i))]; }
    }
    return Array.from({ length: Math.ceil(nolar.length / KAYNAK_EN) }, (_, i) => nolar.slice(i * KAYNAK_EN, (i + 1) * KAYNAK_EN));
  }
  function cevir(metin, { isin = ISIN_EN } = {}) {
    const B = Math.max(1, Math.min(ISIN_EN, isin | 0));
    // Çok uzun metinde sürenin yarısı dolunca kalan bölümler ışınsız (daha hızlı, biraz daha zayıf) çevrilir; süre dolarsa hata verilir.
    const t0 = performance.now();
    let hizli = false;
    const y = bolumle(metin).map((n) => {
      const gecen = performance.now() - t0;
      if (gecen > SURE) throw new Error(`metin çok uzun (${metin.length} harf), süre doldu`);
      if (B > 1 && gecen > SURE / 2) hizli = true;
      return birCumle(n, hizli ? 1 : B);
    });
    return { metin: y.map((h) => hedef.birlestir(h.d.map((x) => Math.max(0, x - 1))).trim()).filter(Boolean).join(' '), hizli, puan: y[0]?.p ?? 0, parca: y.reduce((s, h) => s + h.d.length, 0) };
  }
  return { cevir, kaynak, hedef, bellek: bellek.buffer.byteLength, kaynakBilgi: model.kaynak };
}
