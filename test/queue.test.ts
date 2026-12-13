import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  QueueStore, learnRates, newQueueId, planJobs, runQueue, summarizeQueue, timeLeft, estimateSeconds, DEFAULT_RATES,
  type Executor, type JobSpec, type QueueSpec,
  slotFor,
} from '../src/queue';
import {resolvePricing} from '../src/ledger';

const tmp = () => mkdtempSync(join(tmpdir(), 'queue-'));
const spec = (jobs: JobSpec[], id = 'q1'): QueueSpec => ({version: 1, id, createdAt: '2026-12-12T00:00:00Z', title: 't', channelRoot: '/tmp', options: {steps: []}, jobs});

/** Fake executor: each job "runs" for ms[job] and exits with codes[job] (default 0). Records start order and peak parallelism. */
const fake = (o: {ms?: Record<string, number>; codes?: Record<string, number>; hang?: string[]} = {}) => {
  const started: string[] = [];
  const args: Record<string, string[]> = {};
  let running = 0, peak = 0;
  const peakBySlot: Record<string, number> = {};
  const now: Record<string, number> = {};
  const exec: Executor = (job, ctx) => {
    started.push(job.id);
    args[job.id] = [...job.args, ...(job.paid && ctx.confirmPaid ? ['--confirm'] : [])];
    assert.equal(ctx.env.VP_QUEUE_JOB, `q1/${job.id}`);
    running++; peak = Math.max(peak, running);
    now[job.slot] = (now[job.slot] ?? 0) + 1; peakBySlot[job.slot] = Math.max(peakBySlot[job.slot] ?? 0, now[job.slot]);
    let kill = () => {};
    const done = new Promise<{code: number | null; tail?: string}>((res) => {
      const finish = (code: number | null) => { running--; now[job.slot]--; res({code, tail: code ? `boom ${job.id}` : undefined}); };
      if (o.hang?.includes(job.id)) { kill = () => finish(null); return; }
      setTimeout(() => finish(o.codes?.[job.id] ?? 0), o.ms?.[job.id] ?? 5);
    });
    return {pid: 1, done, kill: () => kill()};
  };
  return {exec, started, args, get peak() { return peak; }, peakBySlot};
};

test('plan: validate once per video, voice per language, stills and render after that language voice', () => {
  const jobs = planJobs({videos: [{slug: 'demo', langs: ['en', 'te']}], steps: ['validate', 'voice', 'stills', 'render'], mode: 'draft'});
  assert.deepEqual(jobs.map((j) => j.id), ['demo.validate', 'demo.en.voice', 'demo.en.stills', 'demo.en.render', 'demo.te.voice', 'demo.te.stills', 'demo.te.render']);
  const by = Object.fromEntries(jobs.map((j) => [j.id, j]));
  assert.deepEqual(by['demo.te.render'].after, ['demo.te.voice']);
  assert.deepEqual(by['demo.te.render'].args, ['render', 'demo', '--lang', 'te', '--draft']);
  assert.equal(by['demo.en.voice'].slot, 'light');
  // render only: depends on nothing; paid voice goes to the paid slot
  assert.deepEqual(planJobs({videos: [{slug: 'a', langs: ['en']}], steps: ['render']})[0].after, []);
  const paid = planJobs({videos: [{slug: 'a', langs: ['en']}], steps: ['voice'], finalVoice: true})[0];
  assert.deepEqual([paid.slot, paid.paid, paid.args.includes('--final')], ['paid', true, true]);
  assert.equal(planJobs({videos: [{slug: 'a', langs: ['en']}], steps: ['voice'], voiceProvider: 'google'})[0].paid, true);
  assert.equal(planJobs({videos: [{slug: 'a', langs: ['en']}], steps: ['voice'], voiceProvider: 'espeak'})[0].paid, undefined);
  assert.throws(() => planJobs({videos: [{slug: 'a', langs: ['en']}], steps: ['publish']}), /unknown step/);
  assert.throws(() => planJobs({videos: [{slug: 'a', langs: ['en']}, {slug: 'a', langs: ['en']}], steps: ['voice']}), /duplicate job/);
  assert.match(newQueueId(new Date('2026-12-12T01:02:03Z'), () => 0.5), /^20261212-0102-[0-9a-z]{4}$/);
});

