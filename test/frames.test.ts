import test from 'node:test';
import assert from 'node:assert/strict';
import {textLayers, layerStats, collisions, emptyRuns, frameText, type TextFrame} from '../src/standard/frames';
import {FILM_DEFAULTS, judgeFilm, textStats, type FilmMeasures} from '../src/standard/film';
import {Channel} from '../src/schema/channel';

// Lines as Vision read them on the 13 Dec draft (t=10): heading, big number, source line, monospace caption.
const draft10 = [
  {text: 'Cloudflare says', h: 0.093, x: 0.34, y: 0.83, w: 0.32},
  {text: '73%', h: 0.317, x: 0.48, y: 0.43, w: 0.34},
  {text: 'CLOUDFLARE, DEC 2026', h: 0.044, x: 0.48, y: 0.24, w: 0.31},
  {text: 'BROWSER', h: 0.031, x: 0.36, y: 0.08, w: 0.12},
  {text: 'CONNECTIONS', h: 0.033, x: 0.47, y: 0.08, w: 0.17},
];
// The reference: a heading and the labels on the object (labels within 25% of each other are one layer).
const calm = [
  {text: 'The swap', h: 0.08, x: 0.3, y: 0.8, w: 0.3},
  {text: 'Browser', h: 0.04, x: 0.1, y: 0.5, w: 0.1},
  {text: 'Website', h: 0.046, x: 0.8, y: 0.5, w: 0.1},
  {text: 'n', h: 0.17, x: 0.5, y: 0.3, w: 0.05}, // a Vision misread: not a layer
];

test('frames: text layers group lines by size class; a misread single letter is not a layer', () => {
  assert.equal(textLayers(draft10).length, 4);
  assert.deepEqual(textLayers(calm).map((l) => l.map((x) => x.text)), [['Browser', 'Website'], ['The swap']]);
  const frames: TextFrame[] = [{t: 0, lines: draft10}, {t: 2, lines: calm}, {t: 4, lines: []}, {t: 6, lines: draft10.slice(0, 2)}];
  const s = layerStats(frames, 2);
  assert.deepEqual([s.framesWithText, s.framesOver, s.share, s.maxLayers], [3, 1, 0.33, 4]);
  assert.deepEqual(s.worst[0].lines, ['73%', 'Cloudflare says', 'CLOUDFLARE, DEC 2026', 'BROWSER / CONNECTIONS']);
});

test('frames: overlapping text boxes are collisions; side by side is not', () => {
  const f: TextFrame[] = [{t: 12, lines: [
    {text: '25 countries', h: 0.05, x: 0.40, y: 0.50, w: 0.20},
    {text: '1,184', h: 0.08, x: 0.50, y: 0.48, w: 0.15},
    {text: 'Website', h: 0.05, x: 0.80, y: 0.50, w: 0.10},
  ]}, {t: 14, lines: calm}];
  assert.deepEqual(collisions(f), [{t: 12, a: '25 countries', b: '1,184', overlap: 0.5}]);
});

test('frames: empty runs = plain ground with no text, outside the first and last second', () => {
  // 4 a second over 10 s from 100: flat 0-1.5 s (only 1-1.5 s counts), flat 3-5.5 s with no text, flat 8-8.75 s but text read at 8 s.
  const std = Array.from({length: 40}, (_, k) => (k < 6 || (k >= 12 && k < 22) || (k >= 32 && k < 35) ? 0.5 : 30));
  const runs = emptyRuns({std, fps: 4, from: 100, duration: 10, textSampled: [100, 102, 104, 106, 108], textAt: [108]});
  assert.deepEqual(runs, [{t: 101, s: 0.5}, {t: 103, s: 2.5}]);
  assert.deepEqual(emptyRuns({std, fps: 4, from: 100, duration: 10}).map((r) => r.s), [0.5, 2.5, 0.75], 'no text read: flat alone counts');
});

