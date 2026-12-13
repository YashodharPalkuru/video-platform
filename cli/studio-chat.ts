/**
 * The studio's Claude chat (src/studio/assistant.ts): one conversation per video in <out>/studio/chat/<slug>.json.
 * Each message from the owner writes the app's state to a context file, runs `claude -p` read-only in the channel
 * repo (resuming the chat's session, so it remembers the conversation), then carries out the actions it asked for
 * through the same functions as the owner's buttons. Not queued: a chat answer must not wait behind Autopilot's runs.
 */
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Channel} from '../src/schema/channel';
import {assistantContext, assistantPrompt, describeAction, parseAnswer, type ChatAction, type ChatMessage, type ChatState} from '../src/studio/assistant';
import {adapter} from '../src/agents';
import type {VideoState} from '../src/studio/api-types';
import {writeJson} from '../src/studio/review';
import {stopTree} from '../src/host/os';

type Ctx = {channel: string; root: string; ch: Channel; slug: string};
/** What an action did: a line for the owner, and for a report action the text to copy. */
export type ActResult = string | {message: string; report?: string};
type Deps = {
  video: (c: Ctx) => VideoState;
  claude: () => {bin: string; promptsFlag: boolean} | null;
  platform: string;
  act: (c: Ctx, a: ChatAction) => Promise<ActResult>;
};
/**
 * One conversation: a video's chat (built from Ctx) or the studio-wide one (the orchestrator, built by cli/studio.ts).
 * Same flow for both: context file, read-only claude, actions as proposals run only on the owner's Approve.
 */
export type ChatScope = {
  key: string; dir: string; name: string; cwd: string; addDirs: string[];
  context: (now: string, timeZone?: string) => string;
  prompt: (i: {contextFile: string; question: string; about?: string; first: boolean}) => string;
  label: (a: ChatAction) => string;
  act: (a: ChatAction) => Promise<ActResult>;
};
const MAX_MESSAGES = 120;
const TIMEOUT_MS = 6 * 60_000;

export class StudioChat {
  private busy = new Set<string>();
  private stopped = new Set<string>();
  private kids = new Map<string, ReturnType<typeof spawn>>();
  constructor(private d: Deps) {}

  /** A video's chat: <out>/studio/chat/<slug>.json in its channel repo. */
  scope(c: Ctx): ChatScope {
    let v: VideoState | undefined;
    const video = () => (v ??= this.d.video(c));
    return {
      key: `${c.root}|${c.slug}`, dir: join(c.root, c.ch.paths.out, 'studio', 'chat'), name: c.slug, cwd: c.root, addDirs: [this.d.platform].filter(existsSync),
      context: (now, tz) => { v = undefined; const x = video(); return assistantContext(x, x.autopilot, x.runs, c.ch.paths.videos, now, tz); },
      prompt: (i) => assistantPrompt({...i, slug: c.slug}),
      label: (a) => describeAction(a, (id) => video().steps.find((x) => x.id === id)?.name ?? id),
      act: (a) => this.d.act(c, a),
    };
  }

  private file = (s: ChatScope) => join(s.dir, `${s.name}.json`);
  get(c: Ctx): ChatState { return this.getIn(this.scope(c)); }
  getIn(s: ChatScope): ChatState {
    try { return JSON.parse(readFileSync(this.file(s), 'utf8')); } catch { return {version: 1, slug: s.name, messages: []}; }
  }
  view(c: Ctx): ChatState { return this.viewIn(this.scope(c)); }
  /** For the page: an answer left "thinking" by a studio restart reads as interrupted, so the page stops waiting. */
  viewIn(sc: ChatScope): ChatState {
    const s = this.getIn(sc);
    if (!this.busy.has(sc.key)) for (const m of s.messages) if (m.status === 'thinking') { m.status = 'failed'; m.text ||= 'Interrupted (the studio restarted). Ask again.'; delete m.progress; }
    return s;
  }
  private save(sc: ChatScope, s: ChatState) {
    mkdirSync(sc.dir, {recursive: true});
    s.messages = s.messages.slice(-MAX_MESSAGES);
    writeJson(this.file(sc), s);
  }
  private update(sc: ChatScope, id: string, f: (m: ChatMessage) => void) {
    const s = this.getIn(sc);
    const m = s.messages.find((x) => x.id === id);
    if (m) { f(m); this.save(sc, s); }
  }

