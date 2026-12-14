// Stages, Run stage, Autopilot decisions (src/studio/flow.ts) and early visual-standard gates (src/standard/early.ts).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {STEPS} from '../src/studio/steps';
import {autopilotTick, dependents, newPilot, parseReview, readiness, stageRuns, staleDrafts} from '../src/studio/flow';
import type {RunState, StepState, VideoState} from '../src/studio/api-types';
import {beatGaps, framingGate, paceGate, watchGate} from '../src/standard/early';
import {DEFAULT_STANDARD} from '../src/standard';
import type {Plan} from '../src/engine/plan';
import {Channel} from '../src/schema/channel';

const std = Channel.parse({version: 1, name: 'x'}).standard;
const T0 = 1_000_000;

const video = (over: Record<string, Partial<StepState>> = {}, langs = ['en']): VideoState => ({
  slug: 'v', dir: 'videos/v', title: 'V', langs, base: 'en', fps: 30, hasStoryboard: true, scenes: [], claims: null, gates: null, comments: [], docs: [],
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

test('stages: every step belongs to one; needs point backwards', () => {
  const seen = new Set<string>();
  for (const s of STEPS) { for (const n of s.needs) assert.ok(seen.has(n), `${s.id} needs ${n} which comes later`); seen.add(s.id); }
  assert.deepEqual(dependents('visuals').sort(), ['check', 'localize', 'render', 'stills', 'voice', 'watch'].sort(), 'voice first: a new picture re-voices other languages only');
  assert.ok(dependents('voice').includes('visuals'), 'Visuals plans on the voice');
  assert.deepEqual(dependents('claims'), [], 'Fact check runs beside Visuals; a failure sends Script back, which re-runs Visuals');
});

test('Run stage starts Media, the draft Voice and Thumbnail once the script is approved; Visuals waits for Media', () => {
  const m = video({topic: approved(), research: approved(), script: approved(), claims: approved(), media: {status: 'todo'}});
  assert.deepEqual(stageRuns(m, [], 'picture').map((a) => a.kind === 'run' && a.step), ['media', 'voice', 'thumbnail']);
  assert.match(readiness(m, m.steps.find((s) => s.id === 'visuals')!, []).why ?? '', /waits for Media/);
  assert.match(readiness(video({topic: approved(), research: approved(), script: approved(), claims: approved()}), m.steps.find((s) => s.id === 'visuals')!, []).why ?? '', /waits for Voice/, 'voice first');
  const v = video({topic: approved(), research: approved(), script: approved(), claims: approved(), voice: approved()});
  assert.deepEqual(stageRuns(v, [], 'picture').map((a) => a.kind === 'run' && a.step), ['visuals', 'thumbnail']);
  assert.equal(readiness(v, v.steps.find((s) => s.id === 'claims')!, []).ready, true, 'the fact check needs only the script');
});

test('lanes: English voice starts while Hindi waits for its translation', () => {
  const v = video({topic: approved(), research: approved(), script: approved(), visuals: approved()}, ['en', 'hi']);
  const voice = v.steps.find((s) => s.id === 'voice')!;
  assert.deepEqual(readiness(v, voice, []).langs, ['en']);
  assert.deepEqual(stageRuns(v, [], 'picture').map((a) => a.kind === 'run' && [a.step, a.langs?.join()]).filter((x) => x && x[0] === 'voice'), [['voice', 'en']]);
  assert.deepEqual(stageRuns(v, [], 'produce').map((a) => a.kind === 'run' && [a.step, a.langs?.join()]), [['localize', undefined]]);
});

test('autopilot: reviews a Claude step, approves on a passing verdict, sends back on a failing one', () => {
  const v = video({topic: {status: 'review', outputs: [out('brief.md')], updated: T0}});
  const p = newPilot('c', 'v');
  assert.deepEqual(autopilotTick(v, [run('topic', 'done')], p).map((a) => a.kind), ['review']);
  p.reviewing.topic = 'fp-topic';
  const yes = autopilotTick(v, [run('review:topic', 'done', {result: 'ok\n{"approve": true, "reason": "Clear angle"}'}), run('topic', 'done')], p);
  assert.deepEqual(yes, [{kind: 'approve', step: 'topic', reason: 'Clear angle'}]);
  const no = autopilotTick(v, [run('review:topic', 'done', {result: '{"approve": false, "reason": "Too broad", "fix": "Narrow to one question"}'})], p);
  assert.deepEqual(no.map((a) => a.kind), ['reset', 'note', 'run']);
  assert.equal((no[2] as any).instruction, 'Narrow to one question');
});

test('pace gate: time entries with nothing else do not count as beats, and are reported', () => {
  const real = {items: [{revealAt: 60, text: 'a'}]};
  const gamed = {marks: [{at: 60}, {at: 120}, {at: 180}]};
  const p = plan([{frames: 300, props: real}, {frames: 300, props: gamed}, {frames: 300, props: {...real, marks: [{at: 150}]}}]);
  assert.deepEqual(beatGaps(p).map((g) => g.seconds), [8, 10, 8]);
  const g = paceGate(p, std, {estimated: true, at: 'visuals', lang: 'hi'});
  assert.equal(g.ok, false);
  assert.match(g.fix!.instruction, /break it in hi/);
  assert.match(g.fix!.instruction, /4 time entries with nothing else in them \(s1 ×3; s2 ×1\).*not counted as beats/);
  // a scene that passes anyway still reports the empty entries
  const ok = paceGate(plan([{frames: 90, props: {steps: [{text: 'x', at: 30}], marks: [{at: 40}]}}]), std, {estimated: true, at: 'visuals'});
  assert.equal(ok.ok, true);
  assert.match(ok.summary ?? '', /1 time entry with nothing else in it/);
});

test('autopilot: a Claude step running past maxRunMinutes pauses once and is left running', () => {
  const v = video({topic: approved(), research: approved(), script: approved(), visuals: {status: 'todo', outputs: []}});
  const now = new Date(Date.parse('2026-12-13T10:00:00Z')).toISOString();
  const long = run('visuals', 'running', {startedAt: '2026-12-13T09:00:00Z'});
  const cfg = {pauseAfter: [], maxFixes: 2, maxRunMinutes: 45};
  const p = newPilot('c', 'v');
  const acts = autopilotTick(v, [long], p, cfg, now);
  assert.deepEqual(acts.map((a) => a.kind), ['note', 'pause']);
  assert.equal((acts[1] as any).long, long.id);
  assert.match((acts[1] as any).message, /running 60 min.*45 min.*Continue lets it finish/);
  // asked once: after Continue the same run does not pause Autopilot again
  p.long = [long.id];
  assert.ok(!autopilotTick(v, [long], p, cfg, now).some((a) => a.kind === 'pause'));
  // under the limit, or the limit off: no pause
  assert.ok(!autopilotTick(v, [run('visuals', 'running', {startedAt: '2026-12-13T09:30:00Z'})], newPilot('c', 'v'), cfg, now).some((a) => a.kind === 'pause'));
  assert.ok(!autopilotTick(v, [long], newPilot('c', 'v'), {...cfg, maxRunMinutes: 0}, now).some((a) => a.kind === 'pause'));
});

test('autopilot: a failed early gate sends the owning step back, then stops after the limit', () => {
  const failing = {at: 'stills' as const, ok: false, fails: ['content covers 3%'], estimated: false, fix: {step: 'visuals', instruction: 'bigger'}};
  const base = {topic: approved(), research: approved(), script: approved(), visuals: approved(), claims: approved(), thumbnail: approved(), voice: approved(T0, 'en')};
  const v = video({...base, stills: {status: 'review', outputs: [out('sheet.png', T0 + 10, 'en')], updated: T0 + 10, checks: [failing]}});
  const p = newPilot('c', 'v');
  const acts = autopilotTick(v, [], p);
  assert.equal(acts[0].kind, 'reset');
    assert.equal((acts[0] as any).steps[0], 'visuals');
  assert.ok(!(acts[0] as any).steps.includes('claims'), 'the fact check comes before Visuals, so it is not reset');
  assert.equal((acts[2] as any).step, 'visuals');
  p.fixes['visuals:stills'] = 2;
  const stop = autopilotTick(v, [], p);
  assert.equal(stop.at(-1)!.kind, 'block');
});

test('autopilot: stops at the draft render for the owner; pauses where the channel asks', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'voice', 'stills', 'watch'].map((id) => [id, approved(T0, ['voice', 'stills', 'watch'].includes(id) ? 'en' : undefined)]));
  const v = video({...all, render: {status: 'review', outputs: [out('v.mp4', T0 + 100, 'en')], updated: T0 + 100, standard: {ok: true, results: []}}});
  assert.deepEqual(autopilotTick(v, [], newPilot('c', 'v')), [{kind: 'done', message: 'Your turn: watch the draft'}]);
  const v2 = video({topic: approved(), research: approved(), script: {status: 'review', outputs: [out('script.md')], updated: T0}});
  const p = newPilot('c', 'v');
  p.reviewing.script = 'fp-script';
  const acts = autopilotTick(v2, [run('review:script', 'done', {result: '{"approve": true, "reason": "ok"}'}), run('claims', 'done', {runner: 'vp'})], p, {pauseAfter: ['script'], maxFixes: 2});
  assert.deepEqual(acts.map((a) => a.kind), ['approve', 'pause']);
});

