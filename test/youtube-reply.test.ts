import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanReply, replyPrompt} from '../src/youtube/reply';

const base = {channel: 'Demo Channel', rules: 'Friendly, plain words.', videoTitle: 'How tides work', author: 'Asha', text: 'Are tides caused by the moon?'};

test('reply prompt: a first draft asks for one reply under the rules', () => {
  const p = replyPrompt(base);
  assert.match(p, /Draft ONE reply in the channel's voice/);
  assert.match(p, /Comment by Asha:\nAre tides caused by the moon\?/);
  assert.match(p, /under 400 characters/);
  assert.doesNotMatch(p, /Current draft/);
});

test('reply prompt: a redraft carries the current draft and what the owner wants changed', () => {
  const p = replyPrompt({...base, previous: 'Yes, mostly the moon.', change: 'warmer, and mention part 2 on the sun'});
  assert.match(p, /Rewrite the current draft reply the way the owner asks/);
  assert.match(p, /Current draft:\nYes, mostly the moon\./);
  assert.match(p, /What the owner wants changed: warmer, and mention part 2 on the sun/);
  assert.match(p, /never invent facts/);
});

test('reply prompt: guidance without a draft is a first draft', () => {
  assert.match(replyPrompt({...base, change: 'shorter'}), /Draft ONE reply/);
});

test('reply text: quotes trimmed, capped at the YouTube limit', () => {
  assert.equal(cleanReply('  "Thanks, Asha!"  '), 'Thanks, Asha!');
  assert.equal(cleanReply('x'.repeat(10000)).length, 9000);
});
