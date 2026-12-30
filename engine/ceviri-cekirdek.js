// Çeviri motorunun hesap çekirdeği: küçük bir WebAssembly (SIMD) modülü, açılışta bu dosyadan kurulur (derleyici, ikili dosya ve eval gerekmez).
// Neden kendi çekirdeğimiz: ONNX Runtime'ın işlemci yolu tek satırlık (cümle yazılırken her adım öyle) 8 bitlik çarpımda çok satırlıdakinin
// 7'de biri hızda kalıyor (ölçüm: 1024→4096 çarpımda 3'e karşı 20 milyar işlem/sn; burada 9 ve 24). Ağırlık bellekte bir kez durur, dosyadaki dizilişiyle okunur.
// İşlevler (adresler bayt; n değerleri 4'ün, carp'ta giriş boyu 32'nin katı olmalı):
//   nicele(x, n, y) → ölçek      x (float) satırını kendi en büyüğüne göre −127..127'ye yuvarlar, 16 bitlik y'ye yazar (CTranslate2 ile aynı kural)
//   carp(W, iw, X, isx, Y, satir, giris, adet)   Y[v][i] = (W[i]·X[v]) · iw[i] · isx[v];  W 8 bit, X 16 bit, satir 4'ün katı
//   norm(x, y, gama, beta, n)    katman normalizasyonu (eps 1e-6)
//   topla(y, x, n)  y += x       relu(x, n)
//   puan(q, K, adim, adet, n, y, c)   y[i] = (q · K[i]) · c        karis(w, V, adim, adet, n, y)   y += Σ w[i] · V[i]
//   enbuyuk(x, n) → en büyük     ustopla(x, n, m) → Σ exp(x − m)   yumusak(x, n)   x = softmax(x)

// ---- küçük derleyici: her yardımcı, yığın makinesinin baytlarını verir
const leb = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; };
const sleb = (n) => { const o = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && b & 64)) return [...o, b]; o.push(b | 128); } };
const f32b = (x) => [...new Uint8Array(Float32Array.of(x).buffer)];
const I32 = 0x7f, F32 = 0x7d, V128 = 0x7b;
const get = (i) => [0x20, ...leb(i)], set = (i, ...e) => [...e.flat(), 0x21, ...leb(i)];
const i32 = (n) => [0x41, ...sleb(n)], f32 = (x) => [0x43, ...f32b(x)];
const op = (c) => (...e) => [...e.flat(), c];
const add = op(0x6a), mul = op(0x6c), ltU = op(0x49), fdiv = op(0x95), fsqrt = op(0x91), fadd = op(0x92), fmul = op(0x94), fmax = op(0x97), fgt = op(0x5e);
const fload = (a, o = 0) => [...a, 0x2a, 2, ...leb(o)];
const v = (c, ...son) => (...e) => [...e.flat(), 0xfd, ...leb(c), ...son];
const vload = (a, o = 0) => [...a, 0xfd, 0, 0, ...leb(o)], vload8 = (a, o = 0) => [...a, 0xfd, 1, 0, ...leb(o)], vstore = (a, e, o = 0) => [...a, ...e, 0xfd, 11, 0, ...leb(o)];
const vf = v(19), vi = v(17), vadd = v(228), vsub = v(229), vmul = v(230), vmax = v(233), vabs = v(224), yuvarla = v(106), kes = v(248), cevirF = v(250), daralt = v(133), iadd = v(174), dot = v(186), sola = v(171);
const lane = (k) => v(31, k);
const karistir = (a, b, l) => [...a, ...b, 0xfd, 13, ...l.flatMap((x) => [0, 1, 2, 3].map((j) => 4 * x + j))]; // 32 bitlik dört parça seçer
const ciftTopla = (a, b, t = iadd) => t(karistir(a, b, [0, 2, 4, 6]), karistir(a, b, [1, 3, 5, 7]));
const artir = (i, n) => set(i, add(get(i), typeof n === 'number' ? i32(n) : n));
const dongu = (govde, kosul) => [0x03, 0x40, ...govde, ...kosul, 0x0d, 0, 0x0b]; // en az bir kez döner
const eger = (kosul, a, b) => [...kosul, 0x04, 0x40, ...a, ...(b ? [0x05, ...b] : []), 0x0b];
const yatayF = (x) => fadd(fadd(lane(0)(x), lane(1)(x)), fadd(lane(2)(x), lane(3)(x)));

