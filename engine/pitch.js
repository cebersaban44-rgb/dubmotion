// Konuşmacının ses perdesi (F0) ve buna göre Türkçe ses seçimi.
// F0: YIN algoritması (de Cheveigné & Kawahara 2002) — birikimli ortalama normalize fark fonksiyonunda
// eşiğin altına inen ilk çukur. Otokorelasyonun "oktav hatasına" (perdenin iki katını bulma) dayanıklıdır.
// Ses seçimi: kadın/erkek eşiği ~160 Hz; aynı cinsiyetteki seslerden perdesi en yakını.
// Konuşmacı takibi: perdesi ±%18 içinde kalan cümleler aynı konuşmacı sayılır, aynı sesi alır.

import { GENDER_W, GENDER_B, GENDER_MLP } from './gender-weights.js';

// Seslerin ölçülmüş ortanca perdesi (16 cümle, ortanca F0) ve önceliği (küçük = önce). Yeni bir konuşmacıya önce en beğenilen
// sesler verilir; perde yakınlığı aynı öncelik içinde seçer. Öncelik kör dinlemeden: M1, M3 → M5, M2 → M4 · F4, F5, F2 → F3 → F1.
export const VOICE_F0 = { erkek_M1: 141, erkek_M3: 102, erkek_M5: 89, erkek_M2: 91, erkek_M4: 120, kadin_F4: 197, kadin_F5: 163, kadin_F2: 218, kadin_F3: 174, kadin_F1: 192 };
export const VOICE_RANK = { erkek_M1: 1, erkek_M3: 1, erkek_M5: 2, erkek_M2: 2, erkek_M4: 3, kadin_F4: 1, kadin_F5: 1, kadin_F2: 1, kadin_F3: 2, kadin_F1: 3 };
const rankOf = (v) => VOICE_RANK[v] ?? 1;

// Dönüş: { f0: ortanca, p20: alt yüzdelik, frames }. Alt yüzdelik cinsiyet için daha güvenilir: heyecanlı
// konuşan bir erkeğin ortancası 170–250 Hz'e çıkabilir ama cümle sonlarında perdesi yine 110–140 Hz'e iner.
// Enerji eşiği görelidir (parçanın en yüksek %10'luk düzeyinin %25'i): kısık kayıtlarda da yeterli çerçeve kalır.
export function medianF0(pcm, sr = 16000) {
  const win = Math.round(0.04 * sr); // 40 ms
  const hop = Math.round(0.02 * sr);
  const minLag = Math.floor(sr / 450);
  const maxLag = Math.ceil(sr / 60);
  const W = win;
  const d = new Float32Array(maxLag + 1);
  const rms = [];
  for (let i = 0; i + W + maxLag < pcm.length; i += hop) {
    let e = 0;
    for (let k = 0; k < W; k++) e += pcm[i + k] * pcm[i + k];
    rms.push(Math.sqrt(e / W));
  }
  if (!rms.length) return null;
  const sorted = [...rms].sort((a, b) => a - b);
  const gate = Math.max(0.004, sorted[Math.floor(sorted.length * 0.9)] * 0.25);
  const f0s = [];
  let loud = 0;
  for (let j = 0, i = 0; j < rms.length; j++, i += hop) {
    if (rms[j] < gate) continue;
    loud++;
    for (let tau = 1; tau <= maxLag; tau++) {
      let s = 0;
      for (let k = 0; k < W; k++) {
        const x = pcm[i + k] - pcm[i + k + tau];
        s += x * x;
      }
      d[tau] = s;
    }
    let run = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      run += d[tau];
      d[tau] = run > 0 ? (d[tau] * tau) / run : 1;
    }
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (d[tau] < 0.15) {
        while (tau + 1 <= maxLag && d[tau + 1] < d[tau]) tau++; // çukurun dibi
        f0s.push(sr / tau);
        break;
      }
    }
  }
  if (f0s.length < 8) return loud > 20 ? { f0: 0, p20: 0, frames: f0s.length, voiced: f0s.length / loud } : null;
  f0s.sort((a, b) => a - b);
  // voiced: yüksek sesli çerçevelerin perdesi ölçülebilen oranı. Konuşmada %8–65 (kayda göre çok değişiyor); alkışta ~0.
  return { f0: f0s[Math.floor(f0s.length / 2)], p20: f0s[Math.floor(f0s.length * 0.2)], frames: f0s.length, voiced: f0s.length / Math.max(1, loud) };
}

