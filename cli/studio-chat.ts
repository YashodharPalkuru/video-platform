/**
 * The video's chat: one agent session per video that does the work (skill video-explainer) and talks to the owner.
 * The lead is any agent (Claude Code, Codex, Antigravity): the channel's Settings value when the video's first message
 * goes, then locked for that video (ChatState.lead). Claude takes the owner's later messages while it works (stdin);
 * other agents answer one message at a time and later ones wait in the queue. Conversation in <out>/studio/chat/<slug>.json; the session id is kept there, so a studio restart (or opening
 * the session in Claude Code) continues the same conversation. Each owner message resumes the session with the
 * owner's words; Claude may edit the channel repo and run vp, but never spends money or uploads (CLAUDE_DENIED), so
 * those happen on the owner's clicks (cli/studio/). Answers stream into the file; the app polls it.
 */
import {onKey} from '../src/studio/aikeys';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import type {Channel} from '../src/schema/channel';
import {adapter, AGENT_CAPS, parseModelRef, planLimit, priceFor, tokensUsd, type AgentId} from '../src/agents';
import {markAgent} from '../src/agents/lineage';
import {AGENT_RUN_ENV} from '../src/studio/onboard';
import {agentRunModel} from '../src/agents/setup';
import type {ChatFile, ChatMessage, ChatState, RunTool} from '../src/studio/api-types';
import {directorPrompt, parseDirector, templateDecisions, withFiles} from '../src/studio/director';
import {platformLibrary} from '../src/library/library';
import {readChoices, stylesFor} from '../src/templates/choices';
import {TEMPLATE_FILE} from '../src/templates/templates';
import {harnessAttach} from './harness-attach';
import {writeJson} from '../src/studio/json';
import {detach} from '../src/studio/uploads';
import {episodesOf, readSeries, readVideoSeries, SERIES_DIR} from '../src/series/series';
import {stopTree} from '../src/host/os';
import {appendCostEntry, readCostLedger} from '../src/ledger/store';
import {agentEntry, resultTokens, runShare, zeroTokens} from '../src/ledger/claude';

export type Ctx = {channel: string; root: string; ch: Channel; slug: string};
type Deps = {
  /** The agent's binary when it is installed and signed in, else null. */
  agent: (id: AgentId) => {bin: string; promptsFlag?: boolean} | null;
  /** The channel's lead model value (Settings' chat job): "opus", "codex:gpt-6.2", "agy". */
  lead: (c: Ctx) => string;
  platform: string;
  /** How Claude calls vp from the channel folder. */
  vp: string;
  /** Where the video is (the rail in one line), told to Claude with every message. */
  rail?: (c: Ctx) => string | undefined;
  /** The rail's steps, to notice when an answer took the video back to an earlier step. */
  steps?: (c: Ctx) => {id: string; name: string; state: string}[] | undefined;
  /** Start a long step as a studio job (Claude's run block): the job's id. Throws when it cannot start. */
  run?: (c: Ctx, tool: RunTool, only?: string, note?: string) => string;
  /** The answer ended without a run block: start what the lead queued with job_start, if anything (the job's id). */
  queued?: (c: Ctx) => string | undefined;
  /** The other agents that could lead now, on a plan the owner is signed in to: offered when the lead's plan runs out. */
  others?: (id: AgentId) => {lead: string; label: string}[];
  /** Claude starts an answer on this video (the store takes its lease). */
  onStart?: (c: Ctx) => void;
  /** Claude's answer ended, however it ended (the store pushes what it changed). */
  onEnd?: (c: Ctx) => void;
};
const MAX_MESSAGES = 300;
/** The longest message. The owner is told when theirs is longer (routes); a job's report is cut. */
export const MAX_TEXT = 20_000;
/** One answer may take a while: images are 2-3 minutes each. The owner can stop it any time. */
const TIMEOUT_MS = 60 * 60_000;
/** An agent that prints nothing this long is stuck (Antigravity hung twice in the 21 Dec check). Claude is exempt: a long vp command prints nothing until it ends. */
const IDLE_MS = 20 * 60_000;
/** How often in a row the studio sends a lead on after a blocked command, before it asks the owner. */
const MAX_GO_ON = 2;
const TRAIL = 8;
const LOG = 60;

const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };

