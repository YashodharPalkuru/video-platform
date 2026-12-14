import test from 'node:test';
import assert from 'node:assert/strict';
import {FILM_DEFAULTS, judgeFilm, filmBrief, type FilmMeasures} from '../src/standard/film';
import {voiceGaps} from '../src/standard/early';

const m = (p: Partial<FilmMeasures['picture']>, s: Partial<FilmMeasures['sound']>): FilmMeasures => ({duration: 90,
  picture: {seconds: 90, bigChangesPerMin: 8.5, restShare: 0.02, motionP50: 8, motionP90: 34, motionContrast: 4.25, longestHoldS: 20, colourShare: 0.1, ...p},
  sound: {longestSilenceS: 0, silences: [], silenceShare: 0, floorGapDb: 9, integratedLufs: -14, loudnessRangeLu: 6, ...s}});

test('film: a calm, scored video passes; a pulsing, silent one fails with each fix named', () => {
  assert.equal(judgeFilm(m({}, {})).ok, true);
  // The 13 Dec draft's first 90 s, as measured.
  const bad = judgeFilm(m({bigChangesPerMin: 6, motionP50: 11.2, motionP90: 27.1, motionContrast: 2.43}, {longestSilenceS: 8.8, silences: [[20.5, 8.8]], floorGapDb: 98, loudnessRangeLu: 2.4}));
  assert.equal(bad.ok, false);
  const failed = bad.checks.filter((c) => !c.ok).map((c) => c.key);
  assert.deepEqual(failed, ['bigChangesPerMin', 'motionContrast', 'motionP50', 'longestSilenceS', 'floorGapDb', 'loudnessRangeLu']);
  assert.match(bad.checks.find((c) => c.key === 'longestSilenceS')!.fix, /0:21 \(8.8 s\)/);
  assert.equal(FILM_DEFAULTS.maxSilenceS, 1.2);
});

test('film brief: carries the channel description of the reference and every area', () => {
  const b = filmBrief({seconds: 75, frames: 'f', sheet: 's', video: 'v', scratch: 'x', narration: 'n', table: 't', anchor: 'REFERENCE TEXT'});
  assert.match(b, /REFERENCE TEXT/); assert.match(b, /presenter or running example/); assert.match(b, /"scores"/);
  assert.doesNotMatch(b, /scores 9|is 9 on each/, 'the brief gives no score away, so the reference can be scored with it too');
});

test('voice gaps: the longest pause between spoken words across scenes, in seconds', () => {
  const plan = {fps: 30, scenes: [
    {id: 'a', from: 0, words: [{text: 'x', from: 0, to: 15}, {text: 'y', from: 20, to: 30}]},
    {id: 'b', from: 60, words: [{text: 'z', from: 270, to: 280}]},
  ]} as never;
  const g = voiceGaps(plan);
  assert.deepEqual(g[0], {scene: 'b', at: 1, seconds: 10});
});
