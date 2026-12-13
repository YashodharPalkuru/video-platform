/**
 * Runs each queue job where channel.yaml `run:` says (src/run): this computer (the normal executor, unchanged), a
 * Google Cloud Run job, or a command of the owner's. Wraps any Executor, so `vp queue` and `vp studio` both get it.
 * With no `run:` section every job runs locally, exactly as before.
 */
import {spawn, type ChildProcess} from 'node:child_process';
import {appendFileSync, createWriteStream, existsSync, readFileSync} from 'node:fs';
import {basename, join} from 'node:path';
import {parse} from 'yaml';
import type {Executor, ExecResult} from '../src/queue';
import {Channel} from '../src/schema/channel';
import {cloudRunPlan, routeJob} from '../src/run/route';
import type {RunConfig} from '../src/run/config';
import {stopTree} from '../src/host/os';
import {failureReason} from './queue-exec';

/** channel.yaml `run:` at a channel root (undefined: no file, or nothing but the defaults). */
export const runConfigAt = (root: string): RunConfig | undefined => {
  const f = ['channel.yaml', 'channel.yml'].map((x) => join(root, x)).find(existsSync);
  if (!f) return undefined;
  const r = Channel.safeParse(parse(readFileSync(f, 'utf8')));
  if (!r.success) return undefined;
  const run = (r.data as unknown as {run?: RunConfig}).run;
  return run && (run.default !== 'local' || Object.keys(run.where).length) ? run : undefined;
};

/** Run commands one after another into the job log; the result is the `main` step's exit code. */
const sequence = (steps: {label: string; cmd: string[]; env?: NodeJS.ProcessEnv; main?: boolean; always?: boolean}[], cwd: string, log: string, after?: () => void) => {
  const out = createWriteStream(log, {flags: 'a'});
  let current: ChildProcess | undefined;
  let stopped = false;
  let tail = '';
  const done = (async (): Promise<ExecResult> => {
    let code: number | null = 0;
    for (const s of steps) {
      if ((stopped || code !== 0) && !s.always) continue;
      out.write(`\n=== ${new Date().toISOString()} ${s.label}\n`);
      const c = await new Promise<number | null>((res) => {
        const ch = spawn(s.cmd[0], s.cmd.slice(1), {cwd, env: s.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe']});
        current = ch;
        const keep = (b: Buffer) => { out.write(b); tail = (tail + b.toString()).slice(-4000); };
        ch.stdout!.on('data', keep); ch.stderr!.on('data', keep);
        ch.on('error', (e) => { keep(Buffer.from(`${e.message}\n`)); res(-1); });
        ch.on('close', (x) => res(x));
      });
      out.write(`=== exit ${c}\n`);
      if (s.main || c !== 0) code = code === 0 ? c : code;
    }
    try { after?.(); } catch { /* the result matters more */ }
    await new Promise<void>((r) => out.end(r));
    return {code: stopped ? (code === 0 ? 1 : code) : code, tail: failureReason(tail)};
  })();
  return {done, kill: () => { stopped = true; if (current) stopTree(current, 'SIGTERM'); }};
};

export const routedExecutor = (local: Executor, o: {config?: (root: string) => RunConfig | undefined; channelId?: (root: string) => string} = {}): Executor => (job, ctx) => {
  const cfg = (o.config ?? runConfigAt)(ctx.root);
  let route;
  try { route = routeJob(job, cfg); }
  catch (e) { appendFileSync(ctx.log, `\n${(e as Error).message}\n`); return {done: Promise.resolve({code: 1, tail: (e as Error).message}), kill: () => {}}; }
  if (!('target' in route)) {
    if ('reason' in route && route.reason) appendFileSync(ctx.log, `\n=== runs on this computer: ${route.reason}\n`);
    return local(job, ctx);
  }
  const t = route.target;
  const args = [...job.args, ...(job.paid && ctx.confirmPaid ? ['--confirm'] : [])];
  if (t.kind === 'command') {
    const body = JSON.stringify({id: job.id, kind: job.kind ?? 'vp', agent: (job as {agent?: string}).agent, slug: job.slug, lang: job.lang, step: job.step, args, root: ctx.root});
    const env = {...process.env, ...ctx.env, VP_JOB_JSON: body, VP_JOB_B64: Buffer.from(body).toString('base64'), VP_RUN_TARGET: route.name};
    const vpArgs = job.kind && job.kind !== 'vp' ? [] : args[0] === '@studio-vp' ? args.slice(1) : args;
    return sequence([{label: `on ${route.name}: ${[...t.command, ...vpArgs].join(' ')}`, cmd: [...t.command, ...vpArgs], env, main: true}], ctx.root, ctx.log);
  }
  const channel = (o.channelId ?? basename)(ctx.root);
  const plan = cloudRunPlan({target: t, root: ctx.root, channel, job: {id: job.id, args}});
  const [up, run, down] = plan.steps;
  // The worker writes its own log next to the results; it comes back with them and joins this job's log.
  const remoteLog = join(ctx.root, 'out', 'remote-logs', `${job.id}.log`);
  return sequence([{...up}, {...run, main: true}, {...down, always: true}], ctx.root, ctx.log, () => {
    if (existsSync(remoteLog)) appendFileSync(ctx.log, `\n=== worker log (${route.name})\n${readFileSync(remoteLog, 'utf8')}`);
  });
};
