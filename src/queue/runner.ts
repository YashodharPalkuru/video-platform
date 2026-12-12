/**
 * Queue runner: starts ready jobs within the limits, records every state change, resumes after a crash.
 * How a job runs is injected (Executor): the CLI spawns `vp`, tests use a fake. Node only.
 */
import type {QueueStore} from './store';
import {DEFAULT_LIMITS, type JobSpec, type JobState, type QueueView} from './types';

export type ExecResult = {code: number | null; tail?: string; meta?: JobState['meta']};
export type Running = {pid?: number; done: Promise<ExecResult>; kill: () => void};
/** Start one job. `log` is the job's log file; `env` must reach the command (VP_QUEUE_JOB for the ledger). */
export type Executor = (job: JobSpec, ctx: {root: string; log: string; env: Record<string, string>; confirmPaid: boolean}) => Running;

export type RunEvent =
  | {type: 'start'; job: string}
  | {type: 'end'; job: string; status: JobState['status']; seconds?: number}
  | {type: 'skip'; job: string; status: 'blocked' | 'held'; reason: string}
  | {type: 'stop'; reason: string};

export type RunOptions = {
  exec: Executor;
  /** Most jobs at once (default 2). */
  concurrency?: number;
  /** Per-slot limits over DEFAULT_LIMITS. */
  limits?: Record<string, number>;
  /** Run paid jobs (adds --confirm to their command). Without it they are held. */
  confirmPaid?: boolean;
  /** Put failed and blocked jobs back in line. */
  retryFailed?: boolean;
  /** Extra automatic attempts per job after a failure (default 0: failures are usually real). */
  retries?: number;
  onEvent?: (e: RunEvent) => void;
  /** Poll interval for stop requests, ms. */
  pollMs?: number;
  now?: () => Date;
};

export type RunSummary = {id: string; counts: Record<JobState['status'], number>; stopped: boolean};

export const countStates = (v: Pick<QueueView, 'jobs' | 'states'>) => {
  const counts: RunSummary['counts'] = {pending: 0, running: 0, done: 0, failed: 0, blocked: 0, held: 0};
  for (const j of v.jobs) counts[v.states[j.id]?.status ?? 'pending']++;
  return counts;
};

export const runQueue = async (store: QueueStore, id: string, o: RunOptions): Promise<RunSummary> => {
  const unlock = store.lock(id);
  const now = o.now ?? (() => new Date());
  const limits = {...DEFAULT_LIMITS, ...o.limits};
  const max = Math.max(1, o.concurrency ?? 2);
  const emit = o.onEvent ?? (() => {});
  const view = store.read(id);
  const byId = new Map(view.jobs.map((j) => [j.id, j]));
  const st = view.states;
  const save = (s: JobState) => { st[s.id] = s; store.writeState(id, s); };

  // resume: whatever a dead runner left "running" starts again; held jobs get another chance; optionally retry failures
  for (const j of view.jobs) {
    const s = st[j.id];
    if (s.status === 'running' || s.status === 'held' || (o.retryFailed && (s.status === 'failed' || s.status === 'blocked')))
      save({id: j.id, status: 'pending', attempts: s.attempts});
  }

  const active = new Map<string, Running>();
  const leases = new Map<string, () => void>();
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  let stopped = false;
  const stop = (reason: string) => {
    if (stopped) return;
    stopped = true;
    emit({type: 'stop', reason});
    for (const r of active.values()) r.kill();
  };
  const onSignal = () => stop('interrupted');
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  const poll = setInterval(() => { if (store.stopRequested(id)) stop('stop requested'); }, o.pollMs ?? 1000);

  try {
    const inflight = new Set<Promise<void>>();
    for (;;) {
      if (!stopped && store.stopRequested(id)) stop('stop requested');
      // settle what can no longer run
      let changed = true;
      while (changed) {
        changed = false;
        for (const j of view.jobs) {
          if (st[j.id].status !== 'pending') continue;
          const bad = j.after.find((d) => ['failed', 'blocked', 'held'].includes(st[d]?.status));
          if (bad) {
            const reason = `${bad} ${st[bad].status}`;
            save({...st[j.id], status: 'blocked', reason}); emit({type: 'skip', job: j.id, status: 'blocked', reason}); changed = true;
          } else if (j.paid && !o.confirmPaid && j.after.every((d) => st[d]?.status === 'done')) {
            const reason = 'paid: run with --confirm to spend';
            save({...st[j.id], status: 'held', reason}); emit({type: 'skip', job: j.id, status: 'held', reason}); changed = true;
          }
        }
      }
      // start ready jobs, in plan order; a job also needs a free place in its slot channel-wide (other runners count)
      let waiting = false;
      if (!stopped) {
        for (const j of view.jobs) {
          if (active.size >= max) break;
          if (st[j.id].status !== 'pending' || !j.after.every((d) => st[d]?.status === 'done')) continue;
          const inSlot = [...active.keys()].filter((k) => byId.get(k)!.slot === j.slot).length;
          if (inSlot >= (limits[j.slot] ?? max)) continue;
          const lease = store.leaseSlot(j.slot, limits[j.slot] ?? max);
          if (!lease) { waiting = true; continue; }
          leases.set(j.id, lease);
          const startedAt = now();
          let r: Running;
          try {
            r = o.exec(j, {root: view.channelRoot, log: store.logFile(id, j.id), env: {VP_QUEUE_JOB: `${id}/${j.id}`}, confirmPaid: !!o.confirmPaid});
          } catch (e) {
            r = {done: Promise.resolve({code: -1, tail: `could not start: ${(e as Error).message}`}), kill: () => {}};
          }
          active.set(j.id, r);
          save({id: j.id, status: 'running', attempts: st[j.id].attempts + 1, startedAt: startedAt.toISOString(), pid: r.pid});
          emit({type: 'start', job: j.id});
          const pr: Promise<void> = r.done.then((res) => {
            active.delete(j.id);
            leases.get(j.id)?.(); leases.delete(j.id);
            const endedAt = now();
            const seconds = Math.round((endedAt.getTime() - startedAt.getTime()) / 100) / 10;
            const prev = st[j.id];
            if (stopped && res.code !== 0) { save({id: j.id, status: 'pending', attempts: prev.attempts - 1, reason: 'stopped; runs again on resume'}); return; }
            const ok = res.code === 0;
            const retry = !ok && prev.attempts <= (o.retries ?? 0);
            save({...prev, status: ok ? 'done' : retry ? 'pending' : 'failed', endedAt: endedAt.toISOString(), seconds, exitCode: res.code, pid: undefined, reason: ok ? undefined : res.tail, ...(res.meta ? {meta: res.meta} : {})});
            emit({type: 'end', job: j.id, status: st[j.id].status, seconds});
          }).finally(() => inflight.delete(pr));
          inflight.add(pr);
        }
      }
      if (active.size === 0 && !(waiting && !stopped)) break;
      // waiting on another runner's slot: look again every poll interval
      await Promise.race(waiting ? [...inflight, sleep(o.pollMs ?? 1000)] : [...inflight]);
    }
  } finally {
    for (const release of leases.values()) release();
    clearInterval(poll);
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    unlock();
  }
  return {id, counts: countStates({jobs: view.jobs, states: st}), stopped};
};