// exp(x), x ≤ 0 için dört sayı birden (Cephes çokterimlisi, göreli hata ~1e-7). t: v128 yerel değişkenlerinin ilki (3 tane)
const ustel = (x, t) => [
  ...set(t, vmax(x, vf(f32(-87)))),
  ...set(t + 1, yuvarla(vmul(get(t), vf(f32(1.44269504088896341))))),
  ...set(t, vsub(vsub(get(t), vmul(get(t + 1), vf(f32(0.693359375)))), vmul(get(t + 1), vf(f32(-2.12194440e-4))))),
  ...set(t + 2, [1.3981999507e-3, 8.3334519073e-3, 4.1665795894e-2, 1.6666665459e-1, 5.0000001201e-1, 1, 1].reduce((y, c) => (y ? vadd(vmul(y, get(t)), vf(f32(c))) : vadd(vmul(vf(f32(1.9875691500e-4)), get(t)), vf(f32(c)))), null)),
  ...vmul(get(t + 2), [...iadd(kes(get(t + 1)), vi(i32(127))), ...i32(23), 0xfd, ...leb(171)]),
];

const ISLEV = {
  nicele: { p: [I32, I32, I32], r: F32, l: [V128, V128, F32, I32], k: () => {
    const [x, n, y, m, s, o, son] = [0, 1, 2, 3, 4, 5, 6];
    const oku = (b) => kes(yuvarla(vmul(vload(get(x), b), get(s))));
    return [
      ...set(son, add(get(x), mul(get(n), i32(4)))), ...set(m, vf(f32(0))),
      ...dongu([...set(m, vmax(get(m), vmax(vabs(vload(get(x))), vabs(vload(get(x), 16))))), ...artir(x, 32)], ltU(get(x), get(son))),
      ...set(o, fmax(fmax(lane(0)(get(m)), lane(1)(get(m))), fmax(lane(2)(get(m)), lane(3)(get(m))))),
      ...eger(fgt(get(o), f32(0)), set(o, fdiv(f32(127), get(o))), set(o, f32(1))),
      ...set(s, vf(get(o))), ...set(x, add(get(son), mul(get(n), i32(-4)))),
      ...dongu([...vstore(get(y), daralt(oku(0), oku(16))), ...artir(x, 32), ...artir(y, 16)], ltU(get(x), get(son))),
      ...get(o),
    ];
  } },
  carp: { p: Array(8).fill(I32), l: [...Array(8).fill(I32), ...Array(11).fill(V128)], k: () => {
    const [W, iw, X, isx, Y, satir, giris, adet, i, j, w, x, sonW, x1, y, sx, A, B, ww] = Array.from({ length: 27 }, (_, q) => q); // A..A+7 toplayıcılar
    const a = 16, x0v = 24, x1v = 25, wv = 26;
    const blok = (V) => [
      ...Array.from({ length: 4 * V }, (_, q) => set(a + q, vi(i32(0)))).flat(),
      ...set(w, get(W)), ...set(sonW, add(get(W), get(giris))), ...(V === 2 ? set(x1, add(get(x), mul(get(giris), i32(2)))) : []),
      ...dongu([
        ...[0, 8, 16, 24].flatMap((o) => [
          ...set(x0v, vload(get(x), 2 * o)), ...(V === 2 ? set(x1v, vload(get(x1), 2 * o)) : []),
          ...[0, 1, 2, 3].flatMap((r) => [
            ...set(wv, vload8(r === 0 ? get(w) : add(get(w), r === 1 ? get(giris) : mul(get(giris), i32(r))), o)),
            ...set(a + r, iadd(get(a + r), dot(get(wv), get(x0v)))),
            ...(V === 2 ? set(a + 4 + r, iadd(get(a + 4 + r), dot(get(wv), get(x1v)))) : []),
          ]),
        ]),
        ...artir(w, 32), ...artir(x, 64), ...(V === 2 ? artir(x1, 64) : []),
      ], ltU(get(w), get(sonW))),
      // x artık bir sonraki satırın başında (V=2 ise x1 bir sonraki çiftin başında)
      ...Array.from({ length: V }, (_, q) => vstore(add(get(y), q ? mul(get(satir), i32(4)) : i32(0)),
        vmul(vmul(cevirF(ciftTopla(ciftTopla(get(a + 4 * q), get(a + 4 * q + 1)), ciftTopla(get(a + 4 * q + 2), get(a + 4 * q + 3)))), vload(get(iw))), vf(fload(get(sx), 4 * q))))).flat(),
      ...(V === 2 ? set(x, get(x1)) : []), ...artir(y, mul(get(satir), i32(4 * V))), ...artir(sx, 4 * V), ...artir(j, V),
    ];
    return [
      ...set(i, i32(0)),
      ...dongu([
        ...set(j, i32(0)), ...set(x, get(X)), ...set(sx, get(isx)), ...set(y, add(get(Y), mul(get(i), i32(4)))),
        ...eger(ltU(add(get(j), i32(1)), get(adet)), dongu(blok(2), ltU(add(get(j), i32(1)), get(adet)))),
        ...eger(ltU(get(j), get(adet)), blok(1)),
        ...artir(W, mul(get(giris), i32(4))), ...artir(iw, 16), ...artir(i, 4),
      ], ltU(get(i), get(satir))),
    ];
  } },
  norm: { p: Array(5).fill(I32), l: [V128, V128, V128, I32, I32, F32], k: () => {
    const [x, y, g, b, n, s, o, d, p, son, c] = Array.from({ length: 11 }, (_, q) => q);
    return [
      ...set(son, add(get(x), mul(get(n), i32(4)))), ...set(p, get(x)), ...set(s, vf(f32(0))),
      ...dongu([...set(s, vadd(get(s), vload(get(p)))), ...artir(p, 16)], ltU(get(p), get(son))),
      ...set(c, [...get(n), 0xb3]), ...set(o, vf(fdiv(yatayF(get(s)), get(c)))), ...set(p, get(x)), ...set(s, vf(f32(0))),
      ...dongu([...set(d, vsub(vload(get(p)), get(o))), ...set(s, vadd(get(s), vmul(get(d), get(d)))), ...artir(p, 16)], ltU(get(p), get(son))),
      ...set(s, vf(fdiv(f32(1), fsqrt(fadd(fdiv(yatayF(get(s)), get(c)), f32(1e-6)))))),
      ...dongu([
        ...vstore(get(y), vadd(vmul(vmul(vsub(vload(get(x)), get(o)), get(s)), vload(get(g))), vload(get(b)))),
        ...artir(x, 16), ...artir(y, 16), ...artir(g, 16), ...artir(b, 16),
      ], ltU(get(x), get(son))),
    ];
  } },
  topla: { p: [I32, I32, I32], l: [I32], k: () => [
    ...set(3, add(get(0), mul(get(2), i32(4)))),
    ...dongu([...vstore(get(0), vadd(vload(get(0)), vload(get(1)))), ...artir(0, 16), ...artir(1, 16)], ltU(get(0), get(3))),
  ] },
  relu: { p: [I32, I32], l: [I32], k: () => [
    ...set(2, add(get(0), mul(get(1), i32(4)))),
    ...dongu([...vstore(get(0), vmax(vload(get(0)), vf(f32(0)))), ...artir(0, 16)], ltU(get(0), get(2))),
  ] },
  puan: { p: [I32, I32, I32, I32, I32, I32, F32], l: [I32, I32, I32, V128, V128], k: () => {
    const [q, K, adim, adet, n, y, c, a, b, son, s, t] = Array.from({ length: 12 }, (_, k) => k);
    return [
      ...set(son, add(get(q), mul(get(n), i32(4)))),
      ...dongu([
        ...set(a, get(q)), ...set(b, get(K)), ...set(s, vf(f32(0))), ...set(t, vf(f32(0))),
        ...dongu([
          ...set(s, vadd(get(s), vmul(vload(get(a)), vload(get(b))))), ...set(t, vadd(get(t), vmul(vload(get(a), 16), vload(get(b), 16)))),
          ...set(s, vadd(get(s), vmul(vload(get(a), 32), vload(get(b), 32)))), ...set(t, vadd(get(t), vmul(vload(get(a), 48), vload(get(b), 48)))),
          ...artir(a, 64), ...artir(b, 64),
        ], ltU(get(a), get(son))),
        ...set(s, vadd(get(s), get(t))), ...get(y), ...fmul(yatayF(get(s)), get(c)), 0x38, 2, 0,
        ...artir(y, 4), ...artir(K, get(adim)), ...set(adet, add(get(adet), i32(-1))),
      ], get(adet)),
    ];
  } },
  karis: { p: Array(6).fill(I32), l: [I32, I32, I32, V128], k: () => {
    const [w, V, adim, adet, n, y, a, b, son, s] = Array.from({ length: 10 }, (_, k) => k);
    return [
      ...set(son, add(get(y), mul(get(n), i32(4)))),
      ...dongu([
        ...set(a, get(y)), ...set(b, get(V)), ...set(s, vf(fload(get(w)))),
        ...dongu([0, 16, 32, 48].flatMap((o) => vstore(get(a), vadd(vload(get(a), o), vmul(vload(get(b), o), get(s))), o)).concat(artir(a, 64), artir(b, 64)), ltU(get(a), get(son))),
        ...artir(w, 4), ...artir(V, get(adim)), ...set(adet, add(get(adet), i32(-1))),
      ], get(adet)),
    ];
  } },
  enbuyuk: { p: [I32, I32], r: F32, l: [I32, V128], k: () => [
    ...set(2, add(get(0), mul(get(1), i32(4)))), ...set(3, vload(get(0))),
    ...dongu([...set(3, vmax(get(3), vload(get(0)))), ...artir(0, 16)], ltU(get(0), get(2))),
    ...fmax(fmax(lane(0)(get(3)), lane(1)(get(3))), fmax(lane(2)(get(3)), lane(3)(get(3)))),
  ] },
  ustopla: { p: [I32, I32, F32], r: F32, l: [I32, V128, V128, V128, V128, V128], k: () => [
    ...set(3, add(get(0), mul(get(1), i32(4)))), ...set(4, vf(f32(0))), ...set(5, vf(get(2))),
    ...dongu([...set(4, vadd(get(4), ustel(vsub(vload(get(0)), get(5)), 6))), ...artir(0, 16)], ltU(get(0), get(3))),
    ...yatayF(get(4)),
  ] },
  yumusak: { p: [I32, I32], l: [I32, I32, V128, V128, V128, V128, V128], k: () => [
    ...set(2, add(get(0), mul(get(1), i32(4)))), ...set(3, get(0)), ...set(4, vload(get(0))),
    ...dongu([...set(4, vmax(get(4), vload(get(3)))), ...artir(3, 16)], ltU(get(3), get(2))),
    ...set(5, vf(fmax(fmax(lane(0)(get(4)), lane(1)(get(4))), fmax(lane(2)(get(4)), lane(3)(get(4)))))), ...set(3, get(0)), ...set(4, vf(f32(0))),
    // ustel yerellerini (6, 7, 8) kullanır; sonucu önce yaz, sonra topla
    ...dongu([...vstore(get(3), ustel(vsub(vload(get(3)), get(5)), 6)), ...set(4, vadd(get(4), vload(get(3)))), ...artir(3, 16)], ltU(get(3), get(2))),
    ...set(4, vf(fdiv(f32(1), yatayF(get(4))))), ...set(3, get(0)),
    ...dongu([...vstore(get(3), vmul(vload(get(3)), get(4))), ...artir(3, 16)], ltU(get(3), get(2))),
  ] },
};