// Konuşmacı → Türkçe ses.
// Gömmeli yol (önerilen): her cümlenin konuşmacı gömmesi (WeSpeaker) mevcut konuşmacılarla karşılaştırılır;
// kosinüs benzerliği ≥0,3 ise aynı kişi, değilse yeni konuşmacı. Kişinin cinsiyeti, cümlelerinin alt
// perdelerinin (p20) alt çeyreğinden karar verilir (<155 Hz erkek) ve ilk 3 cümleden sonra kilitlenir;
// böylece heyecanlı anlatım ya da taklit sesi değiştirmez. Her kişiye perdesine en yakın, başka bir
// kişinin kullanmadığı hazır ses verilir.
// Gömme yoksa: cümlenin alt perdesi (≤140 erkek, ≥175 kadın) + art arda 3 cümle kuralı.
const cos = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
// Konuşmacı gömmesinden kadın olasılığı (LibriSpeech'te konuşmacı düzeyinde 78/80 doğru). Perdeden
// bağımsız: heyecanlı, tiz konuşan bir erkek de erkek çıkar.
// p20: perdenin alt yüzdeliği (Hz) ya da null. Sınıflandırıcı gömme ile perdeyi birlikte değerlendirir.
export function femaleProb(c, p20 = null) {
  let n = 0;
  for (let i = 0; i < c.length; i++) n += c[i] * c[i];
  n = Math.sqrt(n) || 1;
  // v3: küçük sinir ağı, VoxCeleb test %97 (eski lojistik %92,4); kalibre (olasılık > 0,85 ya da < 0,15
  // olan kararlarda %98,4 doğru). Perde girdisi kullanılmaz.
  const M = GENDER_MLP;
  if (M && c.length === M.W1.length / M.h) {
    const d = c.length;
    let z = M.b2;
    for (let j = 0; j < M.h; j++) {
      let a = M.b1[j];
      const o = j * d;
      for (let i = 0; i < d; i++) a += M.W1[o + i] * (c[i] / n);
      if (a > 0) z += M.W2[j] * a;
    }
    return 1 / (1 + Math.exp(-z));
  }
  let z = GENDER_B;
  for (let i = 0; i < c.length; i++) z += (GENDER_W[i] * c[i]) / n;
  if (GENDER_W.length > c.length && p20) z += GENDER_W[c.length] * Math.log(p20 / 150) + GENDER_W[c.length + 1];
  return 1 / (1 + Math.exp(-z));
}
const quant = (a, q) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
};

export class VoicePicker {
  constructor(defaultVoice = 'erkek_4') {
    this.last = defaultVoice;
    this.spk = []; // { c, n, p20s, f0s, gender, voice }
    this.cur = null;
    this.gender = null; // gömmesiz yol
    this.streak = 0;
    this.byGender = {};
    this.log = [];
  }

  get speakers() {
    return this.spk.length
      ? this.spk.map((p) => ({ f0: p.f0s.length ? quant(p.f0s, 0.5) : 0, p20q: p.p20s.length ? Math.round(quant(p.p20s, 0.25)) : null, seed: p.seed ? Math.round(p.seed.p20) : null, pF: +(p.pF ?? 0).toFixed(2), gender: p.gender, voice: p.voice, n: p.n }))
      : Object.values(this.byGender);
  }

  freeVoice(g, f0, self) {
    const used = new Set(this.spk.filter((p) => p !== self && p.voice).map((p) => p.voice));
    const ref = g === 'erkek' ? Math.min(f0, 140) : Math.max(f0, 180);
    const pool = Object.entries(VOICE_F0)
      .filter(([v]) => v.startsWith(g))
      .sort((a, b) => rankOf(a[0]) - rankOf(b[0]) || Math.abs(Math.log(a[1] / ref)) - Math.abs(Math.log(b[1] / ref)));
    return (pool.find(([v]) => !used.has(v)) || pool[0])[0];
  }