test('runner: respects dependencies, queue-wide and per-slot limits; writes a status file per job', async () => {
  const dir = tmp();
  try {
    const store = new QueueStore(dir);
    const jobs = planJobs({videos: [{slug: 'a', langs: ['en', 'te', 'hi']}, {slug: 'b', langs: ['en']}], steps: ['validate', 'voice', 'stills', 'render']});
    store.create(spec(jobs));
    const f = fake();
    const sum = await runQueue(store, 'q1', {exec: f.exec, concurrency: 3, pollMs: 5});
    assert.equal(sum.counts.done, jobs.length);
    assert.ok(f.peak <= 3);
    assert.equal(f.peakBySlot.render, 1);
    assert.equal(f.peakBySlot.stills, 1);
    for (const j of jobs) {
      const at = f.started.indexOf(j.id);
      for (const d of j.after) assert.ok(f.started.indexOf(d) < at, `${d} before ${j.id}`);
      assert.ok(existsSync(join(dir, 'q1', 'jobs', `${j.id}.json`)));
    }
    assert.equal(existsSync(join(dir, 'q1', 'run.lock')), false, 'lock released');
    const v = store.read('q1');
    assert.equal(v.states['a.en.voice'].attempts, 1);
    assert.ok(v.states['a.en.voice'].seconds! >= 0);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('runner: a failure blocks its dependants only; --retry-failed resumes; automatic retries', async () => {
  const dir = tmp();
  try {
    const store = new QueueStore(dir);
    store.create(spec(planJobs({videos: [{slug: 'a', langs: ['en', 'te']}], steps: ['voice', 'render']})));
    const s1 = await runQueue(store, 'q1', {exec: fake({codes: {'a.en.voice': 1}}).exec, pollMs: 5});
    assert.deepEqual(s1.counts, {pending: 0, running: 0, done: 2, failed: 1, blocked: 1, held: 0});
    const v = store.read('q1');
    assert.equal(v.states['a.en.render'].reason, 'a.en.voice failed');
    assert.equal(v.states['a.en.voice'].reason, 'boom a.en.voice');
    // plain resume does not rerun failures; --retry-failed does, and done jobs are not rerun
    const again = fake();
    await runQueue(store, 'q1', {exec: again.exec, pollMs: 5});
    assert.deepEqual(again.started, []);
    const retry = fake();
    const s2 = await runQueue(store, 'q1', {exec: retry.exec, retryFailed: true, pollMs: 5});
    assert.deepEqual(retry.started, ['a.en.voice', 'a.en.render']);
    assert.equal(s2.counts.done, 4);
    assert.equal(store.read('q1').states['a.en.voice'].attempts, 2);
    // retries: 1 extra attempt
    store.create(spec([{id: 'x', slug: 'x', step: 'voice', args: ['voice', 'x'], after: [], slot: 'light'}], 'q2'));
    let n = 0;
    const flaky: Executor = () => ({done: Promise.resolve({code: n++ === 0 ? 1 : 0}), kill: () => {}});
    const s3 = await runQueue(store, 'q2', {exec: flaky, retries: 1, pollMs: 5});
    assert.equal(s3.counts.done, 1);
    assert.equal(store.read('q2').states.x.attempts, 2);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('runner: paid jobs are held without confirmation, run one at a time with --confirm', async () => {
  const dir = tmp();
  try {
    const store = new QueueStore(dir);
    store.create(spec(planJobs({videos: [{slug: 'a', langs: ['en', 'te', 'hi']}], steps: ['validate', 'voice', 'render'], finalVoice: true})));
    const f1 = fake();
    const s1 = await runQueue(store, 'q1', {exec: f1.exec, concurrency: 4, pollMs: 5});
    assert.equal(s1.counts.held, 3);
    assert.equal(s1.counts.blocked, 3, 'renders wait on held voice');
    assert.deepEqual(f1.started, ['a.validate']);
    const f2 = fake();
    const s2 = await runQueue(store, 'q1', {exec: f2.exec, concurrency: 4, confirmPaid: true, retryFailed: true, pollMs: 5});
    assert.equal(s2.counts.done, 7);
    assert.equal(f2.peakBySlot.paid, 1);
    assert.deepEqual(f2.args['a.te.voice'], ['voice', 'a', '--lang', 'te', '--final', '--confirm']);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('runner: stop request kills running jobs and puts them back to pending; resume finishes; stale running is reset', async () => {
  const dir = tmp();
  try {
    const store = new QueueStore(dir);
    store.create(spec(planJobs({videos: [{slug: 'a', langs: ['en']}], steps: ['voice', 'render']})));
    const f = fake({hang: ['a.en.render']});
    const run = runQueue(store, 'q1', {exec: f.exec, pollMs: 5, onEvent: (e) => { if (e.type === 'start' && e.job === 'a.en.render') setTimeout(() => store.requestStop('q1'), 10); }});
    assert.throws(() => store.lock('q1'), /already running/);
    const s = await run;
    assert.equal(s.stopped, true);
    assert.equal(store.read('q1').states['a.en.render'].status, 'pending');
    assert.equal(store.read('q1').states['a.en.render'].attempts, 0);
    // a crashed runner leaves "running" + a dead pid lock: both recover
    store.writeState('q1', {id: 'a.en.render', status: 'running', attempts: 1, pid: 999999});
    writeFileSync(join(dir, 'q1', 'run.lock'), JSON.stringify({pid: 999999, startedAt: 'x', host: (await import('node:os')).hostname()}));
    const s2 = await runQueue(store, 'q1', {exec: fake().exec, pollMs: 5});
    assert.equal(s2.counts.done, 2);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('store: ids are validated (no path tricks); latest; remove refuses a running queue', () => {
  const dir = tmp();
  try {
    const store = new QueueStore(dir);
    assert.throws(() => store.dir('../x'), /bad queue id/);
    assert.throws(() => store.logFile('q', '../../etc'), /bad job id/);
    store.create(spec([], '20261201-0000-aaaa'));
    store.create(spec([], '20261202-0000-aaaa'));
    assert.equal(store.latest(), '20261202-0000-aaaa');
    assert.throws(() => store.create(spec([], '20261202-0000-aaaa')), /exists/);
    const unlock = store.lock('20261201-0000-aaaa');
    assert.throws(() => store.remove('20261201-0000-aaaa'), /running/);
    unlock();
    store.remove('20261201-0000-aaaa');
    assert.deepEqual(store.ids(), ['20261202-0000-aaaa']);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('estimates: learned from queue history first, then ledger, else defaults; time left is bounded by the busiest slot', () => {
  const job = (id: string, step: string, extra: Partial<JobSpec> = {}): JobSpec => ({id, slug: 'a', step, args: [step], after: [], slot: step === 'render' ? 'render' : 'light', ...extra});
  assert.equal(learnRates([]).render.final, DEFAULT_RATES.render.final);
  const ledger = [{at: '2026-12-01T00:00:00Z', provider: 'render', kind: 'render', slug: 'a', scene: 'final', seconds: 60, videoS: 60}];
  assert.equal(learnRates(ledger).render.final, 1);
  const past = [{spec: job('r', 'render'), state: {id: 'r', status: 'done' as const, attempts: 1, seconds: 120}, scenes: 10, videoS: 60}];
  assert.equal(learnRates(ledger, past).render.final, 2);
  assert.equal(learnRates([], [{spec: job('s', 'stills'), state: {id: 's', status: 'done', attempts: 1, seconds: 30}, scenes: 10}]).perScene.stills, 3);
  assert.equal(estimateSeconds(job('r', 'render', {args: ['render', '--draft']}), {scenes: 10, videoS: 100}, DEFAULT_RATES), 40);
  const q = {jobs: [job('r1', 'render', {estimate: {seconds: 100}}), job('r2', 'render', {estimate: {seconds: 100}}), job('v', 'voice', {estimate: {seconds: 10}}), job('x', 'custom')],
    states: {r1: {id: 'r1', status: 'pending' as const, attempts: 0}, r2: {id: 'r2', status: 'pending' as const, attempts: 0}, v: {id: 'v', status: 'done' as const, attempts: 1}, x: {id: 'x', status: 'pending' as const, attempts: 0}}};
  assert.deepEqual(timeLeft(q, {render: 1, light: 4}, 4), {seconds: 200, unknown: 1});
});

test('summary: spend per job comes from ledger lines tagged with the job', () => {
  const view = {...spec([{id: 'a.en.voice', slug: 'a', lang: 'en', step: 'voice', args: [], after: [], slot: 'paid', paid: true, estimate: {usd: 1}}]), states: {'a.en.voice': {id: 'a.en.voice', status: 'done' as const, attempts: 1, seconds: 12}}};
  const ledger = [{at: '2026-12-12T00:00:00Z', provider: 'elevenlabs', kind: 'voice', slug: 'a', credits: 1000, job: 'q1/a.en.voice'}, {at: '2026-12-12T00:00:00Z', provider: 'elevenlabs', kind: 'voice', slug: 'a', credits: 5000, job: 'other/a.en.voice'}];
  const s = summarizeQueue(view, ledger, resolvePricing({}, {}));
  assert.equal(s.credits, 1000);
  assert.ok(Math.abs(s.usd - 0.08) < 1e-9);
  assert.equal(s.plannedUsd, 0);
  assert.equal(s.spentSeconds, 12);
});

/* ---------- through the CLI: a real queue in a throwaway channel (validate steps only: no browser, no voice) ---------- */
const VP = fileURLToPath(new URL('../cli/vp.mjs', import.meta.url));
const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
test('CLI: vp queue add --all --run, status --json, list; paid and missing videos stop before queueing', () => {
  const dir = tmp();
  try {
    writeFileSync(join(dir, 'channel.yaml'), `version: 1\nname: Test\nlanguages: [en]\nremotion:\n  registry: ${join(FIX, 'registry.ts')}\n`);
    for (const slug of ['one', 'two']) {
      mkdirSync(join(dir, 'videos', slug), {recursive: true});
      writeFileSync(join(dir, 'videos', slug, 'storyboard.json'), JSON.stringify({version: 1, meta: {slug, title: {en: 'T'}, ground: 'ink', langs: ['en']}, scenes: [{id: 's1', component: 'Title', narration: {en: 'Hello there.'}, props: {title: 'Hi'}}]}));
    }
    const vp = (...a: string[]) => spawnSync(process.execPath, [VP, ...a], {cwd: dir, encoding: 'utf8', env: {...process.env, VP_BIN: VP}});
    const add = vp('queue', 'add', '--all', '--steps', 'validate', '--run');
    assert.equal(add.status, 0, add.stdout + add.stderr);
    assert.match(add.stdout, /2\/2 done/);
    const st = JSON.parse(vp('queue', 'status', '--json').stdout);
    assert.deepEqual(st.jobs.map((j: {id: string; status: string}) => `${j.id}:${j.status}`), ['one.validate:done', 'two.validate:done']);
    assert.match(readFileSync(join(dir, 'out', 'queue', st.id, 'logs', 'one.validate.log'), 'utf8'), /OK/);
    assert.match(vp('queue', 'list').stdout, /finished/);
    // a paid queue for an unapproved storyboard stops before queueing
    const paid = vp('queue', 'add', 'one', '--steps', 'voice', '--final-voice', '--provider', 'elevenlabs');
    assert.equal(paid.status, 1);
    assert.match(paid.stdout, /STOP|not queued/);
    const bad = vp('queue', 'add', 'nope');
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /STOP  nope: no videos\/nope\/storyboard.json/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('slots hold across runners: two queues in one channel never render at once; job meta is kept', async () => {
  const root = tmp();
  const store = new QueueStore(root);
  store.create(spec([{id: 'a.render', slug: 'a', step: 'render', args: ['render', 'a'], after: [], slot: 'render'}], 'qa1'));
  store.create(spec([{id: 'b.render', slug: 'b', step: 'render', args: ['render', 'b'], after: [], slot: 'render'}, {id: 'b.check', slug: 'b', step: 'check', args: ['check', 'b'], after: [], slot: 'light'}], 'qb1'));
  let now = 0, peak = 0;
  const order: string[] = [];
  const exec: Executor = (job) => {
    now += job.slot === 'render' ? 1 : 0; peak = Math.max(peak, now); order.push(job.id);
    return {done: new Promise((res) => setTimeout(() => { if (job.slot === 'render') now--; res({code: 0, meta: {session: `s-${job.id}`}}); }, 120)), kill: () => {}};
  };
  const [x, y] = await Promise.all([runQueue(store, 'qa1', {exec, pollMs: 20}), runQueue(store, 'qb1', {exec, pollMs: 20})]);
  assert.equal(peak, 1, 'one render at a time across both queues');
  assert.equal(x.counts.done + y.counts.done, 3);
  assert.ok(order.indexOf('b.check') < 2, 'light work does not wait behind the other queue\'s render');
  assert.equal(store.read('qa1').states['a.render'].meta?.session, 's-a.render');
  assert.equal(store.leaseSlot('render', 1) !== null, true, 'leases are released at the end');
  rmSync(root, {recursive: true});
});

test('slotFor: one vp command to its slot', () => {
  assert.equal(slotFor(['render', 'x', '--draft']), 'render');
  assert.equal(slotFor(['qa', 'x']), 'render');
  assert.equal(slotFor(['stills', 'x']), 'stills');
  assert.equal(slotFor(['shorts', 'x', '--render']), 'render');
  assert.equal(slotFor(['voice', 'x']), 'light');
  assert.equal(slotFor(['voice', 'x', '--final']), 'paid');
  assert.equal(slotFor(['queue', 'add', 'x', '--run']), 'light');
  assert.equal(slotFor(['check', 'x']), 'light');
});
