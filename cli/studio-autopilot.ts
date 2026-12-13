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
import {AUTOPILOT_SCOPE, NETWORK_DOWN, NETWORK_MESSAGE, autopilotTick, dependents, keptKey, newPilot, type Action, type PilotState} from '../src/studio/flow';
import {parseBrief} from '../src/studio/lead';
import {writeJson} from '../src/studio/review';
import {sceneHashes, verifyScope} from '../src/studio/scope';
import {loadChannelAt} from '../src/studio/state';

type Deps = {
  video: (root: string, ch: Channel, slug: string) => Omit<VideoState, 'runs' | 'panels'>;
  runs: (channel: string, root: string, slug: string) => RunState[];
  start: (o: {channel: string; root: string; slug: string; step: string; langs?: string[]; extra?: {instruction?: string; fresh?: boolean; resume?: string}; review?: {files: string[]; scenes?: string[]}; scope?: {scenes: string[]};
    brief?: {instruction?: string; why?: string; tries: number}; leadBrief?: string}) => RunState;
  /** The video lead (src/studio/lead.ts): is it on for this channel, and bring its notes up to date with finished runs. */
  lead?: {on: (ch: Channel, step?: string) => boolean; sync: (root: string, ch: Channel, slug: string, runs: RunState[]) => void};
  stop: (id: string) => boolean;
  decide: (o: {channel: string; root: string; ch: Channel; slug: string; id: string; status: 'approved' | null; note?: string}) => Promise<unknown>;
  channels: () => {id: string; root: string}[];
};