  // ctx(): yeni bir konuşmacı ilk kez görüldüğünde, cümlenin başından itibaren ~20 sn'lik önden sesin
  // perde ölçümü. Tek cümle (heyecanlı bir açılış) cinsiyeti yanıltabilir; 20 sn çok daha güvenilir.
  async pick(info, turn = false, emb = null, dur = 0, ctx = null) {
    if (!emb) return this.pickPitch(info, turn);
    let best = null;
    let bs = -1;
    let raw = -1;
    for (const p of this.spk) {
      const r = cos(emb, p.c);
      const s = r;
      if (s > bs) {
        bs = s;
        raw = r;
        best = p;
      }
    }
    const speechy = !info || info.voiced === undefined || info.voiced >= 0.06; // alkış/müzik değil (perdesi neredeyse hiç ölçülemeyen ses)
    let update = dur >= 2 && speechy; // merkezi yalnızca güvenilir cümleler günceller
    if (this.cur && !turn && (dur < 1.5 || !speechy)) {
      best = this.cur; // kısa ya da konuşma dışı ses: konuşmacı değişmez
      update = false;
    } else if (best && bs >= (turn ? 0.4 : 0.3)) {
      // var olan konuşmacı
    } else if (this.cur && !turn && !(raw < 0.25 && dur >= 2.5) && !(dur >= 2 && Math.abs(femaleProb(emb) - this.cur.pF) > 0.45)) {
      best = this.cur; // ara bölge: yeni konuşmacı için kanıt yetersiz, mevcut konuşmacıda kal
      update = false;
    } else {
      best = { c: Float32Array.from(emb), n: 0, p20s: [], f0s: [], gender: null, voice: null, seed: null, seedEmb: null };
      this.spk.push(best);
      update = false;
      // Yeni konuşmacının ilk ~20 sn'si (önden ses): perde ve gömme. Tek cümleden daha güvenilir.
      const ci = ctx ? await ctx().catch(() => null) : null;
      if (ci?.info && ci.info.frames >= 40) best.seed = ci.info;
      if (ci?.emb) best.seedEmb = ci.emb;
    }
    if (!update) {
      // merkez güncellenmez
    } else {
      // merkezi güncelle (birim uzunlukta tut)
      let s = 0;
      for (let i = 0; i < best.c.length; i++) {
        best.c[i] = best.c[i] * Math.min(best.n, 20) + emb[i];
        s += best.c[i] * best.c[i];
      }
      s = Math.sqrt(s) || 1;
      for (let i = 0; i < best.c.length; i++) best.c[i] /= s;
    }
    best.n++;
    if (info && (info.frames || 0) >= 10 && info.f0 && speechy) {
      best.p20s.push(info.p20 ?? info.f0);
      best.f0s.push(info.f0);
    }
    // Cinsiyet: alt perdelerin alt çeyreği (20 sn'lik ön ölçüm iki oy sayılır). <150 erkek, >175 kadın;
    // arası belirsiz (ortanca perde ≥185 ise kadın). Karar verildikten sonra ancak karşı sınır açıkça
    // geçilirse değişir (kişi başına en fazla birkaç cümlede bir düzeltme).
    // Cinsiyet önce ses parmak izinden (kişinin merkez gömmesi): p ≥ 0,65 kadın, ≤ 0,35 erkek. Karar
    // verildikten sonra ancak p karşı uçta (≥ 0,8 ya da ≤ 0,2) ise değişir. Parmak izi kararsızsa perde:
    // alt perdelerin alt çeyreği (20 sn'lik ön ölçüm iki oy) <150 erkek, >175 kadın.
    // Cinsiyet olasılığı: merkez + (varsa) 20 sn'lik ön gömme; ön gömme başta 2 cümle ağırlığında.
    if (best.seedEmb) {
      const w = 2 / (best.n + 2);
      best.pF = femaleProb(best.c.map((x, i) => (1 - w) * x + w * best.seedEmb[i]));
    } else best.pF = femaleProb(best.c);
    const lows = best.seed ? [best.seed.p20, best.seed.p20, ...best.p20s] : best.p20s;
    const q = lows.length ? quant(lows, 0.25) : null;
    const f0m = best.seed ? best.seed.f0 : best.f0s.length ? quant(best.f0s, 0.5) : q || 150;
    let g = best.gender;
    const byEmb = best.pF >= 0.65 ? 'kadin' : best.pF <= 0.35 ? 'erkek' : null;
    const byPitch = q === null ? null : q < 150 ? 'erkek' : q > 175 ? 'kadin' : null;
    if (!g) g = byEmb || byPitch || (best.pF >= 0.5 ? 'kadin' : 'erkek');
    else if (best.pF >= 0.8) g = 'kadin';
    else if (best.pF <= 0.2) g = 'erkek';
    else if (!byEmb && byPitch) g = byPitch;
    if (g !== best.gender) {
      best.gender = g;
      best.voice = this.freeVoice(g, f0m, best);
    }
    if (this.log.length < 200) this.log.push([this.spk.indexOf(best), +bs.toFixed(2), info ? Math.round(info.p20 ?? 0) : null, best.seed ? Math.round(best.seed.p20) : null, best.voice]);
    this.cur = best;
    if (best.voice) this.last = best.voice;
    return this.last;
  }

  pickPitch(info, turn) {
    if (!info || (info.frames || 0) < 10) return this.last;
    const low = info.p20 ?? info.f0;
    const cue = low <= 140 ? 'erkek' : low >= 175 || (low >= 160 && info.f0 >= 210) ? 'kadin' : null;
    if (this.log.length < 200) this.log.push([Math.round(low), Math.round(info.f0), cue ? cue[0] : '-']);
    if (!this.gender) this.gender = cue || (low < 155 ? 'erkek' : 'kadin');
    else if (cue && cue !== this.gender) {
      this.streak++;
      if (this.streak >= (turn ? 2 : 3)) {
        this.gender = cue;
        this.streak = 0;
      }
    } else this.streak = 0;
    let sp = this.byGender[this.gender];
    if (!sp) sp = this.byGender[this.gender] = { voice: this.freeVoice(this.gender, info.f0, null), f0: info.f0, n: 0 };
    sp.n++;
    this.last = sp.voice;
    return this.last;
  }
}
