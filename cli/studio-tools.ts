/**
 * Tools the studio runs itself, on the owner's click: the paid full voice, a build, Shorts, the YouTube upload.
 * Claude cannot run these (spending and uploading are the owner's), so the app's buttons start them here. Each job is
 * a vp child process; its record and log live in <out>/studio/jobs/, so the "Running for you" lane is true after a
 * restart (a job that was running when the studio stopped reads as stopped).
 */
import {checkSpace} from '../src/studio/disk';
import {spawn} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Channel} from '../src/schema/channel';
import type {ToolJob} from '../src/studio/api-types';
import {writeJson} from '../src/studio/json';
import {stopTree} from '../src/host/os';

type Rec = Omit<ToolJob, 'log'> & {channel: string; args: string[]};
const MAX_LOG = 60;

export class Tools {
  private kids = new Map<string, ReturnType<typeof spawn>>();
  /** Jobs running or queued now, in any channel: a restart would stop them. */
  get active() { return this.kids.size; }
  constructor(private o: {platform: string; onDone?: (j: ToolJob, root: string, ch: Channel) => void}) {}

  private dir = (root: string, ch: Channel) => join(root, ch.paths.out, 'studio', 'jobs');
  private read(root: string, ch: Channel, id: string): ToolJob | null {
    const f = join(this.dir(root, ch), `${id}.json`);
    if (!existsSync(f)) return null;
    const r: Rec = JSON.parse(readFileSync(f, 'utf8'));
    const logF = join(this.dir(root, ch), `${id}.log`);
    const log = existsSync(logF) ? readFileSync(logF, 'utf8').split(/\r?\n/).filter((l) => l.trim()).slice(-MAX_LOG) : [];
    const alive = this.kids.has(id);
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

  start(o: {channel: string; root: string; ch: Channel; slug: string; label: string; args: string[]}): ToolJob {
    if (this.running(o.root, o.ch, o.slug, o.label)) throw new Error(`${o.label} is already running`);
    // A build reads the frames, images, voice and music those jobs write: starting it mid-way built from half the files.
    if (o.args[0] === 'explainer' && o.args[1] === 'build') {
      const feeding = this.list(o.root, o.ch, o.slug).find((j) => (j.status === 'running' || j.status === 'queued') && /^(Render (3D )?scenes|Paint (the )?images|Repaint |Full voice|Make music|Set up the )/.test(j.label));
      if (feeding) throw new Error(`wait until "${feeding.label}" finishes: the build needs what it makes`);
    }
    // Renders write gigabytes: refuse up front rather than stop half way with a full disk.
    checkSpace(o.root, join(o.root, o.ch.paths.videos, o.slug), o.args);
    const d = this.dir(o.root, o.ch);
    mkdirSync(d, {recursive: true});
    const id = `${o.slug}.${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;
    const shown = `vp ${o.args.join(' ')}`;
    const rec: Rec = {id, channel: o.channel, slug: o.slug, label: o.label, command: shown, args: o.args, status: 'running', queuedAt: new Date().toISOString(), startedAt: new Date().toISOString()};
    const f = join(d, `${id}.json`), logF = join(d, `${id}.log`);
    writeJson(f, rec);
    const child = spawn(process.execPath, [join(this.o.platform, 'cli', 'vp.mjs'), '--channel', o.root, ...o.args], {cwd: o.root, env: {...process.env, FORCE_COLOR: '0'}, stdio: ['ignore', 'pipe', 'pipe'],
      // its own process group, so Stop reaches the python and ffmpeg it starts, not only the vp wrapper
      detached: process.platform !== 'win32'});
    this.kids.set(id, child);
    const log = (b: Buffer) => appendFileSync(logF, b.toString().replace(/\r/g, '\n'));
    child.stdout!.on('data', log); child.stderr!.on('data', log);
    child.on('error', (e) => appendFileSync(logF, `could not start: ${e.message}\n`));
    child.on('close', (code) => {
      this.kids.delete(id);
      const stopped = this.stopping.delete(id);
      const done: Rec = {...rec, status: stopped ? 'stopped' : code === 0 ? 'done' : 'failed', code, endedAt: new Date().toISOString()};
      writeJson(f, done);
      const j = this.read(o.root, o.ch, id);
      if (j) this.o.onDone?.(j, o.root, o.ch);
    });
    return this.read(o.root, o.ch, id)!;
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
    const k = this.kids.get(id);
    if (!k) return false;
    this.stopping.add(id);
    if (process.platform !== 'win32' && k.pid) { try { process.kill(-k.pid, 'SIGTERM'); return true; } catch { /* group gone: fall through */ } }
    stopTree(k, 'SIGTERM');
    return true;
  }
  private stopping = new Set<string>();
}
