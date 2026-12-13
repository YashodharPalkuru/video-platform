// Cost cuts in Autopilot: free checks before Claude's review, scoped fixes (src/studio/scope.ts), models per run.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STEPS} from '../src/studio/steps';
import {autopilotTick, keptKey, newPilot, parseReview} from '../src/studio/flow';
import type {GateCheck, RunState, SceneState, StepState, VideoState} from '../src/studio/api-types';
import {knownScenes, sceneHashes, scopeFor, scopedPrompt, verifyScope} from '../src/studio/scope';
import {claudePrompt, reviewPrompt} from '../src/studio/claude';
import {leadReviewPrompt} from '../src/studio/lead';
import {Models, modelFor, modelOverrides, resolveModels} from '../src/models/config';
import {Channel} from '../src/schema/channel';

const T0 = 1_000_000;
const scenes = (n: number) => Array.from({length: n}, (_, i) => ({id: `s${i + 1}`}) as SceneState);
const video = (over: Record<string, Partial<StepState>> = {}, langs = ['en'], nScenes = 10): VideoState => ({
  slug: 'v', dir: 'videos/v', title: 'V', langs, base: 'en', fps: 30, hasStoryboard: true, scenes: scenes(nScenes), claims: null, gates: null, comments: [], docs: [],
  progress: {done: 0, total: STEPS.length}, runs: [], panels: [],
  steps: STEPS.map((d) => ({
    id: d.id, name: d.name, runner: d.runner, gate: d.gate, status: d.multiLangOnly && langs.length < 2 ? 'skip' : 'todo', fingerprint: `fp-${d.id}`,
    outputs: [], missing: [], openComments: 0, stage: d.stage, needs: d.needs, ...(d.lane ? {lane: true} : {}),
    // Media (v1.4) is approved in fixtures that predate it, unless a test sets it.
    ...(d.id === 'media' && !('media' in over) ? {status: 'approved', outputs: [{label: 'x', kind: 'json', path: 'shots.json', mtime: T0 - 10, size: 1}], updated: T0 - 10} : {}),
    ...over[d.id],
  } as StepState)),
});
const out = (path: string, mtime = T0, lang?: string) => ({label: 'x', kind: 'md' as const, path, mtime, size: 1, ...(lang ? {lang} : {})});
const approved = (mtime = T0, lang?: string): Partial<StepState> => ({status: 'approved', outputs: [out('f', mtime, lang)], updated: mtime});
const run = (step: string, status: RunState['status'], extra: Partial<RunState> = {}): RunState =>
  ({id: `r-${step}`, channel: 'c', slug: 'v', step, runner: 'claude', label: step, status, queuedAt: new Date(T0 + 5000).toISOString(), endedAt: new Date(T0 + 6000).toISOString(), command: '', log: [], ...extra});
const kinds = (a: {kind: string}[]) => a.map((x) => x.kind);

test('free check first: the script fact check runs before Claude reviews the script', () => {
  const v = video({topic: approved(), research: approved(), script: {status: 'review', outputs: [out('script.md')], updated: T0}});
  const p = newPilot('c', 'v');
  const first = autopilotTick(v, [run('script', 'done')], p);
  assert.deepEqual(first.map((a) => a.kind === 'run' && a.step), ['claims'], 'no review run yet');
  // While it runs: nothing.
  assert.deepEqual(autopilotTick(v, [run('claims', 'running', {runner: 'vp'})], p), []);
  // Passed: now the review.
  assert.deepEqual(kinds(autopilotTick(v, [run('claims', 'done', {runner: 'vp'})], p)), ['review']);
  // A fact check older than the script does not count.
  assert.deepEqual(autopilotTick(v, [run('claims', 'done', {runner: 'vp', endedAt: new Date(T0 - 5000).toISOString()})], p).map((a) => a.kind === 'run' && a.step), ['claims']);
});

test('free check first: a failing fact check sends the script back with no review spent', () => {
  const bad: GateCheck = {at: 'script', ok: false, fails: ['C3: 31 units has no claim'], estimated: false, fix: {step: 'script', instruction: 'Fix C3'}};
  const v = video({topic: approved(), research: approved(), script: {status: 'review', outputs: [out('script.md')], updated: T0}, claims: {checks: [bad]}});
  const p = newPilot('c', 'v');
  const acts = autopilotTick(v, [run('claims', 'done', {runner: 'vp'})], p);
  assert.deepEqual(kinds(acts), ['reset', 'note', 'run']);
  assert.ok(!acts.some((a) => a.kind === 'review'));
  assert.equal((acts[2] as any).step, 'script');
  assert.equal((acts[2] as any).scope, undefined, 'a script fix is never scene-scoped');
  p.fixes['script:script'] = 2;
  assert.equal(autopilotTick(v, [run('claims', 'done', {runner: 'vp'})], p).at(-1)!.kind, 'block');
});

