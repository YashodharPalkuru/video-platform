// The studio's Claude chat: context, answer parsing, proposals that run only after approval (src/studio/assistant.ts, cli/studio-chat.ts).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chmodSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assistantContext, assistantPrompt, parseAnswer} from '../src/studio/assistant';
import {StudioChat} from '../cli/studio-chat';
import {STEPS} from '../src/studio/steps';
import type {ChatAction, RunState, VideoState} from '../src/studio/api-types';

const video = (): VideoState => ({
  slug: 'v', dir: 'videos/v', title: 'V', langs: ['en'], base: 'en', fps: 30, hasStoryboard: true, scenes: [], claims: null, gates: null, comments: [], docs: [],
  progress: {done: 1, total: STEPS.length}, panels: [],
  runs: [{id: 'q1', channel: 'c', slug: 'v', step: 'research', runner: 'claude', label: 'Research (Claude)', status: 'failed', queuedAt: '2026-12-12T16:00:00Z', startedAt: '2026-12-12T16:00:01Z', endedAt: '2026-12-12T16:01:00Z', code: 1, command: '', log: ['→ WebSearch quantum', 'Error: claims.json is not valid JSON']} as RunState],
  steps: STEPS.map((d) => ({id: d.id, name: d.name, runner: d.runner, gate: d.gate, status: d.id === 'topic' ? 'approved' : 'todo', fingerprint: 'f', outputs: [], missing: [], openComments: 0, stage: d.stage, needs: d.needs,
    ...(d.id === 'topic' ? {decision: {status: 'approved', at: '2026-12-12T15:44:00Z', by: 'autopilot'}} : {})})) as VideoState['steps'],
  autopilot: {version: 1, channel: 'c', slug: 'v', mode: 'draft', status: 'blocked', startedAt: '2026-12-12T15:30:00Z', updatedAt: '', message: 'Research failed', tries: {topic: 2}, fixes: {topic: 1}, instruction: {}, reviewing: {},
    decisions: [{step: 'topic', at: '2026-12-12T15:40:00Z', verdict: 'sent back', reason: 'No dated news hook'}], runs: []},
});

test('context: every step, Autopilot decisions with reasons and times, failed run log tails', () => {
  const v = video();
  const c = assistantContext(v, v.autopilot, v.runs, 'videos', '2026-12-12T16:02:00Z', 'UTC');
  assert.match(c, /topic \(Topic.*approved by autopilot at 15:44:00/);
  assert.match(c, /15:40:00 topic sent back: No dated news hook/);
  assert.match(c, /Research \(Claude\) \[research\]: failed in 59 s/);
  assert.match(c, /claims.json is not valid JSON/);
  assert.match(assistantPrompt({contextFile: 'x.md', question: 'why?', slug: 'v', first: true}), /approves it before it happens/);
});

test('answer: actions block becomes proposals; publish, check and junk are dropped', () => {
  const r = parseAnswer('Research failed on bad JSON.\n\n```actions\n[{"do":"redo","step":"research","instruction":"Fix claims.json"},{"do":"run","step":"publish"},{"do":"rm"},{"do":"autopilot","cmd":"resume"}]\n```');
  assert.equal(r.text, 'Research failed on bad JSON.');
  assert.deepEqual(r.actions.map((a) => a.do), ['redo', 'autopilot']);
  assert.deepEqual(parseAnswer('No block here.'), {text: 'No block here.', actions: []});
});

// The fake claude here is a #!/bin/sh script, which Windows can't start; the logic under test is the same there.
test('chat: Claude answers in the chat, its actions wait for Approve, and run once', {skip: process.platform === 'win32'}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'chat-'));
  const bin = join(dir, 'claude');
  const answer = 'Research failed: claims.json is not valid JSON.\n\n```actions\n[{"do":"redo","step":"research","instruction":"Fix claims.json"}]\n```';
  writeFileSync(join(dir, 'stream.jsonl'), [{type: 'system', subtype: 'init', session_id: 's1'}, {type: 'result', result: answer, session_id: 's1'}].map((x) => JSON.stringify(x)).join('\n') + '\n');
  writeFileSync(bin, `#!/bin/sh\ncat '${join(dir, 'stream.jsonl')}'\n`);
  chmodSync(bin, 0o755);
  const done: ChatAction[] = [];
  const chat = new StudioChat({video: () => video(), claude: () => ({bin, promptsFlag: false}), platform: dir, act: async (_c, a) => { done.push(a); return 'Started Research again'; }});
  const c = {channel: 'c', root: dir, ch: {paths: {out: 'out', videos: 'videos'}} as never, slug: 'v'};
  const first = chat.ask(c, 'why is research not working?');
  assert.equal(first.messages.at(-1)!.status, 'thinking');
  for (let i = 0; i < 50 && chat.get(c).messages.at(-1)!.status === 'thinking'; i++) await new Promise((r) => setTimeout(r, 50));
  const m = chat.get(c).messages.at(-1)!;
  assert.equal(m.status, 'done');
  assert.match(m.text, /not valid JSON/);
  assert.equal(m.actions?.[0].state, 'proposed');
  assert.equal(done.length, 0, 'nothing runs before approval');
  await chat.decide(c, m.id, 0, true);
  assert.equal(done.length, 1);
  assert.equal(chat.get(c).messages.at(-1)!.actions?.[0].state, 'done');
  await assert.rejects(chat.decide(c, m.id, 0, true), /already done/);
  assert.equal(done.length, 1);
});

test('step prompts: the studio vp, later steps are not this step\'s job, denied tool calls show in the log', async () => {
  const {claudePrompt, reviewPrompt, readStreamLine} = await import('../src/studio/claude');
  const p = claudePrompt({step: {id: 'localize', name: 'Localize', gate: 'g', skill: 'video-localize'}, slug: 'v', videosDir: 'videos', runId: 'r', comments: [], langs: ['en', 'hi'], vp: 'node "/p/cli/vp.mjs" --channel .', later: ['Voice', 'Render']});
  assert.match(p, /Run vp as: node "\/p\/cli\/vp.mjs" --channel \. <command>/);
  assert.match(p, /not yours to do or wait for: Voice, Render/);
  assert.match(p, /Do not edit code/);
  assert.match(reviewPrompt({step: {id: 'localize', name: 'Localize', gate: 'g'}, slug: 'v', videosDir: 'videos', files: [], langs: ['hi'], later: ['Voice']}), /Never require what later steps do \(Voice\)/);
  const e = readStreamLine(JSON.stringify({type: 'result', result: 'ok', permission_denials: [{tool_name: 'Bash', tool_input: {command: 'node_modules/.bin/vp validate v'}}]}));
  assert.match(e.log!, /not allowed: Bash node_modules\/.bin\/vp validate v/);
});
