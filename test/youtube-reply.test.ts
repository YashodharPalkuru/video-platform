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

test('reply prompt: guidance without a draft is a first draft that follows it', () => {
  const p = replyPrompt({...base, change: 'shorter'});
  assert.match(p, /Draft ONE reply/);
  assert.match(p, /What the owner wants in the reply: shorter/);
});

test('reply prompt: real links only: the video, the full video of a Short, the channel list', () => {
  const p = replyPrompt({...base, videoId: 'short000001', full: {title: 'Tides, the full story', videoId: 'full0000001'},
    videos: [{title: 'Tides, the full story', videoId: 'full0000001', kind: 'video'}, {title: 'Waves', videoId: 'waves000001', kind: 'video'}, {title: 'bad', videoId: 'x y'}],
    previous: 'Yes.', change: 'add the full video link at the end'});
  assert.match(p, /\(link: https:\/\/www\.youtube\.com\/watch\?v=short000001\)/);
  assert.match(p, /This is a Short\. The full video: "Tides, the full story" https:\/\/www\.youtube\.com\/watch\?v=full0000001/);
  assert.match(p, /- Waves: https:\/\/www\.youtube\.com\/watch\?v=waves000001/);
  assert.doesNotMatch(p, /x y/);
  assert.equal(p.match(/full0000001/g)!.length, 1, 'the full video is listed once');
  assert.match(p, /never invent facts or links/);
});

test('reply text: quotes trimmed, capped at the YouTube limit', () => {
  assert.equal(cleanReply('  "Thanks, Asha!"  '), 'Thanks, Asha!');
  assert.equal(cleanReply('x'.repeat(10000)).length, 9000);
});
