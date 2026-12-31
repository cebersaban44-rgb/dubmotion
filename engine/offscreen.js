// Dublaj oturumu (offscreen document): modelleri yükler, videonun dilini kontrol eder ve modu seçer.
//  - İnsan eliyle yazılmış İngilizce altyazı varsa: altyazı modu (metin altyazıdan gelir).
//  - Yoksa: önden ses modu (oynatıcının önden indirdiği ses yazıya çevrilir).
import './yerel.js';
import { syllables } from './shorten.js';
import { hasHalf, onPacks, packGet, packList, packPause, packRemove, requiredReady } from './packs.js';
import { CFG, LOGS, dropWorker, log, rpc, sleep, within } from './common.js';
import { createCloudMt } from './cloud-mt.js';
import { createCloudAsr } from './cloud-asr.js';
import { speakableTr } from './tr-speak.js';
import { createPageDucker, openOutput } from './audio.js';
import { DubEngine } from './dub-engine.js';
import { AheadAudio, AheadTranscriber } from './ahead.js';
import { decideLang, nameOf, HEAR, LOCAL_ASR } from './lang-gate.js';
import { SRC, isEn, setSrc } from './src-lang.js';

let S = null;
let pagePort = null;
let pageTab = null; // bağlı sayfanın sekmesi
const mutedTabs = new Set(); // Chrome'da susturulmuş sekmeler
function setMuted(tabId, muted) {
  mutedTabs[muted ? 'add' : 'delete'](tabId);
  S?.engine?.setGain?.();
}

// ---------------------------------------------------------------- sayfa (YouTube köprüsü) bağlantısı
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'dublaj-page') return;
  log('sayfa bağlandı, oturum var mı:', !!S);
  pagePort = port;
  const tab = port.sender?.tab;
  pageTab = tab?.id ?? null;
  if (tab?.mutedInfo) setMuted(tab.id, tab.mutedInfo.muted);
  if (S) {
    S.port = port;
    if (S.native) port.postMessage({ type: 'native-audio' });
    for (const m of S.untold?.splice(0) || []) port.postMessage(m);
  }
  port.onMessage.addListener((msg) => onPageMessage(msg));
  port.onDisconnect.addListener(() => {
    if (pagePort === port) pagePort = null;
    if (S?.port !== port) return;
    S.port = null;
    stop(); // sayfa gitti (yenileme, başka siteye geçiş): Türkçe arkasından konuşmasın
  });
});

// Sayfaya söylenmesi gereken haberler: sayfa henüz bağlanmadıysa bekletilir (önceden yüklü motor sayfadan hızlı davranınca haber kayboluyor,
// kullanıcı 45 sn sessizlikten sonra yanlış bir hata görüyordu).
function tell(m) {
  if (m.type === 'lang' && S?.videoId) m.videoId = S.videoId; // sayfa, geçilmiş bir videonun haberini tanıyıp atar
  if (S?.port) S.port.postMessage(m);
  else if (S) (S.untold ||= []).push(m);
}

function onPageMessage(msg) {
  if (msg.type !== 'clock') log('sayfa mesajı:', msg.type, msg.units ? msg.units.length : msg.reason || '');
  if (!S) return;
  if (msg.type === 'clock') {
    S.lastClock = msg;
    S.engine?.onClock?.(msg);
  } else if (msg.type === 'mt-reload') {
    // dil paketi indirildi: çevirmeni yeniden kur (sonraki cümleler Chrome çevirmeniyle)
    delete M.mt;
    getMt()
      .then((mt) => {
        if (S) useMt(mt); // bulut zinciri korunur, yedeği yenilenir
        log('çevirmen yenilendi', mt.engine);
        S?.port?.postMessage({ type: 'mt-status', engine: mt.engine });
      })
      .catch((e) => log('çevirmen yenilenemedi', e));
  } else if (msg.type === 'hold-cancel') {
    S.engine?.cancelHold?.(msg.why);
  } else if (msg.type === 'flags') {
    S.flags = msg.flags || '';
  } else if (msg.type === 'audio') {
    S.ahead ||= new AheadAudio();
    S.ahead.onMessage(msg);
  } else if (msg.type === 'units' || msg.type === 'no-captions') {
    if (S.changedTo && msg.videoId && msg.videoId !== S.changedTo) return void log('eski videonun yanıtı atıldı', msg.videoId);
    S.captions = msg;
    if (msg.videoId) S.videoId = msg.videoId;
    S.captionsWaiters.forEach((r) => r(msg));
    S.captionsWaiters = [];
    if (S.ready) chooseMode();
  } else if (msg.type === 'video-changed') {
    log('video değişti', msg.videoId);
    S.lastClock = null; // önceki videonun saati yeni oturuma taşınmasın
    S.ahead?.setVideo(msg.videoId);
    S.videoId = S.changedTo = msg.videoId;
    S.heard = null;
    S.langState = null;
    setSrc('en');
    S.noAudio = 0;
    S.captions = null;
    S.engine?.stop();
    S.engine = null;
  } else if (msg.type === 'live') {
    S.live = { dvr: msg.dvr, ok: msg.ok, behind: msg.behind, room: msg.room };
    log('canlı yayın', JSON.stringify(S.live));
  } else if (msg.type === 'lang-force') {
    if (msg.lang === 'muzik') S.musicOk = msg.videoId; // müzik videosunda "Yine de dinle": dil kararı yine olağan yoldan
    else if (msg.lang === 'kendi') S.ownOk = msg.videoId; // videonun kendi Türkçe sesi varken "Dubmotion ile dinle"
    else if (msg.lang === 'auto') S.langForce = S.langState = S.heard = null; // "Videonun dili: Otomatik"
    else if (/^[a-z]{2,3}$/.test(msg.lang || 'en')) S.langForce = { videoId: msg.videoId, lang: msg.lang || 'en' };
    log('kullanıcı seçti', msg.videoId, msg.lang);
    if (S.engine && !['muzik', 'kendi'].includes(msg.lang)) { // dublaj sürerken dil değişti: yeni dille baştan
      S.engine.stop();
      S.engine = null;
    }
    if (S.ready) chooseMode();
  }
}

function waitCaptions(ms) {
  if (S.captions) return Promise.resolve(S.captions);
  return Promise.race([new Promise((r) => S.captionsWaiters.push(r)), sleep(ms).then(() => null)]);
}

// ---------------------------------------------------------------- kalıcı model önbelleği
// Modeller oturumlar arasında bellekte kalır; YouTube'da video sayfası açılınca önceden yüklenir
// (dublaj düğmesine basınca beklemeden başlasın).
const M = {};
const timed = async (name, fn) => {
  const t0 = performance.now();
  const r = await fn();
  M.loadMs = { ...(M.loadMs || {}), [name]: Math.round(performance.now() - t0) };
  log('yüklendi:', name, M.loadMs[name], 'ms');
  return r;
};
function cached(name, fn) {
  if (!M[name]) {
    const p = (M[name] = timed(name, fn).catch((e) => {
      if (M[name] === p) delete M[name];
      throw e;
    }));
  }
  return M[name];
}
// Modeli çalışanına yükler. Olmazsa (hata, çöken çalışan, 2 dk yanıt yok) çalışan kapatılır: yarım model bellekte durmaz, sonraki deneme temiz başlar.
async function loadIn(w, fn) {
  try {
    return await within(fn(w), 120000, 'model yükleme');
  } catch (e) {
    dropWorker(w);
    throw e;
  }
}
// 16 bitlik ses bu kartta açılmıyor ya da ilk cümlede bozuluyorsa bir kez 32 bitliğiyle denenir ve tarayıcı güncellenene kadar öyle kalır. Neden: bazı
// AMD sürücüleri 16 bitlik kodu derlerken çöküyor; Google bu yüzden Chrome 161'de Windows'taki bütün AMD kartlarda onu kapatıyor.
const getTts = () =>
  cached('tts', () =>
    loadTts().catch((e) => {
      const st = CFG.tts.supertonic;
      if (st.precision === 'fp32' || /GPU_YOK|FP32_YOK/.test(String(e?.message))) throw e;
      log('16 bitlik ses açılmadı, 32 bitlik deneniyor', e);
      st.precision = 'fp32';
      return loadTts().then(
        (t) => (chrome.runtime.sendMessage({ target: 'sw', type: 'voice32' }).catch(() => {}), t),
        (e2) => ((st.precision = 'auto'), Promise.reject(e2)),
      );
    }));
