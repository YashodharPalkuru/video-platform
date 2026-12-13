// The video lead: one persistent Claude session per video that briefs and checks each Claude step (src/studio/lead.ts).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LEAD_MAX_CONTEXT, LEAD_SESSION_ARG, LeadStore, briefPrompt, isLeadRun, leadReviewPrompt, leadSlot, newLead, parseBrief, resolveLeadArgs, syncLead} from '../src/studio/lead';
import {claudePrompt, readStreamLine} from '../src/studio/claude';
import {parseReview} from '../src/studio/flow';
import {createExecutor} from '../cli/queue-exec';
import type {RunState} from '../src/studio/api-types';

const step = {id: 'script', name: 'Script', gate: 'facts sourced, hook in 10 s', skill: 'script'};

test('brief prompt: role, notes, why it runs, notes JSON at the end', () => {
  const p = briefPrompt({slug: 'tides', videosDir: 'videos', step, langs: ['en', 'te'], notes: 'Owner: no jargon in the hook.', started: true, instruction: 'Fix the 184 wpm pace', why: 'Changes were asked for', tries: 1});
  assert.match(p, /video lead for the video "tides"/);
  assert.match(p, /Your notes so far[\s\S]*no jargon/);
  assert.match(p, /run 2 of this step/);
  assert.match(p, /Fix the 184 wpm pace/);
  assert.match(p, /"notes"/);
  // A new session after a handover is told it is taking over.
  assert.match(briefPrompt({slug: 'tides', videosDir: 'videos', step, langs: ['en'], notes: 'x', started: false, tries: 0}), /taking over as lead/);
});

