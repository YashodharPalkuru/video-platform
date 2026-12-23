/**
 * What waits for the owner in one channel: requests a lead filed (a paid or outward command) and lessons an agent
 * proposed, plus the lessons in use. The harness keeps them (its store); this only calls `vp harness`. Routes under
 * /api/channels/<ch>/:
 *   GET  inbox                          what waits, and the lessons in use
 *   POST inbox/requests/<id>            {action: approve | decline | again, level?: video | channel | platform (a lesson)}
 *   POST inbox/lessons/<id>             {action: retire}
 * An approved command runs as a studio job, so its log, its result and Stop are where every other job's are.
 */
import {execFile} from 'node:child_process';
import type {IncomingMessage, ServerResponse} from 'node:http';
import type {Channel} from '../src/schema/channel';
import {inboxView, slugOf, type HarnessInbox} from '../src/studio/inbox';
import type {LessonLevel, ToolJob} from '../src/studio/api-types';

type Ctx = {channel: string; root: string; ch: Channel};
export type InboxDeps = {
  HttpError: new (code: number, msg: string) => Error;
  send: (res: ServerResponse, code: number, body: unknown) => void;
  readBody: (req: IncomingMessage) => Promise<any>;
  /** vp's launcher (cli/vp.mjs). */
  vp: string;
  startJob: (o: Ctx & {slug: string; label: string; args: string[]}) => ToolJob;
  /** Is this a video of the channel? A request from anywhere else runs under the channel. */
  isVideo: (c: Ctx, slug: string) => boolean;
  channelJobs: string;
};
const LEVELS: LessonLevel[] = ['video', 'channel', 'platform'];
const ID = /^[A-Za-z0-9_-]{4,64}$/;

export const inboxRoutes = (d: InboxDeps) => {
  const harness = (root: string, ...args: string[]) => new Promise<string>((ok, no) => {
    execFile(process.execPath, [d.vp, '--channel', root, 'harness', ...args], {cwd: root, timeout: 60_000, maxBuffer: 1 << 24}, (e, out, err) =>
      (e ? no(new d.HttpError(409, err.trim().split('\n').at(-1) || out.trim().split('\n').at(-1) || e.message)) : ok(out)));
  });
  const read = async (root: string) => JSON.parse(await harness(root, 'inbox', '--json')) as HarnessInbox;
  /** Handles the route if it is one of these; false otherwise. */
  return async (req: IncomingMessage, res: ServerResponse, parts: string[], c: Ctx): Promise<boolean> => {
    if (parts[3] !== 'inbox') return false;
    const [kind, id] = [parts[4], parts[5]];
    if (!kind && req.method === 'GET') { d.send(res, 200, inboxView(await read(c.root))); return true; }
    if (req.method !== 'POST' || !id || !ID.test(id)) return false;
    const {action, level} = await d.readBody(req);
    if (level !== undefined && !LEVELS.includes(level)) throw new d.HttpError(400, `level: one of ${LEVELS.join(', ')}`);
    if (kind === 'lessons' && action === 'retire') await harness(c.root, 'memory', 'retire', id);
    else if (kind === 'requests' && action === 'decline') await harness(c.root, 'deny', id);
    else if (kind === 'requests' && (action === 'approve' || action === 'again')) {
      const a = (await read(c.root)).approvals.find((x) => x.id === id);
      if (!a) throw new d.HttpError(404, 'no such request');
      if (a.status !== (action === 'again' ? 'failed' : 'pending')) throw new d.HttpError(409, `this request is already ${a.status}`);
      if (a.kind === 'lesson') await harness(c.root, 'approve', id, ...(level ? ['--level', level] : []), ...(action === 'again' ? ['--again'] : []));
      else {
        const slug = slugOf(a);
        try { d.send(res, 200, {job: d.startJob({...c, slug: slug && d.isVideo(c, slug) ? slug : d.channelJobs, label: 'Approved request', args: ['harness', 'approve', id, ...(action === 'again' ? ['--again'] : [])]})}); }
        catch (e) { throw new d.HttpError(409, (e as Error).message); }
        return true;
      }
    } else return false;
    d.send(res, 200, inboxView(await read(c.root)));
    return true;
  };
};
