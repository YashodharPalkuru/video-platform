/**
 * The studio's ideas, server side (the home page proposes the next videos). Routes under /api/channels/<ch>/:
 *   GET  ideas                 the ideas (waiting, saved, dropped, started), last and next scout, series due dates
 *   POST ideas/scout           Scout now (the owner's click; runs in the background, one at a time per channel)
 *   POST ideas/<id>            {action: save | unsave | drop | restore, reason?}  (Drop idea: same words and data as a video's)
 *   POST ideas/<id>/talk       {text}  talk one idea through with Claude: it answers and rewrites the idea
 * Starting a video from an idea goes through the usual naming card and POST videos with {idea}: see markStarted.
 */
import type {IncomingMessage, ServerResponse} from 'node:http';
import type {Channel} from '../src/schema/channel';
import {claudeOnce, type ClaudeRun} from '../src/studio/onboard';
import {actOn, ideasConfig, nextSlot, parseTalk, ranked, reword, startText, talkPrompt, type IdeaAction} from '../src/ideas/ideas';
import {readIdeas, writeIdeas} from '../src/ideas/store';
import {scout, scoutRunning, seriesOf} from '../src/ideas/scout';

type Http = new (code: number, msg: string) => Error;
export type IdeasDeps = {
  HttpError: Http;
  send: (res: ServerResponse, code: number, body: unknown) => void;
  readBody: (req: IncomingMessage) => Promise<any>;
  /** Claude on the owner's login (throws 409 when not signed in). */
  claudeRun: (root: string) => ClaudeRun;
};
const ID = /^[a-z0-9-]{4,40}$/;
const ACTIONS: IdeaAction[] = ['save', 'unsave', 'drop', 'restore'];

export const ideasRoutes = (d: IdeasDeps) => {
  /** The home page's view of one channel. */
  const view = (root: string, ch: Channel) => {
    const f = readIdeas(root), cfg = ideasConfig(ch.ideas), now = new Date();
    return {
      enabled: cfg.enabled, times: cfg.times, model: cfg.model ?? 'opus', count: cfg.count,
      ideas: ranked(f.ideas).map((i) => ({...i, start: startText(i)})),
      last: f.runs.at(-1) ?? null,
      next: cfg.enabled ? nextSlot(now, cfg.times).toISOString() : null,
      running: scoutRunning(root),
      series: seriesOf(root, ch, now).map(({bible: _b, ...s}) => s),
    };
  };
  const startScout = (root: string, ch: Channel) => {
    if (scoutRunning(root)) throw new d.HttpError(409, 'a scout is already running for this channel');
    const run = d.claudeRun(root);
    void scout(root, ch, run, {by: 'owner'}).catch(() => { /* recorded in ideas.json */ });
  };
  /** Handles the route if it is one of these; false otherwise. */
  const handle = async (req: IncomingMessage, res: ServerResponse, parts: string[], root: string, ch: Channel): Promise<boolean> => {
    if (parts[3] !== 'ideas') return false;
    if (!parts[4] && req.method === 'GET') { d.send(res, 200, view(root, ch)); return true; }
    if (parts[4] === 'scout' && !parts[5] && req.method === 'POST') { startScout(root, ch); d.send(res, 200, {ok: true, ...view(root, ch), running: true}); return true; }
    const id = parts[4];
    if (!id || !ID.test(id) || req.method !== 'POST') return false;
    const b = await d.readBody(req);
    if (!parts[5]) {
      const action = b.action as IdeaAction;
      if (!ACTIONS.includes(action)) throw new d.HttpError(400, `action: one of ${ACTIONS.join(', ')}`);
      try { writeIdeas(root, actOn(readIdeas(root), id, action, new Date().toISOString(), typeof b.reason === 'string' ? b.reason : undefined)); }
      catch (e) { throw new d.HttpError(/no idea/.test((e as Error).message) ? 404 : 409, (e as Error).message); }
      d.send(res, 200, view(root, ch)); return true;
    }
    if (parts[5] === 'talk' && !parts[6]) {
      const text = String(b.text ?? '').trim().slice(0, 2000);
      if (!text) throw new d.HttpError(400, 'say what to change or ask');
      const idea = readIdeas(root).ideas.find((i) => i.id === id);
      if (!idea) throw new d.HttpError(404, `no idea ${id}`);
      const seriesIds = seriesOf(root, ch, new Date()).map((s) => s.id);
      const answer = await claudeOnce({...d.claudeRun(root), step: 'idea talk'}, talkPrompt(idea, text, ch.name, seriesIds), root, [], 5 * 60_000, {research: true})
        .catch((e) => { throw new d.HttpError(502, (e as Error).message); });
      let out: ReturnType<typeof parseTalk>;
      try { out = parseTalk(answer, seriesIds); } catch { out = {reply: answer.trim().slice(0, 2000)}; }
      const at = new Date().toISOString();
      // Re-read: the file may have changed while Claude worked.
      const f = readIdeas(root);
      const cur = f.ideas.find((i) => i.id === id);
      if (!cur) throw new d.HttpError(404, `no idea ${id}`);
      const next = {...(out.idea ? reword(cur, out.idea, at) : cur), talk: [...cur.talk, {role: 'owner' as const, text, at}, {role: 'claude' as const, text: out.reply, at}].slice(-40)};
      writeIdeas(root, {...f, ideas: f.ideas.map((i) => (i.id === id ? next : i))});
      d.send(res, 200, {reply: out.reply, changed: !!out.idea, idea: {...next, start: startText(next)}}); return true;
    }
    return false;
  };
  return {handle, startScout};
};