const loadTts = () =>
    loadIn((M.ttsW = new Worker(new URL('./tts.worker.js', import.meta.url), { type: 'module' })), async (w) => {
      const load = await rpc(w, 'load', CFG.tts);
      await rpc(w, 'synth', { text: 'Hazır.', voice: CFG.voice, speed: 1 }); // ısınma; ekran kartı sorunları ancak ilk seslendirmede çıkıyor (oturum o zaman yalnız altyazıyla sürer)
      // Tipik uzunlukta bir cümleyle de ısıt: oturumun ilk gerçek hazırlığı soğukken 2–7 sn sürüyordu (olağan ~1 sn).
      await rpc(w, 'synth', { text: 'Bugün size bu konuyu adım adım anlatacağım ve sonunda neden bu kadar önemli olduğunu birlikte göreceğiz.', voice: CFG.voice, speed: 1.1 });
      return { w, load };
    });
function dropTts(w) {
  if (M.ttsW === w) delete M.tts;
  dropWorker(w);
}
const getMt = () =>
  cached('mt', async () => {
    const t = await within(translator(), 120000, 'çevirmen');
    await Promise.resolve(t.fn('This is a short sentence to warm up the translator.')).catch(() => {}); // ısınma
    return t;
  }).then((t) => {
    if (t.engine === 'yok') delete M.mt; // Chrome'un paketi sonradan inebilir: "yok" akılda tutulmaz
    return t;
  });

// ---------------------------------------------------------------- ses motorunun onarımı
// Ses motoru video ortasında bozulabilir (ekran kartı sıfırlandı, çalışan çöktü). Art arda 3 cümle üretilemezse ya da motor bozulduğunu kendisi söylerse
// çalışan kapatılıp oturumda bir kez yeniden kurulur; yine olmazsa izleyene söylenir. (Eskiden her cümle sessizce düşüyor, düğme "açık" yazıyordu.)
const VOICE_TRIES = 3;
const synth = (w, p) => within(rpc(w, 'synth', p), 30000, 'seslendirme'); // olağan ~1 sn, soğukken 2–7 sn, ekran kartı doluyken daha uzun
async function speak(sess, p) {
  await sess.voiceFix;
  if (sess.dead) throw new Error('SES_YOK');
  const w = sess.ttsW;
  try {
    const r = await synth(w, p);
    sess.voiceFails = 0;
    return r;
  } catch (e) {
    if (S !== sess || sess.subsOnly || sess.dead) throw e;
    if (sess.ttsW === w) {
      sess.voiceFails = /GPU_KAYIP|YANIT_YOK/.test(e.message) ? VOICE_TRIES : (sess.voiceFails || 0) + 1;
      if (sess.voiceFails < VOICE_TRIES) throw e;
      if (sess.voiceFix) giveUp(sess, e);
      else sess.voiceFix = renewVoice(sess, w, e);
    }
    return speak(sess, p); // yenisiyle; yenilenemediyse SES_YOK
  }
}
async function renewVoice(sess, w, why) {
  log('ses motoru bozuldu, yeniden kuruluyor', why);
  sess.fixing = true; // düğme "hazırlanıyor" yazar
  sendBase();
  dropTts(w);
  try {
    sess.ttsW = (await within(getTts(), 45000, 'ses motoru')).w;
    sess.voiceFails = 0;
    log('ses motoru yenilendi');
  } catch (e) {
    giveUp(sess, e);
  }
  sess.fixing = false;
  sendBase();
  if (sess.engine) sess.engine.warmAt = sess.engine.contentNow?.() ?? 0; // onarım sırasında düşen cümleler "bilgisayar yavaş" sayılmaz
}
function giveUp(sess, why) {
  if (S !== sess || sess.dead) return;
  log('onarılamadı', why);
  sess.dead = true;
  dropTts(sess.ttsW);
  M.broken = true; // oturum bitince arka plan belgesi kapanır: yeniden başlatınca bütün modeller baştan yüklenir
  tell({ type: 'lang', state: 'hata', why: 'bozuk' });
  save();
}
// Oturum dışındaki kısa işler ("Dinle", hız ölçümü): bozuk kalmış motor bir kez yenilenir, yoksa hep aynı hatayı verirdi.
async function sayNow(p) {
  const { w } = await getTts();
  try {
    return await synth(w, p);
  } catch (e) {
    if (S) throw e; // oturumun motorunu oturum onarır
    dropTts(w);
    return synth((await getTts()).w, p);
  }
}