test('parseReview takes the last JSON verdict', () => {
  assert.deepEqual(parseReview('x {"approve": false, "reason": "a"} y {"approve": true, "reason": "b"}'), {approve: true, reason: 'b', fix: undefined});
  assert.equal(parseReview('no verdict'), null);
});

const plan = (scenes: {frames: number; props?: Record<string, unknown>; words?: number}[]): Plan => ({
  lang: 'en', fps: 30, durationInFrames: scenes.reduce((a, s) => a + s.frames, 0), warnings: [],
  scenes: scenes.map((s, i) => ({id: `s${i}`, component: 'X', from: 0, durationInFrames: s.frames, audio: null, markers: {}, props: s.props ?? {},
    words: Array.from({length: s.words ?? 0}, (_, k) => ({text: 'w', from: k * 10, to: k * 10 + 8})), motion: {enter: 'cut', pace: 1, drift: true}, timing: 'no-voice', sfx: [], music: 'on', ground: 'light'})),
});

test('early gates: beat gaps from time props, wpm measured only with a real voice', () => {
  const p = plan([{frames: 300, props: {items: [{revealAt: 60, text: 'a'}, {revealAt: 120, text: 'b'}]}}, {frames: 60}]);
  assert.deepEqual(beatGaps(p).map((g) => g.seconds), [6, 2]);
  const est = paceGate(p, std, {estimated: true, at: 'visuals'});
  assert.equal(est.ok, false);
  assert.equal(est.estimated, true);
  assert.equal(est.fix?.step, 'visuals');
  // 20 words in 190 frames ≈ 189 wpm: measured, blocks, with voice advice.
  const fast = paceGate(plan([{frames: 60, words: 20, props: {at: 30}}]), std, {estimated: false, at: 'voice', lang: 'en', freeVoice: true});
  assert.equal(fast.estimated, true, 'a free draft voice that reads fast only warns');
  assert.match(fast.fails[0], /wpm, limit 160/);
  assert.match(fast.advice!, /DRAFT_RATE_EN/);
  const paid = paceGate(plan([{frames: 60, words: 20, props: {at: 30}}]), std, {estimated: false, at: 'voice', lang: 'en', freeVoice: false});
  assert.equal(paid.estimated, false, 'the paid voice blocks');
  assert.equal(paid.fix, null, 'paid voice: the owner decides');
});

