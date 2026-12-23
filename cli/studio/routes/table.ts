/**
 * How the studio finds the code for a request. A route is one path and its handler; a table looks the path up, and refuses
 * two handlers for one path when the studio starts. To add one: put it in the list of its file, or add a file with its own
 * list and name it in index.ts.
 */
import {IncomingMessage, ServerResponse} from 'node:http';
import type {Channel} from '../../../src/schema/channel';
import type {Ctx} from '../../studio-chat';

/** A request under /api/. `parts` is the path in pieces: parts[0] is "api". */
export type Request = {req: IncomingMessage; res: ServerResponse; url: URL; parts: string[]; client: {remote: boolean; who?: string}};
/** Under /api/channels/<channel>/. */
export type ChannelRequest = Request & {channel: string; root: string; ch: Channel};
/** Under /api/channels/<channel>/videos/<slug>/. */
export type VideoRequest = ChannelRequest & {slug: string; c: Ctx};
/** `handle` answers and says true, or says false when the path is known but not with this method or what follows it. */
export type Route<R extends Request> = {path: string; handle: (r: R) => Promise<boolean>};

export const table = <R extends Request>(routes: Route<R>[]) => {
  const byPath = new Map<string, Route<R>>();
  for (const r of routes) {
    if (byPath.has(r.path)) throw new Error(`two studio routes answer "${r.path}"`);
    byPath.set(r.path, r);
  }
  return async (path: string | undefined, r: R) => (await byPath.get(path ?? '')?.handle(r)) ?? false;
};