export class StudioChat {
  private kids = new Map<string, ReturnType<typeof spawn>>();
  private stopped = new Set<string>();
  /** Answers in a row that ended on a blocked command, per video. */
  private blocked = new Map<string, number>();
  /** Videos whose queued message goes as soon as the answer being stopped has ended (Send now). */
  private sendAfterStop = new Set<string>();
  /** The running answer's stdin: a message the owner sends while Claude works joins that answer. */
  private live = new Map<string, {add: (text: string, message: string) => boolean; reply: string}>();
  constructor(private d: Deps) {}

  private key = (c: Ctx) => `${c.root}|${c.slug}`;
  private file = (c: Ctx) => join(c.root, c.ch.paths.out, 'studio', 'chat', `${c.slug}.json`);
  busy = (c: Ctx) => this.kids.has(this.key(c));
  busyAny = () => this.kids.size > 0;

  get(c: Ctx): ChatState {
    try {
      const s = JSON.parse(readFileSync(this.file(c), 'utf8'));
      if (s.version === 2) {
        // A chat copied with its channel to another folder must not resume (and add to) the original folder's session.
        if (s.session && s.sessionRoot && real(s.sessionRoot) !== real(c.root)) { delete s.session; delete s.sessionRoot; }
        return s;
      }
    } catch { /* new */ }
    return {version: 2, slug: c.slug, messages: []};
  }
  /** For the app: an answer left "thinking" by a restart reads as interrupted. */
  view(c: Ctx): ChatState {
    const s = this.get(c);
    // Not started yet: show who would lead it (the channel's value), still open to change.
    if (!s.lead) { try { s.lead = this.leadOf(c); } catch { /* a channel without models */ } }
    if (!this.busy(c)) for (const m of s.messages) if (m.status === 'thinking') { m.status = 'failed'; m.text ||= 'Interrupted (the studio restarted). Say "go on" to continue.'; delete m.progress; }
    return s;
  }
  private save(c: Ctx, s: ChatState) {
    mkdirSync(join(c.root, c.ch.paths.out, 'studio', 'chat'), {recursive: true});
    s.messages = s.messages.slice(-MAX_MESSAGES);
    writeJson(this.file(c), s);
  }
  private update(c: Ctx, id: string, f: (m: ChatMessage) => void) {
    const s = this.get(c);
    const m = s.messages.find((x) => x.id === id);
    if (m) { f(m); this.save(c, s); }
  }
  /** A line from the studio itself (a job started, a pick recorded), not from Claude. */
  note(c: Ctx, text: string, job?: string) {
    const s = this.get(c);
    s.messages.push({id: `s-${Date.now().toString(36)}`, role: 'studio', at: new Date().toISOString(), text, ...(job ? {job} : {})});
    this.save(c, s);
  }
  /** A round divider: the flow goes back to `step` (inserted before message `before` when given). */
  round(c: Ctx, stepName: string, before?: string) {
    const s = this.get(c);
    const n = s.messages.filter((m) => m.round).length + 2;
    const note: ChatMessage = {id: `r-${Date.now().toString(36)}`, role: 'studio', at: new Date().toISOString(), text: `Round ${n} · back to ${stepName}`, round: n};
    const i = before ? s.messages.findIndex((m) => m.id === before) : -1;
    if (i >= 0) s.messages.splice(i, 0, note); else s.messages.push(note);
    this.save(c, s);
  }
  /** Change a block of an earlier message (a pick made, the publish card sent). */
  patch(c: Ctx, msgId: string, f: (m: ChatMessage) => void) { this.update(c, msgId, f); return this.get(c); }

