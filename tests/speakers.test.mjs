// Who is speaking, and does a man get a man's voice? In 1.0.1 the sound was prepared with a runtime that was no longer in the package:
// every voice print failed, nothing was reported, and whoever spoke could get a woman's voice for the whole video.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { speakerFeatures } from '../engine/fbank.js';
import { GENDER_MLP } from '../engine/gender-weights.js';
import { femaleProb } from '../engine/pitch.js';
import { SpeakerTracker } from '../engine/speakers.js';

test('the sound for the speaker model is what Transformers.js 4.3.2 makes of it', () => {
  const pcm = Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 140 * i) / 16000) * (1 + 0.5 * Math.sin(i / 1700)) + 0.1 * Math.sin((2 * Math.PI * 1250 * i) / 16000) + 0.05 * Math.sin((i * i) / 90000));
  const { data, dims } = speakerFeatures(pcm);
  assert.deepEqual(dims, [1, 98, 80]);
  for (const [i, v] of [[0, 1.0617], [7, -1.7773], [80, 1.8864], [1234, -0.1756], [2500, -1.7319], [4000, -0.4001], [5555, 0.1697], [7839, -2.2142]]) assert.ok(Math.abs(data[i] - v) < 2e-4, `${i}: ${data[i]}, expected ${v}`);
  for (const odd of [new Float32Array(0), new Float32Array(100), new Float32Array(16000)]) assert.ok(speakerFeatures(odd).data.every(Number.isFinite), `${odd.length} samples of silence`);
});

test('the worker needs no runtime but the one in the package', () => {
  const code = fs.readFileSync(path.join(import.meta.dirname, '../engine/spk.worker.js'), 'utf8').replace(/^\s*\/\/.*$/gm, ''); // without the comments
  assert.doesNotMatch(code, /transformers|ort-tf/i);
});

// A voice print the classifier is sure about (or, with a small weight, only leans to): walked uphill from a fixed start.
function print(target) {
  let v = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i * 1.7) / 16);
  for (let k = 0; k < 4000 && Math.abs(femaleProb(v) - target) > 0.01; k++) {
    const i = (k * 37) % 256;
    const step = v.slice();
    step[i] += (k % 2 ? 1 : -1) * 0.02;
    if (Math.abs(femaleProb(step) - target) < Math.abs(femaleProb(v) - target)) v = step;
  }
  const q = Math.hypot(...v);
  return v.map((x) => x / q);
}
const says = (t, i, emb, p20 = 150) => (t.observe(i, emb, emb ? { f0: p20 + 20, p20, frames: 100, voiced: 0.5 } : null, 3, i * 4, i * 4 + 3), t.voiceFor(i));
const talk = (...prints) => {
  const t = new SpeakerTracker();
  return prints.map((e, i) => says(t, i, e).split('_')[0]);
};

test('after applause or a jingle the first words decide, not chance', () => {
  assert.equal(GENDER_MLP.h, 64);
  const [man, woman] = [print(0.03), print(0.97)];
  assert.deepEqual(talk(man, man), ['erkek', 'erkek']);
  assert.deepEqual(talk(woman, woman), ['kadin', 'kadin']);
  assert.equal(talk(null, null, man, man).at(-1), 'erkek');
  assert.deepEqual(talk(null, null, woman, woman).slice(2), ['kadin', 'kadin']);
});

test('a voice that is hard to tell is put right once a few sentences lean the other way', () => {
  const [unsureWoman, leansMan] = [print(0.55), print(0.3)];
  const all = talk(null, unsureWoman, ...Array(9).fill(leansMan));
  assert.equal(all.at(-1), 'erkek');
  assert.ok(all.filter((v, i) => i && v !== all[i - 1]).length <= 2, `the voice kept changing: ${all}`);
});
