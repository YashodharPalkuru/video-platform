/** The pipeline stays in sync: late changes, the checks before the pick and the build, and the upload gates. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {belowTarget} from '../src/explainer/audit';
import {checkShots, SHOT_CHECKS, type CheckContext} from '../src/explainer/check';
import {explainerFiles} from '../src/explainer/files';
import {formatAdvice} from '../src/explainer/format-check';
import {factsOf, FRESH_RULES, freshness, imageKey, sceneKey} from '../src/explainer/freshness';
import {explainerGate} from '../src/explainer/gate';
import {keepStep} from '../src/explainer/keep';
import {CHAT_STEPS, narrationKey, railLine, stepViews} from '../src/explainer/progress';
import {ShotList} from '../src/explainer/shots';
import {loadFormats, loadStyles} from '../src/styles/library';
import {renderChannel, writeChannel} from '../src/scaffold/channel';

const root = resolve(import.meta.dirname, '..');
const f = explainerFiles('videos', 'out', 'v', 'en');
const LINES = ['A short line.', 'Another.'];
/** A finished video: every file made at minute 1, 2, 3... in step order. `late` files changed at minute 60. */
const video = (late: string[] = [], over: Record<string, unknown> = {}) => {
  const shots = {shots: LINES.map((line, i) => ({id: String(i + 1), line, image: `images/${i}.png`, picture: 'a chip'})), ...(over.shots as object)};
  const look = {prompt: 'ink', style: 'look/a.png'};
  const text: Record<string, unknown> = {shots, look, style: {id: 'painted'}, format: {id: 'explainer'}, voiceJson: {script: narrationKey(LINES.join(' '))},
    picks: {review: {title: 'ok', at: new Date(30 * 60_000).toISOString()}, images: {title: 'ok'}, scenes: {title: 'ok'}},
    imagesMade: Object.fromEntries(shots.shots.map((s) => [s.image, imageKey(s, s.image, look)])), ...over};
  if (over.shots) text.shots = {shots: (over.shots as {shots: unknown[]}).shots};
  const order = [f.brief, f.style, f.format, f.facts, f.story, f.shots, f.voice, f.times, f.look, f.music, `${f.dir}/images/0.png`, `${f.dir}/images/1.png`, `${f.dir}/scenes/s1`, f.video, f.pack, f.cuts];
  const at = new Map(order.map((p, i) => [p, (i + 1) * 60_000]));
  for (const p of late) at.set(p, 3_600_000);
  const facts = factsOf(f, (p) => at.has(p), (k) => (k in text ? JSON.stringify(text[k]) : undefined), (p) => at.get(p) ?? 0);
  const views = () => stepViews(f, (p) => at.has(p), (k) => (k in text ? JSON.stringify(text[k]) : undefined), (p) => at.get(p) ?? 0);
  return {marks: Object.fromEntries([...freshness(facts)].map(([k, x]) => [k, x.level])), views, at};
};

test('a finished video has nothing to redo or look at; every rule names a real step', () => {
  assert.deepEqual(video().marks, {});
  for (const r of FRESH_RULES) assert.ok(CHAT_STEPS.some((s) => s.id === r.step), r.step);
});

test('a late change marks the steps made from it', () => {
  assert.deepEqual(video([f.brief]).marks, {facts: 'check'});
  assert.deepEqual(video([f.facts]).marks, {story: 'check'});
  assert.deepEqual(video([f.story]).marks, {shots: 'redo', voice: 'redo', build: 'redo'});
  assert.deepEqual(video([f.style]).marks, {shots: 'check', look: 'check'});
  assert.deepEqual(video([f.format]).marks, {story: 'check', shots: 'check'});
  assert.deepEqual(video([`${f.dir}/images/0.png`]).marks, {build: 'redo'}, 'a repainted image');
  assert.deepEqual(video([f.overlays]).marks, {build: 'redo'});
  assert.deepEqual(video([f.look], {look: {prompt: 'oil', style: 'look/b.png'}}).marks, {images: 'check', build: 'redo'});
  assert.deepEqual(video([f.video]).marks, {review: 'redo', publish: 'check', shorts: 'check'}, 'a rebuild after the approval');
});

