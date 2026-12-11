/** Runs for the studio app. Phase 1: review only; running vp steps and Claude arrive in later versions. */
import type {IncomingMessage, ServerResponse} from 'node:http';

export type RunnerOpts = {platform: string; design?: string; workspace: string};
export class Runner {
  constructor(readonly opts: RunnerOpts) {}
  claudeInfo() { return null; }
  runsFor(_channel: string, _slug: string): unknown[] { return []; }
  get(_id: string) { return null; }
  start(_o: {channel: string; root: string; slug: string; step: string; langs?: string[]; extra?: unknown; reviewer: string}): never { throw new Error('running steps is not available yet'); }
  stop(_id: string) { return false; }
  stream(_id: string, _req: IncomingMessage, res: ServerResponse) { res.writeHead(404); res.end(); }
  async vpApprove(_channel: string, _root: string, _slug: string, _stage: 'script' | 'draft'): Promise<undefined> { return undefined; }
}