test('early gates: framing on stills', () => {
  const g = framingGate({solidMedian: 0.03, centreX: 0.5, scenes: [{id: 'a', solid: 0.03, cx: 0.5}]}, std, 'en');
  assert.equal(g.ok, false);
  assert.match(g.fails[0], /covers 3%/);
  assert.match(g.fix!.instruction, /a 3%/);
  assert.equal(framingGate({solidMedian: 0.1, centreX: 0.5, scenes: []}, std).ok, true);
  assert.equal(DEFAULT_STANDARD.pace.maxWpm, 160);
});

test('autopilot: an edited script reruns what was made from it, after the edit settles', () => {
  const v = video({topic: approved(), research: approved(), script: approved(T0 + 5000), visuals: approved(T0), thumbnail: approved(T0)});
  const p = newPilot('c', 'v');
  const soon = autopilotTick(v, [], p, undefined, new Date(T0 + 10_000).toISOString());
  assert.ok(!soon.some((a) => a.kind === 'unapprove'), 'waits while the owner may still be editing');
  const later = autopilotTick(v, [], p, undefined, new Date(T0 + 120_000).toISOString());
  assert.deepEqual(later.filter((a) => a.kind === 'unapprove').map((a) => (a as any).step), ['media', 'visuals', 'thumbnail']);
});

test('autopilot: a failed run retries with what went wrong, never blind; sign-in errors stop at once', () => {
  const v = video({});
  const p = newPilot('c', 'v');
  p.tries.topic = 1;
  const retry = autopilotTick(v, [run('topic', 'failed', {log: ['→ Read brief.md', 'Error: research.md is missing']})], p);
  assert.equal(retry[0].kind, 'run');
  assert.match((retry[0] as any).instruction, /previous run of this step failed[\s\S]*research.md is missing/);
  const auth = autopilotTick(v, [run('topic', 'failed', {log: ['✗ Authentication error: not signed in']})], p);
  assert.equal(auth[0].kind, 'block');
  assert.match((auth[0] as any).message, /Sign Claude in/);
});

test('autopilot: a step changed by a later running step waits instead of re-reviewing on every write', () => {
  const v = video({topic: approved(), research: {status: 'stale', outputs: [out('claims.json', T0 + 10)], updated: T0 + 10, decision: {status: 'approved', at: '', by: 'autopilot'}}, script: approved(), visuals: {status: 'todo'}});
  const p = newPilot('c', 'v');
  assert.ok(!autopilotTick(v, [run('visuals', 'running')], p).some((a) => 'step' in a && a.step === 'research'));
  assert.equal(autopilotTick(v, [run('visuals', 'done')], p).find((a) => 'step' in a && a.step === 'research')?.kind, 'review');
});

