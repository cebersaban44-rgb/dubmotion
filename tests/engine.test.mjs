// The dubbing engine without a browser: random sentences, a stand-in translator and voice that take their time.
// Whatever happens to a sentence, it ends in exactly one way, never plays twice, and never plays over another.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DubEngine } from '../engine/dub-engine.js';

const SR = 8000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function sentences(until, seed) {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const vocabulary = ['the', 'rover', 'science', 'is', 'a', 'mission', 'data', 'we', 'see', 'very'];
  const units = [];
  for (let t = 0.5; t < until; ) {
    const d = 0.6 + rnd() * 5;
    const n = Math.max(1, Math.round(d * (2.5 + rnd())));
    units.push({ start: +t.toFixed(2), end: +(t + d).toFixed(2), text: `${Array.from({ length: n }, (_, k) => vocabulary[k % 10]).join(' ')}.`, turn: rnd() < 0.1 });
    t += d + 0.05 + rnd() * 0.8;
  }
  return units;
}

async function simulate({ seconds, seed, voiceMs }) {
  const t0 = performance.now();
  const wall = () => (performance.now() - t0) / 1000;
  const played = [];
  const ctx = {
    destination: {},
    get currentTime() {
      return wall();
    },
    createGain: () => ({ gain: { value: 1, setTargetAtTime() {} }, connect() {} }),
    createBuffer: (_, length, sampleRate) => ({ length, sampleRate, duration: length / sampleRate, copyToChannel() {}, getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => ({
      buffer: null,
      playbackRate: { value: 1 },
      connect() {},
      start(at, offset = 0) {
        const end = at + this.buffer.duration - offset;
        played.push({ at, end });
        this.timer = setTimeout(() => this.onended?.(), Math.max(0, (end - wall()) * 1000));
      },
      stop() {
        clearTimeout(this.timer);
      },
    }),
  };
  let rate = 1;
  const vowels = (s) => (s.match(/[aeiou]/gi) || []).length;
  const session = {
    ctx,
    port: { postMessage: (m) => m.type === 'rate' && (rate = m.factor) },
    ducker: { span() {}, release() {} },
    mt: { fn: async (text) => (await wait(40), text) },
    synth: async (text, speed) => (await wait(voiceMs), { audio: new Float32Array(Math.round(((vowels(text) * 1.15) / (5 * speed)) * SR)).fill(0.2), sr: SR }),
  };
  const engine = new DubEngine(session, sentences(seconds + 20, seed), { kind: 'manual', style: 'manual' });
  let media = 0;
  let last = 0;
  const clock = setInterval(() => {
    const now = wall();
    media += (now - last) * rate;
    last = now;
    engine.onClock({ t: media, rate, factor: rate, paused: false, waiting: false, ad: false, at: Date.now(), reason: 'tick' });
  }, 250);
  await wait(seconds * 1000);
  clearInterval(clock);
  engine.stop();
  return { played, summary: engine.summary() };
}

test('every sentence ends once, none plays twice, none plays over another', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { played, summary } = await simulate({ seconds: 14, seed: 7, voiceMs: 200 });
  assert.ok(played.length >= 2, `only ${played.length} clips played`);
  assert.deepEqual(played.slice(1).filter((p, i) => p.at < played[i].end - 0.02), [], 'clips overlap');
  const clips = summary.clips.map((c) => c.i);
  assert.equal(new Set(clips).size, clips.length, 'a clip played twice');
  assert.ok(summary.unitFates.every((f) => f.f), 'a sentence without an end');
});
