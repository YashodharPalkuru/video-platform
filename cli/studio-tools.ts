/**
 * Tools the studio runs itself, on the owner's click: the paid full voice, a build, Shorts, the YouTube upload.
 * Claude cannot run these (spending and uploading are the owner's), so the app's buttons start them here. Each job is
 * a vp child process; its record and log live in <out>/studio/jobs/, so the "Running for you" lane is true after a
 * restart (a job that was running when the studio stopped reads as stopped).
 */
import {checkSpace} from '../src/studio/disk';
import {spawn} from 'node:child_process';
import {appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync} from 'node:fs';
import {join} from 'node:path';
import type {Channel} from '../src/schema/channel';
import type {ToolJob} from '../src/studio/api-types';
import {writeJson} from '../src/studio/json';
import {stopTree} from '../src/host/os';
import {chargesSince, recordRun} from '../src/studio/run-trace';

type Rec = Omit<ToolJob, 'log'> & {channel: string; args: string[];
  /** Set when the studio restarted under it (a deploy, a crash): resumedAs names the job that carried it on. */
  interrupted?: boolean; resumedAs?: string; resumes?: number};

/** Steps safe to start again on their own after a restart: they spend nothing and only make files again.
    A scene render skips the scenes that run already finished (--since); a build or previews start over (minutes).
    Never: the paid voice and music, painting (paid images), uploads, audits (they spend plan quota). */
export const resumable = (args: string[]) => args[0] === 'explainer' && ['scenes', 'build', 'previews'].includes(args[1]);
/** At most this many restarts in a row are resumed, so a job that itself brings the studio down is not run forever. */
export const MAX_RESUMES = 3;
/** A job left "running" longer ago than this is old news: it is marked stopped, not started again. */
const RESUME_WITHIN_MS = 12 * 3600_000;
/** The arguments the resumed run gets: a scene render skips the scenes finished since the first run started. */
export const resumeArgs = (args: string[], firstStart: string) => {
  if (args[1] !== 'scenes') return args;
  const i = args.indexOf('--since');
  const rest = i >= 0 ? [...args.slice(0, i), ...args.slice(i + 2)] : args;
  return [...rest, '--since', i >= 0 ? args[i + 1] : firstStart];
};
/** old: the job the restart stopped; job: its new run; late: left over from long ago (marked stopped, nobody told). */
export type Resumed = {old: ToolJob; job?: ToolJob; error?: string; late?: boolean};
const MAX_LOG = 60;
/** The end of a log is all that is shown: a render writes megabytes, and the page asks every few seconds. */
const TAIL_BYTES = 64 * 1024;
const tailOf = (file: string) => {
  let fd: number;
  try { fd = openSync(file, 'r'); } catch { return []; }
  try {
    const size = fstatSync(fd).size, n = Math.min(size, TAIL_BYTES), b = Buffer.alloc(n);
    readSync(fd, b, 0, n, size - n);
    const lines = b.toString('utf8').split(/\r?\n/);
    if (n < size) lines.shift(); // cut in the middle
    return lines.filter((l) => l.trim()).slice(-MAX_LOG);
  } finally { closeSync(fd); }
};
/** Steps that keep the processor busy for minutes: at most HEAVY_AT_ONCE run together, the rest wait their turn. */
const HEAVY = new Set(['build', 'end-card', 'scenes', 'previews', 'opening', 'shorts', 'sheet']);
export const isHeavy = (args: string[]) => args[0] === 'explainer' && HEAVY.has(args[1]);
export const HEAVY_AT_ONCE = Math.max(1, Number(process.env.VP_STUDIO_HEAVY_JOBS) || 2);
type Start = {channel: string; root: string; ch: Channel; slug: string; label: string; args: string[]};

export class Tools {
  private kids = new Map<string, ReturnType<typeof spawn>>();
  /** Heavy jobs waiting for a place, first come first served. */
  private waiting: {o: Start; rec: Rec}[] = [];
  private heavy = new Set<string>();
  /** What runs or waits now, by job id: Home asks this for every video without reading the job files. */
  private live = new Map<string, {root: string; slug: string; label: string}>();
  liveJob(root: string, slug: string): string | undefined { for (const j of this.live.values()) if (j.root === root && j.slug === slug) return j.label; return undefined; }
  /** Jobs running or queued now, in any channel: a restart would stop them. */
  get active() { return this.kids.size + this.waiting.length; }
  constructor(private o: {platform: string; onDone?: (j: ToolJob, root: string, ch: Channel) => void}) {}

