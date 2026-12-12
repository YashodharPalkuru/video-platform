/**
 * Autopilot driver for `vp studio`: carries out src/studio/flow.ts autopilotTick for every video it runs on.
 * State per video in <out>/queue/autopilot/<slug>.json (status, decisions with reasons, tries), so the page shows it
 * live, a reload shows the same, and a restarted studio picks running ones up again. Runs go through the same queue
 * as everything else (slots: claude 2, render 1, stills 1).
 */
import {existsSync, mkdirSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Channel} from '../src/schema/channel';
import type {RunState, VideoState} from '../src/studio/api-types';
import {autopilotTick, newPilot, type Action, type PilotState} from '../src/studio/flow';
import {writeJson} from '../src/studio/review';
import {loadChannelAt} from '../src/studio/state';

type Deps = {
  video: (root: string, ch: Channel, slug: string) => Omit<VideoState, 'runs' | 'panels'>;
  runs: (channel: string, root: string, slug: string) => RunState[];
  start: (o: {channel: string; root: string; slug: string; step: string; langs?: string[]; extra?: {instruction?: string}; review?: {files: string[]}}) => RunState;
  stop: (id: string) => boolean;
  decide: (o: {channel: string; root: string; ch: Channel; slug: string; id: string; status: 'approved' | null; note?: string}) => Promise<unknown>;
  channels: () => {id: string; root: string}[];
};

const TICK_MS = 2500;
const MAX_DECISIONS = 200;

