// Jumping in a video must not lose the sentence that was half heard, and must not listen to anything twice.
// No model and no sound: process(), which would recognise speech, is replaced.
import assert from 'node:assert/strict';
import test from 'node:test';
import { AheadAudio, AheadTranscriber } from '../engine/ahead.js';

const words = (s, t0) => s.split(' ').map((w, i) => ({ w, t: t0 + i * 0.4, d: 0.35 }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = async (tr, ms = 4000) => {
  await Promise.race([tr.run(), wait(ms)]);
  tr.stop();
};
const HALF = 'she spent decades looking after other people but everything changed';

// A listener that has heard "This is Julie." and half a sentence when `then` is called.
function listener({ soundFrom = 17, then } = {}) {
  const units = [];
  const clock = { now: 21.9 };
  const windows = [];
  const audio = { streams: new Map(), streamAt: (t) => (t >= soundFrom ? { sid: 1, duration: 600, chunks: [] } : null), coverage: (_, c) => Math.max(c, 120), slice: () => new Float32Array(0) };
  const tr = new AheadTranscriber({ flags: '' }, audio, { vadW: null, asrW: null, fastW: {}, getNow: () => clock.now, onUnits: (u) => units.push(...u) });
  tr.process = async function (_s, from) {
    windows.push(+from.toFixed(1));
    if (windows.length === 1) {
      this.addWords(words('This is Julie.', 19.8));
      this.addWords(words(HALF, 28.2));
      this.done.push([from, 32.2]);
      this.cursor = 32.2;
    } else {
      this.addWords(words('one evening suddenly.', 32.3));
      this.addWords(words('It hurt.', 34.5));
      this.done.push([from, from + 5]);
      this.cursor = from + 5;
      this.stopped = windows.length > 2;
    }
    await wait(5);
    if (windows.length === 1) await then?.(tr, clock);
    return true;
  };
  return { tr, units, windows, text: () => units.map((u) => u.text).join(' | ') };
}

test('going back to the start of the sentence at the beginning: the sentence goes on', async () => {
  const k = listener({ then: (tr, clock) => ((clock.now = 19.7), tr.seek(19.7), setTimeout(() => (tr.lookBack = 0), 100)) });
  k.tr.lookBack = 4;
  await run(k.tr);
  assert.match(k.text(), /she spent decades.*changed one evening suddenly/);
});
test('jumping ahead: the half sentence is kept and the new place is heard', async () => {
  const k = listener({ then: (tr, clock) => ((clock.now = 80), tr.seek(80)) });
  await run(k.tr);
  assert.match(k.text(), /she spent decades/);
  assert.ok(k.windows[1] >= 80, `windows ${k.windows}`);
});
test('jumping back to a place that was not heard: it is heard', async () => {
  const k = listener({ soundFrom: 0, then: (tr, clock) => ((clock.now = 5), tr.seek(5)) });
  await run(k.tr);
  assert.match(k.text(), /she spent decades/);
  assert.ok(k.windows[1] <= 5.01, `windows ${k.windows}`);
});
test('jumping ahead while words are still being recognised: they are kept', async () => {
  const units = [];
  const clock = { now: 21.9 };
  const windows = [];
  const audio = { streams: new Map(), streamAt: () => ({ sid: 1, duration: 600, chunks: [] }), coverage: (_, c) => Math.max(c, 120), slice: () => new Float32Array(0) };
  const tr = new AheadTranscriber({ flags: '' }, audio, { vadW: null, asrW: null, fastW: {}, getNow: () => clock.now, onUnits: (u) => units.push(...u) });
  tr.process = async function (_s, from) {
    windows.push(+from.toFixed(1));
    if (windows.length === 1) {
      clock.now = 80;
      this.seek(80);
      await wait(5);
      this.addWords(words('she spent decades looking after other people', 28.2));
      this.done.push([from, 32.2]);
      this.cursor = 32.2;
    } else {
      this.done.push([from, from + 5]);
      this.cursor = from + 5;
      this.stopped = true;
    }
    return true;
  };
  await run(tr);
  assert.match(units.map((u) => u.text).join(' | '), /she spent decades/);
  assert.ok(windows[1] >= 80, `windows ${windows}`);
});

const chunk = (t0, t1) => ({ t0, t1, pcm: new Float32Array(0) });
for (const [what, now, start] of [['the video is at 0 s', 0, 0], ['the sound starts 2 s before the picture', 102, 100], ['the sound starts 10 s before the picture', 50, 40]])
  test(`no waiting for sound that does not exist: ${what}`, async () => {
    const audio = new AheadAudio();
    audio.streams.set(1, { sid: 1, duration: 600, lastAt: 1, chunks: [chunk(start, start + 10), chunk(start + 10, start + 30)] });
    audio.slice = () => new Float32Array(0);
    const tr = new AheadTranscriber({ flags: '' }, audio, { vadW: null, asrW: null, fastW: {}, getNow: () => now, onUnits: () => {} });
    tr.lookBack = 4;
    let first = null;
    tr.process = async function (_s, from) {
      first ??= from;
      this.stopped = true;
      return true;
    };
    await run(tr, 1500);
    assert.ok(first !== null && Math.abs(first - Math.max(now - 4, start)) < 0.06, `first window at ${first}`);
  });

test('a Short opened in the middle: its beginning is heard in the spare time, and only once', async () => {
  const audio = new AheadAudio();
  audio.streams.set(1, { sid: 1, duration: 40, lastAt: 1, chunks: [chunk(0, 40)] });
  audio.slice = () => new Float32Array(0);
  const units = [];
  const windows = [];
  const clock = { now: 21 };
  const tr = new AheadTranscriber({ flags: '' }, audio, { vadW: null, asrW: null, fastW: {}, getNow: () => clock.now, onUnits: (u) => units.push(...u) });
  tr.process = async function (_s, from, length, final) {
    windows.push(+from.toFixed(1));
    this.addWords(words('one two three.', from + 0.5));
    if (final) this.closeAll();
    this.done.push([from, from + length]);
    this.cursor = from + length;
    await wait(2);
    return true;
  };
  const running = Promise.race([tr.run(), wait(1500)]);
  await wait(1200);
  clock.now = 0;
  tr.seek(0);
  const before = windows.length;
  await running;
  tr.stop();
  const back = units.filter((u) => u.back);
  assert.ok(back.length >= 1 && back.every((u) => u.start < 21), `marked as "back": ${back.map((u) => u.start)}`);
  assert.ok(units.filter((u) => !u.back).every((u) => u.start >= 20.9));
  assert.ok(tr.landing(0) >= 39.5, `heard up to ${tr.landing(0)}`);
  assert.equal(windows.length, before, 'it listened again after going back to the start');
});

test('the right sound after the video changes, chosen by its length', () => {
  const stream = (sid, duration, lastAt) => ({ sid, duration, lastAt, old: false, chunks: [chunk(0, duration)] });
  const audio = new AheadAudio();
  const chosen = () => audio.streamAt(1)?.sid ?? null;
  audio.streams.set(1, stream(1, 124.2, 1));
  audio.streams.set(2, stream(2, 15, 2));
  audio.setDuration(124.2);
  assert.equal(chosen(), 1, 'the video, not the ad');
  audio.videoChanged();
  audio.streams.set(3, stream(3, 24.0, 3));
  assert.equal(chosen(), 3, 'a new video whose length is not known yet');
  audio.setDuration(24.02);
  assert.equal(chosen(), 3, 'its length is known');
  audio.videoChanged();
  assert.equal(chosen(), null, 'the next video has no sound yet: wait, do not take the old one');
  audio.streams.set(4, stream(4, 40, 4));
  audio.videoChanged();
  audio.setDuration(40.1);
  assert.equal(chosen(), 4, 'the next Short was downloaded early and is known by its length');
  audio.streams.set(5, stream(5, 40.3, 5));
  assert.equal(chosen(), 5, 'two of the same length: the newer one');
});