const TICK_MS = 2500;
/** A started run counts as a try: per language for lane runs; `fresh` (inputs changed) restarts the count at 1. */
const countTry = (p: PilotState, a: {step: string; langs?: string[]; fresh?: boolean | string[]}) => {
  if (a.langs?.length) for (const l of a.langs) {
    const k = `${a.step}:${l}`;
    p.tries[k] = (Array.isArray(a.fresh) && a.fresh.includes(l)) ? 1 : (p.tries[k] ?? 0) + 1;
  }
  p.tries[a.step] = a.fresh === true ? 1 : (p.tries[a.step] ?? 0) + 1;
};
const MAX_DECISIONS = 200;
export type PilotCommand = 'start' | 'pause' | 'resume' | 'stop' | 'restart';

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

  command(cmd: PilotCommand, channel: string, root: string, ch: Channel, slug: string) {
    const key = `${root}|${slug}`;
    // A tick holds the state across awaits and saves it at the end: a command written meanwhile would be lost.
    // Queue it and apply it right after that tick.
    if (this.ticking.has(key)) { this.pending.set(key, () => this.command(cmd, channel, root, ch, slug)); return; }
    let p = this.get(root, ch, slug);
    if (cmd === 'restart') { this.restart(key, p, channel, root, ch, slug); return; }
    // Continue keeps the log: a fresh set of tries, same history (the owner reads what happened before).
    if (cmd === 'start' || !p) {
      const prev = p?.decisions ?? [];
      // A brief the lead already wrote (Autopilot ended or was blocked meanwhile) is kept: Try again uses it.
      const briefs = p?.status !== 'stopped' ? p?.briefing : undefined;
      p = newPilot(channel, slug);
      p.decisions = prev;
      if (briefs && Object.keys(briefs).length) p.briefing = briefs;
      if (prev.length) p.decisions.push({step: '', at: p.startedAt, verdict: 'started', reason: 'Autopilot continued'});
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
      delete p.briefing;
      p.status = 'stopped'; p.message = 'Stopped';
      this.active.delete(key);
    }
    this.save(root, ch, p);
    if (p.status === 'running') void this.tick(channel, root, slug);
  }

  /**
   * Start over from Topic: stop what is running, take back every step approval in Autopilot's range (the owner's
   * too: they asked for this), and mark each step to run once more although its files exist. Later steps wait for
   * the earlier ones as usual, so the video is made again in order. The log is kept.
   */
  private restart(key: string, prev: PilotState | null, channel: string, root: string, ch: Channel, slug: string) {
    for (const id of prev?.runs ?? []) this.d.stop(id);
    const p = newPilot(channel, slug);
    p.decisions = [...(prev?.decisions ?? []), {step: '', at: p.startedAt, verdict: 'started', reason: 'Starting over from Topic: approvals taken back, every step runs again'}];
    const steps = this.d.video(root, ch, slug).steps.filter((s) => AUTOPILOT_SCOPE.includes(s.id) && s.status !== 'skip');
    p.redo = Object.fromEntries(steps.filter((s) => !s.lane).map((s) => [s.id, true]));
    p.resumedAt = p.startedAt;
    this.save(root, ch, p);
    // No tick may read the video before the approvals are gone (it would see approved steps and skip them).
    this.ticking.add(key);
    void (async () => {
      try { for (const s of steps) if (s.status === 'approved' || s.status === 'stale' || s.status === 'changes') await this.d.decide({channel, root, ch, slug, id: s.id, status: null}); }
      finally {
        this.ticking.delete(key);
        const next = this.pending.get(key);
        if (next) { this.pending.delete(key); next(); }
        else { this.active.set(key, {channel, root, slug}); void this.tick(channel, root, slug); }
      }
    })();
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
    let runs = this.d.runs(channel, root, slug);
    const now0 = new Date().toISOString();
    // Workers waiting for their brief from the video lead: start each once its brief run has ended.
    if (await this.startBriefed(p, runs, {channel, root, ch, slug}, now0)) runs = this.d.runs(channel, root, slug);
    this.d.lead?.sync(root, ch, slug, runs);
    const v = {...this.d.video(root, ch, slug), runs, panels: []} as VideoState;
    const cfg = (ch as Channel & {autopilot?: {pauseAfter: string[]; maxFixes: number; maxRunMinutes?: number}}).autopilot ?? {pauseAfter: [], maxFixes: 2, maxRunMinutes: 45};
    this.checkScoped(p, runs, v, root, ch);
    let acts: Action[];
    try { acts = autopilotTick(v, runs, p, cfg); } catch (e) { acts = [{kind: 'block', step: '', message: `Autopilot error: ${(e as Error).message}`}]; }
    // A step whose brief is being written is as good as running: nothing else may start or check it meanwhile.
    const briefing = p.briefing ?? {};
    // Nor is the video done while a worker still waits for its brief.
    acts = acts.filter((a) => ('step' in a ? !briefing[a.step] || a.kind === 'block' : a.kind !== 'done' || !Object.keys(briefing).length));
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

  private storyboard = (root: string, ch: Channel, slug: string) => { try { return JSON.parse(readFileSync(join(root, ch.paths.videos, slug, 'storyboard.json'), 'utf8')); } catch { return null; } };

  /**
   * A scoped fix that ended: compare storyboard.json with what it was when the run started. Scenes outside the scope
   * must be identical. A gate's fix of outputs Claude already passed, with all narration untouched, needs no second
   * review (flow.ts approves on scopedOk once the gates pass); anything else gets a review of the named scenes.
   */
  private checkScoped(p: PilotState, runs: RunState[], v: VideoState, root: string, ch: Channel) {
    for (const [id, sc] of Object.entries(p.scoped ?? {})) {
      if (sc.verified) continue;
      const r = runs.find((x) => x.id === sc.run);
      if (r && (r.status === 'queued' || r.status === 'running')) continue;
      if (!r || r.status !== 'done') { delete p.scoped![id]; continue; }
      const res = verifyScope(sc.before, sceneHashes(this.storyboard(root, ch, p.slug)), sc.scenes);
      sc.verified = {kept: res.kept, narrationKept: !res.narration.length, changed: res.changed, outside: res.outside};
      const name = v.steps.find((s) => s.id === id)?.name ?? id;
      const at = new Date().toISOString();
      if (!res.kept) p.decisions.push({step: id, at, verdict: 'warning', reason: `${name}'s scoped fix also changed ${res.outside.length} scene${res.outside.length > 1 ? 's' : ''} it was not asked to (${res.outside.slice(0, 6).join(', ')}): the whole step is checked again`, run: sc.run});
      else if (!res.changed.length) p.decisions.push({step: id, at, verdict: 'warning', reason: `${name}'s scoped fix changed nothing in storyboard.json`, run: sc.run});
      const fp = v.steps.find((s) => s.id === id)?.fingerprint;
      const wordsKept = res.kept && !res.narration.length && res.changed.length > 0;
      if (id === 'visuals' && sc.by === 'gate' && wordsKept && p.passed?.[id] && fp) p.scopedOk = {...p.scopedOk, [id]: fp};
      // Localize translates the words: none changed, so its work stands (flow.ts approves it again as it is).
      const loc = v.steps.find((s) => s.id === 'localize');
      if (id === 'visuals' && wordsKept && loc && loc.status !== 'skip' && loc.outputs.length && p.passed?.localize) p.kept = {...p.kept, localize: keptKey(v, loc)};
      else if (id === 'visuals' && p.kept) delete p.kept.localize;
    }
  }

  /** Start the workers whose brief run has ended (with the brief; without it if the lead failed). True when any started. */
  private async startBriefed(p: PilotState, runs: RunState[], c: {channel: string; root: string; ch: Channel; slug: string}, now: string) {
    let started = false;
    for (const [id, b] of Object.entries(p.briefing ?? {})) {
      const br = runs.find((r) => r.id === b.run);
      if (br && (br.status === 'queued' || br.status === 'running')) continue;
      // Not running: keep it for Continue / Try again. Stopped by the owner: drop it (the next tick decides afresh).
      if (p.status !== 'running') continue;
      delete p.briefing![id];
      if (br?.status === 'stopped') continue;
      // No brief (usage limit, sign-in, a crash): stop rather than send the worker in blind. Try again writes a new brief.
      if (br?.status === 'failed' || !br) {
        const why = br ? br.log.filter((l) => !/^[✓■]/.test(l) && l.trim()).at(-1)?.replace(/^✗ /, '').slice(0, 200) ?? `exit ${br.code ?? '?'}` : 'its run is gone';
        p.status = 'blocked';
        // A lost connection is nobody's fault and the same for every run: say that, not "exit 1".
        p.message = br && NETWORK_DOWN.test(br.log.slice(-12).join('\n')) ? `The video lead's brief for ${id} was cut off: ${NETWORK_MESSAGE}` : `The video lead could not write the brief for ${id}: ${why}`;
        p.decisions.push({step: id, at: now, verdict: 'stopped', reason: p.message, ...(br ? {run: br.id} : {})});
        return started;
      }
      const brief = parseBrief(br.result).brief;
      try {
        const r = this.d.start({channel: c.channel, root: c.root, slug: c.slug, step: id, langs: b.action.langs, extra: {instruction: b.action.instruction}, ...(brief ? {leadBrief: brief} : {})});
        p.runs.push(r.id);
        countTry(p, b.action);
        if (p.redo) delete p.redo[id];
        delete p.instruction[id];
        p.decisions.push({step: id, at: now, verdict: brief ? 'started' : 'warning', reason: brief ? `Worker started with the lead's brief. ${b.action.why ?? ''}`.trim() : 'The video lead finished but wrote no brief: the worker starts with the step\'s own instructions', run: r.id});
        started = true;
      } catch (e) {
        p.decisions.push({step: id, at: now, verdict: 'warning', reason: `Could not start after the brief: ${(e as Error).message}`});
      }
    }
    return started;
  }

  private async apply(a: Action, p: PilotState, c: {channel: string; root: string; ch: Channel; slug: string; v: VideoState}, now: string) {
    const step = (id: string) => c.v.steps.find((s) => s.id === id);
    switch (a.kind) {
      case 'run': {
        // Already queued or running (a rerun asked for twice): not a block, the next tick sees its result.
        if (this.d.runs(c.channel, c.root, c.slug).some((x) => (x.step === a.step || x.step === `lead:${a.step}`) && (x.status === 'queued' || x.status === 'running')) || p.briefing?.[a.step]) return;
        // A scoped fix: no brief (the failures are the brief), a fresh small session, and a record of the storyboard as
        // it is now, so the result can be checked in code.
        if (a.scope && step(a.step)?.runner === 'claude') {
          const before = sceneHashes(this.storyboard(c.root, c.ch, c.slug));
          const r = this.d.start({channel: c.channel, root: c.root, slug: c.slug, step: a.step, langs: a.langs, extra: {instruction: a.instruction, fresh: true}, scope: {scenes: a.scope.scenes}});
          p.runs.push(r.id);
          countTry(p, a);
          if (p.redo) delete p.redo[a.step];
          delete p.instruction[a.step];
          if (p.scopedOk) delete p.scopedOk[a.step];
          p.scoped = {...p.scoped, [a.step]: {run: r.id, scenes: a.scope.scenes, by: a.scope.by ?? 'gate', before}};
          p.decisions.push({step: a.step, at: now, verdict: 'started', reason: a.why ?? 'Scoped fix', run: r.id});
          return;
        }
        // A full run of the step: what a scoped fix or an earlier review settled no longer holds.
        if (step(a.step)?.runner === 'claude') { if (p.scoped) delete p.scoped[a.step]; if (p.passed) delete p.passed[a.step]; if (p.scopedOk) delete p.scopedOk[a.step]; if (p.kept) { delete p.kept[a.step]; for (const d of dependents(a.step)) delete p.kept[d]; } }
        // With a video lead, a Claude step first gets its brief; the worker starts when the brief is ready (startBriefed).
        if (this.d.lead?.on(c.ch, a.step) && step(a.step)?.runner === 'claude' && !a.resume) {
          const r = this.d.start({channel: c.channel, root: c.root, slug: c.slug, step: a.step, langs: a.langs, brief: {instruction: a.instruction, why: a.why, tries: p.tries[a.step] ?? 0}});
          p.runs.push(r.id);
          p.briefing = {...p.briefing, [a.step]: {run: r.id, at: now, action: {step: a.step, ...(a.langs ? {langs: a.langs} : {}), ...(a.instruction ? {instruction: a.instruction} : {}), ...(a.why ? {why: a.why} : {}), ...(a.fresh ? {fresh: a.fresh} : {})}}};
          p.decisions.push({step: a.step, at: now, verdict: 'started', reason: `Video lead is writing the brief. ${a.why ?? ''}`.trim(), run: r.id});
          return;
        }
        const r = this.d.start({channel: c.channel, root: c.root, slug: c.slug, step: a.step, langs: a.langs, extra: {instruction: a.instruction, ...(a.resume ? {resume: a.resume} : p.redo?.[a.step] ? {fresh: true} : {})}});
        p.runs.push(r.id);
        countTry(p, a);
        if (p.redo) delete p.redo[a.step];
        delete p.instruction[a.step];
        p.decisions.push({step: a.step, at: now, verdict: 'started', reason: a.why ?? 'Starting', run: r.id});
        return;
      }
      case 'review': {
        const s = step(a.step);
        const r = this.d.start({channel: c.channel, root: c.root, slug: c.slug, step: a.step, review: {files: (s?.outputs ?? []).map((o) => o.path).slice(0, 40), ...(a.scenes?.length ? {scenes: a.scenes} : {})}});
        p.runs.push(r.id);
        p.reviewing[a.step] = a.fingerprint;
        p.tries[`review:${a.step}`] = (p.tries[`review:${a.step}`] ?? 0) + 1;
        p.decisions.push({step: a.step, at: now, verdict: 'checking', reason: a.why ?? 'Checking', run: r.id});
        return;
      }
      case 'approve':
        await this.d.decide({channel: c.channel, root: c.root, ch: c.ch, slug: c.slug, id: a.step, status: 'approved', note: `Autopilot: ${a.reason}`});
        p.decisions.push({step: a.step, at: now, verdict: 'approved', reason: a.reason});
        // Claude's review (or a verified fix on top of it) passed these outputs: a later scoped gate fix can build on that.
        if (step(a.step)?.runner === 'claude') p.passed = {...p.passed, [a.step]: true};
        return;
      case 'reset': {
        const owner = a.budget ?? a.steps[0];
        p.fixes[owner] = (p.fixes[owner] ?? 0) + 1;
        if (a.instruction) p.instruction[a.instruction.step] = [p.instruction[a.instruction.step], a.instruction.text].filter(Boolean).join('\n\nAlso: ');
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
      case 'pause': p.status = 'paused'; p.message = a.message; if (a.long) p.long = [...(p.long ?? []), a.long].slice(-20); return;
      case 'block':
        p.status = 'blocked'; p.message = a.message;
        p.decisions.push({step: a.step, at: now, verdict: 'stopped', reason: a.message});
        return;
      case 'done': p.status = 'done'; p.message = a.message; return;
    }
  }
}