test('scopeFor: only storyboard steps, only when a minority of scenes is named', () => {
  assert.deepEqual(scopeFor('visuals', ['s1', 's2', 's1'], 10), {scenes: ['s1', 's2']});
  assert.equal(scopeFor('visuals', ['s1', 's2', 's3', 's4', 's5', 's6'], 10), undefined, 'over half: run the step');
  assert.equal(scopeFor('script', ['s1'], 10), undefined);
  assert.equal(scopeFor('visuals', undefined, 10), undefined);
  assert.equal(scopeFor('visuals', [], 10), undefined);
  assert.deepEqual(knownScenes(['s1', 'nope', 's1'], ['s1', 's2']), ['s1']);
});

test('a gate that names scenes sends Visuals back scoped to them', () => {
  const failing: GateCheck = {at: 'stills', ok: false, fails: ['still 9s'], estimated: false, fix: {step: 'visuals', instruction: 'add beats'}, scenes: ['s3', 's7'], lang: 'en'};
  const base = {topic: approved(), research: approved(), script: approved(), visuals: approved(), claims: approved(), thumbnail: approved(), voice: approved(T0, 'en')};
  const v = video({...base, stills: {status: 'review', outputs: [out('sheet.png', T0 + 10, 'en')], updated: T0 + 10, checks: [failing]}});
  const acts = autopilotTick(v, [], newPilot('c', 'v'));
  const r = acts.find((a) => a.kind === 'run') as any;
  assert.equal(r.step, 'visuals');
  assert.deepEqual(r.scope, {scenes: ['s3', 's7'], by: 'gate'});
  assert.match(r.why, /2 scenes only/);
  // No scenes named (a median that is off): the whole step, as before.
  const v2 = video({...base, stills: {status: 'review', outputs: [out('sheet.png', T0 + 10, 'en')], updated: T0 + 10, checks: [{...failing, scenes: undefined}]}});
  assert.equal((autopilotTick(v2, [], newPilot('c', 'v')).find((a) => a.kind === 'run') as any).scope, undefined);
});

test('a review that names scenes sends the step back scoped; the re-check reads those scenes only', () => {
  assert.deepEqual(parseReview('{"approve": false, "reason": "r", "fix": "f", "scenes": ["s2"]}')!.scenes, ['s2']);
  const v = video({topic: approved(), research: approved(), script: approved(), claims: approved(), voice: approved(), visuals: {status: 'review', outputs: [out('storyboard.json')], updated: T0}});
  const p = newPilot('c', 'v');
  p.reviewing.visuals = 'fp-visuals';
  const acts = autopilotTick(v, [run('review:visuals', 'done', {result: '{"approve": false, "reason": "s2 unreadable", "fix": "bigger label", "scenes": ["s2", "ghost"]}'})], p);
  assert.deepEqual((acts.find((a) => a.kind === 'run') as any).scope, {scenes: ['s2'], by: 'review'});
  // After the fix was verified in code, the review is told the scenes.
  const p2 = newPilot('c', 'v');
  p2.scoped = {visuals: {run: 'r1', scenes: ['s2'], by: 'review', before: {}, verified: {kept: true, narrationKept: true, changed: ['s2'], outside: []}}};
  const re = autopilotTick(v, [], p2).find((a) => a.kind === 'review') as any;
  assert.deepEqual(re.scenes, ['s2']);
  // It strayed outside its scenes: a full review.
  p2.scoped.visuals.verified = {kept: false, narrationKept: true, changed: ['s2', 's9'], outside: ['s9']};
  assert.equal((autopilotTick(v, [], p2).find((a) => a.kind === 'review') as any).scenes, undefined);
});

