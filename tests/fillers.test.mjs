// Filler words are left out only where leaving them out keeps the meaning.
import assert from 'node:assert/strict';
import test from 'node:test';
import { stripFillers } from '../engine/shorten.js';

for (const [text, expected] of [
  ['As you know, we meet at a pivotal time.', /^we meet at a pivotal time\.$/i],
  ['You know, it was hard.', /^it was hard\.$/i],
  ['It was, you know, hard.', /^it was hard\.$/i],
  ['Do you know him?', /^do you know him\?$/i],
  ['That is what I mean by freedom.', /what I mean by freedom/i],
  ['I mean, we tried.', /^we tried\.$/i],
  ['What kind of car is it?', /^what kind of car is it\?$/i],
  ["It's kind of hard.", /^it's hard\.$/i],
  ['This is a sort of map.', /a sort of map/i],
  ['They told me, and you know what happened.', /you know what happened/i],
  ['It was hard, you know.', /^it was hard[,]?\s?\.$/i],
  ['They will justify it.', /^they will justify it\.$/i],
])
  test(text, () => assert.match(stripFillers(text), expected));
