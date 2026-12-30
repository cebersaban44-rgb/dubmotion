// The sound that the page hands over, with a stand-in for the browser's media code. A tab also downloads the sound of ads, of
// the video before and of the Short after this one; only the sound of the video being dubbed may leave the page.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const code = fs.readFileSync(process.env.YT_MSE || new URL('../extension/yt-mse.js', import.meta.url), 'utf8');

// The smallest WebM the reader accepts: a start with the length of the sound, and clusters that carry their time.
const head = (seconds) => {
  const b = Buffer.alloc(4 + 1 + 2 + 1 + 8);
  b.writeUInt32BE(0x1a45dfa3, 0);
  b[4] = 0x80;
  b.writeUInt16BE(0x4489, 5);
  b[7] = 0x88;
  b.writeDoubleBE(seconds * 1000, 8);
  return b;
};
const cluster = (seconds) => {
  const b = Buffer.alloc(4 + 1 + 1 + 1 + 4);
  b.writeUInt32BE(0x1f43b675, 0);
  b[4] = 0x86;
  b[5] = 0xe7;
  b[6] = 0x84;
  b.writeUInt32BE(seconds * 1000, 7);
  return b;
};
const u8 = (...parts) => new Uint8Array(Buffer.concat(parts));

function page() {
  const listeners = {};
  const sent = [];
  let ticks = [];
  class SourceBuffer {
    timestampOffset = 0;
    appendBuffer() {}
  }
  class MediaSource {
    readyState = 'open';
    addSourceBuffer() {
      return new SourceBuffer();
    }
  }
  const player = { ad: false, id: '', length: NaN, time: 0, response: null };
  const el = {
    matches: () => player.ad,
    querySelector: () => ({ duration: player.length, currentTime: player.time }),
    getVideoData: () => ({ video_id: player.id }),
    getPlayerResponse: () => player.response,
  };
  const location = { href: 'https://www.youtube.com/', hash: '', pathname: '/' };
  const document = {
    addEventListener: (t, f) => (listeners[t] = f),
    dispatchEvent: (e) => e.type === 'dublaj:audio' && sent.push(JSON.parse(e.detail)),
    getElementById: () => el,
  };
  class CustomEvent {
    constructor(type, o) {
      this.type = type;
      this.detail = o?.detail;
    }
  }
  const context = {
    MediaSource, document, location, CustomEvent, console, URL, WeakRef,
    btoa: (s) => Buffer.from(s, 'latin1').toString('base64'),
    setInterval: (f) => (ticks.push(f), f),
    clearInterval: (f) => (ticks = ticks.filter((x) => x !== f)),
  };
  context.window = context;
  vm.runInNewContext(code, context);
  const answer = (id, ...lengths) => ({ videoDetails: { videoId: id }, streamingData: { adaptiveFormats: lengths.map((s) => ({ mimeType: 'audio/webm; codecs="opus"', approxDurationMs: String(Math.round(s * 1000)) })) } });
  return {
    sent, player,
    go(id, ...lengths) {
      location.href = `https://www.youtube.com/watch?v=${id}`;
      location.pathname = '/watch';
      listeners['yt-navigate-finish']({ detail: { response: { playerResponse: lengths.length ? answer(id, ...lengths) : null } } });
    },
    download(seconds, ...times) {
      const source = new context.MediaSource();
      const buffer = source.addSourceBuffer('audio/webm; codecs="opus"');
      buffer.appendBuffer(u8(head(seconds), ...times.map(cluster)));
      return { source, more: (...t) => buffer.appendBuffer(u8(...t.map(cluster))), restart: (s, ...t) => buffer.appendBuffer(u8(head(s), ...t.map(cluster))) };
    },
    dub: (id) => listeners['dublaj:audio-start']({ detail: { videoId: id } }),
    stop: () => listeners['dublaj:audio-stop'](),
    tick: () => ticks.forEach((f) => f()),
    times: (id) => sent.filter((m) => m.vid === id).flatMap((m) => m.clusters.map((c) => c.t)),
    lengths: () => [...new Set(sent.map((m) => m.duration))],
  };
}

test('Turkish started on a second video: nothing of the first one, nor of the ads', () => {
  const p = page();
  p.go('first', 489.314, 489.281);
  p.download(20.021, 0, 10).source.readyState = 'closed'; // an ad
  const first = p.download(489.281, 0, 10, 20, 30);
  p.go('second', 308.709, 308.661);
  p.download(15.021, 0, 10); // an ad that is still running
  p.player.ad = true;
  p.dub('second');
  assert.deepEqual(p.sent, [], 'the second video has no sound yet: wait');
  first.more(40);
  p.download(308.661, 0, 10);
  assert.deepEqual(p.lengths(), [308.661]);
  assert.deepEqual(p.times('second'), [0, 10]);
});

test('switching while Turkish is on; a Short that was downloaded early', () => {
  const p = page();
  p.go('one', 30.001);
  const one = p.download(30.001, 0, 10);
  p.dub('one');
  p.download(24.041, 0, 10); // the next one, early
  assert.deepEqual(p.lengths(), [30.001]);
  p.go('two', 24.041);
  p.dub('two');
  one.more(20);
  assert.deepEqual(p.times('two'), [0, 10]);
  assert.deepEqual(p.times('one'), [0, 10]);
});

test('two Shorts of exactly the same length', () => {
  const p = page();
  p.go('one', 15.021);
  p.download(15.021, 0);
  p.download(15.021, 5); // the next one, early
  p.go('two', 15.021);
  p.dub('two');
  assert.deepEqual(p.times('two'), [5]);
});

test('no lengths in the answer: the sound that is on the player, not during an ad', () => {
  const p = page();
  p.go('live');
  p.player.id = 'live';
  p.player.ad = true;
  p.download(100, 0, 10);
  p.dub('live');
  assert.deepEqual(p.sent, []);
  p.player.ad = false;
  p.player.length = 100.3;
  p.tick();
  assert.deepEqual(p.times('live'), [0, 10]);
});

test('from the place being watched first; new sound once, in order', () => {
  const p = page();
  p.go('long', 600.021);
  p.player.id = 'long';
  p.player.time = 300;
  const s = p.download(600.021, 0, 100, 200, 290, 300, 310);
  p.dub('long');
  s.more(320);
  assert.deepEqual(p.times('long'), [290, 300, 310, 0, 100, 200, 320]);
  p.stop();
  s.more(330);
  assert.equal(p.times('long').length, 7, 'nothing is sent after Turkish is turned off');
});

test('one channel used again for other content', () => {
  const p = page();
  p.go('one', 50.021);
  const s = p.download(50.021, 0, 10);
  p.go('two', 80.021);
  p.dub('two');
  s.restart(80.021, 3);
  assert.deepEqual(p.times('two'), [3]);
});