const m = (extra: Partial<FilmMeasures['picture']> = {}): FilmMeasures => ({duration: 90,
  picture: {seconds: 90, bigChangesPerMin: 8.5, restShare: 0.02, motionP50: 8, motionP90: 34, motionContrast: 4.25, longestHoldS: 20, colourShare: 0.1, ...extra},
  sound: {longestSilenceS: 0, silences: [], silenceShare: 0, floorGapDb: 9, integratedLufs: -14, loudnessRangeLu: 6}});
const text = (frames: TextFrame[]) => ({...textStats(frames, 0.02), ...frameText(frames, 2)});

test('film: 3-4 text layers in most frames, a collision and a 2.5 s empty run fail with times and lines named', () => {
  const busy: TextFrame[] = Array.from({length: 10}, (_, i) => ({t: i * 2, lines: i < 5 ? draft10 : i < 7 ? [] : calm}));
  busy[7] = {t: 14, lines: [{text: '25 countries', h: 0.05, x: 0.4, y: 0.5, w: 0.2}, {text: '1,184', h: 0.05, x: 0.45, y: 0.5, w: 0.15}]};
  const std = Array.from({length: 80}, (_, k) => (k >= 40 && k < 50 ? 1 : 25));
  const r = judgeFilm({...m({flat: {fps: 4, std}}), text: text(busy)});
  const by = Object.fromEntries(r.checks.map((c) => [c.key, c]));
  assert.equal(r.ok, false);
  assert.equal(by.textLayers.ok, false); assert.equal(by.textLayers.value, 0.63);
  assert.match(by.textLayers.fix, /5 of 8 frames .* 3\+ sizes of text; worst 0:00 \(4: "73%", "Cloudflare says", "CLOUDFLARE, DEC 2026"/);
  assert.equal(by.textCollisions.ok, false);
  assert.match(by.textCollisions.fix, /0:14 \("25 countries" over "1,184"\)/);
  assert.equal(by.emptyRunS.ok, false); assert.equal(by.emptyRunS.value, 2.5);
  assert.match(by.emptyRunS.fix, /0:10 \(2.5 s\)/);
});

test('film: a heading plus labels, no overlaps and short dips pass; null switches a frame check off', () => {
  const ok: TextFrame[] = Array.from({length: 10}, (_, i) => ({t: i * 2, lines: i === 3 ? draft10 : calm}));
  const std = Array.from({length: 80}, (_, k) => (k >= 40 && k < 44 ? 1 : 25));
  const r = judgeFilm({...m({flat: {fps: 4, std}}), text: text(ok)});
  assert.deepEqual(r.checks.filter((c) => ['textLayers', 'textCollisions', 'emptyRunS'].includes(c.key)).map((c) => [c.key, c.ok]), [['textLayers', true], ['textCollisions', true], ['emptyRunS', true]]);
  const off = judgeFilm({...m({flat: {fps: 4, std: Array(80).fill(0)}}), text: text(ok)}, {...FILM_DEFAULTS, maxTextLayers: null, maxCollisions: null, maxEmptyRunS: null});
  assert.deepEqual(off.checks.map((c) => c.key).filter((k) => ['textLayers', 'textCollisions', 'emptyRunS'].includes(k)), []);
  assert.deepEqual([FILM_DEFAULTS.maxTextLayers, FILM_DEFAULTS.maxLayerFrameShare, FILM_DEFAULTS.maxCollisions, FILM_DEFAULTS.maxEmptyRunS], [2, 0.2, 0, 2]);
  const ch = Channel.parse({version: 1, name: 'T', standard: {film: {limits: {maxTextLayers: 3, maxEmptyRunS: null}}}});
  assert.deepEqual(ch.standard.film.limits, {maxTextLayers: 3, maxEmptyRunS: null});
});

test('frames: a caption swap caught mid-fade (one text inside the other) is not a collision', () => {
  const f: TextFrame[] = [{t: 294, lines: [{text: 'NIST', h: 0.037, x: 0.32, y: 0.07, w: 0.06}, {text: 'NIST • THE LATTICE LOCK', h: 0.033, x: 0.33, y: 0.07, w: 0.35}]}];
  assert.deepEqual(collisions(f), []);
});
