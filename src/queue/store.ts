/** Queue files (Node). One writer per queue (the runner, guarded by run.lock); any number of readers (CLI, studio). */
import {closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync} from 'node:fs';
import {hostname} from 'node:os';
import {join} from 'node:path';
import type {JobState, QueueSpec, QueueView, RunnerInfo} from './types';

const SAFE = /^[\w.-]+$/;
const atomicWrite = (file: string, data: string) => {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file); // readers never see half a file
};
const readJson = <T>(file: string): T | undefined => {
  try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return undefined; }
};
/** Is a process alive on this machine? (EPERM = alive, owned by someone else.) */
export const pidAlive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
};

type Lock = {pid: number; startedAt: string; host: string; stop?: boolean};

export class QueueStore {
  /** root = <channel>/<paths.out>/queue */
  constructor(readonly root: string) {}

  dir(id: string) {
    if (!SAFE.test(id)) throw new Error(`bad queue id "${id}"`);
    return join(this.root, id);
  }
  logFile(id: string, job: string) {
    if (!SAFE.test(job)) throw new Error(`bad job id "${job}"`);
    return join(this.dir(id), 'logs', `${job}.log`);
  }

  create(spec: QueueSpec) {
    const d = this.dir(spec.id);
    if (existsSync(d)) throw new Error(`queue ${spec.id} exists`);
    for (const j of spec.jobs) if (!SAFE.test(j.id)) throw new Error(`job id "${j.id}" must be letters, digits, . _ -`);
    mkdirSync(join(d, 'jobs'), {recursive: true});
    mkdirSync(join(d, 'logs'), {recursive: true});
    atomicWrite(join(d, 'queue.json'), JSON.stringify(spec, null, 2) + '\n');
    for (const j of spec.jobs) this.writeState(spec.id, {id: j.id, status: 'pending', attempts: 0});
    return spec;
  }

  ids(): string[] {
    if (!existsSync(this.root)) return [];
    return readdirSync(this.root).filter((f) => SAFE.test(f) && existsSync(join(this.root, f, 'queue.json'))).sort();
  }
  /** Newest queue id, or undefined. */
  latest() { return this.ids().at(-1); }

  spec(id: string): QueueSpec {
    const s = readJson<QueueSpec>(join(this.dir(id), 'queue.json'));
    if (!s) throw new Error(`no queue ${id} in ${this.root}`);
    return s;
  }

  writeState(id: string, st: JobState) { atomicWrite(join(this.dir(id), 'jobs', `${st.id}.json`), JSON.stringify(st, null, 2) + '\n'); }

  /** The plan plus every job's status and the runner, as one object (what the CLI and the studio show). */
  read(id: string): QueueView {
    const spec = this.spec(id);
    const states: QueueView['states'] = {};
    for (const j of spec.jobs) states[j.id] = readJson<JobState>(join(this.dir(id), 'jobs', `${j.id}.json`)) ?? {id: j.id, status: 'pending', attempts: 0};
    return {...spec, states, runner: this.runner(id)};
  }

  runner(id: string): RunnerInfo | undefined {
    const l = readJson<Lock>(join(this.dir(id), 'run.lock'));
    if (!l) return undefined;
    return {pid: l.pid, startedAt: l.startedAt, host: l.host, alive: l.host === hostname() ? pidAlive(l.pid) : true, stopRequested: !!l.stop};
  }

  /** Take the run lock. A lock left by a dead runner on this machine is taken over. Throws if a live runner has it. */
  lock(id: string): () => void {
    const f = join(this.dir(id), 'run.lock');
    const mine: Lock = {pid: process.pid, startedAt: new Date().toISOString(), host: hostname()};
    for (let tries = 0; tries < 2; tries++) {
      try {
        const fd = openSync(f, 'wx');
        writeSync(fd, JSON.stringify(mine));
        closeSync(fd);
        return () => { if (readJson<Lock>(f)?.pid === process.pid) rmSync(f, {force: true}); };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
        const r = this.runner(id);
        if (r?.alive) throw new Error(`queue ${id} is already running (pid ${r.pid} on ${r.host}, since ${r.startedAt})`);
        rmSync(f, {force: true}); // stale
      }
    }
    throw new Error(`could not lock queue ${id}`);
  }

  /** Ask the runner to stop: running jobs are stopped and go back to pending, so `vp queue run` resumes them. */
  requestStop(id: string): boolean {
    const f = join(this.dir(id), 'run.lock');
    const l = readJson<Lock>(f);
    if (!l) return false;
    atomicWrite(f, JSON.stringify({...l, stop: true}));
    return true;
  }
  stopRequested(id: string) { return !!readJson<Lock>(join(this.dir(id), 'run.lock'))?.stop; }

  /**
   * Lease one of `limit` places in a slot for this channel, across processes (lock files in <root>/.slots/).
   * Returns a release function, or null when the slot is full. Places held by dead processes on this host are freed.
   */
  leaseSlot(slot: string, limit: number): (() => void) | null {
    if (!SAFE.test(slot)) throw new Error(`bad slot "${slot}"`);
    const d = join(this.root, '.slots');
    mkdirSync(d, {recursive: true});
    const token = `${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
    for (let i = 0; i < Math.max(1, limit); i++) {
      const f = join(d, `${slot}.${i}.lock`);
      for (let tries = 0; tries < 2; tries++) {
        try {
          const fd = openSync(f, 'wx');
          writeSync(fd, JSON.stringify({pid: process.pid, host: hostname(), token, at: new Date().toISOString()}));
          closeSync(fd);
          return () => { if (readJson<{token: string}>(f)?.token === token) rmSync(f, {force: true}); };
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
          const l = readJson<{pid: number; host: string}>(f);
          if (l && (l.host !== hostname() || pidAlive(l.pid))) break; // taken
          rmSync(f, {force: true}); // stale or unreadable: take it over
        }
      }
    }
    return null;
  }

  /** Delete a finished queue's folder (never one that is running). */
  remove(id: string) {
    if (this.runner(id)?.alive) throw new Error(`queue ${id} is running: vp queue stop ${id} first`);
    rmSync(this.dir(id), {recursive: true, force: true});
  }
}
