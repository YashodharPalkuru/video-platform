import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cuesFromWords, parseSrt, parseVerdict, panelScore, watchBrief, watchPasses, WATCH_KEYS} from '../src/standard/watch';

const W = (s: string, t0 = 0) => s.split(' ').map((text, i) => ({text, start: t0 + i * 0.3, end: t0 + i * 0.3 + 0.25}));

test('cues break at punctuation and after max words', () => {
  const c = cuesFromWords(W('One picture is enough. Think of un-mixing as a wall.'));
  assert.deepEqual(c.map((x) => x.text), ['One picture is enough.', 'Think of un-mixing as a wall.']);
  assert.equal(c[1].start, 1.2);
  assert.equal(cuesFromWords(W('a b c d e f g h i j k'), 4).length, 3);
});

test('srt cut to a window and shifted to start at 0', () => {
  const srt = '1\n00:01:21,133 --> 00:01:22,533\nOne picture is enough.\n\n2\n00:01:22,800 --> 00:01:24,400\nThink of it\nas a wall.\n\n3\n00:02:00,000 --> 00:02:01,000\nLater.\n';
  const c = parseSrt(srt, 80.9, 99.9);
  assert.equal(c.length, 2);
  assert.equal(c[0].start, 0.23);
  assert.equal(c[1].text, 'Think of it as a wall.');
});

test('verdict parsing: JSON inside text, all five scores 0-10', () => {
  const ok = parseVerdict('here: {"scores":{"explains":7,"sync":6,"focus":7,"continuity":9,"calm":8},"verdict":"x"} done');
  assert.equal(ok.scores.continuity, 9);
  assert.throws(() => parseVerdict('{"scores":{"explains":7}}'), /sync/);
  assert.throws(() => parseVerdict('{"scores":{"explains":11,"sync":1,"focus":1,"continuity":1,"calm":1}}'), /explains/);
  assert.throws(() => parseVerdict('no json'), /no JSON/);
});

test('panel: median per score, overall, spread, pass rule', () => {
  const v = (e: number, s: number) => ({scores: {explains: e, sync: s, focus: 7, continuity: 9, calm: 8}});
  const p = panelScore([v(7, 7), v(7, 6), v(4, 7)]);
  assert.equal(p.median.explains, 7); assert.equal(p.median.sync, 7);
  assert.equal(p.overall, 7.6); assert.equal(p.spread, 3);
  assert.ok(watchPasses(p));
  assert.ok(!watchPasses(panelScore([v(6, 7), v(6, 7), v(6, 7)])), 'explains below 7 fails even with a good overall');
});

test('brief lists every sheet, every cue with its time and every rubric key', () => {
  const b = watchBrief({seconds: 19.1, sheets: ['/a/sheet-01.png', '/a/sheet-02.png'], fps: 4, perSheet: 4, cues: [{start: 3.2, end: 4.1, text: 'a wall.'}]});
  for (const k of WATCH_KEYS) assert.match(b, new RegExp(`"${k}":0`));
  assert.match(b, /sheet-02\.png/); assert.match(b, /0:03\.2-0:04\.1 {2}a wall\./); assert.match(b, /JSON only/);
});

test('watch gate clips: one per section, long sections cut at about 40 s, short ones joined to the next', async () => {
  const {watchClips} = await import('../src/standard/watch');
  const sc = (id: string, from: number, sec: number) => ({id, from: from * 30, durationInFrames: sec * 30});
  const plan = {fps: 30, scenes: [sc('a1', 0, 12), sc('a2', 12, 12), sc('b1', 24, 5), sc('c1', 29, 20), sc('c2', 49, 20), sc('c3', 69, 20), sc('d1', 89, 60)]};
  const sections = {a1: 'open', a2: 'open', b1: 'bridge', c1: 'mech', c2: 'mech', c3: 'mech', d1: 'close'};
  const clips = watchClips(plan, sections);
  assert.deepEqual(clips.map((c) => c.scenes), [['a1', 'a2'], ['b1', 'c1'], ['c2', 'c3'], ['d1']]);
  assert.deepEqual([clips[0].from, clips[0].to, clips[3].from, clips[3].to], [0, 24, 89, 149]);
  // No sections: chunks of whole scenes up to 40 s.
  assert.deepEqual(watchClips(plan).map((c) => c.scenes), [['a1', 'a2', 'b1'], ['c1', 'c2'], ['c3'], ['d1']]);
});