test('a verified gate fix of reviewed outputs is approved without a second review; Localize is kept', () => {
  const v = video({topic: approved(), research: approved(), script: approved(), claims: approved(), voice: approved(), thumbnail: approved(),
    visuals: {status: 'review', outputs: [out('storyboard.json', T0 + 50)], updated: T0 + 50},
    localize: {status: 'review', outputs: [out('review.md')], updated: T0}}, ['en', 'hi']);
  const p = newPilot('c', 'v');
  p.scopedOk = {visuals: 'fp-visuals'};
  const acts = autopilotTick(v, [], p);
  assert.deepEqual(acts[0].kind, 'approve');
  assert.match((acts[0] as any).reason, /verified in code/);
  assert.ok(!acts.some((a) => a.kind === 'review'));
  // Another version of the files: reviewed as usual.
  p.scopedOk = {visuals: 'older'};
  assert.deepEqual(kinds(autopilotTick(v, [], p)), ['review']);
  // Localize after Visuals is approved again: its words did not change, so no rerun and no review.
  const v2 = video({topic: approved(), research: approved(), script: approved(), claims: approved(), thumbnail: approved(), visuals: approved(T0 + 5000),
    localize: {status: 'review', outputs: [out('review.md')], updated: T0}}, ['en', 'hi']);
  const loc = v2.steps.find((s) => s.id === 'localize')!;
  const p3 = newPilot('c', 'v');
  p3.kept = {localize: keptKey(v2, loc)};
  const a3 = autopilotTick(v2, [], p3, undefined, new Date(T0 + 10 * 60_000).toISOString());
  assert.deepEqual(a3.filter((a) => 'step' in a && a.step === 'localize').map((a) => a.kind), ['approve']);
  // Without it, Localize is made again (the old behaviour).
  const a4 = autopilotTick(v2, [], newPilot('c', 'v'), undefined, new Date(T0 + 10 * 60_000).toISOString());
  assert.deepEqual(a4.filter((a) => 'step' in a && a.step === 'localize').map((a) => a.kind), ['run']);
  // Approved and kept: a newer Visuals does not take the approval back; any other edit does.
  const v5 = video({topic: approved(), research: approved(), script: approved(), claims: approved(), thumbnail: approved(), visuals: approved(T0 + 5000), localize: approved(T0)}, ['en', 'hi']);
  const p5 = newPilot('c', 'v');
  p5.kept = {localize: keptKey(v5, v5.steps.find((s) => s.id === 'localize')!)};
  const late = new Date(T0 + 10 * 60_000).toISOString();
  assert.ok(!autopilotTick(v5, [], p5, undefined, late).some((a) => a.kind === 'unapprove'));
  v5.steps.find((s) => s.id === 'visuals')!.fingerprint = 'edited';
  assert.ok(autopilotTick(v5, [], p5, undefined, late).some((a) => a.kind === 'unapprove' && a.step === 'localize'));
});

test('verifyScope: finds scenes changed outside the scope and changed words', () => {
  const sb = (edit: (s: any[]) => void = () => {}) => {
    const s = [1, 2, 3].map((i) => ({id: `s${i}`, component: 'X', narration: {en: `line ${i}`}, text: {t: {en: 'T'}}, props: {size: 1}}));
    edit(s);
    return {scenes: s};
  };
  const before = sceneHashes(sb());
  const fixed = verifyScope(before, sceneHashes(sb((s) => { s[1].props.size = 2; })), ['s2']);
  assert.deepEqual(fixed, {changed: ['s2'], outside: [], narration: [], kept: true});
  const strayed = verifyScope(before, sceneHashes(sb((s) => { s[1].props.size = 2; s[2].props.size = 3; })), ['s2']);
  assert.deepEqual([strayed.outside, strayed.kept], [['s3'], false]);
  const words = verifyScope(before, sceneHashes(sb((s) => { s[1].text.t.en = 'New'; })), ['s2']);
  assert.deepEqual([words.narration, words.kept], [['s2'], true]);
  const dropped = verifyScope(before, sceneHashes(sb((s) => { s.pop(); })), ['s2']);
  assert.deepEqual(dropped.outside, ['s3'], 'a removed scene counts as changed');
  assert.deepEqual(sceneHashes(null), {});
});

