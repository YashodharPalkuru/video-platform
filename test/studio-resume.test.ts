import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MAX_RESUMES, resumable, resumeArgs, Tools} from '../cli/studio-tools';
import {waitForIdle} from '../src/studio/deploy';
import type {Channel} from '../src/schema/channel';

/** A channel folder with a jobs folder, and a platform whose vp.mjs only exits (so resumed jobs end at once). */
const setup = () => {
  const root = mkdtempSync(join(tmpdir(), 'vp-resume-')), platform = mkdtempSync(join(tmpdir(), 'vp-plat-'));
  mkdirSync(join(platform, 'cli'), {recursive: true});
  writeFileSync(join(platform, 'cli', 'vp.mjs'), 'process.exit(0)\n');
  const jobs = join(root, 'out', 'studio', 'jobs');
  mkdirSync(jobs, {recursive: true});
  const ch = {paths: {out: 'out', videos: 'videos'}} as unknown as Channel;
  const left = (id: string, label: string, args: string[], extra: object = {}, startedAt = new Date().toISOString()) =>
    writeFileSync(join(jobs, `${id}.json`), JSON.stringify({id, channel: 'c', slug: 'v', label, command: `vp ${args.join(' ')}`, args, status: 'running', queuedAt: startedAt, startedAt, ...extra}));
  const rec = (id: string) => JSON.parse(readFileSync(join(jobs, `${id}.json`), 'utf8'));
  return {root, platform, jobs, ch, left, rec, done: () => { rmSync(root, {recursive: true, force: true}); rmSync(platform, {recursive: true, force: true}); }};
};

test('resume: only free steps that make files again run again by themselves', () => {
  assert.ok(resumable(['explainer', 'build', 'v']));
  assert.ok(resumable(['explainer', 'scenes', 'v']));
  assert.ok(resumable(['explainer', 'previews', 'v']));
  for (const a of [['explainer', 'voice', 'v', '--confirm'], ['explainer', 'images', 'v'], ['explainer', 'audit', 'v'], ['publish', 'v', '--upload'], ['explainer', 'music', 'v']]) assert.ok(!resumable(a), a.join(' '));
});

test('resume: a scene render skips what the first run finished; --since stays the first run\'s start', () => {
  assert.deepEqual(resumeArgs(['explainer', 'scenes', 'v'], 'T1'), ['explainer', 'scenes', 'v', '--since', 'T1']);
  assert.deepEqual(resumeArgs(['explainer', 'scenes', 'v', '--since', 'T0', '--only', 'a'], 'T1'), ['explainer', 'scenes', 'v', '--only', 'a', '--since', 'T0']);
  assert.deepEqual(resumeArgs(['explainer', 'build', 'v'], 'T1'), ['explainer', 'build', 'v']);
});

test('resume: after a restart, jobs left running are marked stopped; builds and renders start again, paid steps wait for Retry', async () => {
  const s = setup();
  try {
    s.left('v.1-build', 'Build the video', ['explainer', 'build', 'v']);
    s.left('v.2-scenes', 'Render 3D scenes', ['explainer', 'scenes', 'v'], {}, '2026-12-21T04:00:00.000Z');
    s.left('v.3-voice', 'Full voice', ['explainer', 'voice', 'v', '--confirm']);
    const tools = new Tools({platform: s.platform});
    const out = tools.resume({channel: 'c', root: s.root, ch: s.ch, now: new Date('2026-12-21T05:00:00.000Z')});
    // The scene render goes first: a build refuses to start while a feeding step runs, so the build waits for Retry.
    assert.deepEqual(out.map((r) => [r.old.label, !!r.job]), [['Render 3D scenes', true], ['Full voice', false], ['Build the video', false]]);
    assert.match(out[2].error!, /wait until "Render 3D scenes" finishes/);
    const scenes = out[0].job!;
    assert.equal(s.rec('v.2-scenes').status, 'stopped'); assert.equal(s.rec('v.2-scenes').interrupted, true); assert.equal(s.rec('v.2-scenes').resumedAs, scenes.id);
    assert.deepEqual(s.rec(scenes.id).args.slice(-2), ['--since', '2026-12-21T04:00:00.000Z']);
    assert.equal(s.rec(scenes.id).resumes, 1);
    assert.equal(s.rec('v.3-voice').status, 'stopped', 'the paid voice is never run again by itself');
    assert.ok(tools.list(s.root, s.ch, 'v').find((j) => j.id === 'v.3-voice')!.retry, 'it offers Retry');
    await new Promise((r) => setTimeout(r, 400));
  } finally { s.done(); }
});

test('resume: a job is not resumed forever, and old leftovers are only marked stopped', () => {
  const s = setup();
  try {
    s.left('v.1-build', 'Build the video', ['explainer', 'build', 'v'], {resumes: MAX_RESUMES});
    s.left('v.2-prev', 'Shot previews', ['explainer', 'previews', 'v'], {}, '2026-12-01T00:00:00.000Z');
    const out = new Tools({platform: s.platform}).resume({channel: 'c', root: s.root, ch: s.ch, now: new Date('2026-12-21T05:00:00.000Z')});
    assert.ok(out.every((r) => !r.job));
    assert.match(out.find((r) => r.old.label === 'Build the video')!.error!, /resumed 3 times/);
    assert.equal(s.rec('v.2-prev').status, 'stopped');
    assert.equal(out.find((r) => r.old.label === 'Shot previews')!.late, true, 'a leftover from days ago does not wake the chat');
  } finally { s.done(); }
});

test('deploy: waits while the studio works, gives up after the wait, says what it waits for', async () => {
  let t = 0, said: string[] = [];
  const states = ['1 job', '1 job', null];
  const idle = await waitForIdle(async () => states.shift() ?? null, {maxMs: 600_000, everyMs: 15_000, sleep: async (ms) => { t += ms; }, now: () => t, say: (x) => said.push(x)});
  assert.deepEqual([idle.idle, idle.waitedMs], [true, 30_000]);
  assert.equal(said.length, 1, 'one line per change, not one per poll');
  t = 0; said = [];
  const busy = await waitForIdle(async () => 'Claude, 1 job', {maxMs: 60_000, everyMs: 15_000, sleep: async (ms) => { t += ms; }, now: () => t});
  assert.deepEqual([busy.idle, busy.working, busy.waitedMs], [false, 'Claude, 1 job', 60_000]);
});
