// Genel dublaj motoru (altyazı modu ve önden ses modu için tek motor).
//
// Öncelik sırası: senkron > anlamın tamamı > kelimesi kelimesine eksiksizlik > doğal hız.
// Videoya ya da içerik türüne özel kural yoktur; aşağıdaki değişmezler her videoda aynıdır.
//
// Değişmezler:
//  I1 Hesap: her cümle tam olarak bir sonla biter: çaldı / birleşti (sonraki cümleyle birlikte çaldı) /
//     atıldı (nedeni kayıtlı). Sessiz kayıp yoktur.
//  I2 Senkron: bir klip, kendi cümlesinin aralığı içinde başlar: en geç cümle süresinin yarısı geçmeden.
//  I3 Bir kez: hiçbir cümle (kullanıcı geri sarmadıkça) iki kez çalmaz; Türkçe klipler üst üste binmez.
//  I4 Sınırlı borç: çalan Türkçe bir sonraki cümlenin başlangıcını aşacaksa video, aradaki farkı kapatacak
//     kadar (en fazla CFG.dub.videoFloor'a kadar) yumuşakça yavaşlar; borç bitince normal hıza döner.
//  I5 Boşa iş yok: yetişemeyecek cümleye zaman harcanmaz; metni sonraki cümleyle birleştirilir.
//
// Hazırlık sırası teslim süresine göredir (en erken başlayacak, yetişebilecek cümle önce). Yetişip
// yetişemeyeceği, bu makinede ölçülen hazırlık süresinden tahmin edilir (sabit eşik değil).
//
// Sığdırma basamağı (algısal bedeli artan sırayla, her cümlede aynı):
//  1. önündeki sessizliği ödünç al  2. okuma hızını artır (algısal tavana kadar)
//  3. videoyu yavaşlat (borç denetleyicisi)  4. metni anlamı koruyarak kısalt  5. sonraki cümleyle birleştir
//  6. en son: atılır (nedeni kayıtlı)
import { stretch } from './stretch.js';
import { candidates, isNonContent, normalizeEn, srcSyllables, stripTagsTr, syllables } from './shorten.js';
import { CFG, compressPauses, log, nowMs, sleep, stats, trimSilence } from './common.js';
import { normWords } from './text-calib.js';
import { medianF0 } from './pitch.js';
import { SpeakerTracker } from './speakers.js';
import { loadLexicon, speakForeign } from './names.js';