  ask(c: Ctx, text: string, about?: string, timeZone?: string): ChatState { return this.askIn(this.scope(c), text, about, timeZone); }
  /** The owner's message: stored at once, Claude's answer arrives in the same file (the page polls it). */
  askIn(sc: ChatScope, text: string, about?: string, timeZone?: string): ChatState {
    const key = sc.key;
    if (this.busy.has(key)) throw new Error('Claude is still answering the last message');
    const cl = this.d.claude();
    if (!cl) throw new Error('Claude Code is not signed in: see Setup');
    const s = this.getIn(sc);
    // A studio restart while Claude was answering leaves a message thinking forever: close it.
    for (const m of s.messages) if (m.status === 'thinking') { m.status = 'failed'; m.text ||= 'Interrupted (the studio restarted).'; }
    const now = new Date().toISOString();
    const stamp = Date.now().toString(36);
    const session = [...s.messages].reverse().find((m) => m.role === 'claude' && m.session)?.session;
    s.messages.push({id: `y-${stamp}`, role: 'you', at: now, text: text.slice(0, 4000), ...(about ? {about} : {})});
    const reply: ChatMessage = {id: `c-${stamp}`, role: 'claude', at: now, text: '', status: 'thinking', progress: 'Reading the studio state'};
    s.messages.push(reply);
    this.busy.add(key);
    this.sessions.set(key, session);
    this.save(sc, s);

    let child: ReturnType<typeof spawn>;
    let readLine: (line: string) => ReturnType<ReturnType<ReturnType<typeof adapter>['parser']>> = () => ({});
    try {
      const ctxFile = join(sc.dir, `${sc.name}.context.md`);
      writeFileSync(ctxFile, sc.context(now, timeZone));
      const prompt = sc.prompt({contextFile: ctxFile, question: text, about, first: !session});
      // The chat resumes its own session and proposes actions: Claude Code (an agent in SESSION_AGENTS could take it).
      const ag = adapter('claude');
      const args = ag.args({prompt, addDirs: sc.addDirs, promptsFlag: cl.promptsFlag, readOnly: true, resume: session, model: process.env.STUDIO_CLAUDE_MODEL || undefined});
      child = spawn(cl.bin, args, {cwd: sc.cwd, env: ag.env(process.env), stdio: ['ignore', 'pipe', 'pipe']});
      readLine = ag.parser();
    } catch (e) {
      this.busy.delete(key);
      this.update(sc, reply.id, (m) => { m.status = 'failed'; m.text = `Could not start Claude: ${(e as Error).message}`; delete m.progress; });
      return this.getIn(sc);
    }
    const timer = setTimeout(() => stopTree(child, 'SIGINT'), TIMEOUT_MS);
    let buf = '', result = '', sid = session, failed = false, lastErr = '';
    child.stdout!.on('data', (b: Buffer) => {
      buf += b.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const e = readLine(line);
        if (e.session) sid = e.session;
        if (e.result !== undefined) { result = e.result; failed = !!e.error; }
        const step = e.log?.split('\n').find((l) => l.startsWith('→ '));
        if (step) this.update(sc, reply.id, (m) => { m.progress = step.slice(2, 140); });
      }
    });
    child.stderr!.on('data', (b: Buffer) => { lastErr = b.toString().trim().split('\n').at(-1) ?? lastErr; });
    const finish = async (code: number | null) => {
      clearTimeout(timer);
      try {
        if (failed || code !== 0 || !result) {
          this.update(sc, reply.id, (m) => { m.status = 'failed'; m.text = this.stopped.delete(key) ? 'Stopped.' : result || lastErr || `Claude stopped (exit ${code}).`; m.session = sid; delete m.progress; });
          return;
        }
        const {text: answer, actions} = parseAnswer(result);
        // Actions are proposals: the owner approves each one in the chat before anything happens.
        this.update(sc, reply.id, (m) => {
          m.text = answer; m.session = sid; m.status = 'done'; delete m.progress;
          if (actions.length) m.actions = actions.map((a) => ({action: a, label: sc.label(a), state: 'proposed'}));
        });
      } finally { this.busy.delete(key); }
    };
    this.kids.set(key, child);
    child.on('close', (code) => { this.kids.delete(key); void finish(code); });
    child.on('error', (e) => { lastErr = e.message; });
    return this.getIn(sc);
  }

  /** Is a chat answer running on this Claude session now? (Opening it in Desktop meanwhile would mix two writers.) */
  busyWith(session: string) { return [...this.sessions.entries()].some(([k, sid]) => sid === session && this.busy.has(k)); }
  private sessions = new Map<string, string | undefined>();

  stop(c: Ctx) { return this.stopIn(this.scope(c)); }
  /** Stop button: end Claude's answer now. */
  stopIn(sc: ChatScope) {
    const key = sc.key;
    const k = this.kids.get(key);
    if (!k) return false;
    this.stopped.add(key);
    stopTree(k, 'SIGINT');
    setTimeout(() => { if (this.kids.get(key) === k) stopTree(k, 'SIGKILL'); }, 3000).unref();
    return true;
  }

  decide(c: Ctx, msgId: string, index: number, approve: boolean): Promise<ChatState> { return this.decideIn(this.scope(c), msgId, index, approve); }
  /** The owner's Approve or Dismiss on one proposed action. Only a proposal still waiting can run, and only once. */
  async decideIn(sc: ChatScope, msgId: string, index: number, approve: boolean): Promise<ChatState> {
    const s = this.getIn(sc);
    const item = s.messages.find((m) => m.id === msgId)?.actions?.[index];
    if (!item) throw new Error('no such action');
    if (item.state !== 'proposed') throw new Error(`already ${item.state}`);
    if (!approve) { item.state = 'dismissed'; this.save(sc, s); return s; }
    item.state = 'done';
    this.save(sc, s); // claimed before it runs, so a double click can't run it twice
    try {
      const r = await sc.act(item.action);
      if (typeof r === 'string') item.message = r; else { item.message = r.message; if (r.report) item.report = r.report; }
    } catch (e) { item.state = 'failed'; item.message = (e as Error).message; }
    const fresh = this.getIn(sc);
    const m = fresh.messages.find((x) => x.id === msgId);
    if (m?.actions?.[index]) m.actions[index] = item;
    this.save(sc, fresh);
    return fresh;
  }
}
