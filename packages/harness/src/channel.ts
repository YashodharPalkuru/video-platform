/** What the harness reads from a channel folder: its id (for store keys) and where its videos live. */
import {existsSync, readFileSync} from 'node:fs';
import {basename, join, resolve} from 'node:path';
import {parse} from 'yaml';

/** handle: from channel.yaml; channels sharing a store must have one (the folder name is not unique across machines). */
export type ChannelInfo = {dir: string; id: string; videos: string; out: string; lang: string; handle?: string; /** explainer.style: the main style and the guests a shot may borrow. */ style?: {main?: string; guests: string[]}};

export const channelInfo = (dir: string): ChannelInfo => {
  dir = resolve(dir);
  let y: {handle?: string; baseLanguage?: string; paths?: {videos?: string; out?: string}; explainer?: {style?: {main?: unknown; guests?: unknown}}} = {};
  try { y = (parse(readFileSync(join(dir, 'channel.yaml'), 'utf8')) ?? {}) as typeof y; } catch { /* no channel.yaml: defaults */ }
  const id = (y.handle?.replace(/^@/, '') || basename(dir)).toLowerCase().replace(/[^a-z0-9._-]+/g, '-');
  const st = y.explainer?.style, name = (x: unknown): x is string => typeof x === 'string' && /^[a-z][a-z0-9-]{0,30}$/.test(x);
  const style = {...(name(st?.main) ? {main: st.main} : {}), guests: Array.isArray(st?.guests) ? st.guests.filter(name) : []};
  return {dir, id, videos: join(dir, y.paths?.videos ?? 'videos'), out: join(dir, y.paths?.out ?? 'out'), lang: y.baseLanguage ?? 'en', ...(y.handle ? {handle: y.handle} : {}), ...(style.main || style.guests.length ? {style} : {})};
};

/** The bible of the series a video belongs to (video.json "series" → series/<id>/bible.md), when there is one. */
export const seriesBible = (channel: string, slug: string): string | undefined => {
  try {
    const id = JSON.parse(readFileSync(join(channelInfo(channel).videos, slug, 'video.json'), 'utf8')).series;
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return undefined;
    const p = join(resolve(channel), 'series', id, 'bible.md');
    return existsSync(p) ? p : undefined;
  } catch { return undefined; }
};
