/**
 * The studio's runs go through the platform job queue (src/queue), like `vp queue`: each run is a one-job queue in
 * <channel>/<out>/queue/<id>/ (queue.json with origin.by = studio, job state, log file). Slots are leased
 * channel-wide, so a studio render waits for a `vp queue` render and the other way round (render 1, stills 1,
 * claude 2, light 4). History is the queue folder: `vp queue list` shows studio runs too, and nothing is kept only in memory.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import type {RunState, ClaudeInfo} from '../src/studio/api-types';
import {stepById} from '../src/studio/steps';
import {dependents} from '../src/studio/flow';
import {loadChannelAt} from '../src/studio/state';
import {readApprovals, readComments} from '../src/studio/review';
import {claudeArgs, claudeEnv, claudePrompt, reviewPrompt} from '../src/studio/claude';
import {BRIEF_PREFIX, LEAD_SESSION_ARG, LeadStore, briefPrompt, leadReviewPrompt, leadSlot} from '../src/studio/lead';
import type {Channel} from '../src/schema/channel';
import {QueueStore, newQueueId, runQueue, slotFor, type JobSpec, type QueueOrigin, type QueueSpec, type QueueView} from '../src/queue';
import {createExecutor} from './queue-exec';
import {routedExecutor} from './run-exec';
import {standardFor} from '../src/standard';
import {modelFor, type ModelsConfig, type ModelRole} from '../src/models/config';
import {scopedPrompt} from '../src/studio/scope';
import {claudeBin, claudeStatus, type ClaudeStatus} from '../src/studio/setup';

export type RunnerOpts = {platform: string; design?: string; workspace: string};
const MAX_LOG = 200;
/** First arg of a job that runs with the studio's own vp (src/studio/steps.ts platformVp). */
const PLATFORM_VP = '@studio-vp';
/** Steps made from this one (directly or not), by name: not this step's job. */
const laterNames = (id: string) => dependents(id).map((d) => stepById(d)?.name ?? d);
const NOISE = /Memory reported|docker run|lower amount|differing memory|^=== /;

export class Runner {
  private claude: ClaudeInfo | undefined;
  private promptsFlag = false;
  /** Queue id -> channel root, for runs started or seen by this server (the API addresses a run by id only). */
  private roots = new Map<string, string>();
  private makeExec = () => routedExecutor(createExecutor({vpCommand: (root, args) => this.vp(root, args).cmd, claudeBin: this.status?.bin ?? claudeBin(this.opts.workspace)}));
  private exec!: ReturnType<typeof routedExecutor>;
  constructor(readonly opts: RunnerOpts) { this.exec = this.makeExec(); }

  /** Is Claude Code installed and signed in? Checked once (a second); recheck() after the owner signs in. */
  claudeInfo(): ClaudeInfo {
    if (this.claude !== undefined) return this.claude;
    const st = this.claudeStatus();
    this.claude = st.available ? {available: true, version: st.version, auth: st.signedIn ? st.auth : 'not signed in: see Setup', note: st.note} : {available: false, note: 'Claude Code not found: see Setup'};
    return this.claude;
  }
  private status: ClaudeStatus | undefined;
  claudeStatus(): ClaudeStatus {
    if (!this.status) { this.status = claudeStatus(this.opts.workspace); this.promptsFlag = this.status.promptsFlag; this.exec = this.makeExec(); }
    return this.status;
  }
  /** For the chat (cli/studio-chat.ts), which runs Claude itself: binary and flags, or null when not signed in. */
  claudeCli(): {bin: string; promptsFlag: boolean} | null {
    const st = this.claudeStatus();
    return st.available && st.signedIn ? {bin: st.bin ?? claudeBin(this.opts.workspace), promptsFlag: this.promptsFlag} : null;
  }
  recheck() { this.claude = undefined; this.status = undefined; return this.claudeStatus(); }

