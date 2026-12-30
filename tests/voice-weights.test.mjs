// Graphics cards that cannot calculate with 16-bit numbers get the same weights in 32 bits, widened while they are read
// (engine/f16-buyut.js). One wrong number would be heard, or not at all, so every possible one is looked at.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { acici, buyut } from '../engine/f16-buyut.js';

test('all 65,536 numbers of 16 bits', async () => {
  const from = new Uint8Array(131072);
  const view = new DataView(from.buffer);
  for (let i = 0; i < 65536; i++) view.setUint16(i * 2, i, true);
  const to = new Float32Array((await buyut(from.buffer, { giris: 131072, cikis: 262144, parca: [[0, 0, 131072, 1]] })).buffer);
  // the meaning of the bits: 1 sign, 5 exponent, 10 fraction
  const meaning = (h) => {
    const [sign, e, m] = [h & 0x8000 ? -1 : 1, (h >> 10) & 31, h & 1023];
    return e === 31 ? (m ? NaN : sign * Infinity) : sign * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -24 * m);
  };
  for (let h = 0; h < 65536; h++) assert.ok(Object.is(to[h], meaning(h)), `0x${h.toString(16)}: ${to[h]}`);
});

// numbers to widen, bytes to copy as they are, numbers again
const map = { giris: 60, cikis: 100, parca: [[0, 0, 26, 1], [26, 52, 20, 0], [46, 72, 14, 1]] };
const bytes = Uint8Array.from({ length: 60 }, (_, i) => (i * 37 + 11) & 0x7b);

test('however the file arrives, cut anywhere: the same result', async () => {
  const whole = await buyut(bytes, map);
  assert.deepEqual(whole.slice(52, 72), bytes.slice(26, 46), 'what is not widened is copied');
  for (let size = 1; size <= 17; size++)
    for (let shift = 0; shift < 2; shift++) {
      const w = acici(map);
      for (let o = 0; o < 60; o += size) {
        const piece = bytes.subarray(o, o + size);
        const b = new Uint8Array(piece.length + shift); // also at an odd address
        b.set(piece, shift);
        w.yaz(b.subarray(shift));
      }
      assert.deepEqual(w.bitir(), whole, `pieces of ${size}, shifted by ${shift}`);
    }
});
test('a file that is too short or too long is refused', async () => {
  await assert.rejects(buyut(bytes.subarray(0, 59), map), /F16_BOY/);
  await assert.rejects(buyut(new Uint8Array(61), map), /F16_BOY/);
});
test('every voice file has the partner the engine asks for', () => {
  const root = path.join(import.meta.dirname, '..');
  const files = JSON.parse(fs.readFileSync(path.join(root, 'extension/paketler.json'), 'utf8')).packs.find((p) => p.id === 'ses').files;
  const { dir, dir32 } = /supertonic: \{[^}]*?dir: '(?<dir>\w+)', dir32: '(?<dir32>\w+)'/.exec(fs.readFileSync(path.join(root, 'engine/common.js'), 'utf8')).groups;
  for (const n of ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'])
    for (const f of [`${dir}/${n}.onnx`, `${dir}/${n}.data`, `${dir32}/${n}.onnx`, `${dir32}/${n}.harita.json`]) assert.ok(files.some((x) => x.endsWith('/' + f)), f);
});
