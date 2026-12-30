// 16 bitlik ses ağırlıklarını 32 bite açar: "shader-f16" bilmeyen ekran kartları (GTX 900/1000…) için ikinci bir 401 MB'lık dosya gerekmez.
// Harita ve ona uyan 32 bitlik graf tools/make-voice-maps.py ile üretilir; sonuç onnxruntime'a externalData olarak verilir.
// Harita: { giris, cikis, parca: [[16 bit konumu, 32 bit konumu, 16 bit bayt, 1=aç 0=aynen kopyala], …] }  (konumlar bayt, sıralı ve bitişik)
let T = null; // 65 536 olası 16 bitlik sayının 32 bitlik karşılığı (256 KB)
function tablo() {
  if (T) return T;
  const t = new Uint32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const us = (h >> 10) & 31;
    const m = h & 1023;
    let v = 0;
    if (us === 31) v = 0x7f800000 | (m << 13); // sonsuz ve NaN
    else if (us) v = ((us + 112) << 23) | (m << 13);
    else if (m) {
      const k = Math.clz32(m) - 21; // 16 bitte "çok küçük" sayılanlar 32 bitte olağan sayıdır: baştaki 1 yerine kaydırılır
      v = ((113 - k) << 23) | (((m << k) & 1023) << 13);
    }
    t[h] = ((h & 0x8000) << 16) | v;
  }
  return (T = t);
}
// Parça parça açıcı: yaz(Uint8Array) istenen boyda ve hizada parça alır, bitir() 32 bitlik baytları verir.
export function acici(harita) {
  const t = tablo();
  const { giris, cikis, parca } = harita;
  const out = new ArrayBuffer(cikis); // tek büyük ayırma budur; 16 bitlik dosyanın bütünü hiçbir an bellekte tutulmaz
  const u8 = new Uint8Array(out);
  const u32 = new Uint32Array(out);
  let konum = 0; // okunan 16 bit baytı
  let p = 0; // sıradaki harita parçası
  let yarim = -1; // parça tek sayıda baytta kesildiyse sayının ilk yarısı
  return {
    yaz(b) {
      if (konum + b.length > giris) throw new Error(`F16_BOY: ${giris} bayt bekleniyordu, fazlası geldi`);
      let i = 0;
      while (i < b.length) {
        const [g, c, n, ac] = parca[p];
        const son = Math.min(b.length, i + g + n - konum); // bu harita parçasının bu tampondaki sonu
        if (!ac) {
          u8.set(b.subarray(i, son), c + konum - g);
          konum += son - i;
          i = son;
        } else {
          if (yarim >= 0) {
            u32[(c + (konum - 1 - g) * 2) >> 2] = t[yarim | (b[i++] << 8)];
            yarim = -1;
            konum++;
          }
          const say = (son - i) >> 1;
          if (say) {
            const tek = (b.byteOffset + i) & 1; // Uint16Array çift adres ister; tek adresli parça (seyrek) kopyalanır
            const kay = tek ? new Uint16Array(b.slice(i, i + say * 2).buffer) : new Uint16Array(b.buffer, b.byteOffset + i, say);
            const o = (c + (konum - g) * 2) >> 2;
            for (let k = 0; k < say; k++) u32[o + k] = t[kay[k]];
            i += say * 2;
            konum += say * 2;
          }
          if (i < son) {
            yarim = b[i++];
            konum++;
          }
        }
        if (konum === g + n) p++;
      }
    },
    bitir() {
      if (konum !== giris) throw new Error(`F16_BOY: ${giris} bayt bekleniyordu, ${konum} geldi`);
      return u8;
    },
  };
}
// kaynak: ReadableStream (en az bellek), ArrayBuffer ya da Uint8Array. Dönüş: 32 bitlik .data içeriği (Uint8Array).
export async function buyut(kaynak, harita) {
  const a = acici(harita);
  if (kaynak instanceof ArrayBuffer) a.yaz(new Uint8Array(kaynak));
  else if (ArrayBuffer.isView(kaynak)) a.yaz(new Uint8Array(kaynak.buffer, kaynak.byteOffset, kaynak.byteLength));
  else {
    for (const r = kaynak.getReader(); ; ) {
      const { done, value } = await r.read();
      if (done) break;
      a.yaz(value);
    }
  }
  return a.bitir();
}
