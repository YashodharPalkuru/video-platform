import test from 'node:test';
import assert from 'node:assert/strict';
import {declaredBeats, motionChecks, motionStats, resolveAt, type MotionTrack} from '../src/standard/motion';

const scene = {id: 'a-01', from: 30, durationInFrames: 150, markers: {lock: 45}, words: [{text: 'The', from: 0}, {text: 'lock,', from: 60}, {text: 'lock', from: 90}],
  motion: {beats: [{at: '@lock', type: 'reveal', what: 'pill'}, {at: 0.5, type: 'enter'}, {at: '@nope', type: 'draw'}]}};
const plan = {fps: 30, scenes: [scene, {id: 'a-02', from: 180, durationInFrames: 60, motion: {beats: [{at: 'end-1', type: 'swap'}]}}]};

test('motion: beats resolve from markers, seconds, end and word cues; unknown markers are counted', () => {
  assert.equal(resolveAt('@lock+0.5', scene, 30), 2);
  assert.equal(resolveAt('~lock#2', scene, 30), 3);
  assert.equal(resolveAt('~LOCK', scene, 30), 2);
  assert.equal(resolveAt('end-1', scene, 30), 4);
  const d = declaredBeats(plan, {scenes: [{id: 'a-01', acts: [{at: '~lock#2', means: 'break', what: 'lock cracks'}]}]});
  assert.deepEqual(d.beats.map((b) => b.t), [1.5, 2.5, 4, 7]);
  assert.equal(d.unresolved, 1);
});

test('motion: on-time share, unmotivated moves, kinds and ambient time are judged with fixes named', () => {
  const d = declaredBeats(plan);
  const good: MotionTrack = {fps: 10, onsets: [{t: 1.6, area: 0.05}, {t: 2.4, area: 0.1}, {t: 6.9, area: 1}],
    events: [{start: 1.5, end: 2, peak: 0.05, union: 0.2, travel: 0, kind: 'build'}, {start: 2.4, end: 3, peak: 0.05, union: 0.06, travel: 0.3, kind: 'travel'}, {start: 6.9, end: 7.2, peak: 1, union: 1, travel: 0, kind: 'swap'}]};
  const s = motionStats(good, d, 60);
  assert.equal(s.onTimeShare, 1); assert.equal(s.kindCount, 3);
  assert.ok(motionChecks(s).every((c) => c.ok));
  const bad: MotionTrack = {fps: 10, onsets: [{t: 20, area: 0.05}, {t: 30, area: 0.05}, {t: 40, area: 0.05}, {t: 50, area: 0.05}, {t: 55, area: 0.05}],
    events: [{start: 10, end: 40, peak: 0.1, union: 0.3, travel: 0.5, kind: 'ambient'}, ...[20, 30, 40, 50, 55].map((t) => ({start: t, end: t + 0.2, peak: 0.02, union: 0.02, travel: 0, kind: 'local' as const}))]};
  const b = motionStats(bad, d, 60);
  const failed = motionChecks(b).filter((c) => !c.ok).map((c) => c.key);
  assert.deepEqual(failed, ['beatsOnTime', 'unmotivatedPerMin', 'motionKinds', 'maxKindShare', 'ambientShare']);
  assert.match(motionChecks(b)[0].fix, /a-01 reveal at 0:02 \("pill"\)/);
});