  private dir = (root: string, ch: Channel) => join(root, ch.paths.out, 'studio', 'jobs');
  private read(root: string, ch: Channel, id: string): ToolJob | null {
    const f = join(this.dir(root, ch), `${id}.json`);
    if (!existsSync(f)) return null;
    const r: Rec = JSON.parse(readFileSync(f, 'utf8'));
    const logF = join(this.dir(root, ch), `${id}.log`);
    const log = tailOf(logF);
    const alive = this.kids.has(id) || this.waiting.some((w) => w.rec.id === id);
    const status = (r.status === 'running' || r.status === 'queued') && !alive ? 'stopped' : r.status;
    return {id: r.id, slug: r.slug, label: r.label, command: r.command, status, queuedAt: r.queuedAt, startedAt: r.startedAt, endedAt: r.endedAt, code: r.code, log};
  }
  /** A video's jobs, newest first (last 12). */
  list(root: string, ch: Channel, slug: string): ToolJob[] {
    const d = this.dir(root, ch);
    if (!existsSync(d)) return [];
    const seen = new Set<string>();
    return readdirSync(d).filter((f) => f.endsWith('.json') && f.startsWith(`${slug}.`)).sort().reverse().slice(0, 12)
      .map((f) => this.read(root, ch, f.slice(0, -5))).filter((j): j is ToolJob => !!j)
      .map((j) => { const latest = !seen.has(j.label); seen.add(j.label); return latest && (j.status === 'failed' || j.status === 'stopped') ? {...j, retry: true} : j; });
  }
  running(root: string, ch: Channel, slug: string, label: string) { return this.list(root, ch, slug).some((j) => j.label === label && (j.status === 'running' || j.status === 'queued')); }