  private store = (root: string) => new QueueStore(join(root, loadChannelAt(root).paths.out, 'queue'));
  /** The video leads of a channel (src/studio/lead.ts). */
  leads = (root: string, ch: Channel = loadChannelAt(root)) => new LeadStore(join(root, ch.paths.out, 'studio', 'lead'));
  /** Does this channel use a video lead? channel.yaml autopilot.lead (default on). */
  /** `lead: [script, visuals]` turns it on for those steps only (the others run and are checked fresh). */
  leadOn = (ch: Channel, step?: string) => {
    const l = (ch as Channel & {autopilot?: {lead?: boolean | string[]}}).autopilot?.lead;
    return Array.isArray(l) ? (step ? (l as string[]).includes(step) : l.length > 0) : l !== false;
  };
  /** channel.yaml `models:` for this kind of run (src/models/config.ts); undefined = the account default. */
  private model = (ch: Channel, role: ModelRole) => modelFor((ch as Channel & {models?: ModelsConfig}).models, role, process.env);

  /** A studio run, read back from its queue folder. */
  private toRun(store: QueueStore, v: QueueView): RunState {
    const o = v.origin!;
    const job = v.jobs[0];
    const st = v.states[job.id];
    const alive = !!v.runner?.alive;
    const status: RunState['status'] = st.status === 'done' ? 'done' : st.status === 'failed' || st.status === 'blocked' ? 'failed'
      : st.status === 'running' ? (alive ? 'running' : 'stopped') : alive && !v.runner?.stopRequested ? 'queued' : 'stopped';
    const logFile = store.logFile(v.id, job.id);
    const log = existsSync(logFile) ? readFileSync(logFile, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !NOISE.test(l)).slice(-MAX_LOG) : [];
    if (status === 'done') log.push(`✓ ${o.label} finished`); else if (status === 'failed') log.push(`✗ ${o.label} failed (exit ${st.exitCode ?? '?'})`); else if (status === 'stopped') log.push('■ stopped');
    return {id: v.id, channel: o.channel, slug: o.slug, step: o.step, runner: o.runner, label: o.label, command: o.command, status,
      queuedAt: v.createdAt, startedAt: st.startedAt, endedAt: st.endedAt, code: st.exitCode, log,
      ...(st.meta?.contextTokens ? {contextTokens: st.meta.contextTokens} : {}), ...(st.meta?.session ? {session: st.meta.session} : {}), ...(st.meta?.result !== undefined ? {result: st.meta.result} : {}), ...(st.meta?.costUsd !== undefined ? {costUsd: st.meta.costUsd} : {}), ...(st.meta?.tokens ? {tokens: st.meta.tokens} : {}), ...(st.meta?.model ? {model: st.meta.model} : {})};
  }
  /** Studio runs of one video, newest first (last 20). */
  private studioQueues(root: string, channel: string, slug?: string) {
    const store = this.store(root);
    const out: {store: QueueStore; v: QueueView}[] = [];
    for (const id of store.ids().reverse()) {
      if (out.length >= 20) break;
      let v: QueueView;
      try { v = store.read(id); } catch { continue; }
      if (v.origin?.by !== 'studio' || v.origin.channel !== channel || (slug && v.origin.slug !== slug)) continue;
      this.roots.set(id, root);
      out.push({store, v});
    }
    return out;
  }
  runsFor(channel: string, slug: string, root?: string): RunState[] {
    return root ? this.studioQueues(root, channel, slug).map(({store, v}) => this.toRun(store, v)) : [];
  }
  get(id: string) {
    const root = this.roots.get(id);
    if (!root) return null;
    const store = this.store(root);
    try { return this.toRun(store, store.read(id)); } catch { return null; }
  }

  /** vp for this channel: its own pinned copy (node_modules/.bin/vp) when installed, else the workspace's platform repo. */
  /** The vp a Claude step should call: the studio's own, run from the channel folder (Claude's working directory). */
  private vpForClaude = () => `node "${join(this.opts.platform, 'cli', 'vp.mjs')}" --channel .`;

  private vp(root: string, args: string[]) {
    // PLATFORM_VP first arg (set by start() for platformVp steps; kept in queue.json so a resumed job does the same).
    if (args[0] === PLATFORM_VP) {
      const rest = args.slice(1);
      return {cmd: [process.execPath, join(this.opts.platform, 'cli', 'vp.mjs'), '--channel', root, ...rest], shown: `vp ${rest.join(' ')} (studio's vp)`};
    }
    const own = join(root, 'node_modules', '@studio', 'video-platform', 'cli', 'vp.mjs');
    const scoped = existsSync(join(root, 'node_modules')) ? readdirSync(join(root, 'node_modules')).filter((d) => d.startsWith('@')).map((d) => join(root, 'node_modules', d, 'video-platform', 'cli', 'vp.mjs')).find(existsSync) : undefined;
    const bin = [own, scoped].find((f) => f && existsSync(f)) ?? join(this.opts.platform, 'cli', 'vp.mjs');
    return {cmd: [process.execPath, bin, '--channel', root, ...args], shown: `vp ${args.join(' ')}`};
  }