test('watch gate: section result, named faults, and the GateCheck that scopes the Visuals fix', async () => {
  const {watchSection, watchFaults} = await import('../src/standard/watch');
  const {watchGate} = await import('../src/standard/early');
  const v = (e: number, worst: string[], acts = true) => ({scores: {explains: e, sync: 6, focus: 7, continuity: 7, calm: 6}, worst, lines: [{t: '0:02.0', says: 'it breaks', screen: 'a label swaps', acts_out: acts}]});
  const vs = [v(5, ['0:02 label swap on "breaks"']), v(6, ['0:02 label swap on "breaks"', '0:09 pulse'], false), v(4, [])];
  assert.deepEqual(watchFaults(vs), ['0:02 label swap on "breaks"', '0:09 pulse', '0:02.0 "it breaks": a label swaps (not acted out)']);
  const s = watchSection({id: 'mech-01', scenes: ['mech-01', 'mech-02'], from: 30, to: 61}, vs, {explains: 7, overall: 7});
  assert.equal(s.pass, false); assert.equal(s.scores.explains, 5); assert.equal(s.reviewers, 3);
  const g = watchGate({ok: false, lang: 'en', checkedAt: '', target: {panel: 3, explains: 7, overall: 7}, sections: [s]});
  assert.equal(g.at, 'watch'); assert.equal(g.estimated, false); assert.equal(g.fix?.step, 'visuals');
  assert.deepEqual(g.scenes, ['mech-01', 'mech-02']);
  assert.match(g.fails[0], /^mech-01, mech-02: explains 5, overall /);
  assert.match(g.fix!.instruction, /0:30-1:01/);
  assert.match(g.fix!.instruction, /0:09 pulse/);
  assert.match(g.fix!.instruction, /Do not change the narration/);
});

test('watch gate model: models.steps.watch, else the review model; all and STUDIO_CLAUDE_MODEL win', async () => {
  const {watchModel} = await import('../src/models/config');
  assert.deepEqual(watchModel(undefined), {agent: 'claude', model: 'haiku'});
  assert.deepEqual(watchModel({steps: {}, review: 'sonnet'}), {agent: 'claude', model: 'sonnet'});
  assert.deepEqual(watchModel({steps: {watch: 'opus'}, review: 'sonnet'}), {agent: 'claude', model: 'opus'});
  assert.deepEqual(watchModel({steps: {watch: 'codex:gpt-6.2-sol'}}), {agent: 'codex', model: 'gpt-6.2-sol'});
  assert.deepEqual(watchModel({steps: {watch: 'opus'}, all: 'fable'}), {agent: 'claude', model: 'fable'});
  assert.deepEqual(watchModel({steps: {watch: 'opus'}}, {STUDIO_CLAUDE_MODEL: 'x'}), {agent: 'claude', model: 'x'});
});

test('fake agent answers a watch brief with a verdict parseVerdict reads', async () => {
  const {execFileSync} = await import('node:child_process');
  const brief = watchBrief({seconds: 10, sheets: ['/x/sheet-01.png'], fps: 4, perSheet: 4, cues: [{start: 0, end: 1, text: 'hi.'}]});
  const lines = execFileSync(process.execPath, ['scripts/e2e/fake-agent.mjs', '-p', brief], {encoding: 'utf8', env: {...process.env, E2E_WATCH_EXPLAINS: '5', E2E_AGENT_LOG: ''}}).trim().split('\n').map((l) => JSON.parse(l));
  const v = parseVerdict(lines.at(-1).result);
  assert.equal(v.scores.explains, 5);
  assert.ok(v.worst?.length);
});