test('a scene is out of date when its shot or the style changed after it was rendered; an older video without a record says nothing', () => {
  const shot = {id: '1', line: LINES.join(' '), scene: 's1', library: {scene: 'orbit-view/zoom-to-site', props: {title: 'Pune'}}};
  const with_ = (made: object, style = 'painted') => video([], {shots: {shots: [shot]}, scenesMade: made, imagesMade: {}, style: {id: style}}).marks;
  const key = sceneKey(shot, 'painted');
  assert.deepEqual(with_({s1: key}), {});
  assert.deepEqual(with_({}), {});
  assert.deepEqual(with_({s1: key}, 'comic'), {scenes: 'redo', build: 'redo'});
  assert.deepEqual(with_({s1: sceneKey({...shot, library: {scene: 'orbit-view/zoom-to-site', props: {title: 'Goa'}}}, 'painted')}), {scenes: 'redo', build: 'redo'});
});

test('while the audit loop runs its rebuilds do not reopen the review; after it they do; a published video is left alone', () => {
  assert.equal(video([f.video], {auditLoop: {phase: 'fixing'}}).marks.review, undefined);
  assert.equal(video([f.video], {auditLoop: {phase: 'done'}}).marks.review, 'redo');
  assert.deepEqual(video([f.video, f.record]).marks, {});
});

test('the rail and its line for the lead say what to look at, and keeping a step clears it', () => {
  const v = video([f.facts]).views();
  assert.equal(v.find((s) => s.id === 'story')!.check, 'The facts changed after the story');
  assert.equal(v.find((s) => s.id === 'story')!.state, 'done', 'a look is asked for, nothing is undone');
  assert.match(railLine(v), /Look at these before going on.*Story \(The facts changed after the story\)/);
  assert.deepEqual(video([f.facts], {checked: {story: new Date(3_600_000).toISOString()}}).marks, {});
  assert.deepEqual(video([f.look], {look: {prompt: 'oil', style: 'x'}, checked: {images: new Date(3_600_000).toISOString()}}).marks, {build: 'redo'});
  const file = join(mkdtempSync(join(tmpdir(), 'keep-')), 'checked.json');
  keepStep(file, 'story'); keepStep(file, 'shots');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, 'utf8'))), ['story', 'shots']);
  assert.throws(() => keepStep(file, 'voice'), /has to be done again/);
  const review = video([f.video]).views().find((s) => s.id === 'review')!;
  assert.equal(review.stale, true); assert.equal(review.state, 'now');
});

const styles = new Map(loadStyles(root).map((x) => [x.id, x.spec]));
const format = loadFormats(root).find((x) => x.id === 'explainer')!.spec;
const list = (shots: object[]) => ShotList.parse({shots});

test('the format\'s numbers are advice: length, pace, camera, breaths, must-haves', () => {
  const words = (n: number) => Array(n).fill('word').join(' ');
  const shots = (n: number, extra: (i: number) => object) => list(Array.from({length: n}, (_, i) => ({id: String(i + 1), line: words(25), ...extra(i)}))).shots;
  const run = (s: ReturnType<typeof shots>, per: number, endCard = 12) => formatAdvice({format, shots: s, base: 'comic', styles, endCard, times: new Map(s.map((x, i) => [x.id, [i * per, (i + 1) * per] as const]))});
  const intents = ['establish', 'focus', 'reveal', 'breath', 'cause', 'breath', 'count', 'context'];
  const good = shots(32, (i) => ({intent: intents[i % 8], ...(i === 31 ? {caption: 'Sources: NASA'} : {})}));
  assert.deepEqual(run(good, 10), [], '32 shots of 25 words in 10 s = 150 a minute, 5:32 long');
  const short = run(shots(3, () => ({intent: 'focus'})), 5, 0).join('\n');
  assert.match(short, /15 s; the Explainer format is 4:00 min to 15:00 min/); assert.match(short, /300 words a minute/);
  assert.match(short, /no sources card/); assert.match(short, /no end screen/);
  assert.match(run(shots(32, () => ({intent: 'focus'})), 10).join('\n'), /only 1 different camera move[\s\S]*more than 3 shots in a row/);
  assert.doesNotMatch(formatAdvice({format, shots: list([{id: '1', line: 'ఇది తెలుగు కథ ఇది తెలుగు కథ'}]).shots, styles, endCard: 12, times: new Map([['1', [0, 300]]])}).join(), /words a minute/);
});

