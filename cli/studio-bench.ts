/**
 * The quality check in the studio: Story and Shots made on fixed topics by the channel's lead and scored by its critic
 * (`vp harness bench`), so a change of the instructions or a model that makes them worse shows as a number. Routes
 * under /api/channels/<ch>/:
 *   GET  bench                    each suite: last score, the one before, and what changed since (due)
 *   POST bench                    run what is due, or everything when nothing is (a studio job, on the owner's plan)
 *   POST bench/<suite>/accept     {batch}: keep a dropped score as the new baseline
 * With explainer.harness.checks: night, a due check also starts by itself between 1 and 5 at night, when nothing runs.
 */
import {execFile} from 'node:child_process';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {parseModelRef} from '../src/agents/types';
import type {Channel} from '../src/schema/channel';
import type {QualityCheck, ToolJob} from '../src/studio/api-types';

type Ctx = {channel: string; root: string; ch: Channel};
export type BenchDeps = {
  HttpError: new (code: number, msg: string) => Error;
  send: (res: ServerResponse, code: number, body: unknown) => void;
  readBody: (req: IncomingMessage) => Promise<any>;
  /** vp's launcher (cli/vp.mjs). */
  vp: string;
  startJob: (o: Ctx & {slug: string; label: string; args: string[]}) => ToolJob;
  channelJobs: string;
};
const LABEL = 'Quality check';

/** The lead as the bench takes it: --engine, and --model when one is named. */
export const benchArgs = (lead: string): string[] => {
  const r = parseModelRef(lead);
  return ['--engine', r.agent, ...(r.model ? ['--model', r.model] : [])];
};
export const isNight = (now: Date) => now.getHours() >= 1 && now.getHours() < 5;

export const benchRoutes = (d: BenchDeps) => {
  const harness = (root: string, ...args: string[]) => new Promise<string>((ok, no) => {
    execFile(process.execPath, [d.vp, '--channel', root, 'harness', ...args], {cwd: root, timeout: 60_000, maxBuffer: 1 << 24}, (e, out, err) =>
      (e ? no(new d.HttpError(409, err.trim().split('\n').at(-1) || e.message)) : ok(out)));
  });
  const status = async (c: Ctx) => JSON.parse(await harness(c.root, 'bench', 'status', '--json', ...benchArgs(c.ch.explainer.chat))) as QualityCheck[];
  const start = (c: Ctx, what: 'due' | 'all') => d.startJob({...c, slug: d.channelJobs, label: LABEL, args: ['harness', 'bench', what, ...benchArgs(c.ch.explainer.chat)]});
  return {
    /** Handles the route if it is one of these; false otherwise. */
    handle: async (req: IncomingMessage, res: ServerResponse, parts: string[], c: Ctx): Promise<boolean> => {
      if (parts[3] !== 'bench') return false;
      if (!parts[4] && req.method === 'GET') { d.send(res, 200, {suites: await status(c)}); return true; }
      if (!parts[4] && req.method === 'POST') {
        const what = (await status(c)).some((s) => s.due.length) ? 'due' as const : 'all' as const;
        try { d.send(res, 200, {job: start(c, what)}); } catch (e) { throw new d.HttpError(409, (e as Error).message); }
        return true;
      }
      if (parts[4] && parts[5] === 'accept' && req.method === 'POST') {
        const {batch} = await d.readBody(req), s = (await status(c)).find((x) => x.suite === parts[4]);
        if (!s?.dropped || s.batch !== batch) throw new d.HttpError(409, 'there is no newer drop to accept');
        await harness(c.root, 'bench', s.suite, 'accept', s.batch!);
        d.send(res, 200, {suites: await status(c)});
        return true;
      }
      return false;
    },
    /** The nightly turn: start the check when the channel asks for it and something changed. A suite that dropped or failed waits for the owner. */
    night: async (c: Ctx, now = new Date()): Promise<ToolJob | undefined> => {
      if (c.ch.explainer.harness.checks !== 'night' || !isNight(now)) return undefined;
      const due = (await status(c)).filter((s) => s.due.length && !(s.at && now.getTime() - Date.parse(s.at) < 20 * 3600_000));
      return due.length ? start(c, 'due') : undefined;
    },
  };
};