test('autopilot: a rerun that keeps the same files counts as made, not as "no output"', () => {
  // Script changed at T0+5000; Thumbnail's files are older, but a Thumbnail run finished after the change.
  const v = video({topic: approved(), research: approved(), script: approved(T0 + 5000), thumbnail: {status: 'review', outputs: [out('a.png', T0)], updated: T0}});
  const p = newPilot('c', 'v');
  p.tries.thumbnail = 3;
  const now = new Date(T0 + 120_000).toISOString();
  const thumbRun = run('thumbnail', 'done', {endedAt: new Date(T0 + 9000).toISOString()});
  const acts = autopilotTick(v, [thumbRun], p, undefined, now).filter((a) => 'step' in a && a.step === 'thumbnail');
  assert.ok(!acts.some((a) => a.kind === 'block'), JSON.stringify(acts));
  // Without a run after the change it is still outdated and runs.
  assert.equal(autopilotTick(v, [], {...p, tries: {}}, undefined, now).find((a) => 'step' in a && a.step === 'thumbnail')?.kind, 'run');
  // Tries spent before its inputs changed do not stop it: the run is fresh and its tries start again.
  const again = autopilotTick(v, [], p, undefined, now).find((a) => 'step' in a && a.step === 'thumbnail');
  assert.equal(again?.kind, 'run', JSON.stringify(again));
  assert.equal(again && 'fresh' in again && again.fresh, true);
});

test('parseReview: braces inside the verdict (script markers) still parse', () => {
  const text = 'Notes on {#one} and {#huge}.\n{"approve": false, "reason": "The best chip today has {#ibm3}458 is unsupported", "fix": "Change \'The best chip today has {#ibm3}458\' to \'IBM\'s newest chip has {#ibm3}458\'"}';
  const r = parseReview(text);
  assert.equal(r?.approve, false);
  assert.match(r!.fix!, /IBM's newest chip has \{#ibm3\}458/);
  assert.equal(parseReview('{"approve": true, "reason": "ok"}')?.approve, true);
  assert.equal(parseReview('no json {#x} here'), null);
});

test('autopilot: Try again runs a step whose last run failed, instead of stopping on the same failure', () => {
  const v = video({topic: approved(), research: approved(), script: approved()});
  const p = newPilot('c', 'v');
  const failed = run('claims', 'failed', {runner: 'vp', log: ['297 errors']});
  assert.equal(autopilotTick(v, [failed], p).find((a) => 'step' in a && a.step === 'claims')?.kind, 'block');
  p.resumedAt = new Date(T0 + 60_000).toISOString();
  assert.equal(autopilotTick(v, [failed], p).find((a) => 'step' in a && a.step === 'claims')?.kind, 'run');
});

test('autopilot: lane tries count per language; English redone after upstream changes does not use up Hindi', () => {
  const base = {topic: approved(), research: approved(), script: approved(), claims: approved(), visuals: approved(), thumbnail: approved(), localize: approved()};
  const v = video({...base, voice: {status: 'review', outputs: [out('en.json', T0 + 10, 'en')], updated: T0 + 10}}, ['en', 'hi', 'te']);
  const p = newPilot('c', 'v');
  p.tries.voice = 3; p.tries['voice:en'] = 3;
  const acts = autopilotTick(v, [], p).filter((a) => 'step' in a && a.step === 'voice');
  assert.equal(acts[0]?.kind, 'run', JSON.stringify(acts));
  assert.deepEqual((acts[0] as any).langs, ['hi', 'te']);
  p.tries['voice:hi'] = 3;
  assert.equal(autopilotTick(v, [], p).find((a) => 'step' in a && a.step === 'voice')?.kind, 'block');
});

test('autopilot: a draft below the standard sends Visuals back on its own budget, then stops for the owner', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'voice', 'stills', 'watch'].map((id) => [id, approved(T0, ['voice', 'stills', 'watch'].includes(id) ? 'en' : undefined)]));
  const bad = {ok: false, results: [{lang: 'en', ok: false, fails: ['still 9.8s > 1.5s: mech-03 at 2:14 (9.8s)'], version: '1.1', mode: 'draft', path: 'x'}]};
  const v = video({...all, render: {status: 'review', outputs: [out('v.mp4', T0 + 100, 'en')], updated: T0 + 100, standard: bad}});
  const p = newPilot('c', 'v');
  p.fixes.visuals = 2; // spent on early estimates
  const acts = autopilotTick(v, [], p);
  assert.equal(acts[0].kind, 'reset');
  assert.equal((acts[0] as any).budget, 'visuals:render');
  assert.match((acts.find((a) => a.kind === 'run') as any).instruction, /mech-03 at 2:14/);
  p.fixes['visuals:render'] = 2;
  assert.equal(autopilotTick(v, [], p).at(-1)!.kind, 'block');
});

test('autopilot: a measured Stills framing fail sends Visuals back on visuals:stills, even after early fixes are spent', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'localize', 'voice'].map((id) => [id, approved(T0, id === 'voice' ? 'en' : undefined)]));
  const check = {at: 'stills' as const, lang: 'en', ok: false, estimated: false, fails: ['content covers 4% of the frame, standard 8%-15%'], fix: {step: 'visuals', instruction: 'enlarge the main element'}};
  const v = video({...all, stills: {status: 'review', outputs: [out('s.png', T0 + 50, 'en')], updated: T0 + 50, checks: [check]}});
  const p = newPilot('c', 'v');
  p.fixes.visuals = 2;
  const acts = autopilotTick(v, [], p);
  assert.equal(acts[0].kind, 'reset', JSON.stringify(acts));
  assert.equal((acts[0] as any).budget, 'visuals:stills');
  p.fixes['visuals:stills'] = 2;
  assert.equal(autopilotTick(v, [], p).at(-1)!.kind, 'block');
});

