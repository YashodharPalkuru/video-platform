/**
 * The studio's run queue: vp steps, extension actions and Claude steps, one at a time (renders and Claude both want
 * the whole machine), oldest first. Each run keeps its last 500 log lines in memory and a record on disk at
 * <channel>/<out>/<slug>/studio/runs/<id>.json, so history survives a restart.
 */
import {ChildProcess, execFileSync, spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import type {RunState, ClaudeInfo} from '../src/studio/api-types';
import {stepById} from '../src/studio/steps';
import {loadChannelAt} from '../src/studio/state';
import {readApprovals, readComments} from '../src/studio/review';
import {claudeArgs, claudeEnv, claudePrompt, readStreamLine} from '../src/studio/claude';

export type RunnerOpts = {platform: string; design?: string; workspace: string};
type Job = RunState & {root: string; cmd: string[]; cwd: string; env?: NodeJS.ProcessEnv; parse?: 'claude'};
const MAX_LOG = 500;
const NOISE = /Memory reported|docker run|lower amount|differing memory/;

export class Runner {
  private jobs: Job[] = [];
  private child: ChildProcess | null = null;
  private seq = 0;
  private claude: ClaudeInfo | undefined;
  private promptsFlag = false;
  private loaded = new Set<string>();
  constructor(readonly opts: RunnerOpts) {}

  /** Is Claude Code installed and signed in? Checked once (a few hundred ms). */
  claudeInfo(): ClaudeInfo {
    if (this.claude !== undefined) return this.claude;
    try {
      const version = execFileSync('claude', ['--version'], {encoding: 'utf8', timeout: 10000}).trim();
      this.promptsFlag = execFileSync('claude', ['--help'], {encoding: 'utf8', timeout: 10000}).includes('--permission-prompts');
      const st = spawnSync('claude', ['auth', 'status', '--text'], {encoding: 'utf8', timeout: 10000, env: claudeEnv(process.env)});
      const text = `${st.stdout ?? ''}${st.stderr ?? ''}`;
      const auth = /not (logged|signed) in/i.test(text) ? 'not signed in: run claude, then /login' : /subscription|claude\.ai|pro|max/i.test(text) ? 'signed in (subscription)' : text.split('\n').find((l) => l.trim())?.trim().slice(0, 80);
      const note = process.env.ANTHROPIC_API_KEY && process.env.STUDIO_CLAUDE_API_KEY !== '1' ? 'ANTHROPIC_API_KEY is set in this shell; studio runs ignore it and use your login' : undefined;
      this.claude = {available: true, version, auth, note};
    } catch {
      this.claude = {available: false, note: 'claude not found on PATH: install Claude Code and sign in'};
    }
    return this.claude;
  }

  private dirOf = (j: {root: string; slug: string}) => join(j.root, loadChannelAt(j.root).paths.out, j.slug, 'studio', 'runs');
  private save(j: Job) {
    const d = this.dirOf(j);
    mkdirSync(d, {recursive: true});
    const {root: _r, cmd: _c, cwd: _w, env: _e, parse: _p, ...rec} = j;
    writeFileSync(join(d, `${j.id}.json`), JSON.stringify(rec, null, 1));
  }
  /** Runs of a video: in memory, plus the last 20 from disk. */
  runsFor(channel: string, slug: string, root?: string): RunState[] {
    const key = `${channel}/${slug}`;
    if (root && !this.loaded.has(key)) {
      this.loaded.add(key);
      const d = this.dirOf({root, slug});
      if (existsSync(d)) for (const f of readdirSync(d).filter((f) => f.endsWith('.json')).sort().slice(-20)) {
        try {
          const r = JSON.parse(readFileSync(join(d, f), 'utf8')) as RunState;
          if (!this.jobs.some((j) => j.id === r.id)) this.jobs.push({...r, status: r.status === 'running' || r.status === 'queued' ? 'stopped' : r.status, root, cmd: [], cwd: root});
        } catch { /* skip a broken record */ }
      }
      this.jobs.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
    }
    return this.jobs.filter((j) => j.channel === channel && j.slug === slug).slice(-20).reverse().map(publicRun);
  }
  get(id: string) { const j = this.jobs.find((x) => x.id === id); return j ? publicRun(j) : null; }

  /** vp for this channel: its own pinned copy (node_modules/.bin/vp) when installed, else the workspace's platform repo. */
  private vp(root: string, args: string[]) {
    const own = join(root, 'node_modules', '@studio', 'video-platform', 'cli', 'vp.mjs');
    const scoped = existsSync(join(root, 'node_modules')) ? readdirSync(join(root, 'node_modules')).filter((d) => d.startsWith('@')).map((d) => join(root, 'node_modules', d, 'video-platform', 'cli', 'vp.mjs')).find(existsSync) : undefined;
    const bin = [own, scoped].find((f) => f && existsSync(f)) ?? join(this.opts.platform, 'cli', 'vp.mjs');
    return {cmd: [process.execPath, bin, '--channel', root, ...args], shown: `vp ${args.join(' ')}`};
  }

  /** Queue a step (vp or Claude) or an extension action. */
  start(o: {channel: string; root: string; slug: string; step?: string; langs?: string[]; extra?: {instruction?: string; fresh?: boolean; final?: boolean}; reviewer: string; action?: {label: string; vp: string[]}}): RunState {
    const ch = loadChannelAt(o.root);
    const busy = this.jobs.find((j) => j.channel === o.channel && j.slug === o.slug && j.step === (o.step ?? o.action?.label) && (j.status === 'queued' || j.status === 'running'));
    if (busy) throw new Error(`${busy.label} is already ${busy.status}`);
    const id = `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${++this.seq}`;
    const base = {id, channel: o.channel, slug: o.slug, root: o.root, cwd: o.root, status: 'queued' as const, queuedAt: new Date().toISOString(), log: [] as string[]};
    const langs = (o.langs ?? []).filter((l) => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(l));
    let job: Job;
    if (o.action) {
      const {cmd, shown} = this.vp(o.root, o.action.vp.map((a) => a.replace('{slug}', o.slug)));
      job = {...base, step: o.action.label, runner: 'action', label: o.action.label, cmd, command: shown};
    } else {
      const step = stepById(o.step ?? '');
      if (!step) throw new Error(`unknown step ${o.step}`);
      if (step.runner === 'vp') {
        const args = step.vp!.map((a) => a.replace('{slug}', o.slug));
        if (langs.length && step.id !== 'claims' && step.id !== 'check') args.push('--lang', langs.join(','));
        if (step.id === 'render' && o.extra?.final) args.splice(args.indexOf('--draft'), 1);
        const {cmd, shown} = this.vp(o.root, args);
        job = {...base, step: step.id, runner: 'vp', label: step.name, cmd, command: shown};
      } else {
        const info = this.claudeInfo();
        if (!info?.available) throw new Error(info?.note ?? 'Claude Code is not available');
        const vdir = join(o.root, ch.paths.videos, o.slug);
        const sb = existsSync(join(vdir, 'storyboard.json')) ? JSON.parse(readFileSync(join(vdir, 'storyboard.json'), 'utf8')) : null;
        const prompt = claudePrompt({
          step, slug: o.slug, videosDir: ch.paths.videos, runId: id, langs: sb?.meta?.langs ?? ch.languages,
          comments: readComments(join(vdir, 'comments.json')).comments,
          changesNote: (() => { const d = readApprovals(join(vdir, 'approvals.json')).steps[step.id]; return d?.status === 'changes' ? d.note : undefined; })(),
          instruction: o.extra?.instruction?.slice(0, 4000),
        });
        // Same step again: continue the last Claude session, so it remembers the previous round (unless "fresh").
        const last = [...this.jobs].reverse().find((j) => j.channel === o.channel && j.slug === o.slug && j.step === step.id && j.runner === 'claude' && j.session && j.status === 'done');
        const addDirs = [this.opts.platform, this.opts.design].filter((d): d is string => !!d && existsSync(d));
        const args = claudeArgs({prompt, addDirs, pluginDir: existsSync(join(this.opts.platform, '.claude-plugin')) ? this.opts.platform : undefined, resume: o.extra?.fresh ? undefined : last?.session, promptsFlag: this.promptsFlag, model: process.env.STUDIO_CLAUDE_MODEL});
        job = {...base, step: step.id, runner: 'claude', label: `${step.name} (Claude)`, cmd: ['claude', ...args], command: `claude -p "<${step.skill} prompt>"${last?.session && !o.extra?.fresh ? ` --resume ${last.session.slice(0, 8)}` : ''}`, env: claudeEnv(process.env), parse: 'claude'};
        job.log.push(`prompt:\n${prompt}`);
      }
    }
    this.jobs.push(job);
    this.save(job);
    this.pump();
    return publicRun(job);
  }

  private pump() {
    if (this.child) return;
    const j = this.jobs.find((x) => x.status === 'queued');
    if (!j) return;
    j.status = 'running';
    j.startedAt = new Date().toISOString();
    const child = spawn(j.cmd[0], j.cmd.slice(1), {cwd: j.cwd, env: j.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe']});
    this.child = child;
    let buf = '';
    const add = (s: string) => { for (const l of s.split(/\r?\n/)) if (l.trim() && !NOISE.test(l)) j.log.push(l); if (j.log.length > MAX_LOG) j.log.splice(1, j.log.length - MAX_LOG); };
    child.stdout!.on('data', (b: Buffer) => {
      if (j.parse !== 'claude') return add(b.toString());
      buf += b.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const e = readStreamLine(line);
        if (e.session) j.session = e.session;
        if (e.result !== undefined) j.result = e.result;
        if (e.costUsd !== undefined) j.costUsd = e.costUsd;
        if (e.log) add(e.log);
      }
    });
    child.stderr!.on('data', (b: Buffer) => add(b.toString()));
    child.on('error', (e) => add(`✗ ${e.message}`));
    child.on('close', (code) => {
      this.child = null;
      j.code = code;
      j.endedAt = new Date().toISOString();
      if (j.status === 'running') j.status = code === 0 ? 'done' : 'failed';
      add(j.status === 'done' ? `✓ ${j.label} finished` : j.status === 'stopped' ? `■ stopped` : `✗ ${j.label} failed (exit ${code})`);
      this.save(j);
      this.pump();
    });
  }

  stop(id: string) {
    const j = this.jobs.find((x) => x.id === id);
    if (!j) return false;
    if (j.status === 'queued') { j.status = 'stopped'; this.save(j); return true; }
    if (j.status === 'running' && this.child) { j.status = 'stopped'; this.child.kill('SIGINT'); setTimeout(() => this.child?.kill('SIGTERM'), 5000); return true; }
    return false;
  }

  /** Record vp's own credit-gate approval (storyboard.json `approved`). Quick, so it runs directly, not queued. */
  async vpApprove(_channel: string, root: string, slug: string, stage: 'script' | 'draft') {
    const {cmd, shown} = this.vp(root, ['approve', slug, stage]);
    const r = spawnSync(cmd[0], cmd.slice(1), {cwd: root, encoding: 'utf8', timeout: 60000});
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').filter((l) => l.trim());
    return {ok: r.status === 0, message: r.status === 0 ? `${shown}: ${out.at(-1) ?? 'ok'}` : `${shown} refused: ${out.at(-1) ?? `exit ${r.status}`}`};
  }
}

const publicRun = (j: Job | RunState): RunState => {
  const {root: _r, cmd: _c, cwd: _w, env: _e, parse: _p, ...rec} = j as Job;
  return {...rec, log: rec.log.slice(-200)};
};
