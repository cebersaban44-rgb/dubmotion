// Önden ses hattı ("ahead"): YouTube oynatıcısının 30–40 sn önden indirdiği ses kümeleri (webm/opus)
// çözülür, konuşma oynatılmadan ÖNCE tanınır ve cümle birimlerine dönüştürülür. Birimler altyazı
// motoruna verilir; Türkçe, cümle konuşmada başladığı anda (sıfır gecikme) çalar.
import { log, rpc, sleep, within } from './common.js';
import { normWords } from './text-calib.js';
import { SRC, hasWord } from './src-lang.js';

const SR = 16000;
const TINY_SHIFT = 0.12; // sn
const DUR_TOL = 0.75; // sn; aynı içeriğin ses dosyaları arasındaki en büyük olağan süre farkı
const LOOP_MAX = 185; // sn; Shorts en çok 3 dk

function b64toU8(s) {
  const bin = atob(s);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

// Akışlar: sid → { init, duration, chunks: [{t0, t1, pcm}] (t0'a göre sıralı) }. Hepsi tek videonundur: sayfa (yt-mse.js) her sesi ait olduğu
// videoya bağlar ve yalnız istenen videonunkini gönderir. (Eski hata: sekmede birikmiş her ses geliyor, hangisinin doğru
// olduğu süreden tahmin ediliyordu. Çözme sırası önce eski videonun sesinde olduğundan, yeni video onun sözleriyle başlayabiliyordu.)
export class AheadAudio {
  constructor() {
    this.streams = new Map();
    this.queue = Promise.resolve();
    this.decodeMs = [];
    this.received = 0;
    this.vid = null;
  }

  // Sayfa başka videoya geçti: eldeki ses ve sırada çözülmeyi bekleyen parçalar önceki videonundur.
  setVideo(id) {
    this.vid = id || null;
    this.streams.clear();
  }

  onMessage(msg) {
    this.queue = this.queue.then(() => this.handle(msg)).catch((e) => log('önden ses çözülemedi', e));
  }

  async handle(msg) {
    if (msg.vid) {
      this.vid ||= msg.vid;
      if (msg.vid !== this.vid) return; // geçilmiş videonun yolda kalmış sesi
    }
    let st = this.streams.get(msg.sid);
    if (!st) {
      while (this.streams.size >= 8) this.streams.delete(this.streams.keys().next().value); // sınırsız akış belleği doldurmasın
      st = { sid: msg.sid, init: null, duration: null, chunks: [] };
      this.streams.set(msg.sid, st);
    }
    if (msg.init) st.init = b64toU8(msg.init);
    // Oynatıcı aynı ses kanalını başka içerik için yeniden kullanırsa (süre değişir) eski içeriğin sesi atılır.
    if (msg.duration && st.duration && Math.abs(msg.duration - st.duration) > DUR_TOL) st.chunks = [];
    if (msg.duration) st.duration = msg.duration;
    if (!st.init) return;
    for (const c of msg.clusters) {
      if (st.chunks.some((x) => Math.abs(x.t0 - c.t) < 0.01)) continue;
      const t0 = performance.now();
      const bytes = b64toU8(c.b);
      const file = new Uint8Array(st.init.length + bytes.length);
      file.set(st.init, 0);
      file.set(bytes, st.init.length);
      // Tek bir paylaşılan çözücü bağlam: her küme için yeni bağlam açmak Chrome'un ses altyapısını
      // tıkıyordu (AudioWorklet yüklenemez hale geliyordu).
      this.decoder = this.decoder || new OfflineAudioContext(1, 1, SR);
      const ab = await this.decoder.decodeAudioData(file.buffer);
      if (this.streams.get(msg.sid) !== st) return; // çözülürken başka videoya geçildi
      let pcm = ab.getChannelData(0);
      if (ab.numberOfChannels > 1) {
        const r = ab.getChannelData(1);
        pcm = pcm.map((v, i) => (v + r[i]) / 2);
      } else pcm = pcm.slice();
      st.chunks.push({ t0: c.t, t1: c.t + pcm.length / SR, pcm });
      st.lastAt = performance.now();
      st.chunks.sort((a, b) => a.t0 - b.t0);
      this.decodeMs.push(performance.now() - t0);
      this.received += pcm.length / SR;
    }
    // bellek: akış başına en fazla ~10 dk
    while (st.chunks.reduce((a, x) => a + x.pcm.length, 0) > SR * 600) st.chunks.shift();
  }

  current() {
    return [...this.streams.values()];
  }

  // t anını kapsayan akış. Reklamdan sonra oynatıcı aynı içerik için yeni bir akış açar: en son veri gelen seçilir.
  streamAt(t) {
    let best = null;
    for (const st of this.current()) {
      if (!st.chunks.some((c) => c.t0 - 0.05 <= t && t < c.t1)) continue;
      const d = st.duration || 0;
      const bd = best ? best.duration || 0 : -1;
      if (!best || d > bd + 1 || (Math.abs(d - bd) <= 1 && (st.lastAt || 0) > (best.lastAt || 0))) best = st;
    }
    return best;
  }

  // now'ı içeren kesintisiz sesin başı (en çok floor'a kadar geriye); now için ses yoksa null
  startNear(now, floor) {
    const st = this.streamAt(now + 0.05);
    if (!st) return null;
    let s = now + 0.05;
    for (let k = st.chunks.length - 1; k >= 0 && s > floor; k--) {
      const c = st.chunks[k];
      if (c.t0 < s && c.t1 >= s - 0.08) s = c.t0;
    }
    return Math.max(floor, s);
  }

  // from'dan başlayan kesintisiz kapsamanın sonu
  coverage(st, from) {
    let end = from;
    for (const c of st.chunks) {
      if (c.t1 <= end) continue;
      if (c.t0 > end + 0.08) break;
      end = c.t1;
    }
    return end;
  }

  slice(st, a, b) {
    const out = new Float32Array(Math.max(0, Math.round((b - a) * SR)));
    for (const c of st.chunks) {
      if (c.t1 <= a || c.t0 >= b) continue;
      const from = Math.max(a, c.t0);
      const to = Math.min(b, c.t1);
      const src = c.pcm.subarray(Math.round((from - c.t0) * SR), Math.round((to - c.t0) * SR));
      const off = Math.round((from - a) * SR);
      const n = Math.max(0, Math.min(src.length, out.length - off));
      out.set(src.subarray(0, n), off);
    }
    return out;
  }
}

// Birim üst süresi: bir cümle (çevirmen cümleyi bütün görünce doğru Türkçe kurar; parçalara bölünen cümle "kesin sayı
// bilinmiyor, çoğu kadın" gibi bağlamsız çeviriler veriyordu). Yalnızca çok uzun akış (15 sn+) en güçlü sınırdan bölünür.
// (Eskiden 8 sn idi: başlangıç gecikmesi içindi; başlangıç bekletmesi bunu ayrıca çözüyor.)
const UNIT_MAX_SEC = 15;
const UNIT_MAX_WORDS = 45;
// Bu kelimelerle biten parça yarım kalır (özne, yardımcı fiil, soru sözcüğü vb.): buradan bölünmez.
const NO_CUT_AFTER = new Set(['it', 'he', 'she', 'there', 'what', 'when', 'where', 'how', 'why', 'whose', 'been', 'being', 'just', 'really', 'also', 'only', 'some', 'any', 'more', 'most', 'can', 'could', 'will', 'would', 'should', 'must', 'do', 'does', 'did', 'than', 'as', 'into', 'about', 'like', 'these', 'those', 'such', 'all', 'every', 'each']);
const SAFE_STARTS = new Set(['and', 'but', 'so', 'then', 'because', 'or', 'also', 'now']); // anlamı bozmayan yan cümle başları (bölme anlam testi)
const ABBR = /^(([a-z]\.){2,}|(mr|mrs|ms|dr|st|vs|no|jr|sr|prof|inc|etc|approx)\.)$/i;
const DANGLING = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'from', 'by', 'and', 'or', 'but', 'so', 'that', 'which', 'who', 'if', 'because', 'is', 'are', 'was', 'were', 'be', 'have', 'has', 'had', 'my', 'your', 'our', 'their', 'his', 'her', 'its', 'this', 'very', 'not', 'i', 'we', 'you', 'they']);
const bare = (w) => w.toLowerCase().replace(/[^a-z']/g, '');

// Önden tanıma: sesi VAD ile böl, Moonshine ile yazıya geçir, cümlelere birleştir.
export class AheadTranscriber {
  constructor(S, ahead, { vadW, asrW, fastW = null, onUnits, getNow, busy = null, whisper = false, asrName = null }) {
    this.busy = busy; // yakında çalacak cümleler hâlâ hazırlanıyor mu (öyleyse Whisper GPU'yu onlara bıraksın)
    this.whisper = whisper;
    this.fastW = fastW; // hızlı başlangıç tanıyıcısı (Moonshine, CPU): oynatmaya yakın bölgede
    this.asrName = asrName;
    this.S = S;
    this.ahead = ahead;
    this.vadW = vadW;
    this.asrW = asrW;
    this.onUnits = onUnits;
    this.getNow = getNow;
    this.cursor = null;
    this.words = []; // bekleyen (cümlesi kapanmamış) kelimeler { w, t, d }
    this.done = []; // işlenmiş aralıklar
    this.stopped = false;
    this.m = { windows: 0, asrMs: [], vadMs: [], segs: 0, units: 0, leadS: [] };
  }

  stop() {
    this.stopped = true;
  }

  // Daha doğru tanıyıcı hazır olunca devral (Whisper, kelime zaman damgalı).
  useWhisper(w, name) {
    this.asrName = name;
    this.asrW = w;
    this.whisper = true;
    this.m.whisperFrom = this.cursor;
    this.m.asrName = name;
  }

  // Konum değişti (kullanıcı sardı, reklam bitti ya da açılış bekletmesi cümlenin başına geri aldı).
  // Kapanmamış kelimeler SİLİNMEZ: bölgeleri "işlendi" sayıldığı için bir daha dinlenmez. (Bulgu: bekletme bitince
  // geri alma, ilk pencerenin sonunda yarım kalan cümleyi siliyordu; altyazısız oturumların yarısına yakınında açılışta 10–30
  // kelime hiçbir kayda düşmeden kayboluyordu.)
  seek(t) {
    this.seekSeq = (this.seekSeq || 0) + 1;
    const edge = this.cursor;
    // Yeni konumdan tanıyıcının ucuna kadar her yer zaten dinlenmişse uç ve yarım cümle olduğu gibi kalır. (4 sn geriden
    // başlamak burada zararlıydı: o bölgenin sesi çoğu zaman yok, bekletme bitince imleç oynatma konumuna alınıp
    // kelimeler siliniyordu.)
    if (edge !== null && t <= edge && Math.abs(this.landing(t) - edge) < 0.06) {
      this.m.keptWords = (this.m.keptWords || 0) + this.words.length;
      return;
    }
    this.cursor = t - (this.lookBack || 0); // bekletmede süren cümlenin başını da tanı
    // Başka yere gidiliyor: eldeki kısım birim olur (atlanan bölgedeyse motor "sarma" sayar, geri sarılırsa çalınabilir).
    this.closeAll();
  }

  // İşlenmiş bölgeler atlanınca imlecin varacağı yer (run() her turda bir adım atlar; burada sonuna kadar).
  landing(c) {
    for (let moved = true; moved; ) {
      moved = false;
      for (const [a, b] of this.done)
        if (c >= a - 0.05 && c < b) {
          c = b;
          moved = true;
        }
    }
    return c;
  }

  // Tek bir hata tanımayı bitirmez: aynı yer bir kez daha denenir, yine olmazsa 5 sn atlanır; art arda hatada ne yapılacağına oturum karar verir.
  // (Eskiden ilk hatada döngü sessizce bitiyordu: düğme "açık" yazıyor, Türkçe gelmiyordu.)
  async run() {
    while (!this.stopped) {
      try {
        await this.listen();
      } catch (e) {
        if (this.stopped) return;
        log('tanınamadı', e);
        this.fails = (this.fails || 0) + 1;
        if (this.fails === 2 && this.cursor !== null) this.cursor += 5;
        this.onFail?.(this.fails, e);
        await sleep(300);
      }
    }
  }

  async listen() {
    const W = (this.m.wait ||= { nowNull: 0, noStream: 0, short: 0, last: null });
    while (!this.stopped) {
      const now = this.getNow();
      if (now === null) {
        W.nowNull++;
        await sleep(250);
        continue;
      }
      // lookBack: başlangıç bekletmesinde süren cümlenin başını da tanımak için oynatma konumunun biraz gerisinden başla
      if (this.cursor === null) this.cursor = now - (this.lookBack || 0);
      // işlenmiş bölgedeysek atla
      for (const [a, b] of this.done) if (this.cursor >= a - 0.05 && this.cursor < b) this.cursor = b;
      // oynatma konumunun gerisinde kalmışsak (sarma/yavaşlık) öne al
      if (this.cursor < now - 1 - (this.lookBack || 0)) {
        this.cursor = now;
        // Geride kalan yarım cümle de birim olur (bölgesi işlendi sayılıyor, bir daha dinlenmez): atlanan aralıktaysa motor
        // "sarma" sayar ve geri sarılınca çalar; tanıma yavaş kaldıysa "geç" kuralı işler (sonrakine eklenir ya da kayıp görünür).
        this.m.staleWords = (this.m.staleWords || 0) + this.words.length;
        this.closeAll();
      }
      const st = this.ahead.streamAt(this.cursor);
      if (!st) {
        // Bekletmede imleç oynatma konumunun 4 sn gerisinden başlar; o bölgenin sesi hiç gelmeyebilir (video başında −4. sn, ya da
        // YouTube sesi tam bu konumdan indirmiş). Oynatma konumunun sesi varsa oradan başlanır. (Bulgu: tanıyıcı olmayan
        // sesi bekliyor, açılış bekletmesi hep süre sınırına dayanıyor, ilk cümleler hazırlıksız kalıyordu.)
        const s0 = this.cursor < now ? this.ahead.startNear?.(now, this.cursor) ?? null : null;
        if (s0 !== null && s0 > this.cursor + 0.02) {
          this.m.noBackAudio = (this.m.noBackAudio || 0) + 1;
          this.closeAll();
          this.cursor = s0;
          continue;
        }
        if (await this.fillStart(now)) continue;
        W.noStream++;
        W.last = { now: +now.toFixed(1), cursor: +this.cursor.toFixed(1), streams: [...this.ahead.streams.values()].map((x) => [x.sid, x.duration, x.chunks.length ? +x.chunks[0].t0.toFixed(1) : null, x.chunks.length ? +x.chunks.at(-1).t1.toFixed(1) : null]) };
        await sleep(300);
        continue;
      }
      const cov = this.ahead.coverage(st, this.cursor);
      const atEnd = st.duration && cov >= st.duration - 0.3;
      const avail = cov - this.cursor;
      // İlk pencereler kısa (çabuk başlasın), sonra uzun (Whisper 30 sn'ye kadar bağlam kullanır)
      // Oynatmaya yakınsak (başlangıç, sarma, reklam sonrası): hızlı tanıyıcı (Moonshine) 10 sn'lik pencerelerle.
      // Whisper her çağrıda 30 sn'lik ses kadar iş yapar (kodlayıcı dolgusu); kısa pencerede yavaşlar.
      // Önde 15 sn'den fazla pay olunca Whisper 28 sn'lik pencerelerle devralır.
      // Tanıyıcı seçimi ölçülen maliyete göre (sabit bölge yok): Whisper'ın bu makinede bir pencereyi işleme
      // süresi (üstel ortalama) önümüzdeki paya sığıyorsa (×1,3 güvenlik + 4 sn hazırlık payı) Whisper, yoksa
      // hızlı tanıyıcı. Başlangıç, sarma ve reklam dönüşü ayrı kural değil: pay azsa hızlı tanıyıcı devreye girer.
      const lead = this.cursor - now;
      const costW = this.costW ?? 12;
      // Etkin pay: kapanmamış (sonu henüz tanınmamış) bir cümle varsa, ona ne zaman ihtiyaç olacağı onun
      // başlangıcıdır, imlecin konumu değil. (Ölçüm: pencere sınırına denk gelen 9 sn'lik bir cümle, sonraki
      // uzun Whisper penceresi 20 sn sürdüğü için kendi başlangıcından 5 sn sonra tanındı ve düştü.)
      const pend = this.words.length ? this.words[0].t - now : Infinity;
      const effLead = Math.min(lead, pend);
      const fast = !!this.fastW && (!this.asrW || effLead < 1.3 * costW + 4);
      // Bir sonraki pencere bitmeden kapanmamış cümleye ihtiyaç olacaksa (hazırlık payı dahil), cümle sonu beklenmeden
      // eldeki kısmı birim olarak kapatılır: cümlenin bir parçası, hiç seslendirilmemesinden iyidir (öncelik: anlam).
      // Devamı yetişirse motor ikisini hazırlıkta yine birleştirir.
      // (Açılış bekletmesinde video duruyor, zaman akmıyor: orada beklenir, ilk cümle bütün kalır.)
      if (!this.lookBack && pend < (fast ? (this.costF ?? 2) : costW) * 1.3 + 3) {
        this.m.urgentCloses = (this.m.urgentCloses || 0) + 1;
        this.closeAll();
      }
      // Öncelik: yakında çalacak cümlelerin seslendirmesi bitmeden uzun Whisper penceresine başlama (ikisi aynı
      // GPU'yu paylaşıyor) — beklemeye payımız varsa.
      if (!fast && !this.asrW?.transcribe && this.busy?.() && lead > costW + 4) { // bulut tanıma GPU kullanmaz: beklemez
        this.m.yielded = (this.m.yielded || 0) + 1;
        await sleep(200);
        continue;
      }
      const eager = false;
      // Pencere: oynatma konumuna dayanmışken (başlangıç, sarma, reklam dönüşü) kısa pencere ilk cümleyi
      // daha erken verir; pay açıldıkça uzar.
      // Bulut tanımada pencere 60 sn'ye kadar: servis uzun sesi kendisi böler; Groq'ta bağlayıcı limit istek sayısı
      // (günde 100), ses süresi değil. Kısa pencereyle 2 dk'da 19 istek gidiyordu (pencere ort. 10 sn).
      const want = fast ? (effLead < 3 ? 5 : 10) : effLead < 10 ? 10 : this.whisper ? this.maxWin() : 20;
      // Bulut tanımada pay bolken (cümleye ihtiyaç 25 sn'den uzakta) pencere dolana kadar beklenir: YouTube sesi ~10 sn'lik
      // parçalarla geliyor, hemen işlenince her parça ayrı istek oluyordu (2 dk'da 19 istek; Groq günde 100 istek).
      if (this.asrW?.transcribe && !fast && effLead > 25 && avail < want - 1 && !atEnd) {
        W.fill = (W.fill || 0) + 1;
        await sleep(400);
        continue;
      }
      if (avail < Math.min(want, 4) && !atEnd) {
        W.short++;
        await sleep(300);
        continue;
      }
      const win = Math.min(avail, want);
      const tw = performance.now();
      const c0 = this.cursor;
      const u0 = this.m.units;
      const ok = await this.process(st, this.cursor, win, atEnd && win >= avail - 0.01, avail, eager, fast);
      this.fails = 0;
      if ((this.m.trace = this.m.trace || []).length < 300)
        this.m.trace.push({ sid: st.sid, sd: st.duration ? +st.duration.toFixed(1) : null, now: +now.toFixed(1), cur: +c0.toFixed(1), win: +win.toFixed(1), avail: +avail.toFixed(1), fast, ok, next: +this.cursor.toFixed(1), ms: Math.round(performance.now() - tw), units: this.m.units - u0 });
      if (!ok) await sleep(300); // konuşma pencereden uzun sürüyor: daha fazla ses bekle
    }
  }

  // Kısa videoda (Shorts, döngüde çalar) sona gelince boş durmak yerine henüz dinlenmemiş baş kısım tanınır: başa sarınca ilk cümleler
  // hazır olur. (ortadan açılan Shorts'ta tanıyıcı sonda 58 sn boş bekliyor, başa dönünce ilk uzun cümle 5 sn'lik
  // bekletmeye sığmayıp düşüyordu.) Birimler "back" işaretlidir: motor onları şimdi çalmaya çalışmaz, geri sarınca planlar.
  async fillStart(now) {
    const st = this.ahead.streamAt(now + 0.05);
    const end = st?.duration;
    if (!end || end > LOOP_MAX || this.cursor < end - 0.4) return false;
    const g = this.landing(0);
    const avail = this.ahead.coverage(st, g) - g;
    if (g >= Math.min(now, end - 0.5) || avail < 0.5) return false;
    let stop = end; // boşluğun sonu: ilk dinlenmiş bölge
    for (const [a] of this.done) if (a > g + 0.05) stop = Math.min(stop, a);
    const edge = this.cursor;
    const seq = this.seekSeq || 0;
    const fast = !this.asrW;
    const win = Math.min(avail, stop - g, fast ? 10 : this.maxWin());
    this.filling = true;
    try {
      const last = g + win >= stop - 0.05;
      const ok = await this.process(st, g, win, last, last ? win : avail, false, fast && !!this.fastW);
      if (last || !ok) {
        this.closeAll();
        this.done.push([g, g + win]); // konuşma yoksa ya da çıkmazsa aynı yer yeniden denenmesin
      }
    } finally {
      this.filling = false;
    }
    this.m.backFills = (this.m.backFills || 0) + 1;
    if ((this.seekSeq || 0) === seq) this.cursor = edge; // arada sarıldıysa yeni konum geçerli
    return true;
  }

  maxWin() {
    return this.asrW?.transcribe ? 60 : 28;
  }

  async process(st, a, win, final, avail = win, eager = false, fast = false) {
    const audio = this.ahead.slice(st, a, a + win);
    let t0 = performance.now();
    // Hızlı yolda parçalar en fazla 6 sn: ilk parça pencere sonuna dayanmadan tamamlanır.
    const { segments } = await rpc(this.vadW, 'segment', { audio, options: { minSilence: 0.3, maxSpeech: fast ? 6 : 10, pad: 0.05 } });
    this.m.vadMs.push(performance.now() - t0);
    this.m.windows++;
    // Son parça pencere sonuna dayanıyorsa (konuşma sürüyor) bir sonraki pencereye bırak.
    let next = a + win;
    const complete = [];
    let tailCut = false;
    for (const s of segments) {
      if (!final && s.end >= win - 0.35) {
        if (eager && this.whisper) {
          complete.push({ start: s.start, end: Math.min(s.end, win) });
          tailCut = true;
          this.m.eagerWins = (this.m.eagerWins || 0) + 1;
        } else next = a + s.start;
        break;
      }
      complete.push(s);
    }
    if (!complete.length) {
      if (!segments.length) {
        // pencerede konuşma yok: ilerle
        this.cursor = a + Math.max(0.5, win - 0.35);
        return true;
      }
      // Konuşma pencere sonuna kadar sürüyor: daha uzun pencere dene; 28 sn'yi aşıyorsa zorla böl.
      const mw = fast ? 16 : this.maxWin();
      if (win < mw - 0.5 && avail > win + 0.5) return this.process(st, a, Math.min(avail, mw), final, avail, false, fast);
      if (win < mw - 0.5) return false;
      complete.push(...segments.map((s2) => ({ start: s2.start, end: Math.min(s2.end, win) })));
      next = a + Math.min(win, segments[segments.length - 1].end);
    }
    // tinyasr (hızlı tanıyıcı): kelime zamanı ve noktalama verdiği için Whisper'la aynı yoldan geçer
    const tiny = fast && !!this.fastW?.tiny;
    if (tiny && complete.length) await this.processTiny(audio, a, win, complete, final);
    else if (this.whisper && !fast && complete.length) {
      // Whisper: tüm tamamlanmış parçalar tek pencerede, kelime zaman damgalarıyla.
      const a0 = complete[0].start;
      const b0 = complete[complete.length - 1].end;
      const seg = audio.slice(Math.round(a0 * 16000), Math.round(b0 * 16000));
      t0 = performance.now();
      // Dil sabit: çok dilli Whisper müzik/gürültüde yanlış dil seçmesin (.en modeller bu seçenekleri yok sayar).
      const opts = this.asrName && !/\.en_/.test(this.asrName) ? { return_timestamps: 'word', language: 'english', task: 'transcribe' } : { return_timestamps: 'word' };
      // Bulut tanıma: aynı biçimde sonuç döner; zincir boşsa (limit/hata) bu pencere hızlı yerel tanıyıcıyla işlenir.
      const cloud = !!this.asrW?.transcribe;
      const r = cloud ? await this.asrW.transcribe(seg) : await within(rpc(this.asrW, 'transcribe', { audio: seg, options: opts }, [seg.buffer]), 90000, 'tanıma');
      if (cloud) {
        if (r) {
          this.m.cloudWins = (this.m.cloudWins || 0) + 1;
          this.cloudMissRun = 0;
        } else {
          this.m.cloudMiss = (this.m.cloudMiss || 0) + 1;
          this.cloudMissRun = (this.cloudMissRun || 0) + 1;
          this.onCloudMiss?.(this.cloudMissRun);
          if (this.fastW) return this.process(st, a, win, final, avail, false, true);
          return false;
        }
      }
      const ms = performance.now() - t0;
      this.m.asrMs.push(ms);
      // pencere başına maliyet (28 sn'lik pencereye ölçeklenmiş), üstel ortalama
      const perWin = (ms / 1000) * Math.max(1, 28 / Math.max(8, win));
      this.costW = this.costW ? 0.7 * this.costW + 0.3 * perWin : perWin;
      this.m.segs += complete.length;
      let words = (r.chunks || [])
        .map((c) => ({ w: c.text.trim(), t: a + a0 + c.timestamp[0], d: Math.max(0.05, (c.timestamp[1] ?? c.timestamp[0] + 0.2) - c.timestamp[0]) }))
        .filter((x) => x.w && !/^[([♪]/.test(x.w) && hasWord(x.w));
      if (tailCut) {
        // Pencere sonunda kesilen konuşma: son 0,5 sn'deki kelimeler (yarım kalmış olabilir) bir sonraki
        // pencerede bağlamıyla yeniden tanınır.
        const keep = words.filter((x) => x.t + x.d <= a + win - 0.5);
        if (keep.length) {
          const last = keep[keep.length - 1];
          next = Math.max(a + 0.5, Math.min(a + win, last.t + last.d + 0.02));
        } else next = a + complete[complete.length - 1].start;
        if (keep.length && keep[keep.length - 1]) keep[keep.length - 1].w = keep[keep.length - 1].w.replace(/[.?!]+$/, ''); // kesimde uydurulan nokta
        words = keep;
      }
      this.addWords(words);
    } else if (fast) {
      this.m.fastWins = (this.m.fastWins || 0) + 1; // bu pencerede konuşma yok
      this.costF = this.costF ? 0.7 * this.costF : 1e-6;
    }
    // aralarda uzun sessizlik varsa bekleyen cümleyi kapat
    this.flush(next, final);
    this.done.push([a, next]);
    if (this.done.length > 200) this.done.shift();
    this.cursor = next;
    return true;
  }

  // Hızlı tanıyıcı (tinyasr). Pencerenin bitmiş konuşması tek seferde, ARDINDAN GELEN sesle birlikte dinletilir (en çok 2 sn):
  // model konuşmanın sürdüğünü duyunca pencere sonuna uydurma nokta koymuyor. Sınırdan sonra başlayan kelimeler atılır, sonraki
  // pencerede bütün olarak tanınır. Kelime başları Whisper'a göre sabit ~0,12–0,16 sn geç (8 video ölçümü): TINY_SHIFT ile alınır.
  async processTiny(audio, a, win, complete, final) {
    const a0 = Math.max(0, complete[0].start - 0.2);
    const b0 = complete[complete.length - 1].end;
    const b1 = Math.min(win, b0 + 2);
    const seg = audio.slice(Math.round(a0 * 16000), Math.round(b1 * 16000));
    const t0 = performance.now();
    const r = await rpc(this.fastW, 'transcribe', { audio: seg, lang: SRC.lang }, [seg.buffer]);
    const ms = performance.now() - t0;
    this.m.asrMs.push(ms);
    this.m.fastWins = (this.m.fastWins || 0) + 1;
    this.costF = this.costF ? 0.7 * this.costF + 0.3 * (ms / 1000) : ms / 1000;
    this.m.segs += complete.length;
    const words = (r.chunks || [])
      .map((c) => {
        const t = Math.max(a, a + a0 + c.timestamp[0] - TINY_SHIFT);
        return { w: c.text.trim(), t, d: Math.max(0.05, a + a0 + c.timestamp[1] - t) };
      })
      .filter((x) => x.w && hasWord(x.w) && x.t < a + b0);
    // Ardından ses yoksa (konuşma pencere sonuna dayanmış, zorla bölünmüş) son nokta güvenilmez
    const last = words[words.length - 1];
    if (last && !final && b1 - b0 < 0.3) last.w = last.w.replace(/[.?!]+$/, '');
    this.addWords(words);
  }

  // Henüz birim olmamış (kapanmamış) ilk kelimenin zamanı; yoksa null.
  pendingStart() {
    return this.words.length ? this.words[0].t : null;
  }

  addWords(list, relogged = 0) {
    for (const [k, x] of list.entries()) {
      // Sessizlikten sonra başlayan kelime: önceki bekleyen cümle 1,2 sn'den uzun bir duraklamayla bittiyse kapat.
      const last = this.words[this.words.length - 1];
      // Kelime bitişi sonraki kelimenin başını geçemez, tek kelime 1,5 sn'den uzun sayılmaz (tanıyıcılar cümle sonu
      // kelimesini 1–17 sn şişkin verebiliyor; sonraki cümleler "çakışıyor" sanılıyordu).
      x.d = Math.min(x.d, 1.5);
      if (last && x.t > last.t) last.d = Math.min(last.d, Math.max(0.05, x.t - last.t));
      if (last && x.t - (last.t + last.d) >= 1.2 && !DANGLING.has(bare(last.w))) this.closeAll();
      this.words.push(x);
      // kelime akışı kaydı (kesim kararlarını sonradan öğrenmek için)
      if (k >= relogged && (this.m.wordLog = this.m.wordLog || []).length < 2500) this.m.wordLog.push([x.w, +x.t.toFixed(2), +x.d.toFixed(2)]);
    }
    // tamamlanan cümleler: her biri ayrı birim (uzunsa önce konuşulabilir parçalara bölünür)
    const endAt = () => this.words.findIndex((x) => /[.?!]["')\]]*$/.test(x.w) && !ABBR.test(x.w));
    for (let k = endAt(); k >= 0; k = endAt()) {
      this.cutLong(k + 1, true);
      this.closeUpTo(endAt() + 1);
    }
    this.cutLong(this.words.length, false);
  }

  // Bekleyen kelimelerin tamamını birim olarak kapat (uzunsa önce böl).
  closeAll() {
    this.cutLong(this.words.length, true);
    this.closeUpTo(this.words.length);
  }

  // Konuşulabilir birim: words[0..end) kısmı UNIT_MAX_SEC'i ya da 28 kelimeyi aşıyorsa en güçlü sınırdan bölünür
  // (noktalama > duraklama > yan cümle başı). Kısa birimler Türkçenin başlayabileceği daha çok nokta demektir.
  // complete: bu kısmın sonu kesin (cümle sonu ya da duraklama); değilse iyi sınır yoksa biraz daha beklenir.
  // Birim üst süresi: oynatma konumuna yakınken (pay < 5 sn) 4 sn — Türkçenin başlayabileceği nokta erken gelsin;
  // pay varken 8 sn (daha bütün cümle, daha iyi çeviri).
  unitMax() {
    const now = this.getNow?.();
    return UNIT_MAX_SEC;
  }

  cutLong(end, complete) {
    const MAX = this.unitMax();
    for (;;) {
      const w = this.words;
      const n = Math.min(end, w.length);
      if (n < 6) return;
      const dur = w[n - 1].t + w[n - 1].d - w[0].t;
      if (dur <= MAX && n <= UNIT_MAX_WORDS) return;
      let best = -1;
      let bestScore = 0;
      for (let k = 2; k < n - 3 && k < UNIT_MAX_WORDS; k++) { // sol parça da kelime sınırını aşmasın
        const left = w[k].t + w[k].d - w[0].t;
        if (left < 2 || left > MAX) continue;
        if (DANGLING.has(bare(w[k].w)) || NO_CUT_AFTER.has(bare(w[k].w))) continue; // yarım kalan parça
        const pause = w[k + 1].t - (w[k].t + w[k].d);
        let score = Math.min(2, Math.max(0, pause) * 4);
        if (/[,;:—–-]$/.test(w[k].w)) score += 3;
        if (SAFE_STARTS.has(bare(w[k + 1].w))) score += 1;
        if (score > bestScore) {
          bestScore = score;
          best = k;
        }
      }
      if (!complete && bestScore < 1 && dur <= 1.5 * MAX && n <= UNIT_MAX_WORDS) return; // iyi sınır yoksa biraz daha bekle
      if (best < 0) {
        // Uygun sınır yok (ör. uzun duraklamasız akış): yarım bırakmayan bir kelimeden kes. Sol parça hem süre
        // hem kelime sınırının içinde kalır (eskiden yalnızca süreye bakılıyordu: hızlı konuşmada 29–35
        // kelimelik birimler çıkıyordu). Tamamı iki parçaya sığıyorsa ortaya en yakın yerden kesilir: sona
        // 3–4 kelimelik, süresi çok kısa bir kuyruk birim bırakmak onu "geç" düşmeye aday yapar.
        const two = dur <= 2 * MAX && n <= 2 * UNIT_MAX_WORDS;
        let bestDist = Infinity;
        for (let k = Math.min(n - 4, UNIT_MAX_WORDS - 1); k >= 2; k--) {
          if (w[k].t + w[k].d - w[0].t > MAX || DANGLING.has(bare(w[k].w))) continue;
          const dist = two ? Math.abs(k + 1 - n / 2) : 0;
          if (dist < bestDist) {
            bestDist = dist;
            best = k;
          }
        }
        if (best < 0) best = Math.min(19, n - 4);
      }
      this.m.splits = (this.m.splits || 0) + 1;
      this.closeUpTo(best + 1);
      end -= best + 1;
    }
  }

  flush(until, final) {
    const last = this.words[this.words.length - 1];
    if (!last) return;
    if (final || until - (last.t + last.d) >= 1.2) this.closeAll();
  }

  closeUpTo(n) {
    const part = this.words.slice(0, n);
    this.words = this.words.slice(n);
    if (!part.length) return;
    const text = part.map((x) => x.w).join(' ').replace(/\s+([,.?!])/g, '$1');
    if (!hasWord(text)) return;
    const u = { start: +part[0].t.toFixed(3), end: +(part[part.length - 1].t + part[part.length - 1].d).toFixed(3), text, src: 'ahead', ...(this.filling ? { back: true } : {}) };
    const now = this.getNow();
    if (now !== null) this.m.leadS.push(u.start - now);
    this.m.units++;
    this.onUnits([u]);
  }
}

export { normWords };
