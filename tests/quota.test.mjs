// How long does the extension leave Groq alone after its allowance ran out? The server is a stand-in; no network.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCloudAsr } from '../engine/cloud-asr.js';

const limits = (left, reset, more = {}) => ({ 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': left, 'x-ratelimit-reset-requests': reset, ...more });
for (const [what, status, headers, seconds] of [
  ['the last request worked, none left: until one comes back', 200, limits('0', '24h0m0s'), 864],
  ['refused, and the server says for how long', 429, limits('0', '24h0m0s', { 'retry-after': '500' }), 500],
  ['some left: no rest', 200, limits('51', '11h45m36s'), 0],
])
  test(what, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(status === 200 ? { words: [{ word: 'hi', start: 0, end: 0.2 }] } : { error: 'limit' }), { status, headers }));
    const asr = createCloudAsr({ keys: { groq: 'x' }, log: () => {} });
    await asr.transcribe(new Float32Array(16000));
    const rest = /"restingS":(\d+)/.exec(JSON.stringify(asr.stats.per ?? asr.snapshot?.() ?? asr.stats));
    assert.ok(rest, 'the statistics have no resting time');
    assert.ok(Math.abs(Number(rest[1]) - seconds) <= 2, `rests ${rest[1]} s, expected ${seconds} s`);
  });
