// Turning the services off, or deleting a key, while a video is being dubbed: nothing more may leave the computer, not even what
// is already waiting, and the translation goes on without the service.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCloudAsr } from '../engine/cloud-asr.js';
import { createCloudMt } from '../engine/cloud-mt.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function network() {
  const calls = [];
  globalThis.fetch = (url, o = {}) =>
    new Promise((resolve, reject) => {
      const call = { url: String(url), body: o.body, aborted: false };
      calls.push(call);
      o.signal?.addEventListener('abort', () => ((call.aborted = true), reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    });
  return calls;
}

test('translation: the request on its way is cut off, the rest is translated on the computer', async () => {
  const calls = network();
  const local = { engine: 'chrome', fn: async (en) => `local: ${en}` };
  const mt = createCloudMt({ keys: { deepl: 'k' }, order: ['deepl'], fallback: local, waitMs: 5000 });
  const first = mt.fn('One sentence.');
  await wait(20);
  assert.equal(calls.length, 1);
  mt.prefetch(['A later sentence.', 'And another one.']);
  mt.close();
  assert.equal(await first, 'local: One sentence.');
  assert.ok(calls[0].aborted);
  assert.equal(await mt.fn('After it was turned off.'), 'local: After it was turned off.');
  mt.prefetch(['Much later.']);
  await wait(400);
  assert.equal(calls.length, 1, `sent after it was turned off: ${calls.slice(1).map((c) => c.body)}`);
  assert.deepEqual(mt.providers, []);
});

test('listening: the sound on its way is cut off and no more is sent', async () => {
  const calls = network();
  const asr = createCloudAsr({ keys: { groq: 'k', cloudflare: 'k', cloudflareAccount: 'a' } });
  const first = asr.transcribe(new Float32Array(16000));
  await wait(20);
  assert.equal(calls.length, 1);
  asr.close();
  assert.equal(await first, null);
  assert.ok(calls[0].aborted);
  assert.equal(await asr.transcribe(new Float32Array(16000)), null);
  assert.equal(calls.length, 1, 'the next service in line was asked');
});