  /** A message while Claude answers: it waits at the end of the chat and goes when the answer ends. */
  queue(c: Ctx, text: string, about?: string, timeZone?: string, files?: ChatFile[]): ChatState {
    if (!this.busy(c)) return this.ask(c, text, about, timeZone, {files});
    // Claude takes it in at its next step and answers it in the same reply; it waits in the queue only if that is not possible.
    const live = this.live.get(this.key(c));
    const said = `${about ? `[at ${about}] ` : ''}${withFiles(text.slice(0, MAX_TEXT), files, `${c.ch.paths.videos}/${c.slug}`)}`;
    const id = `y-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    if (live?.add(`The owner adds, while you work: ${said}`, id)) {
      const s = this.get(c);
      const i = s.messages.findIndex((m) => m.id === live.reply);
      s.messages.splice(i < 0 ? s.messages.length : i, 0, {id, role: 'you', at: new Date().toISOString(), text: text.slice(0, MAX_TEXT), added: true, ...(files?.length ? {files} : {}), ...(about ? {about} : {})});
      this.save(c, s);
      return s;
    }
    const s = this.get(c);
    s.messages.push({id: `q-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, role: 'you', at: new Date().toISOString(), text: text.slice(0, MAX_TEXT),
      queued: true, ...(files?.length ? {files} : {}), ...(about ? {about} : {}), ...(timeZone ? {tz: timeZone} : {})});
    this.save(c, s);
    return s;
  }
  /** Take a queued message back. */
  unqueue(c: Ctx, id: string): ChatState {
    const s = this.get(c);
    const i = s.messages.findIndex((m) => m.id === id && m.queued);
    if (i < 0) throw new Error('that message was already sent');
    const [m] = s.messages.splice(i, 1);
    this.save(c, s);
    if (m.files) detach(join(c.root, c.ch.paths.videos, c.slug), m.files);
    return s;
  }
  /** Send a queued message now: it goes first; if Claude is answering, that answer is stopped. */
  sendNow(c: Ctx, id: string): ChatState {
    const s = this.get(c);
    const i = s.messages.findIndex((m) => m.id === id && m.queued);
    if (i < 0) throw new Error('that message was already sent');
    const [m] = s.messages.splice(i, 1);
    const firstQ = s.messages.findIndex((x) => x.queued);
    s.messages.splice(firstQ < 0 ? s.messages.length : firstQ, 0, m);
    this.save(c, s);
    if (this.busy(c)) { this.sendAfterStop.add(this.key(c)); this.stop(c); return this.get(c); }
    this.next(c);
    return this.get(c);
  }
  /** The first queued message goes to Claude. */
  private next(c: Ctx) {
    if (this.busy(c)) return;
    const s = this.get(c);
    const i = s.messages.findIndex((m) => m.queued);
    if (i < 0) return;
    const [m] = s.messages.splice(i, 1);
    this.save(c, s);
    try { this.ask(c, m.text, m.about, m.tz, {files: m.files}); }
    catch (e) {
      // Back in the queue, in the chat as it is now, so it is there to send again once the agent is ready.
      const now = this.get(c), q = now.messages.findIndex((x) => x.queued);
      now.messages.splice(q < 0 ? now.messages.length : q, 0, m);
      this.save(c, now);
      this.note(c, `Your message is waiting, it was not sent: ${(e as Error).message}`);
    }
  }

  /**
   * Who leads this video: its own value once the first message went, else the channel's. A chat from before leads
   * were kept per video ran on Claude, so its session stays on Claude.
   */
  leadOf(c: Ctx): string {
    const s = this.get(c);
    if (s.lead) return s.lead;
    const ch = this.d.lead(c);
    if (s.session && parseModelRef(ch).agent !== 'claude') return 'account';
    return ch;
  }
  /** Pick another lead for this video: only before its first message (then the video keeps one agent and one session). */
  setLead(c: Ctx, value: string): ChatState {
    const s = this.get(c);
    if (s.leadLocked || s.session || s.messages.some((m) => m.role === 'you' && !m.queued)) throw new Error('the lead is kept for the whole video once it has started: start a new video to use another');
    parseModelRef(value);
    s.lead = value;
    this.save(c, s);
    return s;
  }

  /** The lead's plan ran out: what the message says, and who else the owner may let carry on. */
  private limitOf(id: AgentId, said: string): {text: string; limit: NonNullable<ChatMessage['limit']>} {
    const others = this.d.others?.(id) ?? [];
    return {limit: {agent: id, others}, text: `${adapter(id).label} has used up its plan for now: "${said}"\n\n${others.length ? 'Another AI can carry on from here, or wait until it resets and send a message.' : 'Send a message once it resets. To have another AI carry on next time, sign in to one in Settings.'}`};
  }
  /** A step stopped because the lead's plan ran out: the lead cannot report it either, so the studio offers the others here. False: another reason. */
  jobLimit(c: Ctx, label: string, tail: string, job: string): boolean {
    const id = parseModelRef(this.leadOf(c)).agent, said = planLimit(id, tail);
    if (!said) return false;
    const {text, limit} = this.limitOf(id, said), s = this.get(c);
    s.messages.push({id: `s-${Date.now().toString(36)}`, role: 'studio', at: new Date().toISOString(), text: `${label} stopped. ${text.replace('\n\n', ' ')}`, job, limit});
    this.save(c, s);
    return true;
  }
  /**
   * The owner lets another agent carry on where the lead's plan ran out (message `id`). It starts a session of its own
   * and hears the talk so far. Returns the job to run again when a step had stopped; else the owner's message goes again.
   */
  takeOver(c: Ctx, id: string, lead: string): {job?: string; chat: ChatState} {
    const s = this.get(c), i = s.messages.findIndex((x) => x.id === id), m = s.messages[i];
    if (!m?.limit?.others.some((o) => o.lead === lead)) throw new Error('that was not offered here');
    if (this.busy(c)) throw new Error('the lead is working: stop it or wait');
    if (m.limit.taken || parseModelRef(this.leadOf(c)).agent !== m.limit.agent) throw new Error('another AI already carries on');
    const ag = adapter(parseModelRef(lead).agent);
    if (!this.d.agent(ag.id)) throw new Error(`${ag.label} is not ready on this computer: see Settings`);
    s.lead = lead; s.leadLocked = true; delete s.session; delete s.sessionRoot;
    m.limit.taken = lead;
    this.save(c, s);
    this.note(c, `${ag.label} carries on from here. Everything made so far is kept.`);
    if (m.job) return {job: m.job, chat: this.get(c)};
    const said = s.messages.slice(0, i).filter((x) => x.role === 'you' && !x.queued && !x.added).at(-1);
    return {chat: said ? this.ask(c, said.text, said.about, said.tz, {again: said.id, files: said.files}) : this.get(c)};
  }

  /** The owner's message: stored at once; the lead's answer arrives in the same file. */
  ask(c: Ctx, text: string, about?: string, timeZone?: string, /** again: already in the chat under this id, it goes again. */ {again, files: sent}: {again?: string; files?: ChatFile[]} = {}): ChatState {
    const key = this.key(c);
    const lead = this.leadOf(c);
    const ref = parseModelRef(lead);
    const ag = adapter(ref.agent);
    const caps = AGENT_CAPS[ag.id];
    if (this.kids.has(key)) throw new Error(`${ag.label} is still working on the last message: stop it or wait`);
    const cl = this.d.agent(ag.id);
    if (!cl) throw new Error(`${ag.label} is not ready on this computer: see Settings`);
    const s = this.get(c);
    // The first message fixes the lead for the whole video.
    if (!s.leadLocked) { s.lead = lead; s.leadLocked = true; }
    const now = new Date().toISOString();
    const stamp = Date.now().toString(36);
    const handover = s.session ? '' : talkSoFar(s.messages.filter((m) => m.id !== again));
    if (!again) s.messages.push({id: `y-${stamp}`, role: 'you', at: now, text: text.slice(0, MAX_TEXT), ...(about ? {about} : {}), ...(sent?.length ? {files: sent} : {})});
    const reply: ChatMessage = {id: `c-${stamp}`, role: 'claude', at: now, text: '', status: 'thinking', progress: 'Reading the video folder', progressAt: now, trail: []};
    s.messages.push(reply);
    this.save(c, s);

    const vdir = join(c.root, c.ch.paths.videos, c.slug);
    const files = existsSync(vdir) ? listFiles(vdir) : [];
    const railBefore = this.d.steps?.(c);
    // The lead gets the harness tools too (traced vp calls, memory, approvals); when they cannot start, the chat says why.
    const tools = harnessAttach({engine: ag.id, slug: c.slug, root: c.root, store: c.ch.explainer.harness.store});
    if (!tools.ok) this.update(c, reply.id, (m) => { m.trail = [...(m.trail ?? []), `Harness tools not added: ${tools.why}`]; });
    const tplF = join(vdir, TEMPLATE_FILE), tpl = existsSync(tplF) ? readFileSync(tplF, 'utf8') : undefined;
    const prompt = directorPrompt({slug: c.slug, videosDir: c.ch.paths.videos, outDir: c.ch.paths.out, platform: this.d.platform, vp: this.d.vp, text: withFiles(text, sent, `${c.ch.paths.videos}/${c.slug}`), about,
      first: !s.session, now, timeZone, files, rail: this.d.rail?.(c), series: s.session ? undefined : seriesOf(c), harnessTools: tools.ok, ...(handover ? {handover} : {}), style: stylesFor(c.ch.explainer.style, tpl),
      ...(!s.session && tpl !== undefined ? {template: `${c.ch.paths.videos}/${c.slug}/${TEMPLATE_FILE}`, bareTemplate: !tpl.replace(/^---[\s\S]*?\n---\s*/, '').trim(), decided: templateDecisions(readChoices(tpl), platformLibrary(this.d.platform, c.root))} : {})});
    const model = ag.id === 'claude' ? process.env.STUDIO_CLAUDE_MODEL || ref.model : ref.model;
    const live = caps.liveMessages;
    const args = ag.args({prompt, addDirs: [this.d.platform], promptsFlag: !!cl.promptsFlag, resume: s.session, model, stdin: live, network: true, ...(tools.ok ? {mcp: tools.mcp} : {})});
    let child: ReturnType<typeof spawn>;
    try { this.d.onStart?.(c); } catch { /* the store logs its own errors */ }
    try {
      // stdin closed for agents without live messages: Antigravity's -p can print nothing with an open stdin pipe.
      child = spawn(cl.bin, args, {cwd: c.root, env: ag.env({...process.env, ...AGENT_RUN_ENV, ...(tools.ok ? tools.env : {})}), stdio: [live ? 'pipe' : 'ignore', 'pipe', 'pipe']});
    } catch (e) {
      this.update(c, reply.id, (m) => { m.status = 'failed'; m.text = `Could not start ${ag.label}: ${(e as Error).message}`; delete m.progress; });
      return this.get(c);
    }
    this.kids.set(key, child);
    const unmark = markAgent(child.pid);
    // Messages go in on stdin: the first one now, the owner's additions while Claude works. Each addition is pending until
    // Claude echoes it (taken into this answer); stdin closes on a result with nothing pending, which ends the run.
    const pending = new Map<string, string>();
    let closing = false, earlier = '';
    const write = (t: string, uuid = randomUUID()) => {
      if (closing || !child.stdin?.writable) return false;
      child.stdin.write(`${JSON.stringify({type: 'user', uuid, session_id: '', parent_tool_use_id: null, message: {role: 'user', content: t}})}\n`);
      return true;
    };
    if (live) {
      child.stdin?.on('error', () => { closing = true; });
      write(prompt);
      this.live.set(key, {reply: reply.id, add: (t, id) => { const u = randomUUID(); if (!write(t, u)) return false; pending.set(u, id); return true; }});
    }
    const read = ag.parser();
    let limit = '';
    const halt = (why: string) => { limit = why; stopTree(child, 'SIGINT'); setTimeout(() => { if (this.kids.get(key) === child) stopTree(child, 'SIGKILL'); }, 3000).unref(); };
    const timer = setTimeout(() => halt(`Stopped: ${ag.label} worked for ${TIMEOUT_MS / 60_000} minutes without finishing. Say "go on" to continue.`), TIMEOUT_MS);
    let idle: ReturnType<typeof setTimeout> | undefined;
    const quiet = () => {
      if (ag.id === 'claude') return;
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => halt(`Stopped: ${ag.label} sent nothing for ${IDLE_MS / 60_000} minutes (stuck). Say "go on" to try again.`), IDLE_MS);
    };
    quiet();
    let buf = '', result = '', sid = s.session, failed = false, lastErr = '', denied: string[] = [], cost: number | undefined, tokens: ReturnType<typeof resultTokens>, seenModel: string | undefined;
    child.stdout!.on('data', (b: Buffer) => {
      quiet();
      buf += b.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const e = read(line);
        if (e.session) sid = e.session;
        if (e.model) seenModel = e.model;
        if (e.replayed) {
          const id = pending.get(e.replayed);
          if (id) { pending.delete(e.replayed); this.update(c, id, (m) => { m.taken = true; }); }
        }
        const bad = e.log?.split('\n').filter((l) => l.startsWith('✗ ')).at(-1);
        if (bad) lastErr = bad.slice(2);
        if (e.denied) denied = e.denied;
        if (e.error && e.result === undefined) failed = true;
        if (e.result !== undefined) {
          result = e.result; failed = failed || !!e.error; cost = e.costUsd; if (e.tokens) tokens = {tokens: e.tokens, models: e.models ?? []};
          // An addition Claude had not taken in yet gets a turn of its own: keep this part, wait for that answer.
          if (pending.size && !failed) { earlier = [earlier, result].filter(Boolean).join('\n\n'); result = ''; }
          else if (live) { closing = true; this.live.delete(key); child.stdin?.end(); }
        }
        const raw = e.log?.split('\n').filter((l) => l.startsWith('→ ')).map((l) => l.slice(2)) ?? [];
        const steps = raw.map((l) => doing(l, vdir, c.root));
        const log = raw.map((l, k) => ({say: steps[k], cmd: shown(l, vdir, c.root)}));
        // Keep the session id as soon as Claude reports it: a stop or crash mid-answer still continues the same session.
        if (e.session && !s.session) { s.session = e.session; this.saveSession(c, e.session); }
        if (steps.length) this.update(c, reply.id, (m) => { m.progress = steps.at(-1); m.progressAt = new Date().toISOString(); m.trail = [...(m.trail ?? []), ...steps].slice(-TRAIL); m.log = [...(m.log ?? []), ...log].slice(-LOG); });
      }
    });
    child.stderr!.on('data', (b: Buffer) => { lastErr = b.toString().trim().split('\n').at(-1) ?? lastErr; });
    child.on('error', (e) => { lastErr = e.message; });
    child.on('close', (code) => {
      clearTimeout(timer); if (idle) clearTimeout(idle);
      this.kids.delete(key); unmark();
      this.live.delete(key);
      closing = true;
      this.update(c, reply.id, (m) => { m.endedAt = new Date().toISOString(); delete m.progressAt; });
      try { this.d.onEnd?.(c); } catch { /* the store logs its own errors */ }
      if (earlier) result = [earlier, result].filter(Boolean).join('\n\n');
      if (sid) this.saveSession(c, sid);
      // Claude reports the SESSION's total so far: the ledger keeps this answer's own share (and the total beside it).
      // Other agents report this run's tokens: the ledger prices them (API-equivalent, never against budget caps).
      let own: number | undefined = cost;
      if (ag.id !== 'claude' && tokens) {
        try {
          const m = seenModel ?? tokens.models[0] ?? ref.model ?? agentRunModel(ag.id, sid) ?? `${ag.id} default`;
          own = tokensUsd(tokens.tokens, priceFor(m, c.ch.agents?.prices));
          appendCostEntry(join(c.root, c.ch.paths.ledger), agentEntry({at: new Date().toISOString(), agent: ag.id, slug: c.slug, step: 'chat', session: sid, model: m, tokens: tokens.tokens, usd: own}));
        } catch { /* the ledger is a record, not a gate */ }
      } else if (cost !== undefined || tokens) {
        try {
          const file = join(c.root, c.ch.paths.ledger);
          const share = runShare(sid ? readCostLedger(file) : [], sid, cost ?? 0, tokens?.tokens ?? zeroTokens());
          if (cost !== undefined) own = +share.usd.toFixed(6);
          appendCostEntry(file, {at: new Date().toISOString(), provider: 'anthropic', kind: 'claude', slug: c.slug, model: seenModel, session: sid,
            ...(tokens ? {tokens: share.tokens, sessionTokens: tokens.tokens} : {}), ...(cost !== undefined ? {apiEquivalentUsd: own, sessionUsd: cost} : {}), note: 'studio chat'});
        } catch { /* the ledger is a record, not a gate */ }
      }
      if (failed || code !== 0 || !result.trim()) {
        const stoppedByOwner = this.stopped.delete(key);
        // A headless agent ends its answer when a command is not on its allow list. Its session is intact, so the studio
        // sends it on without that command; after MAX_GO_ON in a row the owner sees the failure.
        const tries = this.blocked.get(key) ?? 0;
        if (denied.length && sid && !stoppedByOwner && !limit && tries < MAX_GO_ON) {
          this.blocked.set(key, tries + 1);
          this.update(c, reply.id, (m) => { m.status = 'done'; m.session = sid; m.text = result.trim() || 'One command was blocked. Going on without it.'; delete m.progress; });
          setImmediate(() => {
            if (this.busy(c)) return;
            try { this.ask(c, `The studio went on: a command was blocked.\nNot allowed here: ${denied.join(', ')}\nDo not run it again. Use your own file tools (read, edit, search), vp or the harness tools instead, and carry on from where you were.`); }
            catch (e) { this.note(c, `The lead could not go on: ${(e as Error).message}`); }
          });
          return;
        }
        this.blocked.delete(key);
        const said = stoppedByOwner || limit ? undefined : planLimit(ag.id, `${result}\n${lastErr}`);
        this.update(c, reply.id, (m) => {
          m.status = 'failed'; m.session = sid; delete m.progress;
          if (said) { const l = this.limitOf(ag.id, said); m.text = l.text; m.limit = l.limit; return; }
          m.text = stoppedByOwner ? 'Stopped.' : limit || (failed ? [result.trim(), lastErr].filter(Boolean).join('\n\n') : result.trim()) || lastErr || `${ag.label} stopped without an answer (exit ${code}).`;
        });
        // After Stop or a failure, queued messages wait for the owner (Send now), unless Send now is what stopped it.
        if (this.sendAfterStop.delete(key)) setImmediate(() => this.next(c));
        return;
      }
      this.blocked.delete(key);
      // The answer took the video back (a step that was done is to do again): a new round starts at that step.
      try {
        const after = this.d.steps?.(c);
        const back = railBefore && after?.find((x) => x.state !== 'done' && railBefore.find((b) => b.id === x.id)?.state === 'done');
        if (back) this.round(c, back.name, reply.id);
      } catch { /* the divider is a help, not a gate */ }
      const {text: answer, blocks} = parseDirector(result);
      this.update(c, reply.id, (m) => {
        m.text = answer; m.session = sid; m.status = 'done'; delete m.progress;
        if (blocks.length) m.blocks = blocks;
        if (own !== undefined) m.costUsd = own;
        if (ag.id === 'claude' && onKey('anthropic')) m.billed = true;
        m.model = seenModel ?? (ag.id === 'claude' ? undefined : `${ag.label}${ref.model ? ` ${ref.model}` : ''}`);
        if (!m.model) delete m.model;
      });
      // A run block: the studio runs the long step as a job and wakes Claude when it ends.
      const run = blocks.find((b) => b.kind === 'run');
      if (run?.kind === 'run' && this.d.run) {
        let job: string | undefined, error: string | undefined;
        try { job = this.d.run(c, run.tool, run.only, run.note); } catch (e) { error = (e as Error).message; }
        this.update(c, reply.id, (m) => { const b = m.blocks?.find((x) => x.kind === 'run'); if (b?.kind === 'run') { if (job) b.job = job; if (error) b.error = error; } });
        if (error) this.note(c, `The studio could not start that: ${error}`);
      } else {
        try { const job = this.d.queued?.(c); if (job) this.note(c, 'Running the jobs the lead queued.', job); }
        catch (e) { this.note(c, `The studio could not run the queued jobs: ${(e as Error).message}`); }
      }
      setImmediate(() => this.next(c));
    });
    return this.get(c);
  }
  private saveSession(c: Ctx, sid: string) {
    const s = this.get(c);
    if (s.session !== sid || !s.sessionRoot) { s.session = sid; s.sessionRoot = c.root; this.save(c, s); }
  }

  stop(c: Ctx) {
    const key = this.key(c);
    const k = this.kids.get(key);
    if (!k) return false;
    this.stopped.add(key);
    stopTree(k, 'SIGINT');
    setTimeout(() => { if (this.kids.get(key) === k) stopTree(k, 'SIGKILL'); }, 3000).unref();
    return true;
  }
}