export class AutopilotDriver {
  private active = new Map<string, {channel: string; root: string; slug: string}>();
  private busy = false;
  private ticking = new Set<string>();
  private pending = new Map<string, () => void>();
  constructor(private d: Deps) {
    // Pick up videos that were running when the studio stopped.
    for (const c of d.channels()) {
      try {
        const dir = this.dir(c.root, loadChannelAt(c.root));
        if (!existsSync(dir)) continue;
        for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
          const p = this.read(join(dir, f));
          if (p?.status === 'running') this.active.set(`${c.root}|${p.slug}`, {channel: c.id, root: c.root, slug: p.slug});
        }
      } catch { /* a channel that does not load shows its own error */ }
    }
    setInterval(() => { void this.tickAll(); }, TICK_MS).unref();
  }

  private dir = (root: string, ch: Channel) => join(root, ch.paths.out, 'queue', 'autopilot');
  private file = (root: string, ch: Channel, slug: string) => join(this.dir(root, ch), `${slug}.json`);
  private read = (f: string): PilotState | null => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
  private save(root: string, ch: Channel, p: PilotState) {
    mkdirSync(this.dir(root, ch), {recursive: true});
    p.updatedAt = new Date().toISOString();
    p.decisions = p.decisions.slice(-MAX_DECISIONS);
    writeJson(this.file(root, ch, p.slug), p);
  }

  get(root: string, ch: Channel, slug: string): PilotState | null { return this.read(this.file(root, ch, slug)); }

  command(cmd: 'start' | 'pause' | 'resume' | 'stop', channel: string, root: string, ch: Channel, slug: string) {
    const key = `${root}|${slug}`;
    // A tick holds the state across awaits and saves it at the end: a command written meanwhile would be lost.
    // Queue it and apply it right after that tick.
    if (this.ticking.has(key)) { this.pending.set(key, () => this.command(cmd, channel, root, ch, slug)); return; }
    let p = this.get(root, ch, slug);
    // Start again keeps the log: a fresh set of tries, same history (the owner reads what happened before).
    if (cmd === 'start' || !p) {
      const prev = p?.decisions ?? [];
      p = newPilot(channel, slug);
      p.decisions = prev;
      if (prev.length) p.decisions.push({step: '', at: p.startedAt, verdict: 'started', reason: 'Autopilot started again'});
    }
    if (cmd === 'start' || cmd === 'resume') {
      if (p.status === 'blocked') {
        // The owner looked at what stopped it: give that step a fresh set of tries.
        const step = p.decisions.filter((x) => x.verdict === 'stopped').at(-1)?.step;
        if (step) { for (const k of Object.keys(p.tries)) if (k === step || k === `review:${step}` || k.startsWith(`${step}:`)) delete p.tries[k]; for (const k of Object.keys(p.fixes)) if (k === step || k.endsWith(`:${step}`)) delete p.fixes[k]; }
      }
      p.status = 'running'; p.message = 'Starting'; p.resumedAt = new Date().toISOString();
      this.active.set(key, {channel, root, slug});
    } else if (cmd === 'pause') {
      p.status = 'paused'; p.message = 'Paused: runs already going finish, nothing new starts';
      this.active.delete(key);
    } else {
      for (const id of p.runs) this.d.stop(id);
      p.status = 'stopped'; p.message = 'Stopped';
      this.active.delete(key);
    }
    this.save(root, ch, p);
    if (p.status === 'running') void this.tick(channel, root, slug);
  }

  private async tickAll() {
    if (this.busy) return;
    this.busy = true;
    try { for (const a of [...this.active.values()]) await this.tick(a.channel, a.root, a.slug); } finally { this.busy = false; }
  }

  private async tick(channel: string, root: string, slug: string) {
    const key = `${root}|${slug}`;
    if (this.ticking.has(key)) return;
    this.ticking.add(key);
    try { await this.tickOnce(channel, root, slug); } finally {
      this.ticking.delete(key);
      const next = this.pending.get(key);
      if (next) { this.pending.delete(key); next(); }
    }
  }

  private async tickOnce(channel: string, root: string, slug: string) {
    let ch: Channel;
    try { ch = loadChannelAt(root); } catch { return; }
    const p = this.get(root, ch, slug);
    if (!p || p.status !== 'running') { this.active.delete(`${root}|${slug}`); return; }
    const runs = this.d.runs(channel, root, slug);
    const v = {...this.d.video(root, ch, slug), runs, panels: []} as VideoState;
    const cfg = (ch as Channel & {autopilot?: {pauseAfter: string[]; maxFixes: number}}).autopilot ?? {pauseAfter: [], maxFixes: 2};
    let acts: Action[];
    try { acts = autopilotTick(v, runs, p, cfg); } catch (e) { acts = [{kind: 'block', step: '', message: `Autopilot error: ${(e as Error).message}`}]; }
    const now = new Date().toISOString();
    for (const a of acts) {
      if (p.status !== 'running') break;
      try { await this.apply(a, p, {channel, root, ch, slug, v}, now); } catch (e) {
        p.status = 'blocked'; p.message = (e as Error).message;
        p.decisions.push({step: 'step' in a ? a.step : '', at: now, verdict: 'stopped', reason: (e as Error).message});
      }
    }
    if (p.status === 'running') {
      const going = this.d.runs(channel, root, slug).filter((r) => r.status === 'queued' || r.status === 'running');
      p.message = going.length ? `${going.map((r) => r.label).join(' · ')}` : 'Working';
    }
    this.save(root, ch, p);
    if (p.status !== 'running') this.active.delete(`${root}|${slug}`);
  }

  private async apply(a: Action, p: PilotState, c: {channel: string; root: string; ch: Channel; slug: string; v: VideoState}, now: string) {
    const step = (id: string) => c.v.steps.find((s) => s.id === id);
    switch (a.kind) {
      case 'run': {
        // Already queued or running (a rerun asked for twice): not a block, the next tick sees its result.
        if (this.d.runs(c.channel, c.root, c.slug).some((x) => x.step === a.step && (x.status === 'queued' || x.status === 'running'))) return;
        const r = this.d.start({channel: c.channel, root: c.root, slug: c.slug, step: a.step, langs: a.langs, extra: {instruction: a.instruction}});
        p.runs.push(r.id);
        if (a.langs?.length) for (const l of a.langs) {
          const k = `${a.step}:${l}`;
          p.tries[k] = (Array.isArray(a.fresh) && a.fresh.includes(l)) ? 1 : (p.tries[k] ?? 0) + 1;
        }
        p.tries[a.step] = a.fresh === true ? 1 : (p.tries[a.step] ?? 0) + 1;
        delete p.instruction[a.step];
        p.decisions.push({step: a.step, at: now, verdict: 'started', reason: a.why ?? 'Starting', run: r.id});
        return;
      }
      case 'review': {
        const s = step(a.step);
        const r = this.d.start({channel: c.channel, root: c.root, slug: c.slug, step: a.step, review: {files: (s?.outputs ?? []).map((o) => o.path).slice(0, 40)}});
        p.runs.push(r.id);
        p.reviewing[a.step] = a.fingerprint;
        p.tries[`review:${a.step}`] = (p.tries[`review:${a.step}`] ?? 0) + 1;
        p.decisions.push({step: a.step, at: now, verdict: 'checking', reason: a.why ?? 'Checking', run: r.id});
        return;
      }
      case 'approve':
        await this.d.decide({channel: c.channel, root: c.root, ch: c.ch, slug: c.slug, id: a.step, status: 'approved', note: `Autopilot: ${a.reason}`});
        p.decisions.push({step: a.step, at: now, verdict: 'approved', reason: a.reason});
        return;
      case 'reset': {
        const owner = a.budget ?? a.steps[0];
        p.fixes[owner] = (p.fixes[owner] ?? 0) + 1;
        for (const id of a.steps) {
          delete p.reviewing[id];
          if (step(id)?.decision) await this.d.decide({channel: c.channel, root: c.root, ch: c.ch, slug: c.slug, id, status: null});
        }
        return;
      }
      case 'unapprove':
        delete p.reviewing[a.step];
        await this.d.decide({channel: c.channel, root: c.root, ch: c.ch, slug: c.slug, id: a.step, status: null});
        return;
      case 'note': p.decisions.push(a.decision); return;
      case 'pause': p.status = 'paused'; p.message = a.message; return;
      case 'block':
        p.status = 'blocked'; p.message = a.message;
        p.decisions.push({step: a.step, at: now, verdict: 'stopped', reason: a.message});
        return;
      case 'done': p.status = 'done'; p.message = a.message; return;
    }
  }
}
