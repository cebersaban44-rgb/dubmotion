// Which language is the video in, and does dubbing start? The signals are the ones YouTube gave for real videos.
import assert from 'node:assert/strict';
import test from 'node:test';
import { base, decideLang, nameOf } from '../engine/lang-gate.js';

const TESTED = { en: 'hazir', de: 'deneysel' };
// [what, YouTube's signals, what listening found, "action:state:language", options]
const CASES = [
  ['a Polish Short with YouTube\'s own English dub', { orig: 'pl', asr: ['en', 'pl'] }, null, 'block:servis-gerek:pl'],
  ['a Polish ad whose "en-GB" captions are in Polish', { asr: ['pl'], captions: 'pl' }, null, 'block:servis-gerek:pl'],
  ['English, dubbed by YouTube into eight languages', { orig: 'en-US', asr: ['en', 'fr', 'de', 'hi', 'id', 'it', 'pt', 'es'] }, null, 'start:uygun:en'],
  ['English, one track', { asr: ['en'] }, null, 'start:uygun:en'],
  ['English with captions written by a person', { asr: ['en'], captions: 'en' }, null, 'start:altyazıdan:en'],
  ['a Turkish video', { asr: ['tr'] }, null, 'block:zaten:tr'],
  ['a Turkish video with English captions', { asr: ['tr'], captions: 'en' }, null, 'block:zaten:tr'],
  ['a Korean video with English captions written by a person', { asr: ['ko'], captions: 'en' }, null, 'start:altyazıdan:ko'],
  ['no signal but English captions', { asr: [], captions: 'en' }, null, 'start:altyazıdan:en'],
  ['no signal: listen', {}, null, 'listen:dinleniyor:-'],
  ['the original track and the captions disagree: listen', { orig: 'en', asr: ['de'] }, null, 'listen:dinleniyor:-'],
  ['several captions, original unknown: listen', { asr: ['en', 'es'] }, null, 'listen:dinleniyor:-'],
  ['heard English', {}, { lang: 'en', p: 0.98 }, 'start:uygun:en'],
  ['heard Polish', {}, { lang: 'pl', p: 0.9 }, 'block:servis-gerek:pl'],
  ['heard something, not sure', {}, { lang: 'ja', p: 0.08 }, 'block:emin-degil:-'],
  ['heard nothing clear', {}, { lang: null }, 'block:emin-degil:-'],
  ['a language that needs a service comes with that first, turned on or not', { asr: ['de'] }, null, 'block:servis-gerek:de', { enabled: ['en'], sources: TESTED }],
  ['Polish with a service, but turned off', { orig: 'pl', asr: ['en', 'pl'] }, null, 'block:kapali:pl', { cloud: true }],
  ['Russian, turned off: it works on the computer', { asr: ['ru'] }, null, 'block:kapali:ru'],
  ['a supported language that is turned on', { asr: ['de'] }, null, 'start:uygun:de', { enabled: ['en', 'de'], sources: TESTED, cloud: true }],
  ['Thai: not supported', { asr: ['th'] }, null, 'block:desteklenmiyor:th'],
  ['Russian without a key: the pack understands it', { asr: ['ru'] }, null, 'start:uygun:ru', { enabled: ['en', 'ru'] }],
  ['Spanish without a key', { asr: ['es'] }, null, 'block:servis-gerek:es', { enabled: ['en', 'es'] }],
  ['Spanish with a key', { asr: ['es'] }, null, 'start:uygun:es', { enabled: ['en', 'es'], cloud: true }],
];
for (const [what, signals, heard, expected, options] of CASES)
  test(what, () => {
    const d = decideLang(signals, heard, options);
    assert.equal(`${d.action}:${d.state}:${d.lang || '-'}`, expected, `decided by: ${d.by}`);
  });

test('language codes and names', () => {
  assert.deepEqual([base('iw'), base('zh-Hans'), base('en-US.4')], ['he', 'zh', 'en']);
  assert.deepEqual([nameOf('pl'), nameOf('uk')], ['Lehçe', 'Ukraynaca']);
});