test('one table of shot checks: what stops a build, what breaks a rule, what is advice; a new check plugs in', () => {
  const ctx = (shots: object[], o: Partial<CheckContext> = {}): CheckContext => ({list: list(shots), exists: () => false, times: new Map(), cards: () => [], styles: () => styles, base: 'comic', format, kitMissing: () => true, endCard: 12, ...o});
  const r = checkShots(ctx([{id: '1', line: 'a', image: 'images/a.png'}, {id: '2', line: 'b', card: 'nope'}, {id: '3', line: 'c', scene: 'x', library: {scene: 'orbit-view/zoom-to-site', props: {title: 'Pune'}}}]));
  assert.ok(r.block.some((x) => /images\/a\.png does not exist yet/.test(x)));
  assert.ok(r.fix.some((x) => /video kit is not installed/.test(x)) && r.fix.some((x) => /no shot card "nope"/.test(x)));
  assert.ok(r.advice.some((x) => /format/.test(x)));
  assert.deepEqual(checkShots(ctx([{id: '1', line: 'a'}]), [...SHOT_CHECKS.slice(0, 1), {id: 'mine', run: () => ({advice: ['mine']})}]), {block: [], fix: [], advice: ['mine']});
});

test('upload gate: an approval of an earlier build and a failed or old render check block; a still picture does not', () => {
  const d = mkdtempSync(join(tmpdir(), 'gate-')), mp4 = join(d, 'v.mp4'), qa = join(d, 'qa.json');
  const put = (p: string, text: string, at: number) => { mkdirSync(dirname(p), {recursive: true}); writeFileSync(p, text); utimesSync(p, at, at); };
  put(join(d, 'shots.json'), JSON.stringify({shots: [{id: '1', line: 'a', image: 'grid'}]}), 100);
  put(join(d, 'facts.md'), '1. Hot. https://example.org/a', 100);
  put(join(d, 'picks.json'), JSON.stringify({review: {at: new Date(300_000).toISOString()}}), 300);
  const report = (...findings: object[]) => JSON.stringify({findings});
  const gate = () => explainerGate(d, {video: mp4, qa});
  put(mp4, 'x', 200);
  assert.match(gate().join(), /has not been checked/);
  put(qa, report({check: 'frozen', severity: 'error', msg: 'nothing moves for 5 s'}, {check: 'spec', severity: 'warn', msg: 'meh'}), 250);
  assert.deepEqual(gate(), []);
  put(qa, report({check: 'spec', severity: 'error', msg: 'no audio stream'}), 250);
  assert.match(gate().join(), /render check: no audio stream/);
  put(mp4, 'y', 400);
  assert.match(gate().join('\n'), /built again after the owner approved it[\s\S]*built again after its render check/);
  assert.deepEqual(explainerGate(d), [], 'a Short has its own file: only the video\'s sources, shots and approval count');
});

test('vp explainer check --drafts holds every option to the build\'s rules before the owner picks', () => {
  const ws = join(mkdtempSync(join(tmpdir(), 'drafts-')), 'chan'), dir = join(ws, 'videos', 'demo');
  writeChannel(ws, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, root));
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'shots-drafts.json'), JSON.stringify({options: [{title: 'Good', shots: [{id: '1', line: 'a', image: 'images/a.png'}]}, {title: 'Bad', shots: [{id: '1', line: 'a', card: 'nope'}]}, {title: 'Broken', shots: [{id: '1'}]}]}));
  const r = spawnSync(process.execPath, [join(root, 'cli/vp.mjs'), '--channel', ws, 'explainer', 'check', 'demo', '--drafts'], {cwd: ws, encoding: 'utf8'});
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /option 1 \(Good\): ok[\s\S]*option 2 \(Bad\): 1 problem[\s\S]*nope[\s\S]*option 3 \(Broken\): 1 problem/);
});

test('the audit says which scores are under the format\'s target', () => {
  assert.deepEqual(belowTarget({clarity: 6, curiosity: 8}, {clarity: 7, curiosity: 7, visuals: 7}), ['clarity 6 (target 7)']);
});

test('a tall format wants a tall frame, and the check says what to write', () => {
  const tall = {...format, title: 'Short', aspect: '9:16' as const}, line = [{id: '1', line: 'a'}];
  const said = (size?: [number, number], f: typeof format = tall) => checkShots({list: {...list(line), ...(size ? {size} : {})}, exists: () => true, times: new Map(), cards: () => [], styles: () => styles, format: f, kitMissing: () => false, endCard: 0}).block.filter((x) => /size/.test(x));
  assert.match(said()[0], /set "size": \[1080, 1920\]/);
  assert.deepEqual([said([1080, 1920]), said([1920, 1080], format), said([3840, 2160], format)], [[], [], []]);
});