test('autopilot: a Stills fail sends Visuals back before Render is looked at (Render waits for Stills)', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'localize', 'voice'].map((id) => [id, approved(T0, id === 'voice' ? 'en' : undefined)]));
  const check = {at: 'stills' as const, lang: 'en', ok: false, estimated: false, fails: ['content covers 4%'], fix: {step: 'visuals', instruction: 'STILLS-NOTE'}};
  const bad = {ok: false, results: [{lang: 'en', ok: false, fails: ['still 9.8s > 1.5s: mech-03 at 2:14 (9.8s)'], version: '1.1', mode: 'draft', path: 'x'}]};
  const v = video({...all, stills: {status: 'review', outputs: [out('s.png', T0 + 50, 'en')], updated: T0 + 50, checks: [check]},
    render: {status: 'review', outputs: [out('v.mp4', T0 + 100, 'en')], updated: T0 + 100, standard: bad}});
  const acts = autopilotTick(v, [], newPilot('c', 'v'));
  const runs = acts.filter((a) => a.kind === 'run' && a.step === 'visuals');
  assert.equal(runs.length, 1, JSON.stringify(acts));
  assert.match((runs[0] as any).instruction, /STILLS-NOTE/);
  assert.deepEqual(acts.filter((a) => a.kind === 'reset').map((a: any) => a.budget), ['visuals:stills']);
});

test('autopilot: an approved Localize whose languages are missing from storyboard.json is taken back', () => {
  const base = {topic: approved(), research: approved(), script: approved(), claims: approved(), visuals: approved(), thumbnail: approved()};
  const lost = {at: 'localize' as const, ok: false, estimated: false, fails: ['hi: no narration in storyboard.json for 45 of 45 scenes'], fix: {step: 'localize', instruction: 'merge'}};
  const v = video({...base, localize: {...approved(), checks: [lost]}}, ['en', 'hi']);
  const acts = autopilotTick(v, [], newPilot('c', 'v'));
  assert.deepEqual(acts[0], {kind: 'unapprove', step: 'localize'});
});

test('pace probe gate (before render): names the scenes and sends Visuals back', async () => {
  const {paceProbeGate} = await import('../src/standard/early');
  const std = {pace: {maxFrozenS: 1.5, maxBeatGapS: 2.8, maxWpm: 160}} as any;
  const plan = {fps: 30, scenes: [{id: 'cold-01', from: 0, durationInFrames: 300}, {id: 'mech-09', from: 300, durationInFrames: 600}]};
  const g = paceProbeGate({longestFrozenS: 1.2, longestGapS: 6.2, frozen: [], gaps: [[12.4, 6.2], [2, 3]]}, std, plan, 'en');
  assert.equal(g.ok, false);
  assert.equal(g.fails[0], 'gap 6.2s > 2.4s (Stills margin under 2.8s): mech-09 at 0:12 (6.2s), cold-01 at 0:02 (3s)');
  assert.equal(g.fix?.step, 'visuals');
  assert.match(g.fix!.instruction, /mech-09 at 0:12/);
  assert.equal(paceProbeGate({longestFrozenS: 1, longestGapS: 2, frozen: [], gaps: []}, std, plan).ok, true);
  // A gap with nothing still inside it is busy: the fix says to settle the motion, not to add more.
  assert.match(g.fix!.instruction, /In mech-09 at 0:12 \(6.2s\); cold-01 at 0:02 \(3s\) the picture never settles/);
  const still = paceProbeGate({longestFrozenS: 3, longestGapS: 6.2, frozen: [[13, 3]], gaps: [[12.4, 6.2]]}, std, plan, 'en');
  assert.doesNotMatch(still.fix!.instruction, /never settles/);
});

test('autopilot: a passing old draft does not end the run in a tick that sent something back', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'claims', 'visuals', 'thumbnail', 'localize', 'voice', 'stills'].map((id) => [id, approved(T0, ['voice', 'stills'].includes(id) ? 'en' : undefined)]));
  const lost = {at: 'localize' as const, ok: false, estimated: false, fails: ['hi: no narration'], fix: {step: 'localize', instruction: 'merge'}};
  const v = video({...all, localize: {...approved(), checks: [lost]}, render: {status: 'review', outputs: [out('v.mp4', T0 + 100, 'en')], updated: T0 + 100, standard: {ok: true, results: []}}}, ['en', 'hi']);
  const acts = autopilotTick(v, [], newPilot('c', 'v'));
  assert.ok(!acts.some((a) => a.kind === 'done'), JSON.stringify(acts));
  assert.ok(acts.some((a) => a.kind === 'unapprove'));
});