test('prompts: a scoped fix is short and names the scenes; reviews ask for scenes on storyboard steps only', () => {
  const step = STEPS.find((s) => s.id === 'visuals')!;
  const scoped = scopedPrompt({step, slug: 'v', videosDir: 'videos', scenes: ['s3', 's7'], instruction: 's3: 9s still', langs: ['hi'], vp: 'node vp.mjs --channel .', runId: 'r1'});
  assert.match(scoped, /Scenes to change: s3, s7/);
  assert.match(scoped, /Do not run the Visuals skill/);
  assert.match(scoped, /Do not change any narration/);
  assert.ok(!/Use the .* skill and follow it/.test(scoped));
  const full = claudePrompt({step, slug: 'v', videosDir: 'videos', runId: 'r1', comments: [], langs: ['en']});
  assert.ok(scoped.length < full.length, 'smaller than the full step prompt');
  assert.match(full, /Inputs of this step: script\.md, beats\.md, claims\.json/);
  const rv = reviewPrompt({step, slug: 'v', videosDir: 'videos', files: ['videos/v/storyboard.json'], langs: ['en'], scenes: ['s3']});
  assert.match(rv, /"scenes":/);
  assert.match(rv, /re-check after a scoped fix.*s3/);
  const script = STEPS.find((s) => s.id === 'script')!;
  assert.ok(!reviewPrompt({step: script, slug: 'v', videosDir: 'videos', files: [], langs: ['en']}).includes('"scenes"'));
  assert.match(leadReviewPrompt({step, slug: 'v', videosDir: 'videos', files: [], langs: ['en'], notes: '', started: false}), /"scenes":/);
});

test('models: platform defaults, channel entries laid over them, the environment overrides all', () => {
  // Nothing in channel.yaml: the platform map.
  const none = Models.parse({});
  assert.deepEqual(resolveModels(none), resolveModels(undefined));
  assert.deepEqual(resolveModels(none), {default: 'sonnet', review: 'haiku', lead: 'sonnet', fix: 'sonnet',
    steps: {topic: 'opus', research: 'sonnet', script: 'opus', media: 'sonnet', visuals: 'opus', thumbnail: 'sonnet', localize: 'sonnet', publish: 'sonnet'}});
  assert.equal(modelFor(none, {kind: 'step', step: 'script'}), 'opus');
  assert.equal(modelFor(none, {kind: 'step', step: 'visuals', scoped: true}), 'sonnet', 'a scene fix is small work');
  assert.equal(modelFor(none, {kind: 'review'}), 'haiku');
  assert.equal(modelFor(none, {kind: 'lead'}), 'sonnet');
  // One entry changed: the rest keep the platform values.
  const m = Models.parse({steps: {visuals: 'claude-fable-5-2', research: 'haiku'}, lead: 'haiku'});
  assert.equal(modelFor(m, {kind: 'step', step: 'visuals'}), 'claude-fable-5-2');
  assert.equal(modelFor(m, {kind: 'step', step: 'research'}), 'haiku');
  assert.equal(modelFor(m, {kind: 'step', step: 'script'}), 'opus');
  assert.equal(modelFor(m, {kind: 'lead'}), 'haiku');
  // "account": no flag, the signed-in account's own default.
  assert.equal(modelFor(Models.parse({steps: {script: 'account'}}), {kind: 'step', step: 'script'}), undefined);
  assert.equal(modelFor(m, {kind: 'review'}, {STUDIO_CLAUDE_MODEL: 'opus'}), 'opus');
  // Only differences are written back.
  assert.equal(modelOverrides(resolveModels()), undefined);
  assert.deepEqual(modelOverrides(resolveModels(m)), {steps: {research: 'haiku', visuals: 'claude-fable-5-2'}, lead: 'haiku'});
  // One switch: `all` wins for every role; the other entries stay in the file for when it is turned off.
  const one = Models.parse({all: 'fable', steps: {research: 'haiku'}});
  for (const role of [{kind: 'step', step: 'script'}, {kind: 'step', step: 'research'}, {kind: 'step', step: 'visuals', scoped: true}, {kind: 'review'}, {kind: 'lead'}] as const) assert.equal(modelFor(one, role), 'fable');
  assert.deepEqual(modelOverrides(resolveModels(one)), {all: 'fable', steps: {research: 'haiku'}});
  assert.equal(modelFor(Models.parse({all: 'account'}), {kind: 'lead'}), undefined);
  assert.throws(() => Models.parse({steps: {render: 'opus'}}), 'only Claude steps');
  assert.throws(() => Models.parse({default: 'son net; rm'}));
  const ch = Channel.parse({version: 1, name: 'x', models: {steps: {script: 'fable'}}, autopilot: {lead: ['script', 'visuals']}}) as any;
  assert.equal(ch.models.steps.script, 'fable');
  assert.deepEqual(ch.autopilot.lead, ['script', 'visuals']);
});