/** The owner's and the lead's last words, for a lead that takes over: short, with what the owner picked. */
const talkSoFar = (all: ChatMessage[], keep = 16): string => {
  const said = all.filter((m) => !m.queued && !m.limit && m.role !== 'studio' && (m.text.trim() || m.blocks?.length || m.files?.length));
  if (!said.some((m) => m.role === 'claude')) return '';
  const short = (t: string, n = 500) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
  return said.slice(-keep).map((m) => {
    const cards = (m.blocks ?? []).flatMap((b) => (b.kind === 'pick' ? [`[offered${b.step ? ` for ${b.step}` : ''}: ${b.options.map((o) => short(o.title, 80)).join(' | ')}${b.picked ? `; picked: ${short(b.options.find((o) => o.id === b.picked)?.title ?? b.picked, 80)}` : '; no pick yet'}]`] : []));
    return `${m.role === 'you' ? 'Owner' : 'Lead'}: ${[short(m.text), ...(m.files?.length ? [`[attached: ${m.files.map((f) => f.path).join(', ')}]`] : []), ...cards].filter(Boolean).join(' ')}`;
  }).join('\n');
};
/** The video folder's files (relative), skipping bulky folders' contents: what Claude reads first. */
/** The video's series, for the first prompt: its bible path (relative to the channel) and the episodes before it. */
const seriesOf = (c: {root: string; ch: Channel; slug: string}) => {
  const v = readVideoSeries(join(c.root, c.ch.paths.videos, c.slug));
  if (!v.series) return undefined;
  let s; try { s = readSeries(c.root, v.series); } catch { return undefined; }
  if (!s) return undefined;
  const before = episodesOf(join(c.root, c.ch.paths.videos), s.id).filter((e) => e.slug !== c.slug && (!v.episode || !e.episode || e.episode < v.episode)).map((e) => e.slug);
  return {id: s.id, title: s.title, ...(v.episode ? {episode: v.episode} : {}), bible: `${SERIES_DIR}/${s.id}/bible.md`, episodes: before};
};
const listFiles = (dir: string): string[] => {
  const out: string[] = [];
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) { const n = readdirSync(join(dir, e.name)).length; out.push(`${e.name}/ (${n})`); } else out.push(e.name);
  }
  return out.slice(0, 60);
};
/** The command or file behind a tool call, with the video's and the channel's folders cut from paths. */
/** Paths an agent reports through a symlink's real path (macOS /tmp is /private/tmp) as the studio's own. */
const unreal = (s: string, root: string) => { const r = real(root); return r !== root ? s.split(`${r}/`).join(`${root}/`) : s; };
const shown = (line: string, vdir: string, root: string) => {
  const [tool, ...rest] = unreal(line, root).split(' ');
  const arg = rest.join(' ').split(`${vdir}/`).join('').split(`${root}/`).join('').trim();
  return arg ? `${tool === 'Bash' ? '$' : tool} ${arg}`.slice(0, 400) : undefined;
};
/** A tool call as the owner reads it: "Painting images/plane.png", not a shell line. */
const doing = (line: string, vdir: string, root: string) => {
  const [tool, ...rest] = unreal(line, root).split(' ');
  let arg = rest.join(' ');
  const rel = (p: string) => { try { const r = relative(vdir, p); return r.startsWith('..') ? relative(root, p) : r; } catch { return p; } };
  if (/^\//.test(arg)) arg = rel(arg.split(' ')[0]);
  const vp = /explainer\b.*?\b(status|check|sample|voice|times|images|image|sheet|build|shorts)\b/.exec(arg)?.[1];
  if (tool === 'Bash' && vp) return ({images: 'Painting the shot images', image: `Painting ${/--out (\S+)/.exec(arg)?.[1] ?? 'an image'}`, build: 'Building the video', sheet: 'Checking 16 frames', sample: 'Recording a voice sample', shorts: 'Cutting the Shorts', check: 'Checking the shot list', status: 'Reading where the video is'} as Record<string, string>)[vp] ?? `Running ${vp}`;
  if (tool === 'WebSearch') return `Searching: ${arg.slice(0, 80)}`;
  if (tool === 'WebFetch') return `Reading ${arg.replace(/^https?:\/\//, '').slice(0, 60)}`;
  if (tool === 'Read') return `Reading ${arg}`;
  if (tool === 'Write' || tool === 'Edit') return `Writing ${arg}`;
  if (tool === 'Agent' || tool === 'Task') return 'Asking a helper';
  if (tool === 'Skill') return 'Opening the playbook';
  if (tool === 'Bash') {
    if (/\bvp\.mjs\b|\bvp\b/.test(arg)) return `Running vp ${/vp(?:\.mjs)?["']?\s+(?:--channel \S+\s+)?(\w+)/.exec(arg)?.[1] ?? ''}`.trim();
    if (/^\s*(ls|cat|head|tail|find|grep|wc|stat)\b/.test(arg)) return 'Looking through the files';
    if (/ffmpeg|ffprobe/.test(arg)) return 'Checking the video';
    const cmd = arg.split(`${vdir}/`).join('').split(`${root}/`).join('').replace(/\s+/g, ' ').trim();
    return cmd ? `Running ${cmd.length > 60 ? `${cmd.slice(0, 60)}…` : cmd}` : 'Running a command';
  }
  if (tool === 'Glob' || tool === 'Grep') return 'Looking through the files';
  if (tool === 'TodoWrite') return 'Planning the next steps';
  return `${tool} ${arg}`.slice(0, 80);
};
export const fileTime = (f: string) => { try { return statSync(f).mtimeMs; } catch { return 0; } };