test('autopilot: no second send-back (and no fix counted) while the lead is still briefing that step', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'claims', 'visuals', 'thumbnail', 'localize', 'voice'].map((id) => [id, approved(T0, id === 'voice' ? 'en' : undefined)]));
  const check = {at: 'stills' as const, lang: 'en', ok: false, estimated: false, fails: ['content covers 4%'], fix: {step: 'visuals', instruction: 'bigger'}};
  const v = video({...all, stills: {status: 'review', outputs: [out('s.png', T0 + 50, 'en')], updated: T0 + 50, checks: [check]}});
  const acts = autopilotTick(v, [run('lead:visuals', 'running')], newPilot('c', 'v'));
  assert.ok(!acts.some((a) => a.kind === 'reset' || a.kind === 'block'), JSON.stringify(acts));
});

test('autopilot: a fix whose budget the send-back just spent waits for its run instead of blocking', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'claims'].map((id) => [id, approved()]));
  const check = {at: 'media' as const, ok: false, estimated: false, fails: ['a.jpg picked for 4 scenes (max 2)'], fix: {step: 'media', instruction: 'find others'}};
  const v = video({...all, media: {status: 'review', outputs: [out('shots.json', T0 + 50)], updated: T0 + 50, checks: [check]}});
  const p = {...newPilot('c', 'v'), fixes: {'media:media': 2}, briefing: {media: {instruction: 'find others', at: new Date(T0).toISOString()}}} as any;
  const acts = autopilotTick(v, [], p, {pauseAfter: [], maxFixes: 2});
  assert.ok(!acts.some((a) => a.kind === 'block'), JSON.stringify(acts));
  const idle = autopilotTick(v, [], {...p, briefing: {}}, {pauseAfter: [], maxFixes: 2});
  assert.ok(idle.some((a) => a.kind === 'block'), 'with nothing on its way, a spent budget still blocks');
});

