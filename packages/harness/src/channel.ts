/** What the harness reads from a channel folder: its id (for store keys) and where its videos live. */
import {readFileSync} from 'node:fs';
import {basename, join, resolve} from 'node:path';
import {parse} from 'yaml';

/** handle: from channel.yaml; channels sharing a store must have one (the folder name is not unique across machines). */
export type ChannelInfo = {dir: string; id: string; videos: string; out: string; lang: string; handle?: string};

export const channelInfo = (dir: string): ChannelInfo => {
  dir = resolve(dir);
  let y: {handle?: string; baseLanguage?: string; paths?: {videos?: string; out?: string}} = {};
  try { y = (parse(readFileSync(join(dir, 'channel.yaml'), 'utf8')) ?? {}) as typeof y; } catch { /* no channel.yaml: defaults */ }
  const id = (y.handle?.replace(/^@/, '') || basename(dir)).toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  return {dir, id, videos: join(dir, y.paths?.videos ?? 'videos'), out: join(dir, y.paths?.out ?? 'out'), lang: y.baseLanguage ?? 'en', ...(y.handle ? {handle: y.handle} : {})};
};
