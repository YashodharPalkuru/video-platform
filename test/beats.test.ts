import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitGrid, beatsIn, snapCuts, onBeatShare} from '../src/beats/grid';

// 96 BPM with a phase of 0.12 s, some beats missed and +-20 ms jitter: the fit must recover tempo and phase.
const P = 60 / 96, O = 0.12;
const jitter = [0.01, -0.02, 0.015, -0.005, 0.02, -0.01];
const truth = Array.from({length: 32}, (_, k) => O + k * P);
const found = truth.map((t, k) => t + jitter[k % jitter.length]).filter((_, k) => k % 7 !== 3); // 4 missed
const strength = found.map((t) => (Math.round((t - O) / P) % 4 === 1 ? 2 : 1)); // accents on beat 1 of each bar

test('grid fit recovers tempo and phase despite missed beats and jitter', () => {
  const g = fitGrid(found, 20, strength)!;
  assert.ok(Math.abs(g.bpm - 96) < 0.2, `bpm ${g.bpm}`);
  assert.ok(Math.abs(g.offset - O) < 0.02, `offset ${g.offset}`);
  assert.equal(g.downbeat, 1, 'bar starts where the accents are');
  assert.ok(g.fitMs < 20);
  assert.equal(fitGrid([1, 2, 3], 5), null, 'too few beats: no grid');
});

test('beats repeat with a looped bed, and bars filter to downbeats', () => {
  const g = {period: 0.5, offset: 0, bpm: 120, barBeats: 4, downbeat: 0, duration: 2, fitMs: 0};
  assert.deepEqual(beatsIn(g, 0, 2.6), [0, 0.5, 1, 1.5, 2, 2.5]);
  assert.deepEqual(beatsIn(g, 0, 4.1, true), [0, 2, 4]);
});

test('snap: nearest beat within 150 ms, else the cut stays; order and minimum shot length kept', () => {
  const g = {period: 0.5, offset: 0, bpm: 120, barBeats: 4, downbeat: 0, duration: 0, fitMs: 0};
  assert.deepEqual(snapCuts([1.1, 2.3, 3.45], g), [1, 2.3, 3.5], '2.3 is 200 ms from a beat: stays');
  assert.deepEqual(snapCuts([1.1, 1.62], g, {minShot: 0.6}), [1, 1.62], 'a cut never makes a shot shorter than minShot');
  assert.equal(onBeatShare([1, 2.3, 3.5], g), 2 / 3);
});
