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
import {claudeArgs, claudeEnv, readStreamLine} from '../src/studio/claude';
import type {VideoState} from '../src/studio/api-types';
import {writeJson} from '../src/studio/review';

type Ctx = {channel: string; root: string; ch: Channel; slug: string};
type Deps = {
  video: (c: Ctx) => VideoState;
  claude: () => {bin: string; promptsFlag: boolean} | null;
  platform: string;
  act: (c: Ctx, a: ChatAction) => Promise<string>;
};
const MAX_MESSAGES = 120;
const TIMEOUT_MS = 6 * 60_000;

export class StudioChat {
  private busy = new Set<string>();
  private stopped = new Set<string>();
  private kids = new Map<string, ReturnType<typeof spawn>>();
  constructor(private d: Deps) {}

  private dir = (c: Ctx) => join(c.root, c.ch.paths.out, 'studio', 'chat');
  private file = (c: Ctx) => join(this.dir(c), `${c.slug}.json`);
  get(c: Ctx): ChatState {
    try { return JSON.parse(readFileSync(this.file(c), 'utf8')); } catch { return {version: 1, slug: c.slug, messages: []}; }
  }
  /** For the page: an answer left "thinking" by a studio restart reads as interrupted, so the page stops waiting. */
  view(c: Ctx): ChatState {
    const s = this.get(c);
    if (!this.busy.has(`${c.root}|${c.slug}`)) for (const m of s.messages) if (m.status === 'thinking') { m.status = 'failed'; m.text ||= 'Interrupted (the studio restarted). Ask again.'; delete m.progress; }
    return s;
  }
  private save(c: Ctx, s: ChatState) {
    mkdirSync(this.dir(c), {recursive: true});
    s.messages = s.messages.slice(-MAX_MESSAGES);
    writeJson(this.file(c), s);
  }
  private update(c: Ctx, id: string, f: (m: ChatMessage) => void) {
    const s = this.get(c);
    const m = s.messages.find((x) => x.id === id);
    if (m) { f(m); this.save(c, s); }
  }

  /** The owner's message: stored at once, Claude's answer arrives in the same file (the page polls it). */
  ask(c: Ctx, text: string, about?: string): ChatState {
    const key = `${c.root}|${c.slug}`;
    if (this.busy.has(key)) throw new Error('Claude is still answering the last message');
    const cl = this.d.claude();
    if (!cl) throw new Error('Claude Code is not signed in: see Setup');
    const s = this.get(c);
    // A studio restart while Claude was answering leaves a message thinking forever: close it.
    for (const m of s.messages) if (m.status === 'thinking') { m.status = 'failed'; m.text ||= 'Interrupted (the studio restarted).'; }
    const now = new Date().toISOString();
    const stamp = Date.now().toString(36);
    const session = [...s.messages].reverse().find((m) => m.role === 'claude' && m.session)?.session;
    s.messages.push({id: `y-${stamp}`, role: 'you', at: now, text: text.slice(0, 4000), ...(about ? {about} : {})});
    const reply: ChatMessage = {id: `c-${stamp}`, role: 'claude', at: now, text: '', status: 'thinking', progress: 'Reading the studio state'};
    s.messages.push(reply);
    this.busy.add(key);
    this.save(c, s);

    let v: VideoState, child: ReturnType<typeof spawn>;
    try {
      v = this.d.video(c);
      const ctxFile = join(this.dir(c), `${c.slug}.context.md`);
      writeFileSync(ctxFile, assistantContext(v, v.autopilot, v.runs, c.ch.paths.videos, now));
      const prompt = assistantPrompt({contextFile: ctxFile, question: text, about, slug: c.slug, first: !session});
      const args = claudeArgs({prompt, addDirs: [this.d.platform].filter(existsSync), promptsFlag: cl.promptsFlag, readOnly: true, resume: session, model: process.env.STUDIO_CLAUDE_MODEL});
      child = spawn(cl.bin, args, {cwd: c.root, env: claudeEnv(process.env), stdio: ['ignore', 'pipe', 'pipe']});
    } catch (e) {
      this.busy.delete(key);
      this.update(c, reply.id, (m) => { m.status = 'failed'; m.text = `Could not start Claude: ${(e as Error).message}`; delete m.progress; });
      return this.get(c);
    }
    const timer = setTimeout(() => child.kill('SIGINT'), TIMEOUT_MS);
    let buf = '', result = '', sid = session, failed = false, lastErr = '';
    child.stdout!.on('data', (b: Buffer) => {
      buf += b.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const e = readStreamLine(line);
        if (e.session) sid = e.session;
        if (e.result !== undefined) { result = e.result; failed = !!e.error; }
        const step = e.log?.split('\n').find((l) => l.startsWith('→ '));
        if (step) this.update(c, reply.id, (m) => { m.progress = step.slice(2, 140); });
      }
    });
    child.stderr!.on('data', (b: Buffer) => { lastErr = b.toString().trim().split('\n').at(-1) ?? lastErr; });
    const finish = async (code: number | null) => {
      clearTimeout(timer);
      try {
        if (failed || code !== 0 || !result) {
          this.update(c, reply.id, (m) => { m.status = 'failed'; m.text = this.stopped.delete(key) ? 'Stopped.' : result || lastErr || `Claude stopped (exit ${code}).`; m.session = sid; delete m.progress; });
          return;
        }
        const {text: answer, actions} = parseAnswer(result);
        const name = (id: string) => v.steps.find((x) => x.id === id)?.name ?? id;
        // Actions are proposals: the owner approves each one in the chat before anything happens.
        this.update(c, reply.id, (m) => {
          m.text = answer; m.session = sid; m.status = 'done'; delete m.progress;
          if (actions.length) m.actions = actions.map((a) => ({action: a, label: describeAction(a, name), state: 'proposed'}));
        });
      } finally { this.busy.delete(key); }
    };
    this.kids.set(key, child);
    child.on('close', (code) => { this.kids.delete(key); void finish(code); });
    child.on('error', (e) => { lastErr = e.message; });
    return this.get(c);
  }

  /** Stop button: end Claude's answer now. */
  stop(c: Ctx) {
    const key = `${c.root}|${c.slug}`;
    const k = this.kids.get(key);
    if (!k) return false;
    this.stopped.add(key);
    k.kill('SIGINT');
    setTimeout(() => { if (this.kids.get(key) === k) k.kill('SIGKILL'); }, 3000).unref();
    return true;
  }

  /** The owner's Approve or Dismiss on one proposed action. Only a proposal still waiting can run, and only once. */
  async decide(c: Ctx, msgId: string, index: number, approve: boolean): Promise<ChatState> {
    const s = this.get(c);
    const item = s.messages.find((m) => m.id === msgId)?.actions?.[index];
    if (!item) throw new Error('no such action');
    if (item.state !== 'proposed') throw new Error(`already ${item.state}`);
    if (!approve) { item.state = 'dismissed'; this.save(c, s); return s; }
    item.state = 'done';
    this.save(c, s); // claimed before it runs, so a double click can't run it twice
    try { item.message = await this.d.act(c, item.action); }
    catch (e) { item.state = 'failed'; item.message = (e as Error).message; }
    const fresh = this.get(c);
    const m = fresh.messages.find((x) => x.id === msgId);
    if (m?.actions?.[index]) m.actions[index] = item;
    this.save(c, fresh);
    return fresh;
  }
}
