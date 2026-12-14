import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel, Standard} from '../src/schema/channel';
import {checkScores, describeStandard, standardOverrides, withReviewScores, speechWpm, DEFAULT_STANDARD} from '../src/standard';

const base = {version: 1, name: 'T'};

test('standard: a channel with no `standard` gets the platform default v1.4', () => {
  const std = Channel.parse(base).standard;
  assert.deepEqual({version: std.version, pace: std.pace, framing: std.framing, vertical: std.vertical, maxEmptyPanel: std.maxEmptyPanel, variety: std.variety}, DEFAULT_STANDARD);
  assert.deepEqual(DEFAULT_STANDARD, {version: '1.5', pace: {maxFrozenS: 1.5, maxBeatGapS: 2.8, maxWpm: 160, maxVoiceGapS: 2}, framing: {solid: [0.08, 0.15], focalBand: [0.45, 0.55]}, vertical: {framing: {solid: [0.04, 0.15], focalBand: [0.4, 0.52]}},
    maxEmptyPanel: 0.12, variety: {minScenes: 8, maxGroundRun: null, minGrounds: 2, maxGrounds: 3, minHomeShare: 0.8, sectionChangesGround: false, maxComponentShare: 0.2, maxComponentRun: 2, transitionAtSections: true, clearingTransitions: ['dotWipe', 'iris', 'lineWipe'], advisory: ['maxGroundRun', 'minGrounds', 'maxGrounds', 'minHomeShare', 'sectionChangesGround', 'maxComponentShare', 'maxComponentRun', 'maxIconShare', 'maxMotionShare', 'minMotionTypes', 'maxStageShare', 'maxStageRun'], minMediaShare: 0.3, maxNoMediaRun: 6, minSfxShare: 0.5, sfxAtTransitions: true,
    maxMediaReuse: 2, characterPerSection: true, characterComponents: ['Character', 'Avatar'], stageComponents: ['Stage'], maxStageShare: 0.5, maxStageRun: 4, maxMotionShare: 0.3, minMotionTypes: 5, maxCameraPerScene: 1, requireMusic: true,
    maxIconShare: 0.25, iconComponents: {}, hookMediaS: 10, endingNew: true, endingCallback: true}});
  assert.deepEqual(standardOverrides(std), []);
  assert.equal(checkScores({longestFrozenS: 1.2, longestGapS: 2.0, solidMedian: 0.1, centreX: 0.5}, std).ok, true);
  assert.equal(checkScores({longestFrozenS: 1.2, longestGapS: 2.0, solidMedian: 0.5, centreX: 0.1}, std).fails.length, 2);
});

test('standard: channel values override one key at a time; null switches a framing check off', () => {
  const std = Channel.parse({...base, standard: {pace: {maxBeatGapS: 3.5}, framing: {focalBand: null}}}).standard;
  assert.equal(std.pace.maxFrozenS, 1.5);
  assert.equal(std.pace.maxBeatGapS, 3.5);
  assert.deepEqual(std.framing.solid, [0.08, 0.15]);
  assert.equal(std.framing.focalBand, null);
  assert.deepEqual(standardOverrides(std), ['pace.maxBeatGapS', 'framing.focalBand']);
  assert.deepEqual(checkScores({longestGapS: 3.0, centreX: 0.1}, std), {ok: true, fails: []});
  assert.match(describeStandard(std), /channel overrides pace.maxBeatGapS, framing.focalBand/);
});

test('standard: a channel that restates the v1.4 numbers resolves to the same as one that omits them', () => {
  const full = Channel.parse({...base, standard: {version: '1.5', doc: 'playbook/visual-standard.md', pace: {maxFrozenS: 1.5, maxBeatGapS: 2.8, maxWpm: 160, maxVoiceGapS: 2}, framing: {solid: [0.08, 0.15], focalBand: [0.45, 0.55]}}}).standard;
  const slim = Channel.parse({...base, standard: {doc: 'playbook/visual-standard.md'}}).standard;
  assert.deepEqual(slim, full);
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

test('vertical renders use standard.vertical framing (proposed Shorts limits); pace is shared', async () => {
  const {standardFor} = await import('../src/standard');
  const std = Channel.parse({version: 1, name: 'X'}).standard;
  const v = standardFor(std, {width: 1080, height: 1920});
  assert.deepEqual(v.framing, {solid: [0.04, 0.15], focalBand: [0.4, 0.52]});
  assert.equal(standardFor(std, {width: 1920, height: 1080}), std);
  assert.equal(checkScores({solidMedian: 0.05, centreX: 0.44}, v).ok, true);
  assert.equal(checkScores({solidMedian: 0.05, centreX: 0.44}, std).ok, false, 'same scores fail the 16:9 limits');
  assert.equal(checkScores({longestGapS: 3.2}, v).ok, false);
  const o = Channel.parse({version: 1, name: 'X', standard: {vertical: {framing: {focalBand: null}}}}).standard;
  assert.deepEqual(standardOverrides(o), ['vertical.framing.focalBand']);
});

test('standard: narration speed is words per minute of speech; default max 160, null turns it off', () => {
  // 30 fps: 4 words over 60 frames + 2 words over 30 frames = 6 words in 3 s = 120 wpm
  const plan = {fps: 30, scenes: [{words: [{from: 0, to: 10}, {from: 10, to: 30}, {from: 30, to: 45}, {from: 45, to: 60}]}, {words: []}, {words: [{from: 100, to: 115}, {from: 115, to: 130}]}]};
  assert.equal(speechWpm(plan), 120);
  const s = {longestFrozenS: 1, longestGapS: 1, sPerBeat: 1, speechWpm: 184};
  assert.deepEqual(checkScores(s, Standard.parse({})).fails, ['narration 184 wpm > 160']);
  assert.equal(checkScores(s, Standard.parse({pace: {maxWpm: null}})).ok, true);
});

test('standard: audit defaults to a 3-auditor panel with no targets', () => {
  const std = Standard.parse({});
  assert.equal(std.audit.panel, 3);
  assert.deepEqual(std.audit.target, {});
});

test('standard: empty decorative panels fail; null switches the check off', () => {
  const std = Channel.parse(base).standard;
  assert.deepEqual(checkScores({emptyPanel: 0.16}, std).fails, ['empty panel 16% > 12% (decoration that frames nothing)']);
  assert.equal(checkScores({emptyPanel: 0.05}, std).ok, true);
  const off = Channel.parse({...base, standard: {maxEmptyPanel: null, variety: {maxGroundRun: 5}}}).standard;
  assert.equal(checkScores({emptyPanel: 0.5}, off).ok, true);
  assert.deepEqual(standardOverrides(off), ['maxEmptyPanel', 'variety.maxGroundRun']);
});

test('variety: transitions that clear the whole frame fail', async () => {
  const {checkVariety} = await import('../src/standard/variety');
  const {Channel} = await import('../src/schema/channel');
  const rules = Channel.parse({version: 1, name: 'x'}).standard.variety;
  const sb = {meta: {ground: 'paper'}, scenes: [{id: 'a', component: 'A', motion: {transition: 'lineWipe'}}, {id: 'b', component: 'B', motion: {transition: 'fade'}}, {id: 'c', component: 'C'}]};
  const r = checkVariety(sb as any, {...rules, minScenes: 1});
  assert.ok(r.fails.some((f) => /clears the whole frame[^;]*lineWipe after a/.test(f)), JSON.stringify(r.fails));
  assert.ok(!checkVariety(sb as any, {...rules, minScenes: 1, clearingTransitions: []}).fails.some((f) => /clears/.test(f)));
});