test('autopilot: Claude\'s usage limit stops at once with the reset time, no retry', () => {
  const v = video({topic: approved(), research: {status: 'review', outputs: [out('research.md', T0)], updated: T0}});
  const failed = run('research', 'failed', {log: ["You've hit your 5-hour limit · resets 12:10am (Asia/Calcutta)", '✗ Research failed (exit 1)'], queuedAt: new Date(T0 + 5000).toISOString(), endedAt: new Date(T0 + 9000).toISOString()});
  const acts = autopilotTick(v, [failed], newPilot('c', 'v'));
  assert.equal(acts.at(-1)!.kind, 'block', JSON.stringify(acts));
  assert.match((acts.at(-1) as any).message, /usage limit is reached \(resets 12:10am \(Asia\/Calcutta/);
});

test('pace gate: the fix names every failing scene, however many, and points at vp pace', () => {
  const p = plan(Array.from({length: 30}, () => ({frames: 300})));
  const g = paceGate(p, std, {estimated: true, at: 'visuals'});
  assert.equal(g.scenes!.length, 30);
  for (const id of g.scenes!) assert.ok(g.fix!.instruction.includes(`${id} 10s`), `${id} is in the instruction`);
  assert.ok(!/and \d+ more/.test(g.fix!.instruction), 'no scene is left out of the fix');
  assert.match(g.fix!.instruction, /30 scenes break it/);
  assert.match(g.fix!.instruction, /vp pace/);
  assert.ok(g.fix!.instruction.length < 4000, 'fits the worker prompt (instructions are cut at 4000 characters)');
});

test('vp pace: the same check from the command line, exit 1 when a scene is too long without a beat', async () => {
  const {spawnSync} = await import('node:child_process');
  const {cpSync, mkdtempSync, readFileSync, writeFileSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const root = join(mkdtempSync(join(tmpdir(), 'pace-cli-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const vp = fileURLToPath(new URL('../cli/vp.mjs', import.meta.url));
  const run = (...a: string[]) => spawnSync(process.execPath, [vp, 'pace', 'hello', ...a], {cwd: root, encoding: 'utf8'});
  const ok = run('--lang', 'en');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /2 of 2 scenes pass/);
  // With no --lang every language of the video is checked, like the studio's gate: Spanish runs longer than English here.
  const every = run();
  assert.match(every.stdout, /pace \(en,[\s\S]*pace \(es,/);
  // A long narration with no beat inside the scene: fails, and names the scene.
  const f = join(root, 'videos', 'hello', 'storyboard.json');
  const sb = JSON.parse(readFileSync(f, 'utf8'));
  const first = sb.scenes[0];
  first.narration.en = Array.from({length: 40}, () => 'word').join(' ');
  for (const k of Object.keys(first.props ?? {})) if (/^(at|.+At)$/.test(k)) delete first.props[k];
  writeFileSync(f, JSON.stringify(sb));
  const bad = run('--lang', 'en', '--json');
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  const j = JSON.parse(bad.stdout);
  assert.equal(j.ok, false);
  assert.ok(j.failing.includes(first.id));
});

test('video languages: the owner picks them per video; base always in; no choice keeps what the video had', async () => {
  const {chosenLanguages, videoLanguages, writeVideoLanguages, readVideoConf} = await import('../src/studio/video-langs');
  const {mkdtempSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const ch = {languages: ['en', 'hi', 'te'], baseLanguage: 'en'};
  assert.deepEqual(chosenLanguages(ch, []), ['en']);
  assert.deepEqual(chosenLanguages(ch, ['te', 'xx', 'hi']), ['en', 'hi', 'te']);
  assert.deepEqual(videoLanguages(ch, {}, ['en', 'hi']), ['en', 'hi'], 'no video.json: storyboard meta.langs');
  assert.deepEqual(videoLanguages(ch, {}, undefined), ['en', 'hi', 'te'], 'no video.json, no storyboard: the channel list');
  assert.deepEqual(videoLanguages(ch, {languages: ['en']}, ['en', 'hi', 'te']), ['en'], 'the owner choice wins over the storyboard');
  const d = join(mkdtempSync(join(tmpdir(), 'vlang-')), 'v');
  assert.deepEqual(writeVideoLanguages(d, ch, ['hi']), ['en', 'hi']);
  assert.deepEqual(readVideoConf(d), {languages: ['en', 'hi']});
});

test('video languages: one chosen language skips Localize and the voice lanes of the others', async () => {
  const {videoState} = await import('../src/studio/state');
  const {mkdtempSync, mkdirSync, cpSync, writeFileSync, readFileSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const {loadChannelAt} = await import('../src/studio/state');
  const root = join(mkdtempSync(join(tmpdir(), 'vlang2-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const ch = loadChannelAt(root);
  const multi = {...ch, languages: ['en', 'es'], baseLanguage: 'en'} as typeof ch;
  const before = videoState(root, multi, 'hello');
  assert.deepEqual(before.langs, ['en', 'es']);
  writeFileSync(join(root, multi.paths.videos, 'hello', 'video.json'), JSON.stringify({languages: ['en']}));
  const one = videoState(root, multi, 'hello');
  assert.deepEqual(one.langs, ['en']);
  assert.equal(one.steps.find((s) => s.id === 'localize')!.status, 'skip');
  assert.ok(!one.steps.some((s) => s.outputs.some((o) => o.lang === 'es')));
});

test('staleDrafts: a Visuals edit after the render makes the draft old, even before Voice reruns', () => {
  const vid = (mtime: number) => ({label: 'Draft', kind: 'video' as const, path: 'out/v/en/draft.mp4', mtime, size: 1, lang: 'en'});
  const base = {topic: approved(), research: approved(), script: approved(), claims: approved(), voice: approved(T0 + 1000, 'en')};
  const fresh = video({...base, visuals: approved(T0), render: {status: 'review', outputs: [vid(T0 + 5000)]}});
  assert.deepEqual(staleDrafts(fresh), {}, 'rendered after everything it is made from');
  const old = video({...base, visuals: approved(T0 + 60_000), render: {status: 'review', outputs: [vid(T0 + 5000)]}});
  assert.deepEqual(staleDrafts(old), {en: 'visuals'}, 'Voice is older than the render, but Visuals changed after it');
  assert.deepEqual(staleDrafts(video({...base, visuals: approved()})), {}, 'no render yet: nothing to call old');
});

test('autopilot: a gate fix for Visuals waits while Media is not approved, and keeps its note for the next run', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'localize', 'voice'].map((id) => [id, approved(T0, id === 'voice' ? 'en' : undefined)]));
  const check = {at: 'stills' as const, lang: 'en', ok: false, estimated: false, fails: ['gap 4.2s'], fix: {step: 'visuals', instruction: 'PACE-NOTE'}};
  const v = video({...all, media: {status: 'todo'}, stills: {status: 'review', outputs: [out('s.png', T0 + 50, 'en')], updated: T0 + 50, checks: [check]}});
  const acts = autopilotTick(v, [], newPilot('c', 'v'));
  assert.ok(!acts.some((a) => a.kind === 'run' && a.step === 'visuals'), JSON.stringify(acts));
  const reset = acts.find((a) => a.kind === 'reset') as any;
  assert.deepEqual(reset.instruction, {step: 'visuals', text: 'PACE-NOTE'});
  assert.match(JSON.stringify(acts), /again after Media/);
  assert.ok(acts.some((a) => a.kind === 'run' && a.step === 'media'));
});

test('Watch sits between Stills and Render: Render waits for it, a Visuals redo makes it run again', () => {
  const w = STEPS.find((s) => s.id === 'watch')!;
  assert.deepEqual([w.stage, w.runner, w.lane, w.needs], ['produce', 'vp', true, ['stills']]);
  assert.ok(STEPS.find((s) => s.id === 'render')!.needs.includes('watch'));
  assert.ok(dependents('stills').includes('watch'));
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'voice', 'stills'].map((id) => [id, approved(T0, ['voice', 'stills'].includes(id) ? 'en' : undefined)]));
  const v = video(all);
  assert.match(readiness(v, v.steps.find((s) => s.id === 'render')!, []).why ?? '', /Watch/);
  const acts = autopilotTick(v, [], newPilot('c', 'v'));
  assert.deepEqual(acts.filter((a) => a.kind === 'run').map((a: any) => [a.step, a.langs]), [['watch', ['en']]]);
});

test('autopilot: a section the Watch panel fails sends Visuals back scoped to its scenes, on visuals:watch, then stops', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'voice', 'stills'].map((id) => [id, approved(T0, ['voice', 'stills'].includes(id) ? 'en' : undefined)]));
  const r = {ok: false, lang: 'en', checkedAt: '', target: {panel: 3, explains: 7, overall: 7}, sections: [
    {id: 'a-01', scenes: ['a-01', 'a-02'], from: 0, to: 24, reviewers: 3, scores: {explains: 4, sync: 5, focus: 7, continuity: 6, calm: 5}, overall: 5.4, spread: 1, pass: false, faults: ['0:03.5 "it breaks": nothing breaks']},
    {id: 'b-01', scenes: ['b-01', 'b-02', 'b-03'], from: 24, to: 50, reviewers: 3, scores: {explains: 8, sync: 8, focus: 8, continuity: 8, calm: 8}, overall: 8, spread: 1, pass: true, faults: []},
  ]};
  const check = watchGate(r);
  assert.deepEqual(check.scenes, ['a-01', 'a-02']);
  const scenes = ['a-01', 'a-02', 'b-01', 'b-02', 'b-03'].map((id) => ({id} as any));
  const v = {...video({...all, watch: {status: 'review', outputs: [out('watch.json', T0 + 50, 'en')], updated: T0 + 50, checks: [check]}}), scenes};
  const p = newPilot('c', 'v');
  p.fixes.visuals = 2; // spent on early estimates: Watch has its own budget
  const acts = autopilotTick(v, [], p);
  assert.equal((acts[0] as any).budget, 'visuals:watch', JSON.stringify(acts));
  const fix = acts.find((a) => a.kind === 'run') as any;
  assert.equal(fix.step, 'visuals');
  assert.deepEqual(fix.scope.scenes, ['a-01', 'a-02']);
  assert.match(fix.instruction, /nothing breaks/);
  assert.ok((acts[0] as any).steps.includes('watch'), 'the fix resets Watch so it watches again');
  p.fixes['visuals:watch'] = 2;
  const end = autopilotTick(v, [], p).at(-1)!;
  assert.equal(end.kind, 'block');
  assert.match((end as any).message, /Watch: en: a-01, a-02: explains 4/);
});

test('autopilot: a passing Watch (or one skipped for a non-base language) is approved and Render runs', () => {
  const all = Object.fromEntries(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'voice', 'stills'].map((id) => [id, approved(T0, ['voice', 'stills'].includes(id) ? 'en' : undefined)]));
  const pass = watchGate({ok: true, lang: 'en', checkedAt: '', target: {panel: 3, explains: 7, overall: 7}, sections: []});
  const skipped = watchGate({ok: true, lang: 'es', checkedAt: '', target: {panel: 3, explains: 7, overall: 7}, skipped: 'base only', sections: []});
  assert.ok(pass.ok && skipped.ok && !skipped.fix);
  const v = video({...all, watch: {status: 'review', outputs: [out('watch.json', T0 + 50, 'en')], updated: T0 + 50, checks: [pass]}});
  const acts = autopilotTick(v, [run('watch', 'done', {runner: 'vp'})], newPilot('c', 'v'));
  assert.deepEqual(acts.filter((a) => a.kind !== 'note').map((a) => a.kind), ['approve'], JSON.stringify(acts));
});

test('autopilot: changes asked at Stills send the note to Visuals, not another rerun of the measure', () => {
  const failing = {at: 'stills' as const, ok: false, fails: ['new pictures 6.6 a minute'], estimated: false, fix: {step: 'visuals', instruction: 'make each scene look different'}};
  const base = {topic: approved(), research: approved(), script: approved(), visuals: approved(), claims: approved(), thumbnail: approved(), voice: approved(T0, 'en')};
  const decision = {status: 'changes' as const, at: new Date(T0 + 20).toISOString(), by: 'you', note: 'the 43 s hold'};
  const v = video({...base, stills: {status: 'changes', decision, outputs: [out('sheet.png', T0 + 10, 'en')], updated: T0 + 10, checks: [failing]}});
  const p = newPilot('c', 'v');
  p.fixes['visuals:stills'] = 2; // the gate's own fixes are spent: the person's ask still goes through
  const stillsDone = run('stills', 'done', {runner: 'vp', endedAt: new Date(T0 + 15).toISOString()});
  const acts = autopilotTick(v, [stillsDone], p);
  const r = acts.find((a) => a.kind === 'run') as any;
  assert.equal(r?.step, 'visuals', JSON.stringify(acts));
  assert.match(r.instruction, /the 43 s hold[\s\S]*make each scene look different/);
  assert.ok((acts.find((a) => a.kind === 'reset') as any).steps.includes('stills'));
  assert.ok(!acts.some((a) => a.kind === 'block'));
});
