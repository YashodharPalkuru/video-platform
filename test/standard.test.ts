import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel, Standard} from '../src/schema/channel';
import {checkScores, speechWpm, withReviewScores} from '../src/standard';

const base = {version: 1, name: 'T'};

test('standard: defaults are pace 1.5 s still / 2.8 s gap, no framing limits', () => {
  const ch = Channel.parse(base);
  assert.equal(ch.standard.pace.maxFrozenS, 1.5);
  assert.equal(ch.standard.pace.maxBeatGapS, 2.8);
  assert.equal(ch.standard.framing.solid, undefined);
  assert.deepEqual(checkScores({longestFrozenS: 1.2, longestGapS: 2.0, solidMedian: 0.5, centreX: 0.1}, ch.standard), {ok: true, fails: []});
});

test('standard: pace and framing failures are named', () => {
  const std = Standard.parse({version: '1.0', framing: {solid: [0.08, 0.15], focalBand: [0.45, 0.55]}});
  const r = checkScores({longestFrozenS: 1.8, longestGapS: 3.1, solidMedian: 0.2, centreX: 0.5}, std);
  assert.equal(r.ok, false);
  assert.deepEqual(r.fails, ['still 1.8s > 1.5s', 'gap 3.1s > 2.8s', 'solid 20% outside 8%-15%']);
});

test('standard: review manifest gets scores under steps[render].standard[mode]', () => {
  const entry = {version: '1.0', ok: true, fails: [], scores: {longestFrozenS: 1, longestGapS: 2, sPerBeat: 2}, checkedAt: '2026-12-11T10:00:00Z'};
  const man = withReviewScores({steps: [{id: 'script'}, {id: 'render'}]}, 'draft', entry)!;
  assert.deepEqual(man.steps![1].standard, {draft: entry});
  assert.equal(man.updated, '2026-12-11');
  assert.equal(withReviewScores({steps: []}, 'draft', entry), null);
});

test('standard: narration speed is words per minute of speech, checked only when maxWpm is set', () => {
  // 2 scenes, 30 fps: 4 words over 60 frames + 2 words over 30 frames = 6 words in 3 s = 120 wpm
  const plan = {fps: 30, scenes: [{words: [{from: 0, to: 10}, {from: 10, to: 30}, {from: 30, to: 45}, {from: 45, to: 60}]}, {words: []}, {words: [{from: 100, to: 115}, {from: 115, to: 130}]}]};
  assert.equal(speechWpm(plan), 120);
  const s = {longestFrozenS: 1, longestGapS: 1, sPerBeat: 1, speechWpm: 186};
  assert.equal(checkScores(s, Standard.parse({})).ok, true);
  const r = checkScores(s, Standard.parse({pace: {maxWpm: 160}}));
  assert.deepEqual(r.fails, ['narration 186 wpm > 160']);
});

test('standard: audit defaults to a 3-auditor panel with no targets', () => {
  const std = Standard.parse({});
  assert.equal(std.audit.panel, 3);
  assert.deepEqual(std.audit.target, {});
});