test('profile: the studio shows the model map and saves only what differs from the platform', async () => {
  const {cpSync, mkdtempSync, readFileSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const {readProfile, writeProfile} = await import('../src/studio/profile');
  const root = join(mkdtempSync(join(tmpdir(), 'models-prof-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const p = readProfile(root);
  assert.deepEqual(p.models!.values, p.models!.platform);
  assert.equal(p.models!.values.steps.script, 'opus');
  // Saved untouched: channel.yaml gets no models section.
  assert.deepEqual(writeProfile(root, p), []);
  assert.ok(!/^models:/m.test(readFileSync(join(root, 'channel.yaml'), 'utf8')));
  // One change: one line.
  p.models!.values.steps.script = 'fable';
  assert.deepEqual(writeProfile(root, p), []);
  const y = readFileSync(join(root, 'channel.yaml'), 'utf8');
  assert.match(y, /models:\n\s+steps:\n\s+script: fable/);
  assert.ok(!/visuals: opus|review:/.test(y));
  assert.equal(readProfile(root).models!.values.steps.script, 'fable');
  // Back to the platform value: the override is removed again.
  const back = readProfile(root);
  back.models!.values.steps.script = 'opus';
  assert.deepEqual(writeProfile(root, back), []);
  assert.ok(!/^models:/m.test(readFileSync(join(root, 'channel.yaml'), 'utf8')));
  // One switch: one line, and it comes back out when turned off.
  const one = readProfile(root);
  one.models!.values.all = 'fable';
  assert.deepEqual(writeProfile(root, one), []);
  assert.match(readFileSync(join(root, 'channel.yaml'), 'utf8'), /models:\n\s+all: fable\n/);
  assert.equal(readProfile(root).models!.values.all, 'fable');
  const off = readProfile(root);
  off.models!.values.all = undefined;
  assert.deepEqual(writeProfile(root, off), []);
  assert.ok(!/^models:/m.test(readFileSync(join(root, 'channel.yaml'), 'utf8')));
  // A bad name is refused, nothing written.
  back.models!.values.steps.script = 'not a model';
  assert.ok(writeProfile(root, back).length > 0);
});

test('driver: a scoped gate fix skips the brief, is verified against the storyboard, and needs no second review', async () => {
  const {cpSync, mkdirSync, mkdtempSync, writeFileSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const {AutopilotDriver} = await import('../cli/studio-autopilot');
  const {loadChannelAt} = await import('../src/studio/state');
  const root = join(mkdtempSync(join(tmpdir(), 'scope-ap-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const ch = loadChannelAt(root);
  const sbFile = join(root, ch.paths.videos, 'v', 'storyboard.json');
  mkdirSync(join(root, ch.paths.videos, 'v'), {recursive: true});
  const sb = {scenes: Array.from({length: 10}, (_, i) => ({id: `s${i + 1}`, narration: {en: `line ${i + 1}`}, props: {size: 1}}))};
  writeFileSync(sbFile, JSON.stringify(sb));
  const failing: GateCheck = {at: 'stills', ok: false, fails: ['still 9s'], estimated: false, fix: {step: 'visuals', instruction: 'add beats to s3'}, scenes: ['s3'], lang: 'en'};
  const state = {fixed: false, visualsFp: 'fp-a'};
  const base = () => ({topic: approved(), research: approved(), script: approved(), claims: approved(), thumbnail: approved()});
  const v = () => (state.fixed
    ? video({...base(), voice: approved(T0, 'en'), visuals: {status: 'review', outputs: [out('storyboard.json', T0 + 9000)], updated: T0 + 9000, fingerprint: state.visualsFp}})
    : video({...base(), visuals: approved(), voice: approved(T0, 'en'), stills: {status: 'review', outputs: [out('sheet.png', T0 + 10, 'en')], updated: T0 + 10, checks: [failing]}}));
  const runs: RunState[] = [];
  const starts: Record<string, any>[] = [];
  const decided: [string, string | null][] = [];
  const d = new AutopilotDriver({
    video: () => v() as never, runs: () => runs.slice().reverse(), stop: () => true, channels: () => [],
    decide: async (o) => { decided.push([o.id, o.status]); },
    start: (o) => { starts.push(o); const r = run(o.step, 'running', {id: `q${starts.length}`}); runs.push(r); return r; },
    lead: {on: () => true, sync: () => undefined},
  });
  const dir = join(root, ch.paths.out, 'queue', 'autopilot');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'v.json'), JSON.stringify({...newPilot('c', 'v'), status: 'paused', passed: {visuals: true}}));
  const tick = () => (d as never as {tick: (...a: string[]) => Promise<void>}).tick('c', root, 'v');
  const wait = async (f: () => boolean) => { for (let i = 0; i < 40 && !f(); i++) await new Promise((r) => setTimeout(r, 25)); assert.ok(f()); };
  d.command('resume', 'c', root, ch, 'v');
  await wait(() => starts.length >= 1);
  assert.equal(starts[0].step, 'visuals');
  assert.deepEqual(starts[0].scope, {scenes: ['s3']});
  assert.equal(starts[0].brief, undefined, 'no lead brief for a scoped fix');
  assert.equal(starts[0].extra.fresh, true);
  let p = d.get(root, ch, 'v')!;
  assert.equal(p.scoped!.visuals.by, 'gate');
  assert.equal(Object.keys(p.scoped!.visuals.before).length, 10);
  // The worker edits s3 only, and ends.
  sb.scenes[2].props.size = 2;
  writeFileSync(sbFile, JSON.stringify(sb));
  state.fixed = true; state.visualsFp = 'fp-b';
  runs[0].status = 'done';
  await tick();
  p = d.get(root, ch, 'v')!;
  assert.deepEqual(p.scoped!.visuals.verified, {kept: true, narrationKept: true, changed: ['s3'], outside: []});
  assert.ok(decided.some(([id, st]) => id === 'visuals' && st === 'approved'), 'approved by code');
  assert.ok(!starts.some((x) => x.review), 'no review run');
  assert.match(p.decisions.filter((x) => x.step === 'visuals' && x.verdict === 'approved').at(-1)!.reason, /verified in code/);
  d.command('stop', 'c', root, ch, 'v');

  // A fix that strays outside its scenes: warned, and reviewed in full.
  writeFileSync(join(dir, 'w.json'), JSON.stringify({...newPilot('c', 'w'), status: 'paused', passed: {visuals: true},
    scoped: {visuals: {run: 'q1', scenes: ['s3'], by: 'gate', before: sceneHashes({scenes: sb.scenes.map((s) => ({...s, props: {size: 1}}))})}}}));
  mkdirSync(join(root, ch.paths.videos, 'w'), {recursive: true});
  sb.scenes[7].props.size = 5;
  writeFileSync(join(root, ch.paths.videos, 'w', 'storyboard.json'), JSON.stringify(sb));
  d.command('resume', 'c', root, ch, 'w');
  await wait(() => starts.some((x) => x.review));
  const pw = d.get(root, ch, 'w')!;
  assert.deepEqual(pw.scoped!.visuals.verified!.outside, ['s8']);
  assert.ok(!starts.find((x) => x.review)!.review.scenes, 'a full review');
  assert.match(pw.decisions.find((x) => x.verdict === 'warning')!.reason, /not asked to \(s8\)/);
  d.command('stop', 'c', root, ch, 'w');
});

// The fake claude here is a #!/bin/sh script, which Windows can't start; the logic under test is the same there.
test('runner: models from channel.yaml reach claude --model; a scoped fix gets the short prompt, no plugin, no resume', {skip: process.platform === 'win32'}, async () => {
  const {chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const {Runner} = await import('../cli/studio-run');
  const ws = mkdtempSync(join(tmpdir(), 'scope-run-'));
  const root = join(ws, 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const yaml = readFileSync(join(root, 'channel.yaml'), 'utf8');
  writeFileSync(join(root, 'channel.yaml'), `${yaml}\nmodels:\n  default: sonnet\n  steps: {visuals: opus}\n  fix: sonnet\n  lead: haiku\nautopilot:\n  lead: [script]\n`);
  // A stand-in claude: answers --version / auth status, and logs the arguments of a real run.
  mkdirSync(join(ws, '.bin'));
  const argsLog = join(ws, 'args.jsonl');
  writeFileSync(join(ws, '.bin', 'claude'), `#!/usr/bin/env node
const a = process.argv.slice(2);
if (a[0] === '--version') { console.log('9.9.9 (fake)'); process.exit(0); }
if (a[0] === '--help') { console.log('help'); process.exit(0); }
if (a[0] === 'auth') { console.log('signed in with a Claude subscription'); process.exit(0); }
require('node:fs').appendFileSync(${JSON.stringify(argsLog)}, JSON.stringify(a) + '\\n');
console.log(JSON.stringify({type: 'system', subtype: 'init', session_id: 's1', model: 'claude-' + (a[a.indexOf('--model') + 1]) + '-5-5'}));
console.log(JSON.stringify({type: 'result', result: 'done', session_id: 's1', total_cost_usd: 0.01}));
`);
  chmodSync(join(ws, '.bin', 'claude'), 0o755);
  const platform = fileURLToPath(new URL('..', import.meta.url));
  const prev = process.env.STUDIO_CLAUDE_MODEL;
  delete process.env.STUDIO_CLAUDE_MODEL;
  try {
    const runner = new Runner({platform, workspace: ws});
    const done = async (id: string) => { for (let i = 0; i < 200; i++) { const r = runner.get(id); if (r && r.status !== 'queued' && r.status !== 'running') return r; await new Promise((r) => setTimeout(r, 50)); } throw new Error('run did not end'); };
    const o = {channel: 'c', root, slug: 'v', reviewer: 'autopilot'};
    await done(runner.start({...o, step: 'visuals', extra: {instruction: 's3: holds still 9s'}, scope: {scenes: ['s3']}}).id);
    const fullRun = await done(runner.start({...o, step: 'visuals'}).id);
    assert.equal(fullRun.model, 'claude-opus-5-5', 'the run records the model that actually ran');
    await done(runner.start({...o, step: 'visuals', review: {files: ['videos/v/storyboard.json'], scenes: ['s3']}}).id);
    await done(runner.start({...o, step: 'script', review: {files: ['videos/v/script.md']}}).id);
    // Script has the lead (workers start fresh), but a run a lost connection cut off continues its own session.
    await done(runner.start({...o, step: 'script', extra: {instruction: 'continue', resume: 'cut-9'}}).id);
    const calls = readFileSync(argsLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as string[]);
    const flag = (a: string[], f: string) => (a.includes(f) ? a[a.indexOf(f) + 1] : undefined);
    const [fix, full, review, leadReview] = calls;
    assert.match(fix[1], /Scenes to change: s3/);
    assert.equal(flag(fix, '--model'), 'sonnet', 'models.fix');
    assert.equal(flag(fix, '--plugin-dir'), undefined, 'a scoped fix loads no skills');
    assert.equal(flag(fix, '--resume'), undefined);
    assert.match(full[1], /Use the video-visuals skill/);
    assert.equal(flag(full, '--model'), 'opus', 'models.steps.visuals');
    assert.equal(flag(full, '--resume'), 's1', 'a full run of the step still continues its own session (lead off for visuals)');
    assert.equal(flag(review, '--model'), 'haiku', 'models.review default (visuals has no lead here)');
    assert.match(review[1], /re-check after a scoped fix/);
    assert.equal(flag(leadReview, '--model'), 'haiku', 'models.lead (script has the lead)');
    assert.ok(leadReview.includes('--session-id') || leadReview.includes('--resume'));
    assert.equal(flag(calls[4], '--resume'), 'cut-9', 'extra.resume wins over the fresh start a lead gives');
    assert.ok(existsSync(argsLog));
  } finally { if (prev !== undefined) process.env.STUDIO_CLAUDE_MODEL = prev; }
});

test('driver: Continue keeps approved steps; Start over takes the approvals back and runs again from Topic', async () => {
  const {cpSync, mkdirSync, mkdtempSync, writeFileSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const {AutopilotDriver} = await import('../cli/studio-autopilot');
  const {loadChannelAt} = await import('../src/studio/state');
  const root = join(mkdtempSync(join(tmpdir(), 'restart-ap-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const ch = loadChannelAt(root);
  // Topic, Research and Script are approved; Visuals is not made yet.
  const ok = new Set(['topic', 'research', 'script', 'claims']);
  const made = (id: string): Partial<StepState> => ({status: 'review', outputs: [out(`${id}.md`, T0)], updated: T0});
  const v = () => video(Object.fromEntries(['topic', 'research', 'script', 'claims'].map((id) => [id, ok.has(id) ? approved() : made(id)])));
  const runs: RunState[] = [];
  const starts: Record<string, any>[] = [];
  const d = new AutopilotDriver({
    video: () => v() as never, runs: () => runs.slice().reverse(), stop: () => true, channels: () => [],
    decide: async (o) => { if (o.status === null) ok.delete(o.id); else ok.add(o.id); },
    start: (o) => { starts.push(o); const r = run(o.step, 'running', {id: `q${starts.length}`}); runs.push(r); return r; },
    lead: {on: () => false, sync: () => undefined},
  });
  const dir = join(root, ch.paths.out, 'queue', 'autopilot');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'v.json'), JSON.stringify({...newPilot('c', 'v'), status: 'stopped'}));
  const wait = async (f: () => boolean) => { for (let i = 0; i < 40 && !f(); i++) await new Promise((r) => setTimeout(r, 25)); assert.ok(f()); };
  // Continue: carries on after the approved steps.
  d.command('start', 'c', root, ch, 'v');
  await wait(() => starts.length >= 1);
  assert.ok(!starts.some((s) => ['topic', 'research', 'script'].includes(s.step)), 'approved steps are not made again');
  assert.equal(ok.size, 4);
  d.command('stop', 'c', root, ch, 'v');
  for (const r of runs) r.status = 'stopped';
  const n = starts.length;
  // Start over: approvals gone, Topic first, and only Topic (the rest wait for it).
  d.command('restart', 'c', root, ch, 'v');
  await wait(() => starts.length > n);
  assert.equal(ok.size, 0, 'every approval in range is taken back');
  assert.deepEqual(starts.slice(n).map((s) => s.step), ['topic']);
  assert.equal(starts[n].extra.fresh, true);
  const p = d.get(root, ch, 'v')!;
  assert.equal(p.status, 'running');
  assert.ok(!p.redo!.topic && p.redo!.research && p.redo!.script, 'Topic started; the others still have to run again');
  assert.match(p.decisions.at(-2)!.reason + p.decisions.at(-1)!.reason, /Starting over from Topic/);
});

test('lost connection: Autopilot stops at once with a plain message; Try again continues the cut-off session', () => {
  const cut = "retrying (unknown) attempt 10\n✗ API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)".split('\n');
  const v = video({topic: approved(), research: approved(), script: approved(), claims: approved(), voice: approved(), thumbnail: approved(), visuals: {status: 'todo', outputs: []}});
  const failed = run('visuals', 'failed', {id: 'q1', session: 'sess-1', log: cut});
  const p = newPilot('c', 'v');
  p.tries.visuals = 1;
  // First: blocked, no new run, and the message names the connection (not "exit 1").
  const a = autopilotTick(v, [failed], p);
  assert.deepEqual(kinds(a), ['block']);
  assert.match((a[0] as {message: string}).message, /No connection to Claude's API.*continues where it stopped/);
  // The owner presses Try again: the same session continues, with no lead brief and a short note.
  p.resumedAt = new Date(T0 + 60_000).toISOString();
  const b = autopilotTick(v, [failed], p);
  const r = b.find((x) => x.kind === 'run') as Extract<typeof b[number], {kind: 'run'}>;
  assert.equal(r.step, 'visuals');
  assert.equal(r.resume, 'sess-1');
  assert.match(r.instruction!, /cut off by a lost connection/);
  // A failure that is not the network keeps the old behaviour (a new try with what went wrong).
  const other = run('visuals', 'failed', {id: 'q2', session: 'sess-2', log: ['TypeError: x is not a function']});
  const c = autopilotTick(v, [other], newPilot('c', 'v'));
  assert.ok(!(c.find((x) => x.kind === 'run') as {resume?: string}).resume);
});

test('visuals prompts tell the worker to stop once pace and validate pass (no renders, no probes)', () => {
  const base = {step: {id: 'visuals', name: 'Visuals', gate: 'g', skill: 'video-visuals'}, slug: 'v', videosDir: 'videos', runId: 'r', comments: [], langs: ['en'], vp: 'vp'};
  assert.match(claudePrompt(base), /When to stop: once vp pace v and vp validate v pass[\s\S]*Do not render stills or video/);
  assert.doesNotMatch(claudePrompt({...base, step: {id: 'script', name: 'Script', gate: 'g'}}), /When to stop/);
  const scoped = scopedPrompt({step: base.step, slug: 'v', videosDir: 'videos', runId: 'r', scenes: ['a'], instruction: 'x', langs: ['en'], vp: 'vp'} as any);
  assert.match(scoped, /vp pace v/);
  assert.match(scoped, /Do not render stills or video/);
});