const asrWorker = (cfg) => async () => {
  const w = new Worker(new URL('./asr.worker.js', import.meta.url), { type: 'module' });
  const info = await rpc(w, 'load', cfg);
  M.asrInfo = { model: cfg.model, loadMs: Math.round(info.loadMs), warmupMs: Math.round(info.warmupMs), adapter: info.adapter };
  return w;
};
// Büyük tanıyıcı (Whisper) yüklemesi ~20–40 sn işlemci/GPU yükü getirir. Gerçek zamanlı iş önce gelir:
// önden ses dublajı sürerken ve hızlı tanıyıcının oynatmanın önündeki payı azken yükleme başlamaz; yükleme
// sürerken pay kritik düzeye inerse yükleme durdurulur (işçi kapatılır) ve pay yeniden açılınca baştan başlar.
const D_HOLD_LOOKBACK = 4; // başlangıç bekletmesinde tanıma bu kadar geriden başlar (süren cümlenin başı)
// Whisper yüklemesi gerçek zamanlı işle çakışınca hızlı tanıyıcı ~2 kat yavaşlıyor; yükleme yarıda kesilen oturumlarda
// kayıp %0,75 yerine %3 (ölçüm, 66 oturum). Bu yüzden yükleme ancak bol pay varken başlar ve kesilirse hemen
// yeniden denenmez (kesilen yükleme ekran kartını boşa çalıştırır): en az 30 sn ve 45 sn pay beklenir.
const WHISPER_START_SLACK = 35; // sn: yükleme bu kadar pay varken başlar
const WHISPER_ABORT_SLACK = 6; // sn: pay bunun altına inerse yükleme durdurulur
function aheadSlack() {
  const e = S?.engine;
  const tr = e?.aheadTr;
  if (!e) return Infinity; // dublaj yok: yükleme serbest
  // (Denendi ve geri alındı: bekletme sırasında Whisper yüklememek, yüklemeyi video oynarken yapmaya itti;
  // gerçek zamanlı işle çakışıp hızlı tanıyıcıyı 6 kat yavaşlattı ve yükleme defalarca kesildi; BBC %47.)
  // Altyazı modunda Whisper gerekmez ama yüklemesi seslendirmeyle GPU'yu paylaşır: yakında çalacak cümleler
  // hazır değilken başlamaz (5 sn içinde hazır olmayan varsa durur); hazırlık önde gidince serbest.
  if (!tr || e.kindOf !== 'ahead') return e.pendingSoon?.(5) ? 0 : e.pendingSoon?.(20) ? 10 : Infinity;
  const now = e.contentNow?.();
  // İçerik konumu henüz bilinmiyorsa (ör. ön reklam, içerik akışı gelmedi) korunacak gerçek zamanlı iş yoktur:
  // yükleme serbest (eskiden 0 dönüyordu: reklam boyunca yükleme boşuna erteleniyor, süren yükleme kesiliyordu).
  if (now === null || now === undefined) return Infinity;
  if (tr.cursor === null || tr.cursor === undefined) return 0;
  return tr.cursor - now;
}
// Whisper isteğe bağlı pakettir ("İngilizcede daha iyi anlama"); yoksa her pencereyi hızlı tanıyıcı (tinyasr) işler.
// 16 bitlik hesap isteyen modeldir: yapamayan ya da 16 bitlik sesi çöken kartta denenmez. İki kez açılmazsa bu oturumda bırakılır.
const hasWhisper = async () =>
  !M.whisperFailed && CFG.tts.supertonic.precision !== 'fp32' && (await hasHalf()) &&
  fetch(`/models/${CFG.aheadAsr.model}/config.json`, { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
const whisperWaiters = [];
const onWhisperReady = (fn) => (M.whisperW ? fn(M.whisperW) : whisperWaiters.push(fn));
async function whisperLoop() {
  if (M.whisperW || M.whisperLooping) return;
  M.whisperLooping = true;
  try {
    let fails = 0;
    while (!M.whisperW && !M.whisperFailed) {
      if (aheadSlack() < (M.whisperAborted ? 45 : WHISPER_START_SLACK) || performance.now() < (M.whisperRetryAt || 0)) {
        M.whisperDeferred = (M.whisperDeferred || 0) + 1;
        await sleep(300);
        continue;
      }
      const cfg = CFG.aheadAsr;
      const t0 = performance.now();
      const w = new Worker(new URL('./asr.worker.js', import.meta.url), { type: 'module' });
      let watch;
      const aborted = new Promise((resolve) => {
        watch = setInterval(() => aheadSlack() < WHISPER_ABORT_SLACK && resolve('abort'), 300);
      });
      try {
        const r = await Promise.race([rpc(w, 'load', cfg), aborted]);
        if (r === 'abort') {
          w.terminate();
          M.whisperAborted = (M.whisperAborted || 0) + 1;
          M.whisperRetryAt = performance.now() + 30000;
          log('Whisper yüklemesi ertelendi (önümüzdeki pay az)');
          continue;
        }
        M.asrInfo = { model: cfg.model, loadMs: Math.round(r.loadMs), warmupMs: Math.round(r.warmupMs), adapter: r.adapter };
        M.loadMs = { ...(M.loadMs || {}), whisper: Math.round(performance.now() - t0) };
        M.whisperW = w;
      } catch (err) {
        w.terminate();
        log('Whisper yüklenemedi', err);
        if (++fails >= 2) M.whisperFailed = true; // hızlı tanıyıcı işi sürdürür
        else await sleep(10000);
      } finally {
        clearInterval(watch);
      }
    }
  } finally {
    M.whisperLooping = false;
  }
  whisperWaiters.splice(0).forEach((f) => f(M.whisperW));
}
const getWhisper = () => {
  whisperLoop();
  return new Promise((resolve) => onWhisperReady(resolve));
};
// Hızlı tanıyıcı: tinyasr (8 videoda hata %8,9; ekran kartı istemez, noktalama ve kelime zamanı verir).
const getFastAsr = () =>
  cached('fastAsr', () =>
    loadIn(new Worker(new URL('./tiny.worker.js', import.meta.url), { type: 'module' }), async (w) => {
      M.tinyLoad = await rpc(w, 'load', { base: '/models/tinyasr' });
      w.tiny = true;
      return w;
    }));
const getSpk = () =>
  cached('spk', () =>
    loadIn(new Worker(new URL('./spk.worker.js', import.meta.url), { type: 'module' }), async (w) => {
      await rpc(w, 'load', { model: 'onnx-community/wespeaker-voxceleb-resnet34-LM', dtype: 'q8' });
      // ısınma: ilk gömme hesaplaması soğukken uzun sürer (oturumun ilk cümlesinin hazırlığını geciktiriyordu)
      const noise = new Float32Array(16000 * 3).map(() => (Math.random() - 0.5) * 0.02);
      await rpc(w, 'embed', { audio: noise }); // burada hata verirse model yüklenmemiş sayılır ve kayda geçer (1.0.1'de her gömme sessizce düşüyordu)
      return {
        embed: (pcm) =>
          rpc(w, 'embed', { audio: pcm.slice() }).then((r) => r.emb, (e) => {
            if (!M.spkErr) log('konuşmacı gömmesi alınamadı', e);
            M.spkErr = String(e?.message || e).slice(0, 200);
            throw e;
          }),
      };
    }));
const getVadFile = () =>
  cached('vadFile', () =>
    loadIn(new Worker(new URL('./vad.worker.js', import.meta.url), { type: 'module' }), async (w) => {
      await rpc(w, 'load');
      return w;
    }));

// Bulut kullanımı servis çalışanına toplu bildirilir (kalan hak göstergesi için kalıcı sayaç orada)
let useBuf = [];
let useTimer = 0;
function onUse(x) {
  useBuf.push(x);
  useTimer ||= setTimeout(() => {
    useTimer = 0;
    chrome.runtime.sendMessage({ target: 'sw', type: 'use', items: useBuf.splice(0) }).catch(() => {});
  }, 3000);
}

// "Orijinal ses: Kapalı" → cümle aralarında da sessiz; öteki düzeylerde aralarda tam ses
const sendBase = () => S?.port?.postMessage({ type: 'duck-base', base: M.settings?.origLevel === 'kapali' && !S.subsOnly && !S.fixing ? 0 : 1 });

// Biçim: 'ses' | 'ikisi' (ses ve altyazı) | 'altyazi' (yalnız altyazı). Oturum sürerken de değişir: hazır cümleler yeni biçimle yeniden hazırlanır.
const viewOf = (st) => st?.view || 'ses';
const silentClip = (text, speed) => ({ audio: new Float32Array(Math.round(16000 * Math.max(0.9, syllables(speakableTr(text)) / 6.5 / (speed || 1)))), sr: 16000, ms: { total: 0 } });
async function setSubsOnly(why) { // why: null | 'secim' | 'cihaz'
  const sess = S;
  if (!why && !sess.ttsW) {
    const t = await getTts().catch((e) => (log('ses üretilemiyor', e), null));
    if (S !== sess) return;
    if (t) sess.ttsW = t.w;
    else why = 'cihaz';
  }
  if (!!sess.subsOnly === !!why && sess.ducker) return;
  sess.ducker?.release();
  sess.subsOnly = why;
  sess.ducker = why ? { span() {}, release() {} } : createPageDucker(sess.ctx, () => S?.port, CFG.duck);
  sendBase();
  sess.engine?.remake?.();
  if (why) tell({ type: 'lang', state: 'yalniz-altyazi', why });
}

// Oturumun çevirmeni: servis bağlı ve açıksa bulut zinciri (yedeği cihazdaki çevirmen), değilse yalnız cihazdaki. Eski zincir kapatılır.
function useMt(base) {
  const ck = M.settings?.cloudOn !== false ? M.settings?.cloudKeys || {} : {};
  const old = S.mt;
  S.mtBase = base;
  S.mt = Object.values(ck).some(Boolean) ? createCloudMt({ onUse, keys: ck, mode: old?.mode || S.engine?.kindOf, fallback: base, log }) : base;
  old?.close?.();
  S.mt.setTitle?.(S.captions?.title || '');
  if (S.mt !== base) log('bulut çeviri zinciri', S.mt.providers);
  const missing = base.engine === 'yok' && S.mt === base; // Chrome'un paketi inmemiş ve servis yok: dil ve müzik kontrolünden sonra söylenir
  if (missing && !S.mtMissing && S.engine) restart();
  S.mtMissing = missing;
}
// Süren videoda karar baştan verilir (bir şey artık mümkün değilse nedeni sayfada söylenir)
function restart() {
  setTimeout(() => {
    if (!S?.engine) return;
    S.engine.stop();
    S.engine = null;
    S.langState = null;
    chooseMode();
  }, 0);
}

function applySettings(st) {
  M.settings = st;
  if (st.voice32) CFG.tts.supertonic.precision = 'fp32';
  CFG.trGain = Math.max(0, Math.min(1.5, (st.trLevel ?? 100) / 100));
  Object.assign(CFG, { kisik: { duckGapDb: 25, duckMinDb: 12, duck: 0.1 }, orta: { duckGapDb: 17, duckMinDb: 8, duck: 0.2 }, yuksek: { duckGapDb: 10, duckMinDb: 4, duck: 0.4 }, kapali: { duck: 0 } }[st.origLevel] || {});
  sendBase();
  CFG.forceVoice = st.voice && st.voice !== 'auto' ? (st.voice[0] === 'M' ? 'erkek_' : 'kadin_') + st.voice : null;
  // Bulut tanıma: anahtar varsa altyazısız modda yerel Whisper yerine; anahtarlar değişmedikçe aynı zincir
  // korunur (servislerin dinlenme/limit durumu oturumlar arası sürer).
  const ck = st.cloudOn !== false ? st.cloudKeys || {} : {};
  const sig = JSON.stringify([ck.groq, ck.cloudflare]);
  if (sig !== M.cloudAsrSig) {
    M.cloudAsrSig = sig;
    const old = M.cloudAsr;
    M.cloudAsr = ck.groq || ck.cloudflare ? createCloudAsr({ keys: ck, log, onUse }) : null;
    if (M.cloudAsr) log('bulut tanıma zinciri', M.cloudAsr.providers);
    // Dublaj sürerken servis kapatıldıysa ya da anahtar silindiyse ses o anda gitmez olur. (Eski hata: süren oturum
    // eski anahtarlarla göndermeyi sürdürüyordu; ayar sayfası ise "şu an çıkmıyor" diyordu.)
    old?.close();
    if (old && S?.engine?.aheadTr?.asrW === old) {
      if (isEn() || LOCAL_ASR.includes(SRC.lang)) S.engine.aheadTr.onCloudMiss?.(3); // bilgisayardaki tanıyıcıya döner
      else restart(); // bu dil bilgisayarda dinlenemiyor: nedeni kullanıcıya söylenir
    }
  }
  const mtSig = JSON.stringify([ck.groq, ck.deepl, ck.gemini, ck.cloudflare, ck.openrouter]);
  if (mtSig !== M.cloudMtSig) {
    M.cloudMtSig = mtSig;
    if (S?.mtBase) useMt(S.mtBase);
  }
  if (S?.ready) setSubsOnly(viewOf(st) === 'altyazi' ? 'secim' : S.subsOnly === 'cihaz' ? 'cihaz' : null).catch((e) => log('biçim değişmedi', e));
}

async function preload() {
  if (M.preloading) return;
  M.preloading = true;
  const t0 = performance.now();
  try {
    // Sıralı yükleme: aynı anda birkaç büyük model belleği (8 GB RAM / 4 GB GPU) zorlamasın.
    await getTts();
    await getMt();
    await getVadFile();
    await getSpk().catch((e) => log('konuşmacı modeli yüklenemedi', e));
    await getFastAsr().catch((e) => log('hızlı tanıyıcı yüklenemedi', e));
    // Bulut tanıma varsa yerel Whisper önceden yüklenmez (ekran kartı ve bellek ses üretimine kalır); bulut düşerse
    // oturum içinde gerektiğinde yüklenir.
    if (!M.cloudAsr?.providers.length && (await hasWhisper())) await getWhisper(); // gerçek zamanlı işe yol verir (whisperLoop)
    log('önceden yükleme: çekirdek' + (M.cloudAsr?.providers.length ? ' (tanıma bulutta)' : ' + Whisper') + ' hazır', Math.round(performance.now() - t0), 'ms');
    M.preloadDone = true;
  } catch (e) {
    log('önceden yükleme hatası', e);
    M.preloading = false; // sonraki açılışta yeniden denensin
  }
}

// ---------------------------------------------------------------- modeller
// Kendi çeviri modelimiz (QuickMT en→tr, işlemcide): tarayıcının çevirmeni yoksa (Brave) ya da açılamıyorsa, "ceviri" paketi inmişse. Kör denemede
// Chrome'un çevirmeniyle aynı düzeyde. Yalnız İngilizce; öbür kaynak dillerde servis gerekir.
const getOwnMt = () =>
  cached('ownMt', () =>
    loadIn(new Worker(new URL('./ceviri.worker.js', import.meta.url), { type: 'module' }), async (w) => {
      log('çeviri modeli yüklendi', await rpc(w, 'load'));
      return w;
    }));
async function ownTranslator() {
  if ((await packList().catch(() => [])).find((p) => p.id === 'ceviri')?.state !== 'var') return null;
  // Yanıt vermeyen ya da çöken çalışan kapatılır, o cümle bir kez yenisiyle denenir.
  const run = async (t) => {
    const p = getOwnMt();
    const w = await p;
    try {
      return (await within(rpc(w, 'translate', { text: t }), 20000, 'çeviri')).text;
    } catch (e) {
      if (M.ownMt === p) delete M.ownMt;
      dropWorker(w);
      throw e;
    }
  };
  await getOwnMt();
  return {
    engine: 'kendi-model',
    fn: async (t) => {
      if (!isEn()) throw new Error(`çeviri modeli yalnız İngilizce bilir (${SRC.lang})`);
      return run(t).catch(() => run(t));
    },
  };
}
// Yerel çeviri: tarayıcının cihazdaki çevirmeni, yoksa kendi modelimiz. Bulut anahtarı varsa asıl çeviri bulut zincirinden gelir (cloud-mt.js), bu yedektir.
async function translator() {
  const base = (await builtInTranslator().catch((e) => (log('tarayıcının çevirmeni açılamadı', e), null))) || (await ownTranslator().catch((e) => (log('çeviri modeli yüklenemedi', e), null)));
  return base || { engine: 'yok', fn: async () => { throw new Error('CEVIRI_YOK'); } }; // ikisi de yok
}
async function builtInTranslator() {
  let base = null;
  if ('Translator' in self) {
    const avail = await Translator.availability({ sourceLanguage: 'en', targetLanguage: 'tr' });
    if (avail === 'available') {
      // Dil başına bir çevirmen. Başka kaynak dil: Chrome o dilin paketini indirmişse kullanılır (indirme kullanıcı tıklaması ister); yoksa hata → bulut şart.
      const made = {};
      const get = (l) =>
        (made[l] ??= Translator.availability({ sourceLanguage: l, targetLanguage: 'tr' }).then((a) => {
          if (a !== 'available') throw new Error(`Chrome çevirmeninde ${l}→tr paketi yok (${a})`);
          return Translator.create({ sourceLanguage: l, targetLanguage: 'tr' });
        }));
      // Kurulamayan ya da sonradan bozulan çevirmen akılda tutulmaz: o cümle bir kez de yenisiyle denenir.
      const run = async (l, t) => {
        const p = get(l);
        try {
          return await (await p).translate(t);
        } catch (e) {
          if (made[l] === p) delete made[l];
          throw e;
        }
      };
      await get('en');
      base = { engine: 'chrome-translator', fn: (t) => run(isEn() ? 'en' : SRC.lang, t).catch(() => run(isEn() ? 'en' : SRC.lang, t)) };
    } else log('Translator durumu:', avail);
  } else log('tarayıcının çevirmeni yok');
  return base;
}

// ---------------------------------------------------------------- mod seçimi
// Mod seçimi sıralı çalışır: iki çağrı aynı anda iki motor kurmasın.
function chooseMode() {
  const sess = S;
  sess.modeLock = (sess.modeLock || Promise.resolve()).then(() => (S === sess ? doChooseMode() : null)).catch((e) => log('mod seçilemedi', e));
  return sess.modeLock;
}

// Önden ses modu: oynatıcının önden indirdiği ses var mı (YouTube)? Kısa süre bekle.
async function aheadAvailable(ms = 2500) {
  for (let t = 0; t < ms && !S.ahead?.current().length; t += 100) await sleep(100);
  return !!S.ahead?.current().length;
}

async function startAheadMode(msg, reason) {
  log(`önden ses modu (${reason})`);
  // Tanıyıcı YouTube sayfası açılınca önceden yüklenir; çoğu zaman beklemeden başlar.
  const tb = performance.now();
  const vadW = await getVadFile();
  // Hangi tanıyıcı önce hazırsa onunla başlanır (çoğunlukla ikisi de önceden yüklüdür); diğeri hazır olunca
  // devreye girer. Whisper'ı beklemek başlangıcı geciktirmez.
  const fastP = getFastAsr().catch(() => null);
  const ready = (p) => Promise.race([p, sleep(0).then(() => undefined)]);
  let fastW = await ready(fastP);
  // Deneme anahtarı #dublaj-yerelasr: bulut anahtarları olsa da yerel Whisper
  // Deneme anahtarı #dublaj-yalniztiny: ne bulut ne Whisper, yalnız tinyasr
  const tinyFlag = `${S.flags || ''}${msg?.flags || ''}`.includes('yalniztiny');
  const onlyTiny = tinyFlag || !(await hasWhisper()); // yerelde Whisper yok
  const cloudAsr = !tinyFlag && M.cloudAsr?.providers.length && !`${S.flags || ''}${msg?.flags || ''}`.includes('yerelasr') ? M.cloudAsr : null;
  // Yerel Whisper yalnız İngilizce (small.en): başka dilde bulut ya da tinyasr.
  let asrW = cloudAsr || (isEn() && !onlyTiny ? M.whisperW : null) || null;
  if (!fastW && !asrW) fastW = await fastP; // hızlı tanıyıcı yoksa (yüklenemediyse) Whisper beklenir
  if (!fastW && !asrW && !onlyTiny) asrW = await getWhisper();
  S.fastLoadMs = Math.round(performance.now() - tb);
  log(`önden tanıma başladı (${S.fastLoadMs} ms bekledi): hızlı ${fastW ? 'hazır' : 'yok'}, Whisper ${asrW ? 'hazır' : 'yükleniyor'}`);
  const e = new DubEngine(S, [], { kind: 'ahead', style: 'ahead', videoId: msg?.videoId });
  e.kindOf = 'ahead';
  S.engine = e;
  S.mt?.setMode?.('ahead');
  S.mt?.setTitle?.(msg?.title || ''); // konu → terim (gönderim v2)
  if (S.lastClock) e.onClock(S.lastClock);
  const tr = new AheadTranscriber(S, S.ahead, {
    vadW,
    asrW,
    fastW,
    whisper: !!asrW,
    asrName: cloudAsr ? 'bulut' : CFG.aheadAsr.model,
    onUnits: (us) => e.addUnits(us),
    // Reklam sırasında da içeriğin önden sesi işlenir (reklam bitince Türkçe hazır olsun): reklamdan önceki
    // içerik konumu, ön reklamda ise içerik akışının (en uzun, reklam süresinden farklı akış) başı.
    getNow: () => e.contentNow(),
    busy: () => e.pendingSoon(10),
  });
  e.aheadTr = tr;
  if (cloudAsr) tr.costW = 2; // bulutta 28 sn'lik pencere ~1 sn; hızlı tanıyıcı yalnız oynatmaya çok yakınken
  const fl = S.flags || msg?.flags || '';
  if (fl.includes('dublaj-hold') || (CFG.dub.startHold && !fl.includes('nohold'))) tr.lookBack = D_HOLD_LOOKBACK;
  if (!asrW && !onlyTiny && isEn()) {
    onWhisperReady((w) => w && S?.engine === e && tr.useWhisper(w, CFG.aheadAsr.model));
    whisperLoop();
  }
  // Bulut art arda 3 pencere cevap veremezse (limit/ağ) yerel Whisper yüklenir ve bu oturumda onunla devam edilir.
  if (cloudAsr)
    tr.onCloudMiss = (run) => {
      if (run < 3 || tr.localFallback) return;
      if (onlyTiny || !isEn()) {
        if (!tr.fastW?.tiny || (!isEn() && !LOCAL_ASR.includes(SRC.lang))) return;
        tr.localFallback = true;
        log('bulut tanıma yanıt vermiyor, bu oturumda yalnız tinyasr');
        tr.asrW = null;
        tr.whisper = false;
        return;
      }
      tr.localFallback = true;
      log('bulut tanıma yanıt vermiyor, yerel Whisper yükleniyor');
      onWhisperReady((w) => {
        if (S?.engine !== e) return;
        if (w) tr.useWhisper(w, CFG.aheadAsr.model);
        else if (tr.fastW) Object.assign(tr, { asrW: null, whisper: false }); // o da açılmadı: hızlı tanıyıcıyla sürer
      });
      whisperLoop();
    };
  // Tanıma çalışanı bozulduysa: art arda 3 hatada önce Whisper bırakılır, hızlı tanıyıcıyla sürer; o da olmuyorsa izleyene söylenir.
  tr.onFail = (run, why) => {
    if (S?.engine !== e || (run < 3 && !/YANIT_YOK/.test(why?.message))) return;
    const w = tr.asrW;
    if (!w || w.transcribe || !tr.fastW) return run < 3 ? undefined : giveUp(S, why);
    log('Whisper bırakıldı', why);
    if (M.whisperW === w) M.whisperW = null;
    dropWorker(w);
    Object.assign(tr, { asrW: null, whisper: false, fails: 0 });
  };
  if (!fastW) fastP.then((w) => w && S?.engine === e && (tr.fastW = w));
  const origSeek = e.onSeek.bind(e);
  e.onSeek = (t, real) => {
    origSeek(t, real); // "real": sayfanın sarma olayı mı, saat sıçraması mı (motor ikisini farklı ele alır)
    tr.seek(t);
  };
  const origStop = e.stop.bind(e);
  e.stop = () => {
    tr.stop();
    origStop();
  };
  const origSummary = e.summary.bind(e);
  e.summary = () => {
    const sm = origSummary();
    const st = (a) => (a.length ? { n: a.length, median: +[...a].sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(2), min: +Math.min(...a).toFixed(2) } : null);
    sm.ahead = { asr: tr.asrName || CFG.aheadAsr.model, cloudAsr: cloudAsr ? { ...cloudAsr.stats, wins: tr.m.cloudWins || 0, miss: tr.m.cloudMiss || 0, localFallback: !!tr.localFallback } : null, fastLoadMs: S.fastLoadMs, wait: tr.m.wait, fastAsr: tr.fastW ? (tr.fastW.tiny ? 'tinyasr' : 'moonshine') : null, tinyLoad: M.tinyLoad || null, fastWins: tr.m.fastWins, yielded: tr.m.yielded, costW: tr.costW ? +tr.costW.toFixed(1) : null, costF: tr.costF ? +tr.costF.toFixed(1) : null, splits: tr.m.splits, urgentCloses: tr.m.urgentCloses || 0, keptWords: tr.m.keptWords || 0, staleWords: tr.m.staleWords || 0, noBackAudio: tr.m.noBackAudio || 0, backFills: tr.m.backFills || 0, punct: { n: tr.m.punctN || 0, ms: st(tr.m.punctMs || []), err: tr.m.punctErr || null }, whisperDeferredS: M.whisperDeferred ? +(M.whisperDeferred * 0.3).toFixed(1) : 0, whisperAborted: M.whisperAborted || 0, whisperAt: tr.m.whisperFrom, wordLog: tr.m.wordLog, trace: tr.m.trace, windows: tr.m.windows, segs: tr.m.segs, units: tr.m.units, asrMs: st(tr.m.asrMs), vadMs: st(tr.m.vadMs), unitLeadS: st(tr.m.leadS), decodeMs: st(S.ahead.decodeMs), receivedS: +S.ahead.received.toFixed(1), vdur: S.lastClock?.vdur || null, vid: S.ahead.vid, streams: [...S.ahead.streams.values()].map((x) => ({ sid: x.sid, duration: x.duration, chunks: x.chunks.length })) };
    return sm;
  };
  tr.run();
}

// ---------------------------------------------------------------- dil kapısı
// Dublaj başlamadan önce: video desteklediğimiz bir dilde mi? Kanıt yoksa sesin kendisi dinlenir (dublaj o sırada başlamaz).
function block(vid, state, sig, lang) { // dublaj başlamaz; nedeni sayfaya bir kez söylenir
  if (S.langState?.state !== state || S.langState.videoId !== vid) {
    S.langState = { action: 'stop', state, videoId: vid };
    (S.langLog = S.langLog || []).push({ at: Math.round((Date.now() - S.started) / 100) / 10, videoId: vid, sig, state });
    tell({ type: 'lang', state, lang, name: lang ? nameOf(lang) : '', now: !!sig?.trNow });
  }
  return false;
}
function langGate(msg) {
  const vid = msg?.videoId || S.videoId || null;
  const flags = `${S.flags || ''}${msg?.flags || ''}`;
  if (vid && S.langForce?.videoId === vid) {
    // Bu dil bir servis istiyor ve bağlı değil: başlatmak boş oturum demek (düğme "açık" yazar, ses gelmez).
    if (!LOCAL_ASR.includes(S.langForce.lang) && !M.cloudAsr?.providers.length && msg?.sig?.captions !== 'en') {
      const lang = S.langForce.lang;
      S.langForce = null;
      return block(vid, 'servis-gerek', msg?.sig, lang);
    }
    setSrc(S.langForce.lang);
    return true;
  }
  if (flags.includes('dilserbest') || msg?.force || !S.port) return true; // (köprü yoksa YouTube değil: canlı mod)
  if (S.engine && S.langState?.action === 'start' && S.langState.videoId === vid) return true; // bu video zaten kabul edildi
  // Yayıncının kendi Türkçe dublajı varsa önce sorulur (YouTube'un yapay dublajında sorulmaz: kullanıcı bizi seçti).
  if (msg?.sig?.trTrack === 'insan' && S.ownOk !== vid) return block(vid, 'kendi-sesi', msg.sig);
  // Müzik videosu (YouTube'un kendi kategorisi): dublaj kapalı, kullanıcı isterse açar (şarkı sözü seslendirilmez).
  if (msg?.sig?.music && S.musicOk !== vid) return block(vid, 'muzik', msg.sig);
  const d = decideLang(msg?.sig || {}, S.heard, { enabled: M.settings?.langs || ['en'], cloud: !!M.cloudAsr?.providers.length });
  if (d.action === 'start') setSrc(d.src);
  const changed = S.langState?.state !== d.state || S.langState?.videoId !== vid;
  S.langState = { ...d, videoId: vid };
  if (changed) {
    (S.langLog = S.langLog || []).push({ at: Math.round((Date.now() - S.started) / 100) / 10, videoId: vid, sig: msg?.sig || null, heard: S.heard, state: d.state, lang: d.lang, by: d.by });
    log(`dil: ${d.state} ${d.lang || ''} (${d.by})`);
    tell({ type: 'lang', state: d.action === 'start' ? 'uygun' : d.state, lang: d.lang, name: d.lang ? nameOf(d.lang) : '' });
  }
  if (d.action === 'listen') listenLang(vid).catch((e) => log('dil dinlenemedi', e));
  return d.action === 'start';
}

// Oynatıcının önden indirdiği sesten konuşmayı ayırıp dilini tanır. Yeterli konuşma birikene kadar dener.
async function listenLang(vid) {
  if (S.langListening === vid) return;
  S.langListening = vid;
  const sess = S;
  let t0 = Date.now();
  let tried = 0; // en son denemedeki konuşma süresi (sn)
  try {
    const [w, vadW] = await Promise.all([getFastAsr(), getVadFile()]);
    while (S === sess && S.langState?.videoId === vid && S.langState.action === 'listen' && Date.now() - t0 < HEAR.giveUpMs) {
      const c = S.lastClock;
      const A = S.ahead;
      if (c?.ad) t0 = Date.now(); // reklam süresi sayılmaz
      else if (!A?.current().length && Date.now() - t0 > 10000) break; // önden ses hiç gelmiyor (ör. canlı yayın): kullanıcıya sorulur
      const st = c && !c.ad && A?.streamAt(c.t + 0.05);
      if (w.tiny && st) {
        const a = A.startNear(c.t, Math.max(0, c.t - 10)) ?? c.t;
        const audio = A.slice(st, a, Math.min(a + 45, A.coverage(st, c.t)));
        const { segments } = await rpc(vadW, 'segment', { audio, options: { minSilence: 0.3, maxSpeech: 15, pad: 0.05 } });
        const parts = segments.map((s) => audio.subarray(Math.round(s.start * 16000), Math.round(s.end * 16000)));
        const n = Math.min(parts.reduce((x, p) => x + p.length, 0), 20 * 16000);
        if (n >= HEAR.minS * 16000 && n / 16000 >= tried + 3) {
          tried = n / 16000;
          const sp = new Float32Array(n);
          let o = 0;
          for (const p of parts) {
            if (o >= n) break;
            sp.set(p.subarray(0, n - o), o);
            o += p.length;
          }
          const { top, ms } = await rpc(w, 'detect', { audio: sp });
          log('dil dinlendi', tried.toFixed(1), 'sn konuşma', JSON.stringify(top), Math.round(ms), 'ms');
          if (S !== sess || S.langState?.videoId !== vid) return;
          if (top && top[0][0] !== 'other' && top[0][1] >= HEAR.p) {
            S.heard = { lang: top[0][0], p: top[0][1], s: +tried.toFixed(1), top };
            return chooseMode();
          }
        }
      }
      await sleep(700);
    }
    if (S === sess && S.langState?.videoId === vid && S.langState.action === 'listen') {
      S.heard = { lang: null, s: tried };
      chooseMode();
    }
  } finally {
    if (S === sess) S.langListening = null;
  }
}

async function doChooseMode() {
  const msg = S.captions;
  if (!langGate(msg)) return;
  if (S.mtMissing) return void tell({ type: 'lang', state: 'ceviri' });
  // Kendi çeviri modelimiz yalnız İngilizce bilir. Başka dilde servis yoksa nedeni söylenir; yoksa düğme "açık" yazar, hiç Türkçe gelmezdi.
  if (S.mt === S.mtBase && S.mt?.engine === 'kendi-model' && !isEn()) return void tell({ type: 'lang', state: 'ceviri', lang: SRC.lang, name: nameOf(SRC.lang) });
  const force = msg?.force;
  // Elle yazılmış altyazı → altyazı modu (insan metni, zamanlama 0,1–0,2 sn). Otomatik/canlı daktilo
  // altyazısı ya da altyazı yok → önden ses modu (Whisper'ın noktalı tam cümleleri daha iyi).
  const goodCaptions = msg?.type === 'units' && msg.units.length && msg.kind === 'manual' && msg.style !== 'broadcast';
  const want = force === 'live' ? 'live' : force === 'trigger' || force === 'clock' ? 'captions' : goodCaptions && force !== 'ahead' ? 'captions' : 'ahead';
  if (want === 'ahead' && S.engine?.kindOf !== 'ahead' && (await aheadAvailable())) {
    S.engine?.stop();
    S.engine = null;
    await startAheadMode(msg, force === 'ahead' ? 'zorunlu' : msg?.type === 'units' ? 'canlı daktilo altyazısı yerine' : 'altyazı yok');
    S.modes.push({ mode: 'ahead', at: Math.round((Date.now() - S.started) / 1000), videoId: msg?.videoId });
    S.history.push(S.engine);
    return;
  }
  if (S.engine?.kindOf === 'ahead' && want === 'ahead') return;
  if (S.engine && S.engine.kindOf === (msg?.type === 'units' ? 'captions' : 'live')) return;
  S.engine?.stop();
  S.engine = null;
  if (msg?.type === 'units' && msg.units.length) {
    log(`altyazı modu: ${msg.units.length} cümle (${msg.kind}), ${msg.title || ''}`);
    const e = new DubEngine(S, msg.units, { kind: msg.kind, videoId: msg.videoId, spans: msg.spans || [], anchors: msg.anchors, style: msg.style, force: msg.force });
    e.kindOf = 'captions';
    S.engine = e;
    S.mt?.setMode?.('captions');
    S.mt?.setTitle?.(msg?.title || ''); // konu → terim (gönderim v2)
    if (S.lastClock) e.onClock(S.lastClock);
  } else {
    // Ses henüz gelmedi (reklam, yavaş bağlantı) ya da altyazı ilk denemede alınamadı: vazgeçilmez, yeniden bakılır; altyazıyı köprü de yeniden
    // dener. Olmazsa ~45 sn sonra söylenir. "Sesi önceden gelmiyor" yalnız gerçekten canlı yayında söylenir. (olağan videoda da çıkıyordu.)
    const n = (S.noAudio = (S.noAudio || 0) + (S.lastClock?.ad || S.lastClock?.paused ? 0 : 1)); // reklam ve duraklatma beklemeden sayılmaz
    if (n <= 1 || n % 5 === 0) log('önden ses yok:', msg?.reason || '', n);
    if (n > 11) { // ~45 sn oynadı, ses de altyazı da gelmedi
      S.noAudio = 0;
      save();
      return void tell({ type: 'lang', state: 'hata' });
    }
    if (S.live && n >= 4) return void tell({ type: 'lang', state: 'canli' });
    const sess = S;
    setTimeout(() => S === sess && !S.engine && chooseMode(), 1500);
    return;
  }
  S.mt?.setMode?.(S.engine.kindOf);
  S.mt?.setTitle?.(msg?.title || ''); // konu → terim (gönderim v2)
  S.modes.push({ mode: S.engine.kindOf, at: Math.round((Date.now() - S.started) / 1000), videoId: msg?.videoId });
  S.history.push(S.engine);
}

// ---------------------------------------------------------------- oturum
async function start(info) {
  if (S) await stop();
  LOGS.length = 0; // önceki videoların adları yeni kayda taşınmasın
  const t0 = performance.now();
  S = { info, started: Date.now(), port: pagePort, workers: [], engine: null, history: [], modes: [], captions: null, captionsWaiters: [], ready: false, get tabMuted() { return mutedTabs.has(pageTab); } };
  const sess = S;
  try {
    Object.assign(S, openOutput());
    if (S.ctx.state === 'suspended') await Promise.race([S.ctx.resume(), sleep(500)]);
    S.ctxState = S.ctx.state;
    S.native = true; // orijinal ses hep sekmeden çalar; kısma video.volume ile
    S.port?.postMessage({ type: 'native-audio' });
    S.stateTimer = setInterval(postState, 250);
    // Bekçi: hazırlık 45 sn'de bitmezse kullanıcı sonsuza dek "Hazırlanıyor" görmesin; neyin beklediği tanı kaydına yazılır.
    S.boot = { ses: false, ceviri: false };
    S.bootTimer = setTimeout(() => {
      if (S !== sess || S.ready) return;
      log('hazırlık bitmedi', JSON.stringify(S.boot));
      tell({ type: 'lang', state: 'hata' });
      save();
    }, 45000);
    const preloaded = !!M.tts;
    // Yalnız altyazı: kullanıcı seçtiyse ya da ekran kartı sesi üretemiyorsa. Motor aynı; "ses" sessiz ve okuma süresi kadar uzundur.
    let subs = viewOf(M.settings) === 'altyazi' ? 'secim' : null;
    const [voice, mt] = await Promise.all([
      subs
        ? null
        : getTts().then((x) => ((sess.boot.ses = true), x)).catch((e) => {
            log('ses üretilemiyor, yalnız altyazı', e);
            subs = 'cihaz';
            return null;
          }),
      getMt().then((x) => ((sess.boot.ceviri = true), x)),
    ]);
    if (S !== sess) return; // yükleme sürerken kapatıldı ya da yeniden başlatıldı
    const { w: ttsW, load: ttsLoad } = voice || {};
    S.ttsW = ttsW || null;
    S.ducker = null;
    await setSubsOnly(subs);
    // Bulut çeviri zinciri: anahtar varsa her oturumda yeni zincir (önbellek ve sayaçlar oturuma özel); yoksa cihazdaki çevirmen.
    useMt(mt);
    // Ses motoruna giden metin okunduğu gibi yazılır: sayı, yüzde, saat, kısaltma. Ölçüm: ham metinde
    // Supertonic 8 cümleden 3'ünü yanlış okudu ("%74'ü" → "134'ü", "3,5" → "305", "vb." → "ve beşim"), düzenlenince 0.
    S.synth = async (text, speed, v = CFG.voice) => (sess.subsOnly ? silentClip(text, speed) : speak(sess, { text: speakableTr(text), voice: v, speed }));
    getSpk()
      .then((sp) => S && (S.embed = sp.embed))
      .catch(() => {});
    S.load = { coreMs: Math.round(performance.now() - t0), preloaded, modelLoadMs: M.loadMs, mtEngine: mt.engine, tts: { ...ttsLoad, voices: undefined } };
    log('çekirdek hazır', S.load);
    // Chrome çevirmeni (dil paketi) yoksa yedek çevirmen çok daha zayıf çevirir: sayfada kullanıcıya bildirilir, tek
    // tıkla indirilebilir (indirme yalnızca kullanıcı tıklamasıyla başlatılabiliyor).
    S.port?.postMessage({ type: 'mt-status', engine: S.mt !== mt ? 'bulut' : mt.engine }); // servis bağlıyken Chrome'un paketi yalnız yedektir
    await waitCaptions(3000);
    if (S !== sess) return;
    S.ready = true;
    await chooseMode();
    preload(); // sayfa açılışında başlamadıysa kalan modelleri (Whisper, Hy-MT3) sırayla yükle
    S.saveTimer = setInterval(save, 15000);
    // Bellek kaydı (uzun oturumlarda birikme var mı): offscreen JS yığını, 30 sn'de bir
    S.memLog = [];
    S.memTimer = setInterval(() => {
      const pm = performance.memory;
      if (pm && S.memLog.length < 240) S.memLog.push([Math.round((Date.now() - S.started) / 1000), Math.round(pm.usedJSHeapSize / 1048576)]);
    }, 30000);
  } catch (e) {
    if (S !== sess) return;
    log('başlatılamadı', e);
    tell({ type: 'lang', state: /GPU_YOK|FP32_YOK|WebGPU|adapter/i.test(String(e)) ? 'cihaz' : 'hata' }); // kullanıcı sessiz bir düğmeyle kalmasın
    save();
  }
}

function summary() {
  return {
    info: S.info,
    startedAt: new Date(S.started).toISOString(),
    seconds: Math.round((Date.now() - S.started) / 1000),
    load: S.load,
    // Anahtarların kendisi hiçbir kayda yazılmaz; yalnız hangi servisin bağlı olduğu (tanı kaydı kullanıcı tarafından paylaşılabiliyor).
    settings: { ...M.settings, cloudKeys: Object.keys(M.settings?.cloudKeys || {}).filter((k) => M.settings.cloudKeys[k]), autoChannels: (M.settings?.autoChannels || []).length }, // kanal adları yazılmaz, yalnız sayısı
    asr: M.asrInfo,
    mt: S.mt?.stats ? { engine: S.mt.engine, ...S.mt.stats, msMedian: S.mt.stats.ms ? [...S.mt.stats.ms].sort((a, b) => a - b)[S.mt.stats.ms.length >> 1] : undefined, ms: undefined } : { engine: S.mt?.engine },
    modes: S.modes,
    lang: S.langLog || [],
    live: S.live || null,
    subsOnly: S.subsOnly || null,
    boot: S.ready ? undefined : S.boot,
    memMB: S.memLog || [],
    sessions: S.history.map((e) => e.summary()),
    logs: LOGS,
  };
}

// Tanı kaydı: her oturumun özeti (büyük ham kayıtlar çıkarılmış) eklentinin kendi deposunda tutulur (son 5 oturum);
// kullanıcı ayarlar sayfasından dosya olarak indirip gönderebilir. Hiçbir yere kendiliğinden gönderilmez.
function diagOf(sm) {
  const d = JSON.parse(JSON.stringify(sm));
  for (const s of d.sessions || []) {
    if (s.ahead) delete s.ahead.wordLog;
    for (const sp of s.voices?.speakers || []) delete sp.emb;
  }
  if (Array.isArray(d.logs)) d.logs = d.logs.slice(-300);
  d.diag = { version: chrome.runtime.getManifest?.().version, at: new Date().toISOString(), cores: navigator.hardwareConcurrency, memGB: navigator.deviceMemory, ua: navigator.userAgent, flags: S?.flags || '' };
  return d;
}

async function save() {
  if (!S || S.forgotten) return; // kullanıcı kaydı sildi: süren oturum onu geri getirmesin
  let sm = null;
  try {
    sm = summary();
    chrome.runtime.sendMessage({ target: 'sw', type: 'diag', key: String(S.started), data: diagOf(sm) }).catch(() => {});
  } catch (e) {
    console.log('tanı kaydı yapılamadı', e.message);
  }
}

// Oynatıcı düğmesinin durumu: ilk Türkçe cümle başlayana kadar "hazırlanıyor", sonra "açık"
function postState() {
  const e = S?.engine;
  if (!e) return;
  // Bilgisayar yetişemiyorsa söyle (oturumda bir kez): ısındıktan sonra, son 90 sn'de 5 cümle hazırlanamadığı için düştüyse
  if (!S.slowTold && !S.subsOnly && !S.fixing && e.m?.fates && Date.now() - (e.bornAt ||= Date.now()) > 75000) {
    const now = e.contentNow?.() ?? 0;
    let n = 0;
    for (const f of e.m.fates.values()) if (['hazır değil', 'yetişmedi'].includes(f.why) && now - f.at < 90 && f.at > (e.warmAt ??= now)) n++;
    if (n >= 5) (S.slowTold = true), tell({ type: 'lang', state: 'yavas' });
  }
  if (e.clock?.ad && !e.m?.starts?.length) e.bornAt = Date.now(); // reklam süresi hazırlıktan sayılmaz (düğme reklamda "açık" yazıyordu)
  const st = S.subsOnly ? 'altyazi' : S.fixing ? 'hazirlaniyor' : e.hold?.phase !== 'holding' && (e.m?.starts?.length || (e.hold?.phase === 'done' && e.clock?.paused) || Date.now() - (e.bornAt ||= Date.now()) > 15000) ? 'acik' : 'hazirlaniyor';
  if (st === e.sentState) return;
  e.sentState = st;
  S.port?.postMessage({ type: 'state', state: st });
}

// Kurulumdaki bilgisayar kontrolü: gerçek ses modeliyle 1 sn'lik konuşma kaç saniyede üretiliyor (3 cümlenin ortancası)
// Bir cümleyi üretip çalar (kurulumun sonu, ses seçimi). Oturum sürüyorsa çalmaz: videonun Türkçesiyle karışmasın.
let demoCtx = null;
async function demo({ text, voice }) {
  if (S?.engine) return { ok: false, error: 'oturum' };
  const v = /^[MF][1-5]$/.test(voice || '') ? (voice[0] === 'M' ? 'erkek_' : 'kadin_') + voice : CFG.voice;
  const x = await sayNow({ text: speakableTr(String(text || 'Merhaba, ben Dubmotion. Artık videoları Türkçe dinleyebilirsin.').slice(0, 200)), voice: v, speed: 1 });
  demoCtx ||= new AudioContext();
  if (demoCtx.state === 'suspended') await demoCtx.resume();
  demo.src?.stop();
  const b = demoCtx.createBuffer(1, x.audio.length, x.sr);
  b.copyToChannel(x.audio, 0);
  const s = (demo.src = demoCtx.createBufferSource());
  s.buffer = b;
  s.connect(demoCtx.destination);
  chrome.runtime.sendMessage({ target: 'ui', type: 'demo' }).catch(() => {}); // sayfa "hazırlanıyor"dan "konuşuyor"a geçer
  await new Promise((r) => ((s.onended = r), s.start()));
  return { ok: true, speed: +(x.ms.total / 1000 / (x.audio.length / x.sr)).toFixed(3) };
}

async function bench() {
  const { load } = await getTts();
  if (load.engine !== 'supertonic') return { speed: null };
  const r = [];
  for (const text of ['Merhaba, bu kısa bir hız denemesi.', 'Beynimiz geceleri kapanmaz, tam tersine gün boyunca öğrendiklerimizi düzene sokar.', 'Şimdi bunun nasıl çalıştığına birlikte bakalım.']) {
    const x = await sayNow({ text, voice: CFG.voice, speed: 1 });
    r.push(x.ms.total / 1000 / (x.audio.length / x.sr));
  }
  return { speed: +r.sort((a, b) => a - b)[1].toFixed(3), precision: load.precision };
}

// Kullanılmayan motor bellekte durmaz: oturum bitince 10 dk içinde yenisi başlamazsa arka plan belgesi kapatılır (indirme sürmüyorsa).
let idleTimer = 0;
const armIdle = () => {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (S || (await packList()).some((p) => ['iniyor', 'sirada', 'dogrulaniyor'].includes(p.state) || p.yeniden)) return armIdle(); // yeniden: indirme durdu ama kendiliğinden denenecek
    chrome.runtime.sendMessage({ target: 'sw', type: 'idle' }).catch(() => {});
  }, 10 * 60000);
};
armIdle();

