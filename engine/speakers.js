// Konuşmacı kimliği: videodaki her gerçek kişi kalıcı bir kimlik alır ve video boyunca TEK bir Türkçe sesle konuşur.
//
// Sorun (ölçüm): eski seçici her cümlede ayrı karar veriyordu; yapay 2–3 kişilik konuşmalarda kişi başına
// ortalama 2,06 ses, 88 kişiden yalnızca 14'ü tek sesle kaldı; gerçek videolarda ilk cümleler sabit varsayılan sesle
// okunuyor, cinsiyet kararı dönünce ses değişiyordu.
//
// Profesyonel uygulama:
//  - Dublaj ürünleri (ElevenLabs vb.) sesi cümleye değil konuşmacı izine bağlar; ses bir kez seçilir.
//  - Ayrıştırma (pyannote, chkpt-AHC): kümeler yalnızca güvenilir gömmelerden (yeterince uzun temiz konuşma) kurulur;
//    her adımda geçmiş + önden görülen bütün gömmeler yeniden kümelenir (ortalama bağlantılı AHC); küçük kümeler en
//    yakın büyük kümeye katılır (min_cluster_size); yeni kümeler eski kimliklere birlikte geçme sayısıyla eşlenir
//    (Macar eşlemesi), yayımlanmış etiket hiç değişmez; kısa cümleler kümeyi güncellemez, yalnızca en yakına atanır.
//  - Cinsiyet kişi başına, kişinin bütün cümlelerinden birleşik kanıtla bir kez verilir ve kilitlenir.
//
// Eşikler videolarımızda değil, LibriSpeech'ten kurulan genel yapay konuşma setinde seçildi.
import { femaleProb, VOICE_F0, VOICE_RANK } from './pitch.js';

const dot = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
const logit = (p) => Math.log(Math.max(1e-3, p) / Math.max(1e-3, 1 - p));

export const SPK_DEFAULTS = {
  T: 0.35, // ortalama bağlantılı kümeleme eşiği (kosinüs; yapay sette 0,25–0,4 arası düz, 0,45 üstü kişiyi bölüyor)
  minRel: 1.5, // kümeyi kuran cümlenin en kısa süresi (sn)
  minSpk: 6, // "büyük küme" için toplam güvenilir konuşma (sn); küçükler en yakın büyük kümeye katılır
  minSpkFrac: 0.1, // ... ya da toplam sürenin bu payı (hangisi küçükse; pyannote tarzı)
  minCnt: 2, // ve en az bu kadar cümle (ya da toplam cümlelerin %10'u; tek uzun cümle tek başına kişi sayılmaz)
  tNear: 0.15, // kısa cümleyi bir kimliğe atamak için en düşük benzerlik
  cap: 300, // yeniden kümelenecek en çok cümle (en son gözlenenler); eskiler kimlik çapasıyla temsil edilir
  leanN: 3, // geçici ses, en az bu kadar cümlenin ortalaması
  lean: 0.62, // ... ters cinsiyeti olasılık ≥ 0,65 ile gösterince değişir (logit)
  fixLimit: 2, // cinsiyet kararı ilk kaç cümlede, çok güçlü ters kanıtla düzeltilebilir
};

export class SpeakerTracker {
  constructor(opts = {}) {
    this.o = { ...SPK_DEFAULTS, ...opts };
    this.obs = new Map(); // birim → { emb, info, dur, t0, t1, rel }
    this.rel = []; // güvenilir gözlemlerin birim numaraları (gözlem sırası)
    this.label = new Map(); // birim → kimlik (son kümelemeden)
    this.ids = []; // { voice, gender, voicedN, anchor:Float32Array(toplam), anchorN, score }
    this.assigned = new Map(); // seslendirilmiş birim → kimlik (değişmez)
    this.dirty = false;
    this.clusters = [];
    this.log = [];
    this.lastAssigned = null;
  }

  observe(i, emb, info, dur, t0, t1) {
    if (this.obs.has(i)) return;
    const speechy = !info || info.voiced === undefined || info.voiced >= 0.06;
    const rel = !!emb && dur >= this.o.minRel && speechy;
    this.obs.set(i, { emb, info, dur, t0, t1, rel });
    if (rel) {
      this.rel.push(i);
      this.dirty = true;
    }
  }