const D = () => CFG.dub;
const ENDED = /[.?!…]["')\]]*$/; // cümle sonu

// Seslendirme süresi modeli (ses başına): 1,0× eşdeğer süre ≈ a + hece × b (b = 1 / hece hızı). Tek bir oran
// kısa kliplerde sabit kenar payı yüzünden yanılıyordu (kısa klipte 4,9, uzunda 5,4 hece/sn ölçülüyordu) ve sesler
// arasında 5,0–5,9 fark var. Önsel: iki sanal ölçüm (ölçüldükçe söner). Ağırlıklı, sönümlü en küçük kareler.
class RateModel {
  constructor(r0, a0) {
    Object.assign(this, { w: 0, sx: 0, sy: 0, sxx: 0, sxy: 0, n: 0 });
    for (const x of [8, 30]) this.add(x, a0 + x / r0);
    this.n = 0;
  }
  add(x, y) {
    const k = 0.95;
    this.w = k * this.w + 1;
    this.sx = k * this.sx + x;
    this.sy = k * this.sy + y;
    this.sxx = k * this.sxx + x * x;
    this.sxy = k * this.sxy + x * y;
    this.n++;
  }
  get b() {
    const mx = this.sx / this.w;
    const my = this.sy / this.w;
    const v = this.sxx / this.w - mx * mx;
    const c = this.sxy / this.w - mx * my;
    return Math.min(1 / 3.5, Math.max(1 / 8, v > 1e-6 ? c / v : 1 / 5.4));
  }
  get a() {
    return Math.min(0.6, Math.max(0, (this.sy - this.b * this.sx) / this.w));
  }
  get rate() {
    return 1 / this.b;
  }
  dur(syl, sp) {
    return (this.a + syl * this.b) / sp;
  }
}
const LEAD = 0.05; // klibi başlatma payı (medya sn; zamanlayıcı adımı 40 ms)

export class DubEngine {
  constructor(S, units, meta) {
    this.S = S;
    this.meta = meta;
    this.units = [];
    this.state = new Map(); // i → { s: 'new'|'working'|'ready'|'merged'|'shed'|'played', clip, into, why }
    this.clock = null;
    this.playing = null; // { i, src, ctxStart, ctxEnd, userRate }
    this.resume = null;
    this.rate = 1; // videoya uygulanan hız çarpanı (borç denetleyicisi)
    this.stopped = false;
    this.spk = new SpeakerTracker(); // konuşmacı kimlikleri: her kişi video boyunca tek ses
    this.lex = null; // İngilizce ad okunuş sözlüğü (names.js)
    loadLexicon().then((l) => (this.lex = l));
    this.obsPending = new Map();
    this.nextUid = 0;
    // Ölçülen maliyetler (bu makinede): hazırlık süresi ≈ a × (1 + 0,1 × kelime). Başlangıç değeri temkinli.
    this.cost = { prepA: 0.6, n: 0 }; // ilk tahmin; ilk birkaç cümlede ölçülenle yer değiştirir
    this.sylRate1x = null; // son ölçülen sesin hece hızı (özet için); tahminler ses başına RateModel ile
    this.rates = new Map(); // ses → RateModel
    this.m = { starts: [], prepMs: [], readyAheadS: [], speeds: [], voices: [], fates: new Map(), merged: 0, shed: 0, slowdowns: 0, rateLog: [], seeks: 0, shortHow: {}, shortEx: [], quality: { full: 0, reduced: 0 }, prepTrace: [], absorbed: 0, fallbackPlays: 0, tries: 0, slowDepthS: 0 };
    this.addUnits(units);
    this.timer = setInterval(() => this.tick(), 40);
    this.loop();
    this.obsLoop();
  }

  // ---------------------------------------------------------------- cümleler
  addUnits(list) {
    const fresh = [];
    for (const x of list) {
      // Birimler başlangıç zamanına göre sıralı tutulur. Önden ses modunda kullanıcı ileri sarıp sonra aradaki
      // (henüz tanınmamış) bölgeye geri dönerse yeni birimler dizinin ortasına gelir; eskiden bunlar son birimle
      // karşılaştırılıp "yinelenen" sayılarak atılıyordu (o bölge hiç seslendirilmiyordu).
      let p = this.units.length;
      while (p > 0 && this.units[p - 1].start > x.start) p--;
      const prev = this.units[p - 1];
      const next = this.units[p];
      const words = normWords(x.text);
      // Aynı bölgenin yeniden tanınması (sarma, döngü, pencere sınırı) atlanır. Tekrar = zamanın en az yarısı zaten
      // tanınmış birimlerle örtülü VE kelimelerin çoğu o birimlerde aynı sırayla geçiyor. Eski kural 0,05 sn'lik çakışma ve
      // kelimelerin yarısının (I, and, so, to…) son üç cümlede geçmesiyle yetiniyordu: denemede bulut
      // tanımanın duyduğu kelimelerin %6,2'sini (vlog'da %16,5) haksız attı ve kapsama ölçütü bunu göstermiyordu.
      if (this.isRepeat(x, words, p)) {
        this.m.dupUnits = (this.m.dupUnits || 0) + 1;
        continue;
      }
      if (prev && x.start < prev.end - 0.05) {
        // Tekrar değil: önceki birimin bitişi şişkin ölçülmüştür (tanıyıcılar son kelimeyi 1 sn, bazen 17 sn uzun
        // verebiliyor); kelime başlangıcı daha güvenilir → öncekinin sonu kırpılır, yeni cümle yerinde kalır.
        this.m.trimmedEnds = (this.m.trimmedEnds || 0) + 1;
        if (x.start > prev.start + 0.15) prev.end = x.start - 0.02;
        else {
          x.start = prev.end + 0.02;
          x.end = Math.max(x.end, x.start + 0.3);
        }
      }
      if (next && x.end > next.start - 0.02) {
        // Araya giren birim sonrakinin üstüne taşıyorsa sonu kırpılır; geriye konuşma kalmıyorsa atlanır.
        if (next.start - x.start < 0.4) {
          this.m.dupUnits = (this.m.dupUnits || 0) + 1;
          continue;
        }
        x.end = next.start - 0.02;
      }
      const u = { start: x.start, end: x.end, text: x.text, turn: !!x.turn, i: p, words, uid: this.nextUid++ };
      // Kullanıcının ileri sararak atladığı aralıkta kalan (tanıyıcının sarmadan sonra teslim ettiği) cümle kayıp değil:
      // "sarma" olarak kaydedilir ve hazırlanmaz.
      const skipped = u.back || (this.skips || []).some(([a, b]) => u.start >= a - 0.2 && u.end <= b + 0.2);
      if (p === this.units.length) {
        this.units.push(u);
        this.state.set(u.i, { s: 'new' });
      } else this.insertAt(p, u);
      if (skipped) {
        this.state.set(u.i, { s: 'shed', why: 'sarma' });
        this.fate(u, 'sarma');
      } else if (isNonContent(u.text)) {
        // ses etiketi ya da yalnızca dolgu: seslendirilmez, orijinal kısılmadan duyulur (kayıp sayılmaz)
        this.state.set(u.i, { s: 'shed', why: 'dolgu' });
        this.fate(u, 'dolgu');
        this.m.nonContent = (this.m.nonContent || 0) + 1;
        if ((this.m.nonContentEx = this.m.nonContentEx || []).length < 30) this.m.nonContentEx.push(u.text.slice(0, 60));
      } else fresh.push(u);
    }
    // Bulut çevirisi: yeni cümleler sırasıyla ön alınır (paketlenip bağlamıyla gider; hazırlıkta çoğu hazır olur).
    // slot: cümleye ayrılan süre (sonraki cümlenin başlangıcına kadar; bilinmiyorsa cümle + kısa duraklama) → hece bütçesi
    // Önden ses modunda cümleler zaten en çok 1–2 dk ilerisi: hemen istenir. Altyazı modunda bütün video birden gelir:
    // yalnız yakındaki cümleler istenir (prefetchNear).
    if (fresh.length && this.aheadTr) this.prefetchMt(fresh);
  }

  prefetchMt(list) {
    for (const u of list) u.mtAsked = true;
    this.S.mt.prefetch?.(list.map((u) => ({ en: normalizeEn(u.text), slot: (this.units[u.i + 1]?.start ?? u.end + 0.3) - u.start })).filter((x) => x.en));
  }

  // Kayan çeviri penceresi: 2 dk içinde istenmemiş cümle kalınca 4 dk ilerisine kadar istenir (paketler dolu kalsın).
  // Neden: altyazı modunda video açılır açılmaz tamamı çevriliyordu; 2 dk izlenen podcast'te 849 satır
  // istenip 34'ü çalındı, DeepL'in aylık hakkının yarısı bir gecede gitti.
  prefetchNear(now) {
    if (!this.S.mt.prefetch || now - (this.lastPrefetchAt ?? -9) < 1 && now >= (this.lastPrefetchAt ?? -9)) return;
    this.lastPrefetchAt = now;
    const open = (u) => !u.mtAsked && ['new', undefined].includes(this.state.get(u.i)?.s);
    const from = now - 5;
    if (!this.units.some((u) => u.start >= from && u.start < now + 120 && open(u))) return;
    this.prefetchMt(this.units.filter((u) => u.start >= from && u.start < now + 240 && open(u)));
  }

  // x birimi, dizide p konumuna girerken zaten tanınmış konuşmanın tekrarı mı?
  isRepeat(x, words, p) {
    if (!words.length) return false;
    const near = this.units.slice(Math.max(0, p - 4), p + 3).filter((v) => v.start < x.end && v.end > x.start);
    if (!near.length) return false;
    const covered = near.reduce((s, v) => s + Math.min(v.end, x.end) - Math.max(v.start, x.start), 0);
    if (covered < 0.5 * Math.max(0.1, x.end - x.start)) return false;
    // en uzun ortak alt dizi (sıra korunur)
    const old = near.flatMap((v) => v.words);
    let row = new Array(old.length + 1).fill(0);
    for (const w of words) {
      const nx = [0];
      for (let k = 1; k <= old.length; k++) nx[k] = w === old[k - 1] ? row[k - 1] + 1 : Math.max(row[k], nx[k - 1]);
      row = nx;
    }
    return row[old.length] / words.length >= 0.6;
  }

  // Birleşmiş cümlenin çevirisi: parçaların hepsi bulut önbelleğindeyse onların çevirileri birleştirilir (yeniden istek
  // yok); değilse birleşik metin çevrilir.
  async translateUnit(u, en, slack = Infinity) {
    const parts = u.mergedFrom?.length ? [u.text, ...u.mergedFrom.map((k) => this.units[k]?.text || '')] : null;
    if (parts && this.S.mt.cached) {
      const trs = parts.map((t) => this.S.mt.cached(normalizeEn(t)));
      if (trs.every(Boolean)) {
        this.m.cloudJoined = (this.m.cloudJoined || 0) + 1;
        return trs.join(' ');
      }
    }
    // Süreye göre bekleme: bulutu ancak cümlenin payı kadar bekle; pay yoksa hiç bekleme
    // (önbellekte yoksa hemen cihazdaki çevirmen). Pay, tahmini hazırlık süresi (çeviri + ses) düşülmüş kalan zamandır.
    const waitMs = slack === Infinity ? undefined : Math.max(0, 600 + slack * 1000 * 0.5);
    return this.S.mt.fn(en, { waitMs, slot: this.slotOf ? this.slotOf(u) : undefined });
  }

  // Dizinin ortasına ekleme: sonraki birimlerin sıra numarası bir kayar; numaraya bağlı bütün kayıtlar
  // (durum, akıbet, birleşme listeleri, çalan klip) birlikte güncellenir. Yalnızca sarma sonrası nadir yol.
  insertAt(p, u) {
    const shift = (i) => (i >= p ? i + 1 : i);
    this.units.splice(p, 0, u);
    this.units.forEach((v, k) => {
      v.i = k;
      if (v !== u && v.mergedFrom) v.mergedFrom = v.mergedFrom.map(shift);
    });
    const state = new Map();
    for (const [i, st] of this.state) {
      if (st.into !== undefined) st.into = shift(st.into);
      state.set(shift(i), st);
    }
    state.set(p, { s: 'new' });
    this.state = state;
    const fates = new Map();
    for (const [i, f] of this.m.fates) fates.set(shift(i), f);
    this.m.fates = fates;
    if (this.playing) this.playing.i = shift(this.playing.i);
    if (this.resume) this.resume.i = shift(this.resume.i);
    for (const list of [this.m.starts, this.m.prepTrace, this.m.voices]) for (const r of list) r.i = shift(r.i);
  }

  st(u) {
    return u.start;
  }

  // Cümleye ayrılan süre: sonraki cümlenin başlangıcına kadar (henüz bilinmiyorsa cümle + kısa duraklama).
  slotOf(u) {
    const n = this.nextLive(u.i);
    return (n ? n.start : u.end + 0.35) - u.start;
  }

  // i'den sonraki, öncekine katılmamış ilk cümle (öncekine katılan cümlenin süresi önceki klibe aittir).
  nextLive(i) {
    let j = i + 1;
    for (; j < this.units.length; j++) {
      const st = this.state.get(j);
      if (!(st?.s === 'merged' && st.into < j)) break;
    }
    return this.units[j];
  }

  rateFor(voice) {
    const k = voice || CFG.voice;
    if (!this.rates.has(k)) this.rates.set(k, new RateModel(D().sylRatePrior, 0.15));
    return this.rates.get(k);
  }

  // Başlangıç bekletmesinin üst sınırı: kısa videoda (Shorts, < 90 sn) 15 sn beklemek videonun dörtte biri → 5 sn.
  holdMaxS() {
    const d = this.clock?.vdur;
    return d && d < 90 ? Math.min(5, D().holdMax) : D().holdMax;
  }

  // I2: klip en geç cümle süresinin yarısı geçmeden başlamalı.
  deadline(u) {
    return this.latestPlayable(u);
  }

  predPrep(u, extraWords = 0) {
    return this.cost.prepA * (1 + 0.1 * ((u.text2 || u.text).split(/\s+/).length + extraWords));
  }

  feasible(u, now) {
    // Başlangıç bekletmesi sürerken bekletme penceresindeki cümleler her zaman yetişir: video onlar hazır olana kadar
    // bekliyor (zaman ilerlemiyor). Eskiden geri sarılan uzun cümle "yetişmez" sayılıp atılıyordu.
    const h = this.hold;
    if (h?.phase === 'holding' && this.st(u) >= h.t0 - 0.2 && this.st(u) < h.t0 + D().holdSec + 2) return true;
    return now + this.predPrep(u) <= this.deadline(u);
  }

  // Kayıt zamanı içerik konumudur (reklam sırasında reklamın saati değil): unitFates aralığı bozulmasın.
  fate(u, why) {
    if (!this.m.fates.has(u.i)) this.m.fates.set(u.i, { why, at: +(this.contentNow() ?? this.mediaNow()).toFixed(1) });
  }

  // Atma (I1): cümle atılırsa, ona daha önce birleşmiş cümleler de çalmamış olur; onların sonu "birleşti"
  // olarak kalmaz, aynı nedenle "atıldı" olur (yoksa kapsama olduğundan yüksek görünür).
  shedUnit(u, why) {
    const st = this.state.get(u.i);
    st.s = 'shed';
    st.why = why;
    this.m.shed++;
    this.fate(u, why);
    const at = this.m.fates.get(u.i).at;
    for (const j of u.mergedFrom || []) this.m.fates.set(j, { why, at });
  }

  // I5: yetişemeyecek cümlenin metni sonraki cümleye eklenir (aynı konuşma akışında ve konuşulabilir
  // uzunlukta kalıyorsa). Sonraki cümle henüz bilinmiyorsa bekler; son tarih geçerse atılır.
  mergeOrShed(u, now, lateWhy = null) {
    const st = this.state.get(u.i);
    const n = this.nextLive(u.i);
    const text = u.text2 || u.text;
    const chainStart = u.chainStart ?? u.start; // birleşik zincirin ilk cümlesi (zincir sınırsız uzamasın)
    const words = text.split(/\s+/).length;
    // Birleştirme yalnızca işe yarıyorsa: aynı akışta, konuşulabilir uzunlukta ve birleşik cümle yetişebiliyorsa.
    const ok =
      n &&
      !n.turn &&
      n.start - u.end <= D().mergeGap &&
      n.end - chainStart <= D().mergeMaxSec &&
      (this.state.get(n.i)?.s === 'new' || this.state.get(n.i)?.s === 'ready') &&
      now + this.predPrep(n, words) <= this.deadline(n) &&
      this.mergedFits(text, n);
    if (ok) {
      // Sonraki cümle zaten hazırsa birleşik metinle yeniden hazırlanır (zaman yetiyor: yukarıdaki koşul). Eski
      // klibi yedek kalır: yenisi yetişmezse eskisi çalar (bir yerine iki cümle kaybedilmez).
      const ns = this.state.get(n.i);
      if (ns.s === 'ready') this.state.set(n.i, { s: 'new', fallback: ns.clip });
      n.text2 = text + ' ' + (n.text2 || n.text);
      n.chainStart = chainStart;
      n.mergedFrom = [...(u.mergedFrom || []), u.i, ...(n.mergedFrom || [])];
      st.s = 'merged';
      st.into = n.i;
      this.m.merged++;
      this.logDecision(u, now, 'birleşti', { n: n.i });
      this.fate(u, 'birleşti');
      return;
    }
    // Birleşemiyorsa "zararsızsa dene": son tarih henüz geçmediyse ve hazırlığı sonraki cümlenin kendi son
    // tarihine yetişmesini tehlikeye atmıyorsa yine hazırlanır. Klip ancak son tarihten önce hazır olursa çalar
    // (I2 değişmez); olmazsa atılır. Tahmin karamsarsa cümle kurtulur, iyimserse yalnızca boş bir hazırlık olur.
    if (D().tryAnyway && !lateWhy && !u.tryAnyway && now < this.deadline(u) - LEAD && this.queueFeasible(now + this.predPrep(u), u.i)) {
      u.tryAnyway = true;
      this.m.tries++;
      return;
    }
    // Sonraki cümle henüz tanınmadıysa (önden ses modunda tanıyıcı o bölgeye gelmediyse) karar beklenir:
    // ardılı mergeGap içinde başlayabilir.
    const asrBehind = !n && this.aheadTr && this.aheadTr.cursor !== null && this.aheadTr.cursor < u.end + D().mergeGap;
    if (asrBehind && !lateWhy) return;
    if (n || now > this.deadline(u) || lateWhy) {
      const why = lateWhy || (n ? (n.turn ? 'konuşmacı değişti' : !this.mergedFits(text, n) ? 'sığmadı' : 'birleşemedi') : 'yetişmedi');
      this.logDecision(u, now, why, { n: n?.i });
      this.shedUnit(u, why);
    }
  }

  // Karar anı kaydı (kendi kayıtlarımızdan öğrenmek için): kararın verildiği andaki bilgiler, sonuç ayrıca unitFates'te.
  logDecision(u, now, what, extra = {}) {
    if (!this.m.dec) this.m.dec = [];
    if (this.m.dec.length >= 600) return;
    this.m.dec.push({ i: u.i, what, t: +now.toFixed(2), st: +this.st(u).toFixed(2), dl: +(this.deadline(u) - now).toFixed(2), pp: +this.predPrep(u).toFixed(2), w: (u.text2 || u.text).split(/\s+/).length, slot: +this.slotOf(u).toFixed(2), m: u.mergedFrom?.length || 0, ...extra });
  }

  // Hazırlık sırayla yapılır: araya ek bir iş girerse (start = o işin bittiği an) sıradaki hazırlanmamış cümlelerin
  // hepsi yine kendi son tarihine yetişiyor mu? (Teslim süresi sırası; ilk birkaç cümle yeterli.)
  queueFeasible(start, afterI) {
    let t = start;
    let k = 0;
    for (const v of this.units) {
      if (v.i <= afterI || this.state.get(v.i).s !== 'new') continue;
      t += this.predPrep(v);
      if (t > this.deadline(v)) return false;
      if (++k >= 6) break;
    }
    return true;
  }

  // Birleşik metin, sonraki cümlenin süresine (hız tavanı + video yavaşlatma payı + kısaltma payı) sığar mı?
  // Sığmayan birleştirme sonraki cümleleri de taşırır; anlamın bir kısmını kaybetmekten daha kötüdür (senkron önce).
  mergedFits(text, n) {
    // Ölçüm yoksa (ilk cümleler) önsel değerler: bu seslerde ölçülen tipik konuşma hızı ve TR/EN hece oranı.
    const enSyl = srcSyllables(text + ' ' + (n.text2 || n.text));
    const voice = this.lastVoice || CFG.voice;
    const trDur = this.rateFor(voice).dur(enSyl * (this.trEnRatio || D().trEnPrior), this.speedCap(voice));
    const room = this.slotOf(n) / D().videoFloor;
    return trDur * D().condenseGain <= room;
  }

  // Hazır bir klibin en geç başlayabileceği an. Senkron önceliği birinci olduğu için: konuşmanın başlangıcından
  // en fazla maxLate saniye sonra (ve cümlenin yarısı geçmeden). Daha geç olacaksa metin sonrakiyle birleşir.
  latestPlayable(u) {
    const slot = this.slotOf(u);
    // Deneme seçeneği (CFG.dub.lateLong ya da adreste #dublaj-latelong): uzun cümlede (aralık ≥ longSlot) konuşmacı
    // daha uzun süre konuşacağı için Türkçe en fazla maxLateLong sn geç başlayabilir (yine cümlenin yarısını geçmeden).
    let cap = this.lateLongOn() && slot >= D().longSlot ? D().maxLateLong : D().maxLate;
    if (this.sameSpeakerCont(u)) cap = Math.max(cap, D().maxLateSame);
    return this.st(u) + Math.min(cap, Math.max(0.3, D().lateFrac * slot));
  }

  // Cümle, son çalan klibin konuşmacısının süren konuşması mı? (Sesi belli olmayan, hazırlanmamış cümlede hayır:
  // konuşmacı değişiyorsa geciken Türkçe yeni konuşmacının sözünün üstüne biner.)
  sameSpeakerCont(u) {
    if (u.turn || (this.S.flags || '').includes('strictsync') || !this.lastPlayedVoice) return false;
    const v = this.state.get(u.i)?.clip?.voice;
    return !!v && v === this.lastPlayedVoice;
  }

  lateLongOn() {
    return D().lateLong || (this.S.flags || '').includes('latelong');
  }

  // ---------------------------------------------------------------- hazırlık döngüsü
  async loop() {
    while (!this.stopped) {
      const now = this.contentNow();
      if (now === null) {
        await sleep(150);
        continue;
      }
      this.prefetchNear(now);
      const u = this.pick(now);
      if (!u) {
        this.evict(now);
        await sleep(80);
        continue;
      }
      const st = this.state.get(u.i);
      st.s = 'working';
      const t0 = performance.now();
      try {
        const clip = await this.prepare(u, now);
        const sec = (performance.now() - t0) / 1000;
        // maliyet modeli: hazırlık süresi / (1 + 0,1 × kelime), üstel ortalama
        const words = (u.text2 || u.text).split(/\s+/).length;
        // Aykırı ölçüm tahmini ele geçirmesin: oturumun ilk hazırlığı soğuktur (ölçülen 2–7 sn; olağan ~1 sn) ve
        // tanıyıcıyla GPU'yu paylaşan hazırlıklar birkaç kat uzar. Eskiden ilk ölçüm önsel değerin yerine
        // geçiyordu; sonraki cümleler "yetişmez" sayılıp boşuna atılıyordu. Artık her ölçüm (ilki dahil) üstel
        // ortalamaya girer ve tek ölçüm en fazla mevcut tahminin 3 katı sayılır (makine gerçekten yavaşsa
        // tahmin birkaç ölçümde yine yükselir).
        this.cost.prepA = 0.8 * this.cost.prepA + 0.2 * Math.min(sec / (1 + 0.1 * words), 3 * this.cost.prepA);
        this.cost.n++;
        // hazırlık sürerken sarma/birleşme oldu (durum değişti ya da durum kaydı yenilendi): sonuç kullanılmaz
        if (st.s !== 'working' || this.state.get(u.i) !== st) continue;
        st.s = 'ready';
        st.clip = clip;
        this.restaleNext(u);
        this.m.prepMs.push(sec * 1000);
        const at = this.contentNow() ?? this.mediaNow(); // reklam sırasında içerik konumu
        this.m.readyAheadS.push(this.st(u) - at);
        if (this.m.prepTrace.length < 200) this.m.prepTrace.push({ i: u.i, st: +this.st(u).toFixed(1), readyAt: +at.toFixed(1), ms: Math.round(sec * 1000), q: clip.q, merged: u.mergedFrom?.length || 0, ...(u.prepParts || {}) });
      } catch (e) {
        log('hazırlanamadı', u.i, e);
        if (this.state.get(u.i) === st && st.s === 'working') this.shedUnit(u, 'hata');
      }
    }
  }

  // Bu klip, sonraki cümlenin hazırlanırken varsaydığından daha fazla taşıyorsa (ör. birleştirme sonrası yeniden
  // hazırlandı) sonraki cümle doğru bütçeyle yeniden hazırlanır — yetişebiliyorsa.
  restaleNext(u) {
    const n = this.nextLive(u.i);
    const ns = n && this.state.get(n.i);
    if (!ns || ns.s !== 'ready') return;
    const over = Math.max(0, (this.plannedEnd(u.i) ?? 0) - this.st(n));
    if (over > ns.clip.carry + 0.3 && this.feasible(n, this.contentNow() ?? 0)) {
      this.state.set(n.i, { s: 'new', fallback: ns.clip }); // yenisi yetişmezse eski klip çalar
      this.m.restaled = (this.m.restaled || 0) + 1;
    }
  }

  // Teslim süresine göre sıradaki iş: sıradaki (oynatma konumundan sonraki) cümlelerden yetişebilen ilk
  // cümle. Yetişemeyenler birleştirilir ya da atılır (I5).
  pick(now) {
    if (this.settleUntil && nowMs() < this.settleUntil) return null; // sarma oturuyor
    for (const u of this.units) {
      const st = this.state.get(u.i);
      if (st.s !== 'new') continue;
      if (this.st(u) > now + CFG.lookahead) return null;
      if (!u.tryAnyway && !this.feasible(u, now)) {
        this.mergeOrShed(u, now);
        if (u.tryAnyway) return u; // birleşemedi; zararsız olduğu için yine de deneniyor
        if (st.s === 'new') return null; // sonraki cümle bekleniyor
        continue;
      }
      if (u.tryAnyway && now >= this.deadline(u) - LEAD) {
        this.mergeOrShed(u, now, 'yetişmedi');
        continue;
      }
      // Cümle sonuyla bitmeyen birim: cümlenin devamı henüz tanınmadıysa (önden ses modunda tanıyıcı oraya
      // gelmediyse) ve pay varsa beklenir; devamı gelince bütün cümle birlikte çevrilir.
      if (D().sentenceJoin && !ENDED.test((u.text2 || u.text).trim()) && !this.units[u.i + 1] && this.aheadTr && this.aheadTr.cursor !== null && this.aheadTr.cursor < u.end + 1.5 && this.deadline(u) - now - this.predPrep(u) > 2) return null;
      return u;
    }
    return null;
  }

  // Hazırlık: ses, çeviri, sığdırma. Kalite düzeyi kalan paya (slack) göre seçilir.
  async prepare(u, now, depth = 0) {
    // Cümle bütünlüğü: birim cümle sonuyla bitmiyorsa ve hemen ardından (aynı konuşmacı, kısa ara) cümlenin devamı
    // geliyorsa, devam birimleri bu klibe katılır; çevirmen bütün cümleyi görür. (Önce yetişebilirlik denetlenir.)
    if (depth === 0 && D().sentenceJoin) {
      let lastEnd = u.end;
      let n = this.nextLive(u.i);
      while (
        n &&
        !n.turn &&
        !ENDED.test((u.text2 || u.text).trim()) &&
        n.start - lastEnd <= D().sentenceGap &&
        n.end - (u.chainStart ?? u.start) <= D().sentenceMaxSec &&
        ['new', 'ready'].includes(this.state.get(n.i)?.s) &&
        now + this.predPrep(u, (n.text2 || n.text).split(/\s+/).length) <= this.deadline(u)
      ) {
        this.state.set(n.i, { s: 'merged', into: u.i });
        u.text2 = (u.text2 || u.text) + ' ' + (n.text2 || n.text);
        u.mergedFrom = [...(u.mergedFrom || []), ...(n.mergedFrom || []), n.i];
        lastEnd = n.end;
        this.m.sentenceJoins = (this.m.sentenceJoins || 0) + 1;
        n = this.nextLive(u.i);
      }
    }
    const text = u.text2 || u.text;
    const en = normalizeEn(text);
    const slack = this.deadline(u) - now - this.predPrep(u);
    // Tanıyıcı oynatmanın gerisine düşmek üzereyse (payı kendi ölçülen pencere süresinin iki katından az) ses
    // analizi atlanır: işlemci tanıyıcıya kalır. Genel kural: önce metin, sonra ses rengi.
    const tr0 = this.aheadTr;
    const asrLow = tr0 && tr0.cursor !== null && tr0.cursor - now < 2 * (tr0.costF || 2);
    const q = slack > D().fullQualitySlack && !asrLow ? 'full' : 'reduced';
    this.m.quality[q]++;
    const tMt = performance.now();
    let mtMs = 0;
    const [voice, tr] = await Promise.all([
      this.voiceFor(u, q),
      this.translateUnit(u, en, slack).then((x) => {
        mtMs = performance.now() - tMt;
        return stripTagsTr(x);
      }),
    ]);
    u.prepParts = { mt: Math.round(mtMs), voice: Math.round(performance.now() - tMt) };

    // Bütçe: cümleye ayrılan süre − önceki klibin planlanan taşması + önündeki sessizlikten ödünç.
    const slot = this.slotOf(u);
    const prevEnd = this.prevPlannedEnd(u.i);
    const carry = prevEnd === null ? 0 : Math.max(0, prevEnd - this.st(u));
    const gapOrig = u.i ? u.start - this.units[u.i - 1].end : 0.3; // önceki (orijinal) konuşmanın bitişinden bu yana
    // Arada atılmış/birleşmiş cümle varsa onun orijinal konuşması duyulmaktadır: ödünç alınacak sessizlik iki
    // ölçünün küçüğüdür (Türkçe, süren orijinal konuşmanın içine erken girmesin).
    const skipped = prevEnd !== null && u.i > 0 && this.plannedEnd(u.i - 1) === null;
    const gapBefore = prevEnd === null ? gapOrig : skipped ? Math.min(gapOrig, this.st(u) - prevEnd) : this.st(u) - prevEnd;
    const early = Math.max(0, Math.min(D().borrowMax, gapBefore - 0.15));
    // Geç başlama seçeneği açıksa: klip hazırlık bitince başlayabilecek (cümle başından lateBy sn sonra); bütçe buna
    // göre kısalır ki sonraki cümleye taşmasın.
    const lateBy = this.lateLongOn() ? Math.max(0, now + this.predPrep(u) - this.st(u)) : 0;
    const budget = Math.max(0.4, slot - Math.max(carry, lateBy) - 0.08);
    // Borç payı (I4): video en fazla videoFloor'a yavaşlarsa kazanılan süre.
    // (Video hızı saniyede en çok rateSlew değişir: tam yavaşlamaya ~1 sn'de ulaşır; o yüzden pay aralığın tamamı
    // üzerinden değil, rampa payı düşülerek sayılır. Eskiden iyimser sayılıyor, kısaltma gerektiği halde denenmiyordu.)
    const debtRoom = Math.max(0, (1 - D().videoFloor) * (slot - (1 - D().videoFloor) / D().rateSlew / 2));

    const cap = this.speedCap(voice);
    const model = this.rateFor(voice);
    const est = (t, sp) => model.dur(syllables(t), sp);
    let chosen = { tr, how: 'asıl' };
    let speed = CFG.baseSpeed;
    const fitsAt = (t) => {
      const d = est(t, CFG.baseSpeed);
      if (d === null) return { ok: true, sp: CFG.baseSpeed };
      const need = (CFG.baseSpeed * d) / (budget + early);
      const sp = Math.max(CFG.baseSpeed, Math.min(cap, need * 1.02));
      return { ok: est(t, sp) <= budget + early + debtRoom, sp, over: est(t, sp) - (budget + early) };
    };
    let f = fitsAt(tr);
    speed = f.sp;
    if (!f.ok) {
      // 4. adım: anlamı koruyarak kısalt (tahminle seç, yalnızca seçileni seslendir)
      const fits = (c) => fitsAt(c.tr).ok;
      // kısaltma adayları cihazdaki çevirmenle (bulut kotası asıl çeviriye kalsın)
      const cands = await candidates(en, tr, (x) => (this.S.mt.quick || this.S.mt.fn)(x), (list) => list.slice(1).some(fits));
      const rest = cands.slice(1);
      const pick = rest.find(fits) || rest.sort((a, b) => syllables(a.tr) - syllables(b.tr))[0];
      if (pick && syllables(pick.tr) < syllables(tr)) {
        chosen = pick;
        f = fitsAt(pick.tr);
        speed = f.sp;
        this.m.shortHow[pick.how] = (this.m.shortHow[pick.how] || 0) + 1;
        if (this.m.shortEx.length < 40) this.m.shortEx.push({ en: text, from: tr, to: pick.tr, how: pick.how });
      }
    }
    // Tek seslendirme; tahmin tutmadıysa (ilk cümlelerde) bir kez daha, gereken hızla.
    // seslendirilen metinde İngilizce ad ve kısaltmalar Türkçe okunuşla (altyazı ve kayıtta yazılış korunur)
    const say = (t) => speakForeign(t, en, this.lex);
    let r = await this.S.synth(say(chosen.tr), speed, voice);
    const trim = this.S.subsOnly ? (x) => x : (x, sr) => compressPauses(trimSilence(x, sr), sr);
    let audio = trim(r.audio, r.sr);
    let dur = audio.length / r.sr;
    const learn = () => {
      const syl = syllables(chosen.tr);
      if (syl >= 2 && dur > 0.2) {
        model.add(syl, dur * speed);
        this.sylRate1x = model.rate;
      }
    };
    learn();
    const target = budget + early;
    if (dur > target * 1.05 && speed < cap - 0.01) {
      speed = Math.min(cap, ((speed * dur) / target) * 1.02);
      r = await this.S.synth(say(chosen.tr), speed, voice);
      audio = trim(r.audio, r.sr);
      dur = audio.length / r.sr;
      learn();
    }
    // Ses düzeyi karşılaştırması: Türkçe klibin konuşma düzeyi ile orijinal konuşmanın düzeyi (dB, kısma öncesi)
    const lvl = (x, sr) => {
      const n = Math.round(sr * 0.05);
      const fr = [];
      for (let i = 0; i + n <= x.length; i += n) {
        let s = 0;
        for (let j = i; j < i + n; j++) s += x[j] * x[j];
        fr.push(s / n);
      }
      const top = fr.sort((a, b) => b - a).slice(0, Math.max(1, Math.round(fr.length * 0.5)));
      return 10 * Math.log10(top.reduce((a, b) => a + b, 0) / top.length + 1e-12);
    };
    const A = this.S.ahead;
    const ast = A && A.streamAt?.(u.start + 0.1);
    const oEnd = Math.min(u.end, u.start + 8);
    const orig = ast && A.coverage(ast, u.start) >= oEnd - 0.05 ? lvl(A.slice(ast, u.start, oEnd), 16000) : null;
    let trDb = lvl(audio, r.sr);
    if (!Number.isFinite(trDb)) {
      // 50 ms'den kısa (boş) ses: hangi metinde olduğunu kaydet (altyazılı podcastte bir klipte görüldü)
      if ((this.m.emptyAudio = this.m.emptyAudio || []).length < 20) this.m.emptyAudio.push({ i: u.i, en: en.slice(0, 80), tr: chosen.tr.slice(0, 80), n: audio.length });
      trDb = -60;
    }
    // Uyarlamalı kısma: kısılmış orijinal, Türkçenin duckGapDb altında kalsın. Orijinalin duyulan düzeyi kullanıcının
    // ses ayarıyla (video.volume) ölçeklenir.
    // (Türkçe de kaydırıcıyla ölçeklendiği için iki ses arasındaki farkı yalnızca YouTube'un video başına ses
    // normalleştirmesi değiştirir: video.volume / kaydırıcı.)
    const sv = this.clock?.sv > 0 ? this.clock.sv : null;
    const uv = this.clock?.uvol > 0 ? 20 * Math.log10(sv ? Math.min(1, this.clock.uvol / sv) : this.clock.uvol) : 0;
    const duckIn = { trDb, orig, uv }; // düzey çalma anında hesaplanır: izleyici "Orijinal ses"i değiştirince hazır cümleler de hemen uyar
    const duckDb = -20 * Math.log10(Math.max(1e-3, this.duckFor(duckIn)));
    if ((this.m.levels = this.m.levels || []).length < 300) this.m.levels.push([+trDb.toFixed(1), orig === null ? null : +orig.toFixed(1), +duckDb.toFixed(1), +uv.toFixed(1)]);
    const enS = srcSyllables(en);
    if (enS >= 4) this.trEnRatio = this.trEnRatio ? 0.9 * this.trEnRatio + 0.1 * (syllables(chosen.tr) / enS) : syllables(chosen.tr) / enS;
    const useEarly = Math.min(early, Math.max(0, dur - budget));
    // Taşmayı hazırlık anında çöz: bu klip video en fazla yavaşlasa bile sonraki cümlenin son tarihini (I2)
    // aşacaksa sonraki cümle çalma anında "geç" diye düşecektir. Aynı konuşma akışındaysa (konuşmacı değişmiyor,
    // ara kısa, birleşik uzunluk sınırda) sonraki cümle şimdiden bu klibe katılır: iki aralık tek bütçe ve
    // birleşik metin bir kez daha sığdırılır. Yetişmeyecekse katılmaz (taşma kalır).
    const n = this.nextLive(u.i);
    const ns = n && this.state.get(n.i);
    const endMin = this.st(u) - useEarly + carry + dur * D().videoFloor;
    const nowC = this.contentNow() ?? now;
    if (
      D().absorbNext &&
      depth === 0 &&
      n &&
      (ns.s === 'new' || ns.s === 'ready') &&
      !n.turn &&
      endMin > this.deadline(n) &&
      n.start - u.end <= D().mergeGap &&
      n.end - (u.chainStart ?? u.start) <= D().mergeMaxSec &&
      nowC + this.predPrep(u, (n.text2 || n.text).split(/\s+/).length) <= this.deadline(u) &&
      this.queueFeasible(nowC + this.predPrep(u, (n.text2 || n.text).split(/\s+/).length), n.i)
    ) {
      this.state.set(n.i, { s: 'merged', into: u.i });
      u.text2 = text + ' ' + (n.text2 || n.text);
      u.mergedFrom = [...(u.mergedFrom || []), ...(n.mergedFrom || []), n.i];
      this.m.absorbed++;
      return this.prepare(u, nowC, depth + 1);
    }
    const buffer = this.S.ctx.createBuffer(1, audio.length, r.sr);
    buffer.copyToChannel(audio, 0);
    this.m.speeds.push(speed);
    this.logDecision(u, now, 'hazırlandı', { q, slack: +slack.toFixed(2), carry: +carry.toFixed(2), budget: +budget.toFixed(2), est: +est(chosen.tr, speed).toFixed(2), dur: +dur.toFixed(2), speed: +speed.toFixed(2), cap: +cap.toFixed(2), how: chosen.how, overNext: n ? +(endMin - this.st(n)).toFixed(2) : null });
    return { tr: chosen.tr, how: chosen.how, buffer, dur, speed, slot, voice, early: useEarly, carry, q, en, duckIn, mergedFrom: [...(u.mergedFrom || [])] };
  }

  // Algısal hız tavanı: Türkçe hece/sn üst sınırı, bu sesin ölçülen doğal hızına bölünür.
  speedCap(voice = this.lastVoice) {
    return Math.max(CFG.baseSpeed, Math.min(D().speedCapMax, D().maxSylPerSec / this.rateFor(voice).rate));
  }

  // Önceki cümlenin klibi (hazırsa) hangi medya zamanında biter (planlanan; video yavaşlaması hariç).
  // Atılmış ya da sonrakine birleşmiş cümlenin klibi (durumda kalsa bile) çalmayacaktır: sayılmaz.
  plannedEnd(i) {
    if (i < 0) return null;
    const st = this.state.get(i);
    if (!st?.clip || st.s === 'shed' || st.s === 'merged') return null;
    const u = this.units[i];
    return this.st(u) - st.clip.early + Math.max(0, st.clip.carry) + st.clip.dur;
  }

  // i. cümleden önce gerçekten çalacak (ya da çalmış) son klibin bitişi. Aradaki atılmış/birleşmiş cümleler
  // atlanır: ör. B, C'ye birleştiyse C'nin bütçesini B'nin (çalmayacak) klibi değil A'nın taşması belirler.
  prevPlannedEnd(i) {
    for (let j = i - 1; j >= 0 && j >= i - 4; j--) {
      const s = this.state.get(j).s;
      if (s === 'shed' || s === 'merged') continue;
      return this.plannedEnd(j);
    }
    return null;
  }

  // Ses seçimi. Kalite "reduced" ise analiz yapılmaz: mevcut konuşmacının sesi (konuşmacı değişim işareti
  // varsa sıradaki ses). Böylece pay azken hazırlık kısalır.
  // Bir cümlenin ses parmak izi ve perdesi (önden ses kapsıyorsa). Konuşmacı takipçisine verilir; ileriki cümleler de
  // arka planda gözlendiği için kimlik kararı gelecekteki cümleleri de görür.
  observeUnit(u, noEmb = false) {
    if (this.spk.obs.has(u.uid)) return Promise.resolve();
    if (this.obsPending.has(u.uid)) return this.obsPending.get(u.uid);
    const run = (async () => {
      const A = this.S.ahead;
      const a = u.start;
      const b = Math.min(u.end, a + 6);
      const st = A && b - a > 0.3 && A.streamAt(a + 0.1);
      let info = null;
      let emb = null;
      if (st && A.coverage(st, a) >= b - 0.05) {
        const pcm = A.slice(st, a, b);
        info = medianF0(pcm);
        if (!noEmb && b - a >= 0.6 && this.S.embed) emb = await this.S.embed(pcm).catch(() => null);
      } else if (!noEmb && b - a > 0.6) return; // ses henüz yok: sonra yeniden denenir (çok kısa cümle beklenmez: kanıtı zaten zayıf)
      this.spk.observe(u.uid, emb ? Float32Array.from(emb) : null, info, b - a, u.start, u.end);
    })().finally(() => this.obsPending.delete(u.uid));
    this.obsPending.set(u.uid, run);
    return run;
  }

  // Arka plan gözlem döngüsü: oynatma konumundan itibaren önden sesi gelmiş cümleleri sırayla gözlemler.
  async obsLoop() {
    while (!this.stopped) {
      const now = this.contentNow();
      let did = false;
      if (now !== null && this.S.embed) {
        for (const u of this.units) {
          if (u.end < now - 5 || this.spk.obs.has(u.uid) || this.obsPending.has(u.uid)) continue;
          if (u.start > now + CFG.lookahead + 30) break;
          const A = this.S.ahead;
          const st = A && A.streamAt(u.start + 0.1);
          if (!st || A.coverage(st, u.start) < Math.min(u.end, u.start + 6) - 0.05) continue;
          await this.observeUnit(u);
          did = true;
          break;
        }
      }
      await sleep(did ? 30 : 400);
    }
  }

  async voiceFor(u, q) {
    if (CFG.forceVoice) return CFG.forceVoice; // kullanıcı tek ses seçti
    // Kimlik kararı için cümlenin kendisi ve önden sesi gelmiş ileriki ~30 sn'lik cümleler gözlenmiş olmalı.
    // (gömme birkaç ms sürer; aceleli hazırlıkta da alınır, yoksa açılış cümlesi kimliksiz kalıyordu)
    if (!this.spk.obs.has(u.uid)) await this.observeUnit(u);
    // Cümlenin sesi henüz gelmediyse (altyazı modunda açılışta önden ses birkaç saniye geç başlıyor) pay elverdiği
    // kadar (en çok 3 sn) beklenir: kanıtsız seçilen ses kişinin ilk cümlelerine yanlış (çoğu kez karşı cinsten) ses
    // veriyordu. Bekletme sırasında bu bekleme bekletmeyi uzatır, oynatmayı değil.
    // (Yalnızca önden ses yakalanıyorsa ve ses modeli varsa: yakalama yoksa beklemek her cümleyi geciktirirdi.)
    // Yalnızca henüz hiç konuşmacı tanınmamışsa beklenir (tanınmış biri varsa cümle en yakın/önceki kişiye atanır);
    // oturum boyunca toplam bekleme en çok 4 sn (ölçüm: altyazı modunda her cümle ayrı ayrı 6 sn bekleyince
    // açılış bekletmesi 15 sn sınırına takılıyordu).
    if (!this.spk.obs.has(u.uid) && this.S.ahead && this.S.embed && !this.spk.rel.length && (this.m.voiceWaitMs || 0) < 4000) {
      const t0 = nowMs();
      const cn = this.contentNow();
      let budget = Math.min(3000, cn === null ? 0 : (this.deadline(u) - cn - this.predPrep(u) - 0.5) * 1000);
      // açılış bekletmesi sürüyorsa (video duruyor) bekletmenin kalan süresi kadar beklenebilir
      if (this.hold?.phase === 'holding') budget = Math.max(budget, Math.min(4000, this.holdMaxS() * 1000 - (nowMs() - this.hold.since) - 2000));
      budget = Math.min(budget, 4000 - (this.m.voiceWaitMs || 0));
      while (!this.stopped && !this.spk.obs.has(u.uid) && nowMs() - t0 < budget) {
        await sleep(150);
        await this.observeUnit(u);
      }
      this.m.voiceWaitMs = (this.m.voiceWaitMs || 0) + (nowMs() - t0);
    }
    if (q === 'full')
      for (const n of this.units.slice(u.i + 1)) {
        if (n.start > u.start + 40) break;
        if (!this.spk.obs.has(n.uid)) await this.observeUnit(n);
      }
    if (!this.spk.obs.has(u.uid)) this.spk.observe(u.uid, null, null, u.end - u.start, u.start, u.end);
    const v = this.spk.voiceFor(u.uid);
    this.lastVoice = v;
    const o = this.spk.obs.get(u.uid);
    if (this.m.voices.length < 200) this.m.voices.push({ i: u.i, p20: o?.info ? Math.round(o.info.p20) : null, emb: !!o?.emb, voice: v });
    return v;
  }

  evict(now) {
    for (const [i, st] of this.state) {
      if (st.clip && this.units[i].end < now - 120) st.clip = { ...st.clip, buffer: null };
    }
  }

  // ---------------------------------------------------------------- saat ve oynatma
  mediaNow() {
    const c = this.clock;
    if (!c) return 0;
    if (c.paused || c.waiting || c.ad) return c.t;
    return c.t + ((nowMs() - c.at) / 1000) * c.rate;
  }

  // İçerik konumu: reklam sırasında içeriğin kaldığı yer (reklamdan önceki konum; ön reklamda içerik
  // akışının başı). Reklam sürerken de önden hazırlık devam eder.
  contentNow() {
    const c = this.clock;
    if (!c) return null;
    // Başlangıç bekletmesi sürerken zaman bekletmenin başlangıç noktasında durur. (Geri sarma isteği gönderildiği an
    // saat henüz eski konumu gösterir; o anki konuma göre geri sarılan cümle "geç" sanılıp atılıyordu.)
    if (this.hold?.phase === 'holding') return this.hold.t0;
    if (!c.ad) return this.mediaNow();
    if (this.lastContentT !== undefined) return this.lastContentT;
    if (c.startHint !== undefined) return c.startHint; // ön reklam: içerik adresteki konumdan başlayacak
    let best = null;
    for (const s of this.S.ahead?.streams.values() || []) {
      if (!s.chunks.length || !s.duration || (c.adDur && Math.abs(s.duration - c.adDur) < 1.5)) continue;
      if (!best || s.duration > best.duration || (Math.abs(s.duration - best.duration) <= 1 && (s.lastAt || 0) > (best.lastAt || 0))) best = s;
    }
    return best && best.duration > (c.adDur || 0) + 1.5 ? best.chunks[0].t0 : null;
  }

  // Önümüzdeki `within` saniyede başlayacak ama henüz hazır olmayan cümle var mı (tanıyıcı GPU'yu bıraksın).
  pendingSoon(within) {
    const m = this.contentNow();
    if (m === null) return false;
    for (const u of this.units) {
      const t = this.st(u);
      if (t < m - 0.5) continue;
      if (t > m + within) break;
      const s = this.state.get(u.i).s;
      if (s === 'new' || s === 'working') return true;
    }
    return false;
  }

  // Türkçe ses düzeyi = oynatıcı kaydırıcısı. Oynatıcı ya da Chrome sekmesi sessizse 0: klipler sürer ama duyulmaz, ses açılınca Türkçe
  // videoyla aynı yerdedir. (Türkçe sekmeden değil arka plan belgesinden çalar: sekmenin susturulması ona ulaşmaz, S.tabMuted ile gelir.)
  setGain(c = this.clock) {
    const known = c?.sv !== undefined && c?.sv !== null;
    if (!known && !this.S.tabMuted && this.ttsGainTarget === undefined) return;
    const g = c?.mut || this.S.tabMuted ? 0 : (known ? c.sv : 1) * (CFG.trGain ?? 1);
    if (Math.abs(g - (this.ttsGainTarget ?? 1)) <= 0.005) return;
    this.ttsGainTarget = g;
    if (this.ttsOut) this.ttsOut.gain.setTargetAtTime(g, this.S.ctx.currentTime, 0.05);
    if ((this.m.ttsGain = this.m.ttsGain || []).length < 50) this.m.ttsGain.push([+(c?.t ?? 0).toFixed(1), +g.toFixed(2)]);
  }

  onClock(c) {
    const prev = this.clock;
    if (c.atr && c.atr !== this.lastAtr) {
      this.lastAtr = c.atr;
      if ((this.m.audioTrack = this.m.audioTrack || []).length < 10) this.m.audioTrack.push([+(c.t ?? 0).toFixed(1), c.atr]);
    }
    this.setGain(c);
    // Kısma ölçümü: Türkçe çalarken (başı/sonu 0,3 sn hariç) videonun ses düzeyi kullanıcı düzeyinin yarısından
    // yüksekse "kısılmamış" sayılır.
    const p = this.playing;
    if (p && c.uvol > 0 && prev && !c.paused) {
      const ct = this.S.ctx.currentTime;
      const dt = Math.min(0.5, (c.at - prev.at) / 1000);
      if (ct > p.ctxStart + 0.3 && ct < p.ctxEnd - 0.3 && dt > 0) {
        const d = (this.m.duck = this.m.duck || { okS: 0, missS: 0, worst: 1, misses: [] });
        const r = c.vol / c.uvol;
        if (r > 0.5) {
          d.missS += dt;
          if (d.misses.length < 30) d.misses.push({ t: +c.t.toFixed(1), r: +r.toFixed(2), duckT: c.duckT, fixes: c.volFixes });
        } else d.okS += dt;
        d.worst = Math.min(d.worst, r);
        d.fixes = c.volFixes;
      }
    }
    const expected = prev ? this.mediaNow() : c.t;
    this.clock = c;
    if (this.firstMedia === undefined && !c.ad && !c.paused && !c.waiting) this.firstMedia = c.t;
    if (!c.ad) this.lastContentT = c.t;
    // Sarma: sayfanın "seeked" olayı kesin işarettir. Saatteki sıçrama ise ancak 2 sn'yi aşarsa sarma sayılır:
    // takılma ve mesaj gecikmesi 1–2 sn'lik sahte sıçramalar üretiyordu (bir videoda 11 sahte "sarma"; çalmış
    // cümleler yeniden planlanıp "geç" sayılıyordu).
    // bekletme video gerçekten oynamaya hazırken başlar (yüklenirken t=0 görünüp sonra adresteki konuma atlayabiliyor)
    if (!c.ad && !c.waiting && !this.hold && this.holdOn()) this.beginHold(c.t);
    // Bekletme sürerken reklam girerse reklam süresi bekletme süresinden sayılmaz (yoksa reklam bitince bekletme
    // "süre doldu" diye hazırlıksız bitiyordu; ölçüm, sokak röportajı); reklamdan sonra içerik konumuna eşitlenir.
    if (this.hold?.phase === 'holding') {
      if (c.ad && this.hold.adSince === undefined) this.hold.adSince = nowMs();
      else if (!c.ad && this.hold.adSince !== undefined) {
        this.hold.since += nowMs() - this.hold.adSince;
        this.hold.adSince = undefined;
      }
    }
    const jumped = prev && !prev.ad && !c.ad && !prev.paused && !prev.waiting && Math.abs(c.t - expected) > 2.0;
    // sarmadan önceki konum (atlanan aralığı kaydetmek için): yalnızca kararlı oynatmadan (bekleme/sarma sırasındaki
    // saatten değil) alınır; yoksa "seeking" saatinden sonra gelen "seeked" olayında önceki konum kayboluyordu
    // (yalnızca beklenen konumla sürekli olan saatlerden: sarma olaylarının sırası tarayıcıya göre değişiyor)
    if (prev && !c.ad && !c.waiting && !c.paused && c.reason !== 'seeking' && c.reason !== 'seeked' && Math.abs(c.t - expected) <= 2.0) this.seekFrom = c.t;
    // Reklam sırasındaki sarma olayları reklam videosuna aittir (içerik konumu değil): yok sayılır.
    if (!c.ad && (c.reason === 'seeked' || jumped)) this.onSeek(c.t, c.reason === 'seeked');
    if (c.ad && this.playing) this.stopPlaying(true);
    else if (c.ad && (this.sentRate ?? 1) !== 1) {
      // Reklam başladığında video hâlâ yavaşlatılmışsa (klip bitmiş, hız normale dönüyordu) hız hemen normale
      // alınır: reklam sürerken tick() çalışmadığı için yoksa reklam boyunca yavaş kalırdı.
      this.rate = 1;
      this.sentRate = 1;
      this.S.port?.postMessage({ type: 'rate', factor: 1 });
    }
    this.tick();
  }

  // Sarma: geriye (2 sn'den fazla) sarıldıysa o bölgenin cümleleri yeniden çalınabilir (hazır klipler
  // korunur); ileri sarmada atlanan cümleler "sarma" olarak kaydedilir (kayıp sayılmaz).
  // Biçim ya da ses değişti: hazır ama çalmamış cümleler yeniden hazırlanır; hazırlanmakta olanın sonucu durum kaydı yenilendiği için kullanılmaz.
  remake() {
    for (const [i, st] of this.state) if (st.s === 'ready' || st.s === 'working') this.state.set(i, { s: 'new' });
  }

  onSeek(t, real = true) {
    this.m.seeks++;
    // Sarma oturana kadar (sayfanın "seeked" olayı ve bekletme kararı) kısa süre hiçbir cümle atılmaz/birleştirilmez:
    // saat sıçraması ile gerçek sarma olayı arasında hazırlık döngüsü süren cümleyi "yetişmez" diye atıyordu.
    this.settleUntil = nowMs() + 800;
    // Bekletme sürerken başka bir yere sarıldıysa (ör. adresteki başlangıç konumu sonradan uygulandı) bekletme oradan sürer.
    if (this.hold?.phase === 'holding') {
      if (this.hold.seekPending && Math.abs(t - this.hold.t0) <= 0.5) this.hold.seekPending = false;
      else if (Math.abs(t - this.hold.t0) > 0.5) {
        this.hold.t0 = t;
        this.hold.rewound = false;
        this.hold.seekPending = false;
      }
    }
    if (!this.m.starts.length) this.firstMedia = t; // henüz hiçbir şey çalmadıysa oturum bu konumdan başlıyor
    this.stopPlaying(true);
    this.resume = null;
    // Geri sarma: en son çalan cümlenin başlangıcından öncesine dönüldüyse. (Eşik eskiden 2 sn'ydi: ör. 5 sn
    // geri sarınca, hedefin 1 sn sonrasında başlamış ve çalmış cümle "çaldı" kalıp yeniden çalmıyordu.)
    const back = this.lastPlayedT !== undefined && t < this.lastPlayedT - (real ? 0.5 : 2);
    for (const u of this.units) {
      const st = this.state.get(u.i);
      if (back && u.end > t + 0.3) { // (sarma noktasından hemen önce biten cümle atlanmış sayılır)
        // Geri sarma: bu bölge yeniden planlanır. Birleştirmeye karışmamış ve klibi bellekte duran cümle
        // hazır kalır (hemen yeniden çalabilir; yoksa sarmadan sonraki ilk cümleler yeniden hazırlanırken
        // kaçardı). Birleştirmeye karışanlar kendi metinleriyle baştan hazırlanır.
        const keep = st.clip?.buffer && !u.text2 && (st.s === 'ready' || st.s === 'played');
        this.state.set(u.i, keep ? { s: 'ready', clip: st.clip } : { s: 'new' });
        delete u.text2;
        delete u.mergedFrom;
        delete u.chainStart; // eski zincir başlangıcı yeni birleştirmeleri yanlış sınırlamasın
        delete u.tryAnyway;
        this.m.fates.delete(u.i);
        continue;
      }
      // İleri sarma: atlanan cümleler kayıp değil "sarma"dır (hazırlanmakta olan dahil; ona birleşmişler de).
      if (!back && u.end <= t && (st.s === 'new' || st.s === 'ready' || st.s === 'working')) {
        st.s = 'shed';
        st.why = 'sarma';
        this.fate(u, 'sarma');
        for (const j of u.mergedFrom || []) this.m.fates.set(j, { why: 'sarma', at: this.m.fates.get(u.i).at });
      }
    }
    if ((this.m.seekLog = this.m.seekLog || []).length < 30) this.m.seekLog.push({ t: +t.toFixed(2), real, from: this.seekFrom !== undefined ? +this.seekFrom.toFixed(2) : null, back, hold: this.hold?.phase || null, units: this.units.length });
    // Geri sarmadan sonra ölçü yeni konumdur: ardından gelen ileri sarma "geri" sayılmasın.
    if (back) this.lastPlayedT = t;
    // İleri sarmada atlanan aralık: sonradan tanınıp gelen cümleleri "sarma" saymak için
    if (!back && this.seekFrom !== undefined && t > this.seekFrom + 1) (this.skips = this.skips || []).push([this.seekFrom, t]);
    // Aynı kural her soğuk başlangıçta: kullanıcı hazırlanmamış bir yere sardıysa kısa bekletme, cümle başına hizalama.
    if (real && this.holdOn() && this.hold?.phase === 'done') {
      const u = this.units.find((v) => v.end > t + 0.05);
      const s = u && this.state.get(u.i).s;
      // Hazırlanmamış bir yere ya da bir cümlenin ortasına sarıldıysa (cümle başına hizalanmalı) kısa bekletme.
      const mid = u && this.st(u) < t - 0.3;
      if (!u || s === 'new' || s === 'working' || mid) {
        this.m.seekHolds = (this.m.seekHolds || 0) + 1;
        this.hold = null;
        this.beginHold(t);
      }
    }
  }

  tick() {
    const c = this.clock;
    if (this.stopped || !c) return;
    if (c.ad) return;
    if (this.hold?.phase === 'holding') return this.checkHold();
    const m = this.mediaNow();
    if (c.paused || c.waiting) {
      // duraklatma ya da ara bellek dolması: Türkçe de durur, video yeniden akınca kaldığı yerden sürer
      if (this.playing) this.stopPlaying(false);
      this.setRate(1);
      return;
    }
    if (this.resume) {
      const { i, offset } = this.resume;
      const u = this.units[i];
      const st = this.state.get(i);
      this.resume = null;
      if (st?.clip?.buffer && m >= this.st(u) - 0.2 && m < this.st(u) + st.clip.slot) return this.startClip(u, st.clip, m, 0, offset);
    }
    const u = this.nextUnit(m);
    if (this.playing) {
      this.debtControl(m, u);
      return;
    }
    this.setRate(1);
    if (!u) return;
    const st = this.state.get(u.i);
    // Hazır klip; yoksa (yeniden hazırlanıyorsa) yedek klip son anda çalar. I2 son tarihi nextUnit'te.
    const clip = st.s === 'ready' ? st.clip : st.fallback;
    if (!clip?.buffer) return;
    const lead = this.st(u) - clip.early - m;
    if (st.s !== 'ready') {
      if (lead > LEAD) return;
      this.m.fallbackPlays++;
      st.clip = clip;
    }
    if (lead <= LEAD) this.startClip(u, clip, m, 0);
    else if (lead < 0.25) this.startClip(u, clip, m, lead / c.rate);
  }

  // ---------------------------------------------------------------- başlangıç bekletmesi (deneme)
  // Rakip eklentilerin yaptığı gibi: tıklayınca video kısa süre durur, ilk birkaç saniyenin Türkçesi hazırlanır, sonra
  // oynar. Ayrıca süren cümlenin başına geri sarılır (cümle ortasından başlanmaz, ilk cümle kaybolmaz).
  holdOn() {
    if (this.S.subsOnly) return false; // altyazıda video bekletilmez
    const f = this.S.flags || '';
    return f.includes('dublaj-hold') || (D().startHold && !f.includes('nohold'));
  }

  // Kullanıcı bekletmeyi bitirdi (beklemeden oynat düğmesi ya da kendisi oynattı): dublaj kaldığı yerden yetişir.
  cancelHold(why) {
    const h = this.hold;
    if (h?.phase !== 'holding') return;
    h.phase = 'done';
    h.waitS = +((nowMs() - h.since) / 1000).toFixed(1);
    h.why = why || 'kullanıcı';
    if (this.aheadTr) this.aheadTr.lookBack = 0;
  }

  beginHold(t) {
    this.hold = { phase: 'holding', t0: t, since: nowMs(), rewound: false };
    if (this.aheadTr) this.aheadTr.lookBack = 4; // süren cümlenin başını da tanı
    this.S.port?.postMessage({ type: 'hold', on: true });
    this.checkHold();
  }

  checkHold() {
    const h = this.hold;
    if (h.adSince !== undefined) return; // reklam sürüyor
    const waited = (nowMs() - h.since) / 1000;
    // Video gerçekte başka bir konumdaysa (ör. adresteki başlangıç konumu bekletme başladıktan sonra uygulandı)
    // bekletme o konumdan sürer. Kendi geri sarma isteğimiz yoldayken bu denetim yapılmaz.
    const c = this.clock;
    if (c && !c.ad && !h.seekPending && Math.abs(c.t - h.t0) > 1.0) {
      h.t0 = c.t;
      h.rewound = false;
    }
    // süren cümlenin başına geri sar (bir kez; önden ses modunda birim tanınınca)
    if (!h.rewound) {
      const u = this.units.find((v) => v.start < h.t0 - 0.05 && v.end > h.t0 && h.t0 - v.start <= D().holdRewind);
      if (u) {
        (this.m.rewinds = this.m.rewinds || []).push({ from: +h.t0.toFixed(2), to: +u.start.toFixed(2) });
        h.rewound = +(h.t0 - u.start).toFixed(2);
        h.t0 = Math.max(0, u.start - 0.1);
        h.seekPending = true;
        this.S.port?.postMessage({ type: 'seek', t: h.t0 });
        // Geri sarılan bölgede bekletmeden önce verilmiş "yetişmez" kararları geçersiz: zaman geri alındı. Çalmamış
        // cümleler (atılmış/birleşmiş dahil) yeniden planlanır.
        for (const v of this.units) {
          if (v.start < h.t0 - 0.2) continue; // yalnızca yeni başlangıç noktasından itibaren olanlar (öncekiler atlandı)
          const st = this.state.get(v.i);
          if (st.s === 'played' || st.s === 'working') continue;
          // birleşik metinle hazırlanmış klip de yeniden hazırlanır (kaynak cümleler artık kendi başına planlanıyor)
          if (st.s === 'shed' || st.s === 'merged' || (st.s === 'ready' && v.text2)) {
            this.state.set(v.i, { s: 'new' });
            this.m.fates.delete(v.i);
          }
          delete v.text2;
          delete v.mergedFrom;
          delete v.chainStart;
          delete v.tryAnyway;
        }
      }
    }
    const tr = this.aheadTr;
    // Önden ses modunda pencere ancak tanıyıcı oraya ulaşınca bilinir (tanıyıcı motor kurulduktan sonra bağlanır).
    const ahead = this.meta.kind === 'ahead';
    const covered = ahead ? !!tr && tr.cursor !== null && tr.cursor >= h.t0 + D().holdSec : true;
    const win = this.units.filter((v) => v.start >= h.t0 - 0.05 && v.start < h.t0 + D().holdSec);
    const firstOk = win.length && ['ready', 'merged', 'shed'].includes(this.state.get(win[0].i).s) && (this.state.get(win[0].i).s !== 'merged' || true);
    const allDone = win.every((v) => !['new', 'working'].includes(this.state.get(v.i).s));
    // Pencerede konuşma yok: ancak tanıyıcının kapanmamış (sonu henüz gelmemiş) cümlesi de pencerede başlamıyorsa.
    // (Bütün cümle birimleriyle uzun bir cümle pencereyi kaplarken henüz birim olmuyor; bekletme "sessiz" sanıp
    // konuşma sürerken bitiyordu.)
    const ps = ahead && tr ? (tr.pendingStart ? tr.pendingStart() : tr.words?.[0]?.t ?? null) : null;
    const pendingIn = ps !== null && ps < h.t0 + D().holdSec;
    // Sessizlik en az 0,6 sn kesintisiz sürmeli: kelimeler birimlere dönüşürken anlık bir "boş pencere" görülebiliyor
    // (ölçüm: stand-up videosunda bekletme 0 sn'de "sessiz" diye bitti, ilk cümle düştü).
    const silentNow = covered && !win.length && !pendingIn;
    if (!silentNow) h.silentSince = undefined;
    else if (h.silentSince === undefined) h.silentSince = nowMs();
    const silent = silentNow && nowMs() - h.silentSince >= 600;
    // ilerleme (katmandaki çubuk): tanıma kapsaması ve penceredeki hazır cümle oranı
    const readyFrac = win.length ? win.filter((v) => !['new', 'working'].includes(this.state.get(v.i).s)).length / win.length : 0;
    const cov = ahead ? (tr && tr.cursor !== null ? Math.max(0, Math.min(1, (tr.cursor - h.t0) / D().holdSec)) : 0) : 1;
    const pct = ahead ? 0.5 * cov + 0.5 * readyFrac : readyFrac;
    if (Math.abs(pct - (h.lastPct ?? -1)) >= 0.05) {
      h.lastPct = pct;
      this.S.port?.postMessage({ type: 'hold-progress', pct });
    }
    if ((covered && firstOk && allDone) || silent || waited >= this.holdMaxS()) {
      h.phase = 'done';
      h.waitS = +waited.toFixed(1);
      h.why = waited >= this.holdMaxS() ? 'süre doldu' : silent ? 'sessiz' : 'hazır';
      if (tr) tr.lookBack = 0;
      this.S.port?.postMessage({ type: 'hold', on: false });
    }
  }

  // Sıradaki çalınacak cümle. Son tarihi (I2) geçmiş ama çalmamış cümle: hazır değilse birleşme/atma
  // kuralı, hazırsa "geç" olarak atılır (kayıtlı).
  nextUnit(m) {
    if (this.settleUntil && nowMs() < this.settleUntil) return null; // sarma oturuyor: atma/birleştirme kararı yok
    for (const u of this.units) {
      const st = this.state.get(u.i);
      if (st.s === 'played' || st.s === 'merged' || st.s === 'shed') continue;
      if (m > this.deadline(u)) {
        if (st.s === 'ready' || st.s === 'working') {
          // Geç kalan (hazır ya da hâlâ hazırlanan) cümle: metni sonraki cümleye eklenir; olmazsa atılır.
          if (st.s === 'ready' && m < this.latestPlayable(u)) return u;
          if (st.s === 'working' && m < this.latestPlayable(u)) return u;
          this.mergeOrShed(u, m, st.s === 'ready' ? 'geç' : 'hazır değil');
          continue;
        }
        if (st.s === 'new') {
          this.mergeOrShed(u, m, u.tryAnyway ? 'yetişmedi' : null);
          if (st.s === 'new') return null; // sonraki cümle bekleniyor
          continue;
        }
      }
      return u;
    }
    return null;
  }

  // I4 borç denetleyicisi: çalan klibin kalanı, sıradaki cümlenin başlangıcına kadar yetişmiyorsa video
  // tam yetişecek kadar yavaşlar (en fazla videoFloor), değişim yumuşak (rateSlew / sn).
  debtControl(m, next) {
    const p = this.playing;
    const remainWall = Math.max(0, p.ctxEnd - this.S.ctx.currentTime);
    let want = 1;
    // Kullanıcı videoyu hızlandırdıysa (ör. 1,25×) medya saniyesi duvar saniyesinden hızlı akar: gereken oran buna göre.
    const remainMedia = remainWall * (p.userRate || 1);
    if (next && next.i !== p.i && remainWall > 0.05) {
      const room = this.st(next) - this.state.get(next.i)?.clip?.early - m;
      const roomMedia = Number.isFinite(room) ? room : this.st(next) - m;
      if (roomMedia < remainMedia) want = Math.max(D().videoFloor, roomMedia / remainMedia);
    }
    this.setRate(this.S.subsOnly ? 1 : want);
  }

  setRate(want) {
    const now = performance.now();
    const dt = this.lastRateAt ? Math.min(0.5, (now - this.lastRateAt) / 1000) : 0.04;
    this.lastRateAt = now;
    const step = D().rateSlew * dt;
    let r = this.rate + Math.max(-step, Math.min(step, want - this.rate));
    if (want === 1 && r > 0.995) r = 1;
    if (Math.abs(r - (this.sentRate ?? 1)) >= 0.01 || (r === 1 && this.sentRate !== 1)) {
      if (r < 1 && (this.sentRate ?? 1) === 1) this.m.slowdowns++;
      this.S.port?.postMessage({ type: 'rate', factor: +r.toFixed(3) });
      this.sentRate = r;
    }
    this.rate = r;
    if (r < 1) {
      this.m.slowS = (this.m.slowS || 0) + dt;
      this.m.slowDepthS += (1 - r) * dt; // yavaşlatmanın toplam "kaybettirdiği" süre (derinlik × süre)
    }
  }

  // Orijinal sesin bu cümledeki kısma oranı (0–1), kullanıcının o anki "Orijinal ses" ayarıyla
  duckFor(d) {
    if (CFG.duck === 0) return 0; // "Kapalı"
    if (!d || d.orig === null) return CFG.duck;
    return Math.pow(10, -Math.max(CFG.duckMinDb, Math.min(CFG.duckMaxDb, CFG.duckGapDb - (d.trDb - (d.orig + d.uv)))) / 20);
  }

  startClip(u, clip, m, delay, offset = 0) {
    const { ctx, ducker } = this.S;
    const c = this.clock;
    const userRate = c.rate / (c.factor || 1);
    const src = ctx.createBufferSource();
    // Kullanıcının oynatma hızı sese perdesi korunarak uygulanır (klip bu hız için bir kez hazırlanır).
    const fast = Math.abs(userRate - 1) >= 0.02;
    if (fast && clip.fast?.rate !== userRate) {
      const y = stretch(clip.buffer.getChannelData(0), clip.buffer.sampleRate, userRate);
      const b = ctx.createBuffer(1, y.length, clip.buffer.sampleRate);
      b.copyToChannel(y, 0);
      clip.fast = { rate: userRate, buffer: b };
    }
    src.buffer = fast ? clip.fast.buffer : clip.buffer;
    // Türkçe ses kullanıcının oynatıcı ses ayarını izler (kaydırıcı ve sessiz): ortak kazanç düğümü üzerinden.
    if (!this.ttsOut) {
      this.ttsOut = ctx.createGain();
      this.ttsOut.gain.value = this.ttsGainTarget ?? 1;
      this.ttsOut.connect(ctx.destination);
    }
    src.connect(this.ttsOut);
    const at = ctx.currentTime + delay;
    src.start(at, fast ? offset / userRate : offset);
    const wall = (clip.dur - offset) / userRate;
    ducker.span(at, at + wall, this.duckFor(clip.duckIn));
    this.S.port?.postMessage({ type: 'sub', text: clip.tr, en: clip.en, at: performance.timeOrigin + performance.now() + delay * 1000, dur: wall });
    const st = this.state.get(u.i);
    st.s = 'played';
    this.fate(u, 'çaldı');
    // Klibe gerçekten giren birleşik cümleler "birleşti"; klip hazırlandıktan sonra eklenenler (yedek klip
    // çaldıysa) seslendirilmedi: "yetişmedi" (I1).
    const voiced = new Set(clip.mergedFrom || []);
    for (const j of u.mergedFrom || []) this.m.fates.set(j, { why: voiced.has(j) ? 'birleşti' : 'yetişmedi', at: +m.toFixed(1) });
    this.lastPlayedT = this.st(u);
    this.lastPlayedVoice = clip.voice;
    this.playing = { i: u.i, src, ctxStart: at, ctxEnd: at + wall, userRate };
    src.onended = () => {
      if (this.playing?.src !== src) return;
      this.playing = null;
      this.tick();
    };
    if (offset === 0) {
      const syncErr = m + delay * c.rate - this.st(u);
      this.m.starts.push({ i: u.i, at: +u.start.toFixed(2), syncErr: +syncErr.toFixed(3), speed: +clip.speed.toFixed(2), factor: +this.rate.toFixed(2), dur: +clip.dur.toFixed(2), slot: +clip.slot.toFixed(2), voice: clip.voice, merged: u.mergedFrom?.length || 0, en: u.text2 || u.text, tr: clip.tr });
    }
  }

  stopPlaying(release) {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    const st = this.state.get(p.i);
    const elapsed = (this.S.ctx.currentTime - p.ctxStart) * p.userRate;
    if (!release && st?.clip && elapsed > 0 && elapsed < st.clip.dur - 0.3) this.resume = { i: p.i, offset: elapsed };
    try {
      p.src.onended = null;
      p.src.stop();
    } catch {}
    this.rate = 1;
    if (this.sentRate !== 1) this.S.port?.postMessage({ type: 'rate', factor: 1 });
    this.sentRate = 1;
    this.S.ducker.release();
  }

  // Sekme sesi ölçüm kancaları (yalnızca orijinal ses sekmeden yakalanıyorsa çağrılır; bu motorda ölçüm yok).
  onSpeech() {}
  onSpeechSegment() {}

  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.stopPlaying(true);
  }

  // ---------------------------------------------------------------- özet
  unitFates() {
    const f = this.m.fates;
    if (!f.size) return [];
    // "dolgu" birimin kendi özelliğidir, zamanlı bir karar değil: eklendiği anın saati (açılışta reklamın saati
    // olabilir) kayıt aralığını genişletmesin.
    const ats = [...f.values()].filter((x) => x.why !== 'dolgu').map((x) => x.at);
    if (!ats.length) return [];
    const lo = Math.min(this.firstMedia ?? Infinity, ...ats);
    const hi = Math.max(...ats);
    return this.units
      .filter((u) => this.st(u) >= lo - 0.5 && this.st(u) <= hi)
      .map((u) => ({ i: u.i, st: +this.st(u).toFixed(1), w: u.text.split(/\s+/).length, f: f.get(u.i)?.why || 'bekliyor', spk: u.turn ? 1 : 0 }));
  }

  summary() {
    const s = this.m.starts;
    const fates = [...this.m.fates.values()].map((x) => x.why);
    const count = (k) => fates.filter((x) => x === k).length;
    return {
      mode: 'captions',
      engine: 'dub',
      firstMedia: this.firstMedia,
      kind: this.meta.kind,
      units: this.units.length,
      played: s.length,
      skipped: fates.length - count('çaldı') - count('birleşti') - count('sarma') - count('dolgu'),
      lateSkipped: count('geç'),
      merged: this.m.merged,
      shed: this.m.shed,
      seeks: this.m.seeks,
      syncErrS: stats(s.map((x) => Math.abs(x.syncErr))),
      slowdowns: this.m.slowdowns,
      slowS: +(this.m.slowS || 0).toFixed(1),
      speed: stats(this.m.speeds),
      prepMs: stats(this.m.prepMs),
      readyAheadS: stats(this.m.readyAheadS),
      restaled: this.m.restaled || 0,
      sentenceJoins: this.m.sentenceJoins || 0,
      voiceWaitMs: Math.round(this.m.voiceWaitMs || 0),
      nonContent: this.m.nonContent || 0,
      emptyAudio: this.m.emptyAudio || [],
      audioTrack: this.m.audioTrack || [],
      nonContentEx: this.m.nonContentEx || [],
      ttsGain: this.m.ttsGain || [],
      duck: this.m.duck ? { okS: +this.m.duck.okS.toFixed(1), missS: +this.m.duck.missS.toFixed(1), worst: +this.m.duck.worst.toFixed(2), fixes: this.m.duck.fixes, misses: this.m.duck.misses } : null,
      levels: this.m.levels || [],
      seekHolds: this.m.seekHolds || 0,
      seekLog: this.m.seekLog || [],
      rewinds: this.m.rewinds || [],
      skips: this.skips || [],
      startHold: this.hold ? { waitS: this.hold.waitS, why: this.hold.why, rewound: this.hold.rewound, t0: +this.hold.t0.toFixed(2) } : null,
      absorbed: this.m.absorbed,
      fallbackPlays: this.m.fallbackPlays,
      tries: this.m.tries,
      decisions: this.m.dec || [],
      slowDepthS: +this.m.slowDepthS.toFixed(1),
      mediaS: this.firstMedia !== undefined ? +(this.lastContentT - this.firstMedia).toFixed(1) : null,
      rates: Object.fromEntries([...this.rates].map(([v, r]) => [v, { rate: +r.rate.toFixed(2), a: +r.a.toFixed(2), n: r.n }])),
      cost: { trEnRatio: this.trEnRatio ? +this.trEnRatio.toFixed(2) : null, prepA: +this.cost.prepA.toFixed(2), sylRate1x: this.sylRate1x ? +this.sylRate1x.toFixed(2) : null, speedCap: +this.speedCap().toFixed(2) },
      quality: this.m.quality,
      shortened: Object.values(this.m.shortHow).reduce((a, b) => a + b, 0),
      shortHow: this.m.shortHow,
      shortEx: this.m.shortEx,
      dupUnits: this.m.dupUnits,
      trimmedEnds: this.m.trimmedEnds,
      prepTrace: this.m.prepTrace,
      unitFates: this.unitFates(),
      voices: { assigned: this.m.voices.slice(0, 120), speakers: this.spk.speakers, cues: this.spk.log.slice(0, 80) },
      clips: s,
    };
  }
}