// Durdurma tektir: sayfanın gitmesi ile "kapat" aynı anda gelebilir; ikincisi yeni başlayan oturumu kapatmasın.
let stopping = null;
const stop = () => (stopping ||= endSession().finally(() => (stopping = null)));
async function endSession() {
  if (!S) return;
  armIdle();
  clearInterval(S.stateTimer);
  clearTimeout(S.bootTimer);
  S.engine?.stop();
  await save();
  clearInterval(S.saveTimer);
  clearInterval(S.memTimer);
  await S.ctx?.close().catch(() => {});
  S.workers.forEach((w) => w.terminate());
  S = null;
  log('dublaj durdu');
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg.target !== 'offscreen' || (_s.tab && !(_s.url || '').startsWith(chrome.runtime.getURL('')))) return; // yalnız eklentinin kendisi
  if (msg.settings) applySettings(msg.settings);
  if (msg.type === 'start') start(msg.info);
  if (msg.type === 'preload') preload();
  if (msg.type === 'stop') stop().then(() => M.broken && !S && ((M.broken = false), chrome.runtime.sendMessage({ target: 'sw', type: 'idle' }).catch(() => {}))); // onarılamadı: belge kapanır, sonraki başlatma tertemiz
  if (msg.type === 'tab-muted') setMuted(msg.tabId, !!msg.muted);
  if (msg.type === 'forget') {
    LOGS.length = 0;
    if (S) S.forgotten = true;
  }
  // Paketler: indirme, duraklatma, kaldırma (ilk açılış ve ayarlar)
  const P = { packs: () => packList(), 'pack-get': () => packGet(msg.ids), 'pack-pause': () => packPause(), 'pack-resume': () => packGet([]), 'pack-remove': () => (S?.engine ? { ok: false, error: 'oturum' } : packRemove(msg.id)), ready: () => requiredReady(msg.mode), demo: () => demo(msg) }[msg.type];
  if (P) {
    Promise.resolve(P()).then(reply, (e) => (log('paket işlemi olmadı', msg.type, e), reply(null)));
    return true;
  }
  if (msg.type === 'bench') {
    bench().then(reply, (e) => (log('hız denemesi olmadı', e), reply({ speed: null, error: String(e).slice(0, 200) })));
    return true;
  }
});
onPacks((packs) => chrome.runtime.sendMessage({ target: 'sw', type: 'packs-changed', packs }).catch(() => {}));
chrome.runtime.sendMessage({ target: 'sw', type: 'offscreen-ready' }).catch(() => {});