  /** Queue a step (vp or Claude) or an extension action: one job in a new queue, run in this process. */
  start(o: {channel: string; root: string; slug: string; step?: string; langs?: string[]; extra?: {instruction?: string; fresh?: boolean; final?: boolean; resume?: string}; reviewer: string; action?: {label: string; vp: string[]};
    /** Autopilot's read-only review of a Claude step's outputs (run key "review:<step>"). */
    review?: {files: string[]; scenes?: string[]}; by?: 'autopilot';
    /** A scoped fix: the worker edits only these scenes of storyboard.json (src/studio/scope.ts). */
    scope?: {scenes: string[]};
    /** Ask the video lead for the brief of this Claude step (run key "lead:<step>"); Autopilot starts the worker after it. */
    brief?: {instruction?: string; why?: string; tries: number};
    /** A worker started with the lead's brief. */
    leadBrief?: string}): RunState {
    const ch = loadChannelAt(o.root);
    const mine = this.studioQueues(o.root, o.channel, o.slug).map(({store, v}) => ({v, r: this.toRun(store, v)}));
    const stepKey = o.review ? `review:${o.step}` : o.brief ? `${BRIEF_PREFIX}${o.step}` : o.step ?? o.action?.label;
    const busy = mine.find(({r}) => r.step === stepKey && (r.status === 'queued' || r.status === 'running'));
    if (busy) throw new Error(`${busy.r.label} is already ${busy.r.status}`);
    const id = newQueueId();
    const langs = (o.langs ?? []).filter((l) => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(l));
    let job: Omit<JobSpec, 'id' | 'slot'> & {slot?: string};
    let origin: QueueOrigin;
    let prompt: string | undefined;
    if (o.review) {
      const step = stepById(o.step ?? '');
      if (!step) throw new Error(`unknown step ${o.step}`);
      const info = this.claudeInfo();
      if (!info?.available) throw new Error(info?.note ?? 'Claude Code is not available');
      if (this.leadOn(ch, step.id)) {
        // The video lead checks the worker's result with what it remembers of this video (same verdict line).
        const leads = this.leads(o.root, ch);
        const lead = leads.ensure(o.slug);
        const report = mine.find(({r}) => r.step === step.id && r.runner === 'claude' && r.status === 'done')?.r.result;
        prompt = leadReviewPrompt({step, slug: o.slug, videosDir: ch.paths.videos, files: o.review.files, langs: ch.languages, later: laterNames(step.id), notes: lead.notes, started: leads.started(lead), report, scenes: o.review.scenes});
        const args = [...claudeArgs({prompt, addDirs: [], promptsFlag: this.promptsFlag, model: this.model(ch, {kind: 'lead'}), readOnly: true}), LEAD_SESSION_ARG, lead.session, leads.marker(lead)];
        job = {slug: o.slug, step: `review:${step.id}`, kind: 'claude', args, after: [], slot: leadSlot(o.slug)};
        origin = {by: 'studio', channel: o.channel, slug: o.slug, step: `review:${step.id}`, runner: 'claude', label: `Lead checks ${step.name}`, command: `claude -p "<lead check ${step.id}>" --resume ${lead.session.slice(0, 8)} (read-only)`};
      } else {
        prompt = reviewPrompt({step, slug: o.slug, videosDir: ch.paths.videos, files: o.review.files, langs: ch.languages, later: laterNames(step.id), scenes: o.review.scenes});
        const args = claudeArgs({prompt, addDirs: [], promptsFlag: this.promptsFlag, model: this.model(ch, {kind: 'review'}), readOnly: true});
        job = {slug: o.slug, step: `review:${step.id}`, kind: 'claude', args, after: [], slot: 'claude'};
        origin = {by: 'studio', channel: o.channel, slug: o.slug, step: `review:${step.id}`, runner: 'claude', label: `Check ${step.name} (Autopilot)`, command: `claude -p "<review ${step.id}>" (read-only)`};
      }
    } else if (o.brief) {
      const step = stepById(o.step ?? '');
      if (!step) throw new Error(`unknown step ${o.step}`);
      const info = this.claudeInfo();
      if (!info?.available) throw new Error(info?.note ?? 'Claude Code is not available');
      const leads = this.leads(o.root, ch);
      const lead = leads.ensure(o.slug);
      prompt = briefPrompt({step, slug: o.slug, videosDir: ch.paths.videos, langs: o.langs?.length ? o.langs : ch.languages, notes: lead.notes, started: leads.started(lead), later: laterNames(step.id), instruction: o.brief.instruction, why: o.brief.why, tries: o.brief.tries});
      const args = [...claudeArgs({prompt, addDirs: [], promptsFlag: this.promptsFlag, model: this.model(ch, {kind: 'lead'}), readOnly: true}), LEAD_SESSION_ARG, lead.session, leads.marker(lead)];
      job = {slug: o.slug, step: `${BRIEF_PREFIX}${step.id}`, kind: 'claude', args, after: [], slot: leadSlot(o.slug)};
      origin = {by: 'studio', channel: o.channel, slug: o.slug, step: `${BRIEF_PREFIX}${step.id}`, runner: 'claude', label: `Lead briefs ${step.name}`, command: `claude -p "<lead brief ${step.id}>" --resume ${lead.session.slice(0, 8)} (read-only)`};
    } else if (o.action) {
      const args = o.action.vp.map((a) => a.replace('{slug}', o.slug));
      job = {slug: o.slug, step: o.action.label, args, after: []};
      origin = {by: 'studio', channel: o.channel, slug: o.slug, step: o.action.label, runner: 'action', label: o.action.label, command: `vp ${args.join(' ')}`};
    } else {
      const step = stepById(o.step ?? '');
      if (!step) throw new Error(`unknown step ${o.step}`);
      if (step.runner === 'vp') {
        const args = step.vp!.map((a) => a.replace('{slug}', o.slug));
        if (langs.length && step.id !== 'claims' && step.id !== 'check') args.push('--lang', langs.join(','));
        if (step.id === 'render' && o.extra?.final) args.splice(args.indexOf('--draft'), 1);
        job = {slug: o.slug, step: step.id, args: step.platformVp ? [PLATFORM_VP, ...args] : args, after: []};
        origin = {by: 'studio', channel: o.channel, slug: o.slug, step: step.id, runner: 'vp', label: step.name, command: `vp ${args.join(' ')}`};
      } else {
        const info = this.claudeInfo();
        if (!info?.available) throw new Error(info?.note ?? 'Claude Code is not available');
        const vdir = join(o.root, ch.paths.videos, o.slug);
        const sb = existsSync(join(vdir, 'storyboard.json')) ? JSON.parse(readFileSync(join(vdir, 'storyboard.json'), 'utf8')) : null;
        const scoped = o.scope?.scenes.length ? o.scope.scenes : undefined;
        const leadOn = this.leadOn(ch, step.id);
        prompt = scoped ? scopedPrompt({step, slug: o.slug, videosDir: ch.paths.videos, scenes: scoped, instruction: (o.extra?.instruction ?? '').slice(0, 6000), langs: (sb?.meta?.langs ?? ch.languages).filter((l: string) => l !== (sb?.meta?.base ?? ch.baseLanguage)), vp: this.vpForClaude(), runId: id}) : claudePrompt({
          step, slug: o.slug, videosDir: ch.paths.videos, runId: id, langs: sb?.meta?.langs ?? ch.languages,
          comments: readComments(join(vdir, 'comments.json')).comments,
          changesNote: (() => { const d = readApprovals(join(vdir, 'approvals.json')).steps[step.id]; return d?.status === 'changes' ? d.note : undefined; })(),
          instruction: o.extra?.instruction?.slice(0, 4000),
          vp: this.vpForClaude(), later: laterNames(step.id),
          ...(step.id === 'visuals' ? {pace: {maxBeatGapS: standardFor(ch.standard).pace.maxBeatGapS}} : {}),
          // A worker gets the lead's brief (Autopilot) or, when the owner starts it, the lead's notes.
          ...(leadOn ? {lead: o.leadBrief ? {brief: o.leadBrief} : {notes: this.leads(o.root, ch).get(o.slug)?.notes || undefined}} : {}),
        });
        // Same step again: continue the last Claude session, so it remembers the previous round (unless "fresh").
        // With a video lead, workers start fresh: the lead's brief carries what they need to know.
        // A scoped fix is always a fresh, small session: resuming carries every earlier round's context into the fix.
        const last = leadOn || scoped ? undefined : mine.find(({r}) => r.step === step.id && r.runner === 'claude' && r.session && r.status === 'done')?.r;
        // The design repo (component sources) is only an input of the steps that draw.
        const addDirs = [this.opts.platform, ['visuals', 'thumbnail'].includes(step.id) ? this.opts.design : undefined].filter((d): d is string => !!d && existsSync(d));
        const model = this.model(ch, {kind: 'step', step: step.id, scoped: !!scoped});
        const args = claudeArgs({prompt, addDirs, pluginDir: !scoped && existsSync(join(this.opts.platform, '.claude-plugin')) ? this.opts.platform : undefined, resume: o.extra?.resume ?? (o.extra?.fresh ? undefined : last?.session), promptsFlag: this.promptsFlag, model});
        job = {slug: o.slug, step: step.id, kind: 'claude', args, after: [], slot: 'claude'};
        origin = {by: 'studio', channel: o.channel, slug: o.slug, step: step.id, runner: 'claude', label: scoped ? `${step.name}: fix ${scoped.length} scene${scoped.length > 1 ? 's' : ''}` : `${step.name} (Claude)`, command: `claude -p "<${scoped ? `scoped fix: ${scoped.slice(0, 4).join(', ')}` : `${step.skill} prompt`}>"${model ? ` --model ${model}` : ''}${last?.session && !o.extra?.fresh ? ` --resume ${last.session.slice(0, 8)}` : ''}`};
      }
    }
    const jobId = `${o.slug}.${String(origin.step).toLowerCase().replace(/[^\w.-]+/g, '-')}`;
    const spec: QueueSpec = {version: 1, id, createdAt: new Date().toISOString(), title: `studio · ${o.slug} · ${origin.label}`, channelRoot: o.root,
      options: {steps: [job.step]}, jobs: [{...job, id: jobId, slot: job.slot ?? slotFor(job.args[0] === PLATFORM_VP ? job.args.slice(1) : job.args)}], origin};
    const store = this.store(o.root);
    store.create(spec);
    if (prompt) writeFileSync(store.logFile(id, jobId), `prompt:\n${prompt}\n`);
    this.roots.set(id, o.root);
    // Runs in this process; the queue files are the record. A crash leaves the job pending: `vp queue run <id>` resumes it.
    runQueue(store, id, {exec: this.exec, concurrency: 1, pollMs: 500}).catch((e) => {
      writeFileSync(store.logFile(id, jobId), `could not run: ${(e as Error).message}\n`, {flag: 'a'});
    });
    return this.toRun(store, store.read(id));
  }

  /** The full log file of a studio run, for reports. */
  logPath(id: string) {
    const root = this.roots.get(id);
    if (!root) return undefined;
    const store = this.store(root);
    try { return store.logFile(id, store.read(id).jobs[0].id); } catch { return undefined; }
  }

  stop(id: string) {
    const root = this.roots.get(id);
    return root ? this.store(root).requestStop(id) : false;
  }

  /** Record vp's own credit-gate approval (storyboard.json `approved`). Quick, so it runs directly, not queued. */
  async vpApprove(_channel: string, root: string, slug: string, stage: 'script' | 'draft') {
    const {cmd, shown} = this.vp(root, ['approve', slug, stage]);
    const r = spawnSync(cmd[0], cmd.slice(1), {cwd: root, encoding: 'utf8', timeout: 60000});
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').filter((l) => l.trim());
    return {ok: r.status === 0, message: r.status === 0 ? `${shown}: ${out.at(-1) ?? 'ok'}` : `${shown} refused: ${out.at(-1) ?? `exit ${r.status}`}`};
  }
}
