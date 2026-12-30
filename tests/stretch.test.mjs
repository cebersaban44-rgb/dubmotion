// At 1.25–2× the Turkish voice is played faster without becoming higher. A made-up voice: a pitch that glides a
// little, its overtones, and syllables.
import assert from 'node:assert/strict';
import test from 'node:test';
import { stretch } from '../engine/stretch.js';

const SR = 44100;
function voice(hz, seconds = 3) {
  const x = new Float32Array(SR * seconds);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    phase += (2 * Math.PI * hz * (1 + 0.03 * Math.sin(2 * Math.PI * 0.7 * t))) / SR;
    for (let k = 1; k <= 8; k++) x[i] += Math.sin(k * phase) / k;
    x[i] *= 0.2 * (0.35 + 0.65 * Math.abs(Math.sin(Math.PI * 4 * t)));
  }
  return x;
}
// Median pitch from 50 ms frames, by autocorrelation. The first peak close to the best one counts, so the result
// is not an octave too low.
function pitch(x) {
  const w = Math.round(SR * 0.05);
  const found = [];
  for (let o = 0; o + 2 * w < x.length; o += w) {
    const r = [];
    for (let lag = Math.round(SR / 400); lag <= Math.round(SR / 70); lag++) {
      let xy = 0;
      let xx = 1e-9;
      let yy = 1e-9;
      for (let i = 0; i < w; i += 2) {
        xy += x[o + i] * x[o + i + lag];
        xx += x[o + i] ** 2;
        yy += x[o + i + lag] ** 2;
      }
      r.push([xy / Math.sqrt(xx * yy), lag]);
    }
    const best = Math.max(...r.map((y) => y[0]));
    if (best > 0.7) found.push(SR / r.find((y, i) => y[0] > 0.95 * best && y[0] >= (r[i + 1]?.[0] ?? -1))[1]);
  }
  return found.sort((a, b) => a - b)[found.length >> 1];
}
for (const hz of [110, 210])
  for (const rate of [0.75, 1.25, 1.5, 2])
    test(`${hz} Hz at ${rate}×: shorter, same pitch`, () => {
      const x = voice(hz);
      const y = stretch(x, SR, rate);
      assert.ok(Math.abs(x.length / y.length / rate - 1) < 0.01, `length ratio ${x.length / y.length}`);
      const [a, b] = [pitch(x), pitch(y)];
      assert.ok(Math.abs(b / a - 1) < 0.03, `${a.toFixed(1)} Hz became ${b.toFixed(1)} Hz`);
      assert.ok(y.every(Number.isFinite));
    });
test('at normal speed the sound is not touched', () => {
  const x = voice(150, 1);
  assert.equal(stretch(x, SR, 1), x);
});
