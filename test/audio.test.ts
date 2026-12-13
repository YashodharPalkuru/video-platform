// Sound + transitions: sfx timing from markers, music ducking, sound/transition validation.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Storyboard} from '../src/schema/storyboard';
import {buildPlan} from '../src/engine/plan';
import {validateStoryboard} from '../src/engine/validate';
import {buildAudioPlan, dbToGain, isSoundRef, mergeSpans, resolveSound} from '../src/audio/mix';
import {registry} from './fixtures/registry';

const raw = {
  version: 1,
  meta: {slug: 'snd', title: {en: 'Sound'}, ground: 'ink'},
  music: {bed: 'bed'},
  scenes: [
    {id: 'a', component: 'Title', narration: {en: 'One two {#hit}three four five six.'}, props: {title: 'A'}, sfx: [{sound: 'tick', at: '@hit'}, {sound: 'clips/boom.wav', at: 0.5, gain: -6}], motion: {transition: 'wipe'}},
    {id: 'b', component: 'Title', props: {title: 'B'}, duration: {fixed: 2}, music: 'off'},
  ],
};

test('sfx resolve to absolute frames from markers and seconds; gains from storyboard, channel, default', () => {
  const sb = Storyboard.parse(raw);
  const plan = buildPlan(sb, 'en', null);
  const a = buildAudioPlan(sb, plan, {tick: {file: 'sounds/tick.wav', gain: -16}, bed: 'sounds/bed.wav'});
  const [tick, boom] = a.sfx;
  assert.equal(tick.src, 'sounds/tick.wav');
  assert.equal(tick.frame, plan.scenes[0].markers.hit);
  assert.ok(Math.abs(tick.volume - dbToGain(-16)) < 1e-9);
  assert.equal(boom.frame, 15);
  assert.ok(Math.abs(boom.volume - dbToGain(-6)) < 1e-9);
  assert.equal(a.music!.src, 'sounds/bed.wav');
});

test('music ducks under the voice, opens in silence, mutes in a music:off scene', () => {
  const sb = Storyboard.parse(raw);
  const plan = buildPlan(sb, 'en', null);
  const v = buildAudioPlan(sb, plan, {}).music!.volume;
  assert.equal(v.length, plan.durationInFrames);
  const w = plan.scenes[0].words[2];
  const mid = (w.from + w.to) >> 1;
  assert.ok(v[mid] < dbToGain(-17) && v[mid] > dbToGain(-19), `ducked ${v[mid]}`);
  const b = plan.scenes[1];
  assert.equal(v[b.from + b.durationInFrames - 30], 0);
  assert.deepEqual(mergeSpans([[0, 5], [8, 10], [30, 40]], 5), [[0, 10], [30, 40]]);
});

test('validate: sfx markers must exist; transitions checked against the channel list', () => {
  const bad = structuredClone(raw) as any;
  bad.scenes[0].sfx[0].at = '@nope';
  assert.ok(validateStoryboard(bad, registry).issues.some((i) => i.msg.includes('@nope')));
  const r = validateStoryboard(raw, registry, undefined, ['cut', 'fade']);
  assert.ok(r.issues.some((i) => i.level === 'error' && i.msg.includes('transition "wipe"')));
  assert.equal(validateStoryboard(raw, registry, undefined, ['wipe']).ok, true);
});

test('sound refs: channel ids, files, https only', () => {
  assert.ok(isSoundRef('tick', {tick: 'a.wav'}));
  assert.ok(isSoundRef('clips/boom.wav') && isSoundRef('https://x.org/a.mp3'));
  assert.ok(!isSoundRef('whoosh', {tick: 'a.wav'}));
  assert.deepEqual(resolveSound('tick', {tick: {file: 't.wav', gain: -3}}), {src: 't.wav', gain: -3});
});