  start(o: Start, resumes?: number): ToolJob {
    if (this.running(o.root, o.ch, o.slug, o.label)) throw new Error(`${o.label} is already running`);
    // A build reads the frames, images, voice and music those jobs write: starting it mid-way built from half the files.
    if (o.args[0] === 'explainer' && o.args[1] === 'build') {
      const feeding = this.list(o.root, o.ch, o.slug).find((j) => (j.status === 'running' || j.status === 'queued') && /^(Render (3D )?scenes|Paint (the )?images|Repaint |Full voice|Make music|Set up the |Queued jobs$)/.test(j.label));
      if (feeding) throw new Error(`wait until "${feeding.label}" finishes: the build needs what it makes`);
    }
    // Renders write gigabytes: refuse up front rather than stop half way with a full disk.
    checkSpace(o.root, join(o.root, o.ch.paths.videos, o.slug), o.args);
    const d = this.dir(o.root, o.ch);
    mkdirSync(d, {recursive: true});
    const id = `${o.slug}.${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;
    const shown = `vp ${o.args.join(' ')}`;
    const rec: Rec = {id, channel: o.channel, slug: o.slug, label: o.label, command: shown, args: o.args, status: 'queued', queuedAt: new Date().toISOString(), ...(resumes ? {resumes} : {})};
    this.live.set(id, {root: o.root, slug: o.slug, label: o.label});
    if (isHeavy(o.args) && this.heavy.size >= HEAVY_AT_ONCE) {
      writeJson(join(d, `${id}.json`), rec);
      this.waiting.push({o, rec});
    } else this.launch(o, rec);
    return this.read(o.root, o.ch, id)!;
  }
  /** The next waiting jobs, while there is a place. */
  private advance() {
    while (this.waiting.length && this.heavy.size < HEAVY_AT_ONCE) { const w = this.waiting.shift()!; this.launch(w.o, w.rec); }
  }
  private launch(o: Start, queued: Rec) {
    const id = queued.id, d = this.dir(o.root, o.ch), f = join(d, `${id}.json`), logF = join(d, `${id}.log`);
    const rec: Rec = {...queued, status: 'running', startedAt: new Date().toISOString()};
    writeJson(f, rec);
    if (isHeavy(o.args)) this.heavy.add(id);
    const child = spawn(process.execPath, [join(this.o.platform, 'cli', 'vp.mjs'), '--channel', o.root, ...o.args], {cwd: o.root, env: {...process.env, FORCE_COLOR: '0'}, stdio: ['ignore', 'pipe', 'pipe'],
      // its own process group, so Stop reaches the python and ffmpeg it starts, not only the vp wrapper
      detached: process.platform !== 'win32'});
    this.kids.set(id, child);
    const log = (b: Buffer) => appendFileSync(logF, b.toString().replace(/\r/g, '\n'));
    child.stdout!.on('data', log); child.stderr!.on('data', log);
    child.on('error', (e) => appendFileSync(logF, `could not start: ${e.message}\n`));
    child.on('close', (code) => {
      this.kids.delete(id);
      this.heavy.delete(id);
      this.live.delete(id);
      const stopped = this.stopping.delete(id);
      const done: Rec = {...rec, status: stopped ? 'stopped' : code === 0 ? 'done' : 'failed', code, endedAt: new Date().toISOString()};
      writeJson(f, done);
      // In the harness's list of runs too; a harness step writes its own trace.
      if (o.args[0] !== 'harness-step') {
        const paid = chargesSince(o.root, o.ch.paths.ledger, rec.startedAt!, o.slug);
        recordRun(o.root, {engine: 'studio', step: o.label, slug: o.slug, startedAt: rec.startedAt!, endedAt: done.endedAt, ok: code === 0 && !stopped,
          note: [stopped ? 'stopped by the owner' : code === 0 ? '' : `exit ${code}`, paid.length ? `charged: ${paid.join(', ')}` : ''].filter(Boolean).join('; ')});
      }
      const j = this.read(o.root, o.ch, id);
      try { if (j) this.o.onDone?.(j, o.root, o.ch); } finally { this.advance(); }
    });
  }
  /** After a restart: every job a channel left "running" or "queued" died with the old studio. Each is marked stopped
      (interrupted); the steps that are safe to run again (resumable) start again at once, the others wait for Retry.
      Feeding steps (scene renders) go before a build, which refuses to start while they run. */
  resume(o: {channel: string; root: string; ch: Channel; now?: Date}): Resumed[] {
    const d = this.dir(o.root, o.ch), now = o.now ?? new Date();
    if (!existsSync(d)) return [];
    const left = readdirSync(d).filter((f) => f.endsWith('.json')).sort()
      .map((f) => { try { return JSON.parse(readFileSync(join(d, f), 'utf8')) as Rec; } catch { return null; } })
      .filter((r): r is Rec => !!r && (r.status === 'running' || r.status === 'queued') && !this.kids.has(r.id));
    const out: Resumed[] = [];
    const order = (r: Rec) => (r.args[1] === 'build' ? 1 : 0);
    for (const r of left.sort((a, b) => order(a) - order(b))) {
      const fresh = now.getTime() - Date.parse(r.startedAt ?? r.queuedAt) < RESUME_WITHIN_MS;
      const again = fresh && resumable(r.args) && (r.resumes ?? 0) < MAX_RESUMES;
      const stopped: Rec = {...r, status: 'stopped', code: null, endedAt: now.toISOString(), interrupted: true};
      writeJson(join(d, `${r.id}.json`), stopped);
      const old = this.read(o.root, o.ch, r.id)!;
      if (!again) { out.push({old, ...(!fresh ? {late: true} : resumable(r.args) ? {error: `it was resumed ${MAX_RESUMES} times already`} : {})}); continue; }
      try {
        const first = (r.args.includes('--since') ? r.args[r.args.indexOf('--since') + 1] : r.startedAt) ?? now.toISOString();
        const job = this.start({channel: o.channel, root: o.root, ch: o.ch, slug: r.slug, label: r.label, args: resumeArgs(r.args, first)}, (r.resumes ?? 0) + 1);
        writeJson(join(d, `${r.id}.json`), {...stopped, resumedAs: job.id});
        out.push({old, job});
      } catch (e) { out.push({old, error: (e as Error).message}); }
    }
    return out;
  }
  /** Run a failed or stopped job again, the same step with the same arguments (the owner's click). */
  retry(o: {channel: string; root: string; ch: Channel; id: string}): ToolJob {
    const f = join(this.dir(o.root, o.ch), `${o.id}.json`);
    if (!/^[\w.-]+$/.test(o.id) || !existsSync(f)) throw new Error('no such job');
    const r: Rec = JSON.parse(readFileSync(f, 'utf8'));
    const j = this.list(o.root, o.ch, r.slug).find((x) => x.id === o.id);
    if (!j?.retry) throw new Error(`${r.label} can only be retried when its latest run failed or was stopped`);
    return this.start({channel: o.channel, root: o.root, ch: o.ch, slug: r.slug, label: r.label, args: r.args});
  }
  stop(id: string) {
    const w = this.waiting.findIndex((x) => x.rec.id === id);
    if (w >= 0) {
      // Not started yet: it leaves the queue.
      const [{o, rec}] = this.waiting.splice(w, 1);
      this.live.delete(id);
      writeJson(join(this.dir(o.root, o.ch), `${id}.json`), {...rec, status: 'stopped', code: null, endedAt: new Date().toISOString()});
      const j = this.read(o.root, o.ch, id);
      if (j) this.o.onDone?.(j, o.root, o.ch);
      return true;
    }
    const k = this.kids.get(id);
    if (!k) return false;
    this.stopping.add(id);
    if (process.platform !== 'win32' && k.pid) { try { process.kill(-k.pid, 'SIGTERM'); return true; } catch { /* group gone: fall through */ } }
    stopTree(k, 'SIGTERM');
    return true;
  }
  private stopping = new Set<string>();
}