test('lead review: worker report inside, same verdict line Autopilot parses, plus notes', () => {
  const p = leadReviewPrompt({slug: 'tides', videosDir: 'videos', step, langs: ['en'], notes: '', started: false, files: ['videos/tides/script.md'], report: 'Wrote script.md, 812 words'});
  assert.match(p, /worker's report:\nWrote script.md/);
  assert.match(p, /"approve": true or false/);
  const answer = 'Hook is fine.\n{"approve": false, "reason": "Claim C3 has no source", "fix": "Source C3 {#c3}", "notes": "Hook approved. C3 needs a source."}';
  assert.deepEqual(parseReview(answer), {approve: false, reason: 'Claim C3 has no source', fix: 'Source C3 {#c3}'});
  assert.equal(parseBrief(answer).notes, 'Hook approved. C3 needs a source.');
});

test('brief: text before the JSON line is the brief, the JSON carries notes', () => {
  const r = parseBrief('Write for a 12-year-old. Keep {#tides1} markers.\n\n{"notes": "Decided: 6 min, US angle."}');
  assert.equal(r.brief, 'Write for a 12-year-old. Keep {#tides1} markers.');
  assert.equal(r.notes, 'Decided: 6 min, US angle.');
  assert.deepEqual(parseBrief('Just a brief'), {brief: 'Just a brief', notes: undefined});
});

test('worker prompt carries the brief (Autopilot) or the notes (owner run), and reports back', () => {
  const base = {step, slug: 'tides', videosDir: 'videos', runId: 'q1', comments: [], langs: ['en']};
  assert.match(claudePrompt({...base, lead: {brief: 'Respect the 6 min target'}}), /Brief from the video lead[\s\S]*6 min target/);
  assert.match(claudePrompt({...base, lead: {notes: 'No jargon'}}), /lead's notes on this video[\s\S]*No jargon/);
  assert.match(claudePrompt({...base, lead: {}}), /report for the video lead/);
  assert.doesNotMatch(claudePrompt(base), /video lead/);
});

const run = (o: Partial<RunState>): RunState => ({id: 'r', channel: 'c', slug: 'tides', step: 'lead:script', runner: 'claude', label: 'Lead briefs Script', status: 'done', queuedAt: '2026-12-12T16:00:00Z', command: '', log: [], ...o});

test('sync: newest finished lead run sets the notes; past the context limit the lead hands over to a new session', () => {
  const s = {...newLead('tides', '2026-12-12T15:00:00Z')};
  const runs = [
    run({id: 'a', endedAt: '2026-12-12T16:01:00Z', result: 'brief\n{"notes": "old"}'}),
    run({id: 'b', step: 'review:script', label: 'Lead checks Script', endedAt: '2026-12-12T16:05:00Z', result: '{"approve": true, "reason": "ok", "notes": "Script approved; 6 min."}', contextTokens: 40_000}),
    run({id: 'w', step: 'script', label: 'Script (Claude)', endedAt: '2026-12-12T16:09:00Z', result: '{"notes": "a worker is not the lead"}'}),
  ];
  assert.equal(isLeadRun(runs[2]), false);
  const n = syncLead(s, runs, '2026-12-12T16:10:00Z')!;
  assert.equal(n.notes, 'Script approved; 6 min.');
  assert.equal(n.lastRun, 'b');
  assert.equal(syncLead(n, runs), null, 'nothing new');
  const big = syncLead(n, [...runs, run({id: 'c', endedAt: '2026-12-12T16:20:00Z', result: '{"notes": "carry me"}', contextTokens: LEAD_MAX_CONTEXT + 1})], '2026-12-12T16:21:00Z')!;
  assert.notEqual(big.session, s.session);
  assert.deepEqual(big.previous, [s.session]);
  assert.equal(big.notes, 'carry me');
  assert.equal(big.rollovers, 1);
  // Runs of the old session don't count for the new one.
  assert.equal(syncLead(big, [run({id: 'c', endedAt: '2026-12-12T16:20:00Z', result: '{"notes": "x"}'})]), null);
});

test('session flags: --session-id first, --resume once the marker exists', () => {
  const args = ['-p', 'x', LEAD_SESSION_ARG, 'uuid-1', '/m'];
  assert.deepEqual(resolveLeadArgs(args, () => false).args, ['-p', 'x', '--session-id', 'uuid-1']);
  assert.deepEqual(resolveLeadArgs(args, () => true).args, ['-p', 'x', '--resume', 'uuid-1']);
  assert.deepEqual(resolveLeadArgs(['-p', 'y'], () => true), {args: ['-p', 'y']});
  assert.equal(leadSlot('how-tides-work'), 'lead-how-tides-work');
});

// The fake claude here is a #!/bin/sh script, which Windows can't start; the logic under test is the same there.
test('executor: the first lead run creates the session, the next resumes it; context size is kept', {skip: process.platform === 'win32'}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lead-'));
  const bin = join(dir, 'claude');
  const stream = [{type: 'system', subtype: 'init', session_id: 'uuid-1'}, {type: 'assistant', parent_tool_use_id: null, message: {content: [{type: 'text', text: 'Brief'}], usage: {input_tokens: 10, cache_read_input_tokens: 5000, output_tokens: 90}}}, {type: 'result', result: 'Brief\n{"notes":"n"}', session_id: 'uuid-1'}];
  writeFileSync(join(dir, 'stream.jsonl'), stream.map((x) => JSON.stringify(x)).join('\n') + '\n');
  writeFileSync(bin, `#!/bin/sh\necho "$@" >> '${join(dir, 'args.txt')}'\ncat '${join(dir, 'stream.jsonl')}'\n`);
  chmodSync(bin, 0o755);
  const store = new LeadStore(join(dir, 'lead'));
  const lead = store.ensure('tides');
  const exec = createExecutor({claudeBin: bin});
  const job = {id: 'j', slug: 'tides', step: 'lead:script', kind: 'claude' as const, args: ['-p', 'brief', LEAD_SESSION_ARG, lead.session, store.marker(lead)], after: [], slot: leadSlot('tides')};
  const r1 = await exec(job, {root: dir, log: join(dir, 'l1.log'), env: {}, confirmPaid: false} as never).done;
  assert.equal(r1.code, 0);
  assert.equal(r1.meta?.contextTokens, 5100);
  assert.ok(existsSync(store.marker(lead)));
  await exec(job, {root: dir, log: join(dir, 'l2.log'), env: {}, confirmPaid: false} as never).done;
  const lines = readFileSync(join(dir, 'args.txt'), 'utf8').trim().split('\n');
  assert.match(lines[0], new RegExp(`--session-id ${lead.session}$`));
  assert.match(lines[1], new RegExp(`--resume ${lead.session}$`));
  assert.equal(readStreamLine(JSON.stringify(stream[1])).contextTokens, 5100);
});

test('autopilot with a lead: brief first, then a fresh worker with the brief; nothing else starts the step meanwhile', async () => {
  const {cpSync} = await import('node:fs');
  const {fileURLToPath} = await import('node:url');
  const {AutopilotDriver} = await import('../cli/studio-autopilot');
  const {STEPS} = await import('../src/studio/steps');
  const {loadChannelAt} = await import('../src/studio/state');
  const root = join(mkdtempSync(join(tmpdir(), 'lead-ap-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const ch = loadChannelAt(root);
  const video = () => ({slug: 'v', dir: 'videos/v', title: 'V', langs: ['en'], base: 'en', fps: 30, hasStoryboard: false, scenes: [], claims: null, gates: null, comments: [], docs: [],
    progress: {done: 0, total: STEPS.length},
    steps: STEPS.map((d) => ({id: d.id, name: d.name, runner: d.runner, gate: d.gate, status: d.multiLangOnly ? 'skip' : 'todo', fingerprint: 'f', outputs: [], missing: [], openComments: 0, stage: d.stage, needs: d.needs, ...(d.lane ? {lane: true} : {})})),
  }) as never;
  const runs: RunState[] = [];
  const starts: Record<string, unknown>[] = [];
  let n = 0;
  const d = new AutopilotDriver({
    video, runs: () => runs.slice().reverse(), stop: () => true, decide: async () => undefined, channels: () => [],
    start: (o) => {
      starts.push(o);
      const r = run({id: `q${++n}`, step: o.brief ? `lead:${o.step}` : o.step, label: o.brief ? `Lead briefs ${o.step}` : o.step, status: 'running'});
      runs.push(r);
      return r;
    },
    lead: {on: () => true, sync: () => undefined},
  });
  const wait = async (f: () => boolean) => { for (let i = 0; i < 40 && !f(); i++) await new Promise((r) => setTimeout(r, 25)); assert.ok(f()); };
  d.command('start', 'c', root, ch, 'v');
  await wait(() => starts.length === 1);
  assert.equal(starts[0].step, 'topic');
  assert.ok(starts[0].brief, 'the first run is the brief');
  assert.ok(d.get(root, ch, 'v')!.briefing?.topic);
  // While the brief runs, ticks start nothing for that step.
  await (d as never as {tick: (...a: string[]) => Promise<void>}).tick('c', root, 'v');
  assert.equal(starts.length, 1);
  // Brief done: the worker starts with it.
  runs[0].status = 'done'; runs[0].result = 'Pick a dated news hook.\n{"notes": "Owner wants US angle."}';
  await (d as never as {tick: (...a: string[]) => Promise<void>}).tick('c', root, 'v');
  assert.equal(starts.length, 2);
  assert.equal(starts[1].step, 'topic');
  assert.equal(starts[1].leadBrief, 'Pick a dated news hook.');
  const p = d.get(root, ch, 'v')!;
  assert.deepEqual(p.briefing, {});
  assert.equal(p.tries.topic, 1);
  assert.match(p.decisions.at(-1)!.reason, /lead's brief/);
  d.command('stop', 'c', root, ch, 'v');
});

test('autopilot with a lead: a brief survives Autopilot ending, and Try again starts the worker with it', async () => {
  const {cpSync} = await import('node:fs');
  const {fileURLToPath} = await import('node:url');
  const {AutopilotDriver} = await import('../cli/studio-autopilot');
  const {loadChannelAt} = await import('../src/studio/state');
  const {STEPS} = await import('../src/studio/steps');
  const root = join(mkdtempSync(join(tmpdir(), 'lead-ap2-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const ch = loadChannelAt(root);
  const video = () => ({slug: 'v', dir: 'videos/v', title: 'V', langs: ['en'], base: 'en', fps: 30, hasStoryboard: false, scenes: [], claims: null, gates: null, comments: [], docs: [],
    progress: {done: 0, total: STEPS.length},
    steps: STEPS.map((d) => ({id: d.id, name: d.name, runner: d.runner, gate: d.gate, status: d.multiLangOnly ? 'skip' : 'todo', fingerprint: 'f', outputs: [], missing: [], openComments: 0, stage: d.stage, needs: d.needs, ...(d.lane ? {lane: true} : {})})),
  }) as never;
  const runs: RunState[] = [];
  const starts: Record<string, unknown>[] = [];
  const d = new AutopilotDriver({
    video, runs: () => runs.slice().reverse(), stop: () => true, decide: async () => undefined, channels: () => [],
    start: (o) => { starts.push(o); const r = run({id: `q${starts.length}`, step: o.brief ? `lead:${o.step}` : o.step, status: 'running'}); runs.push(r); return r; },
    lead: {on: () => true, sync: () => undefined},
  });
  const tick = (d as never as {tick: (...a: string[]) => Promise<void>}).tick.bind(d);
  d.command('start', 'c', root, ch, 'v');
  for (let i = 0; i < 40 && !starts.length; i++) await new Promise((r) => setTimeout(r, 25));
  // Autopilot ends (blocked) while the brief is written.
  d.command('pause', 'c', root, ch, 'v');
  runs[0].status = 'done'; runs[0].result = 'Use a dated hook.\n{"notes": "n"}';
  await tick('c', root, 'v');
  assert.ok(d.get(root, ch, 'v')!.briefing?.topic, 'kept while not running');
  d.command('start', 'c', root, ch, 'v');
  for (let i = 0; i < 40 && starts.length < 2; i++) await new Promise((r) => setTimeout(r, 25));
  assert.equal(starts[1].leadBrief, 'Use a dated hook.', 'Try again uses the brief already written');
  d.command('stop', 'c', root, ch, 'v');
});

test('autopilot with a lead: a failed brief (usage limit) stops Autopilot instead of sending the worker in blind', async () => {
  const {cpSync} = await import('node:fs');
  const {fileURLToPath} = await import('node:url');
  const {AutopilotDriver} = await import('../cli/studio-autopilot');
  const {loadChannelAt} = await import('../src/studio/state');
  const {STEPS} = await import('../src/studio/steps');
  const root = join(mkdtempSync(join(tmpdir(), 'lead-ap3-')), 'chan');
  cpSync(fileURLToPath(new URL('../examples/minimal', import.meta.url)), root, {recursive: true});
  const ch = loadChannelAt(root);
  const video = () => ({slug: 'v', dir: 'videos/v', title: 'V', langs: ['en'], base: 'en', fps: 30, hasStoryboard: false, scenes: [], claims: null, gates: null, comments: [], docs: [],
    progress: {done: 0, total: STEPS.length},
    steps: STEPS.map((d) => ({id: d.id, name: d.name, runner: d.runner, gate: d.gate, status: d.multiLangOnly ? 'skip' : 'todo', fingerprint: 'f', outputs: [], missing: [], openComments: 0, stage: d.stage, needs: d.needs, ...(d.lane ? {lane: true} : {})})),
  }) as never;
  const runs: RunState[] = [];
  const starts: Record<string, unknown>[] = [];
  const d = new AutopilotDriver({
    video, runs: () => runs.slice().reverse(), stop: () => true, decide: async () => undefined, channels: () => [],
    start: (o) => { starts.push(o); const r = run({id: `q${starts.length}`, step: o.brief ? `lead:${o.step}` : o.step, status: 'running'}); runs.push(r); return r; },
    lead: {on: () => true, sync: () => undefined},
  });
  d.command('start', 'c', root, ch, 'v');
  for (let i = 0; i < 40 && !starts.length; i++) await new Promise((r) => setTimeout(r, 25));
  runs[0].status = 'failed'; runs[0].log = ['claude opus', "✗ You've hit your 5-hour limit · resets 6:40pm"];
  await (d as never as {tick: (...a: string[]) => Promise<void>}).tick('c', root, 'v');
  const p = d.get(root, ch, 'v')!;
  assert.equal(starts.length, 1, 'no worker without a brief');
  assert.equal(p.status, 'blocked');
  assert.match(p.message, /could not write the brief for topic: You've hit your 5-hour limit/);
  assert.deepEqual(p.briefing, {});
});
