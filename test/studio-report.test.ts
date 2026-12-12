// Platform-issue report (src/studio/report.ts) and the studio-wide chat's context and actions (src/studio/assistant.ts).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {issueReport, reportRun} from '../src/studio/report';
import {parseAnswer, studioContext, studioPrompt} from '../src/studio/assistant';
import {STEPS} from '../src/studio/steps';
import type {RunState, VideoState} from '../src/studio/api-types';

const run = (o: Partial<RunState>): RunState => ({id: 'q1', channel: 'c', slug: 'tides', step: 'stills', runner: 'vp', label: 'Stills', status: 'failed', queuedAt: '2026-12-12T16:00:00Z', startedAt: '2026-12-12T16:00:01Z', endedAt: '2026-12-12T16:00:31Z', code: 1, command: 'vp stills tides --lang en', log: ['rendering 12 stills', 'Error: motion_bench.py: No module named cv2'], ...o});
const video = (runs: RunState[] = []): VideoState => ({
  slug: 'tides', dir: 'videos/tides', title: 'How tides work', langs: ['en'], base: 'en', fps: 30, hasStoryboard: true, scenes: [], claims: null, gates: null, comments: [], docs: [], panels: [],
  progress: {done: 6, total: STEPS.length}, runs,
  steps: STEPS.map((d, i) => ({id: d.id, name: d.name, runner: d.runner, gate: d.gate, status: i < 6 ? 'approved' : 'todo', fingerprint: 'f', outputs: [], missing: [], openComments: 0, stage: d.stage, needs: d.needs})) as VideoState['steps'],
  autopilot: {version: 1, channel: 'c', slug: 'tides', mode: 'draft', status: 'blocked', startedAt: '2026-12-12T15:30:00Z', updatedAt: '', message: 'Stills failed: Error: motion_bench.py: No module named cv2', tries: {}, fixes: {}, instruction: {}, reviewing: {},
    decisions: [{step: 'stills', at: '2026-12-12T16:00:32Z', verdict: 'stopped', reason: 'Stills failed: No module named cv2'}], runs: []},
});

test('report: step, error, log tail, Autopilot calls, every repo commit, and a root-cause ask', () => {
  const v = video([run({}), run({id: 'q0', step: 'voice', label: 'Voice', status: 'done', code: 0})]);
  const r = issueReport({video: {...v, channel: 'bit'}, runs: v.runs, pilot: v.autopilot, summary: 'Stills needs OpenCV but setup never checks it.',
    repos: [{name: 'video-platform', path: '/p', branch: 'main', commit: 'abc1234', dirty: 2, version: '0.4.0'}, {name: 'channel bit', path: '/c', branch: 'main', commit: 'def5678'}],
    env: {node: 'v22.11.0', os: 'darwin 24.1 arm64', claude: '2.1.300'}, files: ['/c/out/queue/q1/logs/tides.stills.log'], now: '2026-12-12T16:05:00Z'});
  assert.match(r.title, /Stills step failed on "tides": Error: motion_bench.py/);
  assert.match(r.text, /Find the root cause in the platform code/);
  assert.match(r.text, /Stills needs OpenCV/);
  assert.match(r.text, /Run: Stills \(`q1`\), failed, exit 1, ran 30 s/);
  assert.match(r.text, /```\nrendering 12 stills\nError: motion_bench.py: No module named cv2\n```/);
  assert.match(r.text, /16:00:32 stills stopped/);
  assert.match(r.text, /video-platform 0.4.0: main @ abc1234 \(\+2 uncommitted files\)/);
  assert.match(r.text, /Claude Code 2.1.300/);
  assert.match(r.text, /tides.stills.log/);
  assert.match(r.text, /Voice \[voice\]: done/);
});

test('report picks the failed run of the step asked about (its lead check too)', () => {
  const runs = [run({id: 'a', step: 'review:script', label: 'Lead checks Script'}), run({id: 'b'})];
  assert.equal(reportRun({runs, step: 'script'})?.id, 'a');
  assert.equal(reportRun({runs, step: 'stills'})?.id, 'b');
  assert.equal(reportRun({runs, step: 'topic'}), undefined);
  assert.equal(reportRun({runs})?.id, 'a');
});

test('studio-wide context: one block per video, blocked and running first-line facts, lead notes', () => {
  const blocked = video([run({})]);
  const going = {...video([run({id: 'q9', step: 'visuals', label: 'Visuals (Claude)', status: 'running', endedAt: undefined})]), slug: 'tides', title: 'Why tides', autopilot: null};
  const c = studioContext([
    {channel: 'bit', channelName: 'Bit Explorer', v: blocked, lead: {version: 1, slug: 'tides', session: '11111111-2222', startedAt: '', notes: 'US angle; 6 min; no jargon.', rollovers: 0, turns: 4, contextTokens: 41000}},
    {channel: 'bit', channelName: 'Bit Explorer', v: going},
  ], '2026-12-12T16:10:00Z', 'UTC');
  assert.match(c, /2 videos, 1 with work going, 1 waiting for the owner/);
  assert.match(c, /How tides work \(video "bit\/tides"/);
  assert.match(c, /Autopilot blocked: Stills failed/);
  assert.match(c, /Failed 16:00:31: Stills \[run q1\]: Error: motion_bench.py/);
  assert.match(c, /Video lead \(session 11111111, 4 turns, 41k context\): US angle/);
  assert.match(c, /Running now: Visuals \(Claude\) since 16:00:01/);
  assert.match(c, /Running now: nothing/);
  assert.match(c, /history, not what runs now/);
  // Times in the owner's zone, with the offset spelled out.
  const ist = studioContext([{channel: 'bit', channelName: 'B', v: blocked}], '2026-12-12T18:09:00Z', 'Asia/Kolkata');
  assert.match(ist, /Now 23:39:00 \(owner's time, Asia\/Kolkata, UTC\+05:30\)/);
  assert.match(ist, /21:30:32 stills stopped/);
  assert.match(studioPrompt({contextFile: 'x', question: 'what is happening?', first: true}), /studio orchestrator[\s\S]*"video": "<channel>\/<slug>"/);
});

test('studio-wide actions name their video; report actions are valid, bad video refs dropped', () => {
  const r = parseAnswer('Tides is blocked on a platform issue.\n\n```actions\n[{"do":"report","video":"bit/tides","step":"stills","summary":"cv2 missing"},{"do":"autopilot","cmd":"resume","video":"bit/../x"},{"do":"run","step":"visuals","video":"bit/tides"}]\n```');
  assert.deepEqual(r.actions.map((a) => `${a.do} ${a.video}`), ['report bit/tides', 'run bit/tides']);
});