  // Ortalama bağlantılı AHC + küçük küme eritme + kimlik eşleme.
  recluster() {
    this.dirty = false;
    const R = this.rel.slice(-this.o.cap);
    const n = R.length;
    if (!n) return;
    const E = R.map((i) => this.obs.get(i).emb);
    const S = Array.from({ length: n }, () => new Float32Array(n));
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) S[a][b] = S[b][a] = dot(E[a], E[b]);
    let cl = R.map((_, k) => ({ m: [k], live: true }));
    for (;;) {
      let ba = -1;
      let bb = -1;
      let bs = this.o.T;
      for (let a = 0; a < n; a++) {
        if (!cl[a].live) continue;
        const row = S[a];
        for (let b = a + 1; b < n; b++) if (cl[b].live && row[b] >= bs) ((bs = row[b]), (ba = a), (bb = b));
      }
      if (ba < 0) break;
      const na = cl[ba].m.length;
      const nb = cl[bb].m.length;
      for (let k = 0; k < n; k++) {
        if (!cl[k].live || k === ba || k === bb) continue;
        const v = (na * S[ba][k] + nb * S[bb][k]) / (na + nb);
        S[ba][k] = S[k][ba] = v;
      }
      cl[ba].m.push(...cl[bb].m);
      cl[bb].live = false;
    }
    cl = cl.filter((c) => c.live);
    // küçük kümeleri en yakın büyük kümeye kat (yeni kişi için kanıt yetersiz)
    const durOf = (c) => c.m.reduce((s, k) => s + Math.min(this.obs.get(R[k]).dur, 6), 0);
    const total = cl.reduce((s, c) => s + durOf(c), 0);
    const minDur = Math.min(this.o.minSpk, Math.max(this.o.minRel, this.o.minSpkFrac * total));
    // (açılışta az cümle varken de geçerli: önden görülen ~30 sn'de tek bir cümle, ör. müzikli giriş, ayrı kişi sayılmasın)
    const minCnt = n >= 4 ? this.o.minCnt : 1;
    const big = cl.filter((c) => durOf(c) >= minDur && c.m.length >= minCnt);
    if (big.length) {
      for (const c of cl) {
        if (big.includes(c)) continue;
        let best = null;
        let bs = -Infinity;
        for (const g of big) {
          let s = 0;
          for (const a of c.m) for (const b of g.m) s += dot(E[a], E[b]);
          s /= c.m.length * g.m.length;
          if (s > bs) ((bs = s), (best = g));
        }
        best.m.push(...c.m);
      }
      cl = big;
    }
    // kimlik eşleme: önceki etiketlerle birlikte geçme (süre ağırlıklı), bire bir, büyükten küçüğe (açgözlü Macar)
    const pairs = [];
    cl.forEach((c, ci) => {
      const ov = new Map();
      for (const k of c.m) {
        const id = this.assigned.get(R[k]) ?? this.label.get(R[k]);
        if (id !== undefined) ov.set(id, (ov.get(id) || 0) + Math.min(this.obs.get(R[k]).dur, 6) * (this.assigned.has(R[k]) ? 2 : 1));
      }
      for (const [id, w] of ov) pairs.push([w, ci, id]);
    });
    pairs.sort((a, b) => b[0] - a[0]);
    const cId = new Array(cl.length).fill(null);
    const usedId = new Set();
    for (const [, ci, id] of pairs) if (cId[ci] === null && !usedId.has(id)) ((cId[ci] = id), usedId.add(id));
    // eşleşmeyen küme: kümeleme penceresinden çıkmış eski bir kimliğe (çapa) benziyorsa ona, değilse yeni kimlik
    cl.forEach((c, ci) => {
      if (cId[ci] !== null) return;
      const cen = new Float32Array(E[0].length);
      for (const k of c.m) for (let d = 0; d < cen.length; d++) cen[d] += E[k][d];
      let best = null;
      let bs = this.o.T;
      this.ids.forEach((x, id) => {
        if (usedId.has(id) || !x.anchorN) return;
        const s = dot(cen, x.anchor) / (c.m.length * x.anchorN);
        if (s >= bs) ((bs = s), (best = id));
      });
      // Geçici kimlik (hiç güvenilir cümlesi olmadan seslendirilmiş açılış cümleleri): aynı cinsiyetteki ilk yeni
      // küme onu devralır; o kişinin sesi değişmez.
      if (best === null) {
        const g = this.genderOfMembers(c.m.map((k) => R[k]));
        best = this.ids.findIndex((x, id) => !usedId.has(id) && !x.anchorN && x.voice && (x.prov || x.gender === g));
        if (best < 0) best = null;
      }
      if (best === null) {
        this.ids.push({ voice: null, gender: null, voicedN: 0, anchor: null, anchorN: 0, score: 0 });
        best = this.ids.length - 1;
      }
      cId[ci] = best;
      usedId.add(best);
    });
    this.clusters = cl.map((c, ci) => ({ id: cId[ci], m: c.m.map((k) => R[k]) }));
    for (const c of this.clusters) for (const i of c.m) this.label.set(i, c.id);
  }

  genderOfMembers(mem) {
    return this.evidenceOf(mem).score >= 0 ? 'kadin' : 'erkek';
  }

  // Kısa / gömmesi olmayan cümle: en yakın kümenin kimliği (benzerlik ≥ tNear), yoksa bir önceki konuşmacı.
  nearest(o) {
    if (o.emb) {
      let best = null;
      let bs = this.o.tNear;
      for (const c of this.clusters) {
        let s = 0;
        for (const i of c.m) s += dot(o.emb, this.obs.get(i).emb);
        s /= c.m.length;
        if (s >= bs) ((bs = s), (best = c.id));
      }
      if (best !== null) return best;
    }
    let prev = null;
    let pt = -Infinity;
    for (const [i, id] of this.label) {
      const t = this.obs.get(i).t0;
      if (t <= o.t0 + 0.01 && t > pt) ((pt = t), (prev = id));
    }
    if (prev !== null) return prev;
    return this.lastAssigned;
  }

  // Kimliğin cinsiyet kanıtı: perde (alt yüzdeliklerin süre ağırlıklı ortancası; YouTube'da daha güvenilir çıktı) +
  // ses parmak izinden cinsiyet olasılığı (logit). Pozitif = kadın.
  evidence(id) {
    const c = this.clusters.find((x) => x.id === id);
    return this.evidenceOf(c ? c.m : [...this.label].filter(([, v]) => v === id).map(([i]) => i));
  }

  evidenceOf(mem) {
    const ps = [];
    let embSum = null;
    for (const i of mem) {
      const o = this.obs.get(i);
      if (o.info?.p20 && (o.info.frames || 0) >= 10) ps.push([o.info.p20, Math.min(o.dur, 6)]);
      if (o.emb) {
        embSum = embSum || new Float32Array(o.emb.length);
        for (let d = 0; d < o.emb.length; d++) embSum[d] += o.emb[d];
      }
    }
    let p20 = null;
    if (ps.length) {
      ps.sort((a, b) => a[0] - b[0]);
      const tot = ps.reduce((s, x) => s + x[1], 0);
      let acc = 0;
      for (const [p, w] of ps) {
        acc += w;
        if (acc >= tot / 2) {
          p20 = p;
          break;
        }
      }
    }
    // Cinsiyet: YouTube kesitleriyle (VoxCeleb) eğitilmiş sınıflandırıcı, kişinin ortalama parmak izi ve süre ağırlıklı
    // alt perdesiyle birlikte (ağırlıklar veriden öğrenildi). Yalnızca perde varsa (gömme yok) perde kuralı.
    let pE = 0.5;
    let score;
    if (embSum) {
      const q = Math.hypot(...embSum) || 1;
      pE = femaleProb(embSum.map((x) => x / q), p20);
      score = Math.max(-6, Math.min(6, logit(pE)));
    } else score = p20 ? Math.max(-4, Math.min(4, (Math.log(p20) - Math.log(158)) / 0.1)) : 0;
    return { score, pE, p20, n: mem.length };
  }

  freeVoice(g, p20, self) {
    const cnt = {};
    this.ids.forEach((x, id) => id !== self && x.voice && (cnt[x.voice] = (cnt[x.voice] || 0) + 1));
    const ref = g === 'erkek' ? Math.min(p20 || 120, 140) : Math.max(p20 || 190, 180);
    const pool = Object.entries(VOICE_F0)
      .filter(([v]) => v.startsWith(g))
      .sort((a, b) => (cnt[a[0]] || 0) - (cnt[b[0]] || 0) || (VOICE_RANK[a[0]] ?? 1) - (VOICE_RANK[b[0]] ?? 1) || Math.abs(Math.log(a[1] / ref)) - Math.abs(Math.log(b[1] / ref)));
    return pool[0][0]; // önce hiç kullanılmamış, sonra öncelikli (en beğenilen), sonra perdesi en yakın ses
  }

  voiceFor(i) {
    if (this.dirty) this.recluster();
    const o = this.obs.get(i);
    let id = this.label.get(i);
    if (id === undefined) id = o ? this.nearest(o) : this.lastAssigned;
    if (id === null || id === undefined) {
      // hiç güvenilir gözlem yok (çok kısa açılış): geçici kimlik; ilk büyük kümeyle eşlenir
      if (!this.ids.length) this.ids.push({ voice: null, gender: null, voicedN: 0, anchor: null, anchorN: 0, score: 0 });
      id = 0;
    }
    const x = this.ids[id];
    const ev = this.evidence(id);
    // kimliğin kanıtı yoksa (açılışta tek kısa cümle): cümlenin kendi kanıtı
    const own = ev.n ? null : o ? this.evidenceOf([i]) : null;
    const evScore = ev.n ? ev.score : own ? own.score : 0;
    const known = ev.n > 0 || (own && (own.p20 !== null || o?.emb));
    // Hiç kanıt yoksa (jenerik, alkış, ses henüz gelmedi) karar da yoktur: en beğenilen erkek sesiyle başlanır ve ilk kanıtta düzeltilir.
    // (1.0.1: berabere "kadın" sayılıyordu; alkışla başlayan konuşmalarda erkekler bütün video kadın sesiyle konuştu.)
    const blind = !known || evScore === 0;
    const g = !blind && evScore > 0 ? 'kadin' : 'erkek';
    // sınıflandırıcı kalibre (v3). Olasılık 0,15–0,85 arasındaysa karar "emin değil": ses geçici
    // verilir, ilk emin kanıtla (gerekirse) düzeltilir. Eskiden zayıf ilk karar (TED: 0,66) kilitlenip 6–10 cümle
    // sonra ters çevriliyordu.
    const SURE = 1.73; // logit(0,85)
    const sure = known && Math.abs(evScore) >= SURE;
    if (!x.voice) {
      x.gender = g;
      x.voice = this.freeVoice(g, ev.p20 ?? o?.info?.p20, id);
      x.prov = !sure; // kanıt yok ya da emin değil: geçici ses, ilk emin kanıtla düzeltilir
      x.blind = blind;
      x.decAbs = Math.abs(evScore); // kararın gücü
      x.decN = ev.n;
      this.log.push(['ses', id, x.voice, +evScore.toFixed(2), ev.p20, +ev.pE.toFixed(2), x.prov ? 'geçici' : '']);
    } else if (x.blind && !blind) {
      // Kanıtsız başlanmıştı, ilk kanıt geldi: ilk karar şimdi verilir.
      x.blind = false;
      x.prov = !sure;
      x.decAbs = Math.abs(evScore);
      x.decN = ev.n;
      if (g !== x.gender) {
        x.gender = g;
        x.voice = this.freeVoice(g, ev.p20 ?? o?.info?.p20, id);
        this.log.push(['ilk kanıtla düzeltildi', id, x.voice, +evScore.toFixed(2), ev.n]);
      }
    } else if (x.prov && (sure || (!x.leaned && g !== x.gender && ev.n >= this.o.leanN && Math.abs(evScore) >= Math.max(this.o.lean, x.decAbs)))) {
      // Emin kanıt ya da birkaç cümledir ters yönü gösteren, ilk karardan güçlü kanıt (bir kez): bütün video yanlış cinsiyet, bir kez
      // değişen sesten kötüdür. Kararsız sesler (olasılık 0,15–0,85) eskiden hiç düzelmiyordu.
      if (sure) x.prov = false;
      else x.leaned = true;
      if (g !== x.gender) {
        x.gender = g;
        x.voice = this.freeVoice(g, ev.p20, id);
        this.log.push(['geçici ses düzeltildi', id, x.voice, +evScore.toFixed(2)]);
      }
    } else if (!x.fixedOnce && g !== x.gender && x.decAbs < 1.5 && ev.n >= Math.max(6, 2 * (x.decN || 0)) && Math.abs(evScore) >= SURE) {
      // Zayıf kanıtla verilmiş ilk karar, kişinin çok daha fazla cümlesi birikince açıkça ters çıktıysa bir kez düzeltilir
      // (araştırma: "yeterli konuşmadan sonra karar ver, kilitle; yalnızca güçlü ve süren ters kanıtla değiştir"). Bütün
      // video boyunca yanlış cinsiyet, bir kez değişen sesten daha kötü.
      x.fixedOnce = true;
      x.gender = g;
      x.voice = this.freeVoice(g, ev.p20, id);
      this.log.push(['cinsiyet düzeltildi (birikmiş kanıt)', id, x.voice, +evScore.toFixed(2), ev.n]);
    } else if (g !== x.gender && x.voicedN < this.o.fixLimit && Math.abs(evScore) >= 2.5) {
      x.gender = g;
      x.voice = this.freeVoice(g, ev.p20, id);
      this.log.push(['cinsiyet düzeltildi', id, x.voice, +evScore.toFixed(2)]);
    } else if (!x.lateFixed && g !== x.gender && ev.n >= 8 && Math.abs(evScore) >= 2.2) {
      // Kimlik kayması (talk show): kimliğe açılıştaki karışık cümlelerle güçlü bir karar verilmiş, kimlik sonra
      // başka bir kişinin cümlelerine kaymış (Zendaya bütün video erkek sesiyle). Kimliğin bugünkü üyeleri güçlü ve
      // süren biçimde ters cinsiyeti gösteriyorsa (olasılık ≥ 0,9, ≥ 8 cümle) geç de olsa bir kez düzeltilir.
      x.lateFixed = true;
      x.gender = g;
      x.voice = this.freeVoice(g, ev.p20, id);
      this.log.push(['cinsiyet düzeltildi (kimlik kayması)', id, x.voice, +evScore.toFixed(2), ev.n]);
    }
    x.score = evScore;
    x.voicedN++;
    if (o?.rel) {
      x.anchor = x.anchor || new Float32Array(o.emb.length);
      for (let d = 0; d < o.emb.length; d++) x.anchor[d] += o.emb[d];
      x.anchorN++;
    }
    this.assigned.set(i, id);
    this.lastAssigned = id;
    return x.voice;
  }

  // Kayıt: kimlik başına ses, cinsiyet kanıtı ve (cinsiyet sınıflandırıcılarını sonradan gerçek videolarda
  // karşılaştırabilmek için) kişinin ortalama ses parmak izi.
  get speakers() {
    return this.ids.map((x, id) => {
      const c = this.clusters.find((k) => k.id === id);
      const mem = c ? c.m : [...this.label].filter(([, v]) => v === id).map(([i]) => i);
      const ev = mem.length ? this.evidenceOf(mem) : null;
      let cen = null;
      for (const i of mem) {
        const e = this.obs.get(i).emb;
        if (!e) continue;
        cen = cen || new Float32Array(e.length);
        for (let d = 0; d < e.length; d++) cen[d] += e[d];
      }
      const q = cen ? Math.hypot(...cen) || 1 : 1;
      return { id, voice: x.voice, gender: x.gender, n: x.voicedN, score: +(x.score || 0).toFixed(2), p20: ev?.p20 ?? null, pE: ev ? +ev.pE.toFixed(3) : null, m: mem.length, emb: cen ? Array.from(cen, (v) => +(v / q).toFixed(4)) : null };
    });
  }
}
