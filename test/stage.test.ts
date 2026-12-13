import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Storyboard} from '../src/schema/storyboard';
import {buildPlan} from '../src/engine/plan';
import {checkActs, resolveCue, stageRuns, type StageProp} from '../src/engine/stage';
import type {VoiceManifest} from '../src/engine/voice-types';

const words = (s: string, t0 = 0, d = 0.4) => s.split(' ').map((text, i) => ({text, start: t0 + i * d, end: t0 + i * d + d - 0.05}));
const sv = (text: string, markers: Record<string, number> = {}) => { const w = words(text); return {file: 'v.wav', durationSec: w[w.length - 1].end, words: w, markers, timing: 'provider' as const}; };
const manifest: VoiceManifest = {lang: 'en', provider: 'x', voice: 'x', createdAt: '', scenes: {
  a: sv('a lock keeps the door shut', {lock: 0.4}),
  b: sv('then the lock breaks open'),
  c: sv('plain scene with no acts'),
}};
const sb = (acts: {a?: unknown[]; b?: unknown[]} = {}) => Storyboard.parse({
  version: 1, meta: {slug: 'demo', title: {en: 'Demo'}},
  cast: {lock: {kind: 'padlock', props: {x: 960, y: 540}}, door: {kind: 'window', props: {o: 1}}},
  scenes: [
    {id: 'a', component: 'Stage', narration: {en: 'a {#lock}lock keeps the door shut'}, acts: acts.a ?? [{at: '@lock', means: 'reveal', actor: 'lock'}]},
    {id: 'b', component: 'Stage', narration: {en: 'then the lock breaks open'}, acts: acts.b ?? [{at: '~breaks', means: 'break', actor: 'lock'}]},
    {id: 'c', component: 'Card', narration: {en: 'plain scene with no acts'}},
  ],
} as never);

test('cues: marker, nth word, shift, seconds', () => {
  const w = words('you and you again');
  assert.deepEqual(resolveCue('~you#2', w, {}), {t: 0.8});
  assert.deepEqual(resolveCue('@m+0.2', w, {m: 1}), {t: 1.2});
  assert.deepEqual(resolveCue(1.5, w, {}), {t: 1.5});
  assert.ok('error' in resolveCue('~nobody', w, {}));
});

test('runs are consecutive scenes with acts', () => {
  assert.deepEqual(stageRuns([{acts: [1]}, {acts: [1]}, {}, {acts: [1]}]), [[0, 1], [3]]);
});

test('plan hands every scene of a run the whole run, with voice-start offsets', () => {
  const plan = buildPlan(sb(), 'en', manifest);
  const [a, b, c] = plan.scenes;
  const sa = a.props.stage as StageProp, sb2 = b.props.stage as StageProp;
  assert.equal(c.props.stage, undefined);
  assert.equal(sa.scene, 0); assert.equal(sb2.scene, 1);
  assert.equal(sa.scenes.length, 2);
  // Scene b's voice starts after all of scene a plus b's lead-in.
  assert.ok(Math.abs(sb2.offsets[1] - (b.from + (b.audio?.startFrame ?? 0)) / plan.fps) < 1e-9);
  assert.ok(Math.abs(sa.lead - (a.audio?.startFrame ?? 0) / plan.fps) < 1e-9);
  assert.ok(Math.abs(sa.scenes[0].markers.lock - 0.4) < 1 / 30);
});

test('checkActs passes a clean run', () => {
  const plan = buildPlan(sb(), 'en', manifest);
  const r = checkActs(plan.scenes, sb(), plan.fps);
  assert.equal(r.ok, true, r.fails.join('\n'));
  assert.equal(r.runs, 1); assert.equal(r.acts, 2);
});

test('checkActs names unknown actors, unsaid words, timers in voiced scenes and two focuses at once', () => {
  const s = sb({
    a: [{at: '@lock', means: 'reveal', actor: 'ghost'}, {at: 1.2, means: 'point', actor: 'lock'}],
    b: [{at: '~shatters', means: 'break', actor: 'lock'}, {at: '~lock', means: 'grow', actor: 'lock'}, {at: '~breaks', means: 'travel', actor: 'door'}],
  });
  const plan = buildPlan(s, 'en', manifest);
  const r = checkActs(plan.scenes, s, plan.fps);
  assert.equal(r.ok, false);
  const all = r.fails.join('\n');
  assert.match(all, /"ghost" is not in the cast/);
  assert.match(all, /not a time/);
  assert.match(all, /"shatters" is not said/);
  assert.match(all, /one focus at a time/);
  assert.deepEqual(r.scenes.sort(), ['a', 'b']);
});

test('a photo needs its file', () => {
  const s = Storyboard.parse({...sb(), cast: {pic: {kind: 'photo', props: {}, media: {src: 'media/x.jpg', w: 400, h: 300}}}, scenes: [{...sb().scenes[0], acts: [{at: '@lock', means: 'reveal', actor: 'pic'}]}]} as never);
  const plan = buildPlan(s, 'en', manifest);
  assert.match(checkActs(plan.scenes, s, plan.fps, () => false).fails.join(), /media\/x.jpg is not in public/);
});
