/** Where work runs: channel.yaml `run:` routing (src/run), the routed executor (cli/run-exec.ts), the cloud worker. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Run} from '../src/run/config';
import {cloudRunPlan, decodeJob, describeRoutes, routeJob, SYNC_EXCLUDE} from '../src/run/route';
import {routedExecutor, runConfigAt} from '../cli/run-exec';
import type {Executor} from '../src/queue';

const repo = fileURLToPath(new URL('..', import.meta.url));
const cfg = Run.parse({
  where: {render: 'cloud', stills: 'cloud', qa: 'box', visuals: 'box', agent: 'box'},
  targets: {
    cloud: {kind: 'cloudrun', project: 'p', region: 'asia-south1', bucket: 'gs://b/studio'},
    box: {kind: 'command', command: ['ssh', 'box']},
  },
});

test('routing: local unless named; step, then vp command, then default', () => {
  assert.deepEqual(routeJob({kind: 'vp', args: ['render', 'x'], step: 'render'}), {name: 'local'}, 'no run: section');
  assert.equal(routeJob({kind: 'vp', args: ['render', 'x', '--lang', 'te'], step: 'render'}, cfg).name, 'cloud');
  assert.equal(routeJob({args: ['@studio-vp', 'stills', 'x'], step: 'Make stills'}, cfg).name, 'cloud', "the studio's own vp marker");
  assert.equal(routeJob({kind: 'vp', args: ['voice', 'x'], step: 'voice'}, cfg).name, 'local');
  assert.equal(routeJob({kind: 'vp', args: ['qa', 'x'], step: 'check'}, cfg).name, 'box');
  assert.equal(routeJob({kind: 'vp', args: ['voice', 'x'], step: 'voice'}, Run.parse({default: 'box', targets: cfg.targets})).name, 'box');
  assert.throws(() => routeJob({kind: 'vp', args: ['render'], step: 'render'}, Run.parse({where: {render: 'gpu'}})), /target "gpu", which run.targets does not define/);
});

test('routing: agent runs stay local unless a command target accepts them; sessions never leave', () => {
  const r1 = routeJob({kind: 'claude', args: ['-p', 'x'], step: 'visuals'}, cfg);
  assert.equal(r1.name, 'local', 'box has agents: false');
  assert.match('reason' in r1 ? r1.reason! : '', /agents: true/);
  const open = Run.parse({...cfg, targets: {...cfg.targets, box: {kind: 'command', command: ['ssh', 'box'], agents: true}}});
  assert.equal(routeJob({kind: 'claude', args: ['-p', 'x'], step: 'visuals'}, open).name, 'box');
  assert.equal(routeJob({kind: 'claude', args: ['-p', 'x', '--resume', 'abc'], step: 'visuals'}, open).name, 'local', 'a resumed lead session');
  const cloudAgents = Run.parse({where: {agent: 'cloud'}, targets: cfg.targets});
  assert.match((routeJob({kind: 'claude', args: ['-p'], step: 'script'}, cloudAgents) as {reason: string}).reason, /Cloud Run runs vp work only/);
  assert.deepEqual(describeRoutes([{id: 'a.render', kind: 'vp', args: ['render', 'a'], step: 'render'}], cfg), [{job: 'a.render', where: 'cloud'}]);
});

test('channel.yaml run: parses with the channel; Cloud Run plan uploads, runs and downloads without secrets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'run-'));
  writeFileSync(join(dir, 'channel.yaml'), 'version: 1\nname: T\nlanguages: [en]\nrun:\n  where: {render: cloud}\n  targets:\n    cloud: {kind: cloudrun, project: p, region: asia-south1, bucket: "gs://b/studio"}\n');
  const run = runConfigAt(dir)!;
  assert.equal(run.where.render, 'cloud');
  assert.equal(run.targets.cloud.kind, 'cloudrun');
  writeFileSync(join(dir, 'channel.yaml'), 'version: 1\nname: T\nlanguages: [en]\n');
  assert.equal(runConfigAt(dir), undefined, 'no section: everything local');
  rmSync(dir, {recursive: true});

  const plan = cloudRunPlan({target: Run.parse(cfg).targets.cloud as any, root: '/ch', channel: 'mych', job: {id: 'a.render', args: ['@studio-vp', 'render', 'a', '--lang', 'en,te']}});
  assert.equal(plan.prefix, 'gs://b/studio/mych');
  assert.deepEqual(plan.steps[0].cmd.slice(0, 5), ['gcloud', 'storage', 'rsync', '/ch', 'gs://b/studio/mych']);
  const env = plan.steps[1].cmd.find((a) => a.startsWith('--update-env-vars='))!;
  assert.ok(!env.slice(18).includes(','), 'no commas: gcloud splits env vars on them');
  assert.deepEqual(decodeJob(env.split('VP_JOB_B64=')[1]), {id: 'a.render', args: ['render', 'a', '--lang', 'en,te'], prefix: 'gs://b/studio/mych'});
  assert.ok(plan.steps[1].cmd.includes('--wait'));
  const ex = new RegExp(SYNC_EXCLUDE);
  for (const f of ['node_modules/x/y.js', '.git/HEAD', 'out/queue/q1/queue.json', '.env', 'sub/.env', '.env.local', '.DS_Store']) assert.ok(ex.test(f), `excluded: ${f}`);
  for (const f of ['videos/a/storyboard.json', 'out/a/en/a-en.mp4', 'public/voice/a/en/s1.wav', 'environment.md']) assert.ok(!ex.test(f), `kept: ${f}`);
  // The worker's own list (rsync patterns) names the same things.
  const worker = readFileSync(join(repo, 'worker', 'entry.mjs'), 'utf8');
  for (const p of ["'node_modules/'", "'.git/'", "'out/queue/'", "'.env'", "'.env.*'", "'.DS_Store'"]) assert.ok(worker.includes(p), `worker excludes ${p}`);
});

const localNever: Executor = () => { throw new Error('local executor must not run'); };
const waitLog = async (r: ReturnType<Executor>) => r.done;

test('executor: a command target gets the job and its result is the job result', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cmd-'));
  const script = join(dir, 'remote.mjs');
  writeFileSync(script, "const j = JSON.parse(process.env.VP_JOB_JSON); console.log('remote got', j.id, process.argv.slice(2).join(' '), process.env.VP_RUN_TARGET); process.exit(j.args.includes('--fail') ? 3 : 0);\n");
  const run = Run.parse({default: 'box', targets: {box: {kind: 'command', command: [process.execPath, script]}}});
  const exec = routedExecutor(localNever, {config: () => run});
  const log = join(dir, 'job.log');
  const ok = await waitLog(exec({id: 'v.render', slug: 'v', step: 'render', args: ['render', 'v'], after: [], slot: 'render'}, {root: dir, log, env: {}, confirmPaid: false}));
  assert.equal(ok.code, 0);
  assert.match(readFileSync(log, 'utf8'), /remote got v\.render render v box/);
  const bad = await waitLog(exec({id: 'v.qa', slug: 'v', step: 'qa', args: ['qa', 'v', '--fail'], after: [], slot: 'light'}, {root: dir, log, env: {}, confirmPaid: false}));
  assert.equal(bad.code, 3);
  // Unknown target: the job fails with the reason, nothing runs.
  const broken = routedExecutor(localNever, {config: () => Run.parse({default: 'nope'})});
  const r = await waitLog(broken({id: 'x', slug: 'x', step: 'render', args: ['render'], after: [], slot: 'render'}, {root: dir, log, env: {}, confirmPaid: false}));
  assert.equal(r.code, 1);
  assert.match(r.tail!, /target "nope"/);
  // Agent run with a command target that does not accept agents: the local executor runs it.
  let localRan = false;
  const mixed = routedExecutor(() => { localRan = true; return {done: Promise.resolve({code: 0}), kill: () => {}}; }, {config: () => run});
  await waitLog(mixed({id: 'v.script', slug: 'v', step: 'script', kind: 'claude', args: ['-p', 'x'], after: [], slot: 'claude'}, {root: dir, log, env: {}, confirmPaid: false}));
  assert.ok(localRan);
  assert.match(readFileSync(log, 'utf8'), /runs on this computer: box: agent runs stay local/);
  rmSync(dir, {recursive: true});
});

const hasRsync = spawnSync('rsync', ['--version']).status === 0;
test('Cloud Run flow end to end: upload, the real worker runs vp, results and its log come back (fake gcloud, bucket = a folder)', {skip: process.platform === 'win32' || !hasRsync ? 'needs rsync and a POSIX shell' : false}, async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'cloud-'));
  // The worker's folder sits inside this checkout so the example channel finds react etc. in its node_modules
  // (the real worker runs npm ci in the channel instead).
  const work = mkdtempSync(join(repo, 'examples', '.cloud-work-'));
  const bucket = join(tmp, 'bucket'), bin = join(tmp, 'bin'), root = join(tmp, 'mych');
  for (const d of [bucket, bin]) mkdirSync(d, {recursive: true});
  cpSync(join(repo, 'examples', 'minimal'), root, {recursive: true, filter: (s) => !/node_modules|[\\/]out[\\/]/.test(s)});
  writeFileSync(join(root, '.env'), 'SECRET=never-uploaded\n');
  // `vp` inside the "container" = this checkout's vp.
  writeFileSync(join(bin, 'vp'), `#!/bin/sh\nexec "${process.execPath}" "${join(repo, 'cli', 'vp.mjs')}" "$@"\n`);
  // Fake gcloud: gs://b/<path> is <bucket>/<path>; "run jobs execute" runs the real worker entry with the bucket as its volume.
  writeFileSync(join(bin, 'gcloud'), `#!/usr/bin/env node
const {spawnSync} = require('node:child_process'); const fs = require('node:fs'); const path = require('node:path');
const a = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(join(tmp, 'calls.log'))}, a.join(' ') + '\\n');
const local = (p) => p.startsWith('gs://') ? path.join(${JSON.stringify(bucket)}, p.replace(/^gs:\\/\\/[^/]+\\/?/, '')) : p;
if (a[0] === 'storage' && a[1] === 'rsync') {
  const ex = new RegExp(a.find((x) => x.startsWith('--exclude=')).slice(10));
  const from = local(a[2]), to = local(a[3]);
  const walk = (d, rel = '') => fs.readdirSync(d, {withFileTypes: true}).flatMap((e) => { const r = rel ? rel + '/' + e.name : e.name; return e.isDirectory() ? walk(path.join(d, e.name), r) : [r]; });
  for (const r of walk(from)) { if (ex.test(r)) continue; fs.mkdirSync(path.dirname(path.join(to, r)), {recursive: true}); fs.copyFileSync(path.join(from, r), path.join(to, r)); }
  process.exit(0);
}
if (a[0] === 'run' && a[1] === 'jobs' && a[2] === 'execute') {
  const b64 = a.find((x) => x.startsWith('--update-env-vars=')).split('VP_JOB_B64=')[1];
  const r = spawnSync(process.execPath, [${JSON.stringify(join(repo, 'worker', 'entry.mjs'))}], {stdio: 'inherit', env: {...process.env, VP_JOB_B64: b64, VP_WS_MOUNT: ${JSON.stringify(join(bucket))}, VP_WORK: ${JSON.stringify(work)}}});
  process.exit(r.status ?? 1);
}
process.exit(9);
`);
  chmodSync(join(bin, 'vp'), 0o755); chmodSync(join(bin, 'gcloud'), 0o755);
  const run = Run.parse({where: {validate: 'cloud'}, targets: {cloud: {kind: 'cloudrun', project: 'p', region: 'asia-south1', bucket: 'gs://b/studio', gcloud: join(bin, 'gcloud')}}});
  const exec = routedExecutor(localNever, {config: () => run, channelId: () => 'mych'});
  const log = join(tmp, 'job.log');
  const PATH = `${bin}:${process.env.PATH}`;
  const old = process.env.PATH; process.env.PATH = PATH;
  try {
    const r = await exec({id: 'hello.validate', slug: 'hello', step: 'validate', args: ['validate', 'hello'], after: [], slot: 'light'}, {root, log, env: {}, confirmPaid: false}).done;
    const text = readFileSync(log, 'utf8');
    assert.equal(r.code, 0, text);
    assert.match(text, /upload channel to gs:\/\/b\/studio\/mych/);
    assert.match(text, /run on Cloud Run job vp-worker \(asia-south1\)/);
    assert.match(text, /=== worker log \(cloud\)/);
    assert.ok(existsSync(join(bucket, 'studio', 'mych', 'channel.yaml')), 'channel uploaded');
    assert.ok(!existsSync(join(bucket, 'studio', 'mych', '.env')), '.env never uploaded');
    assert.ok(existsSync(join(root, 'out', 'remote-logs', 'hello.validate.log')), "worker's log came back");
    assert.match(readFileSync(join(tmp, 'calls.log'), 'utf8'), /run jobs execute vp-worker --project=p --region=asia-south1 --wait/);
  } finally { process.env.PATH = old; rmSync(tmp, {recursive: true}); rmSync(work, {recursive: true, force: true}); }
});