export function cekirdekBaytlari() {
  const adlar = Object.keys(ISLEV);
  const vek = (l) => [...leb(l.length), ...l.flat()];
  const bol = (no, b) => [no, ...leb(b.length), ...b];
  const ad = (s) => [s.length, ...[...s].map((c) => c.charCodeAt(0))];
  const govde = (f) => { const b = [...vek(f.l.map((t) => [1, t])), ...f.k(), 0x0b]; return [...leb(b.length), ...b]; };
  return Uint8Array.from([
    0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...bol(1, vek(adlar.map((a) => [0x60, ...vek(ISLEV[a].p), ...(ISLEV[a].r ? [1, ISLEV[a].r] : [0])]))),
    ...bol(2, vek([[...ad('m'), ...ad('b'), 2, 0, 1]])), // bellek dışarıdan verilir
    ...bol(3, vek(adlar.map((_, i) => leb(i)))),
    ...bol(7, vek(adlar.map((a, i) => [...ad(a), 0, ...leb(i)]))),
    ...bol(10, vek(adlar.map((a) => govde(ISLEV[a])))),
  ]);
}
export async function cekirdekKur(bellek) {
  return (await WebAssembly.instantiate(await WebAssembly.compile(cekirdekBaytlari()), { m: { b: bellek } })).exports;
}
