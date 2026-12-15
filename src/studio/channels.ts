/** Channel repos as the studio sees them: load channel.yaml, list videos, keep file access inside the channel. Node-only. */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {parse} from 'yaml';
import {Channel} from '../schema/channel';

export const loadChannelAt = (dir: string): Channel => {
  const file = ['channel.yaml', 'channel.yml'].map((f) => join(dir, f)).find(existsSync);
  if (!file) throw new Error(`no channel.yaml in ${dir}`);
  const r = Channel.safeParse(parse(readFileSync(file, 'utf8')));
  if (!r.success) throw new Error(`${file} is invalid: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r.data;
};
export const listVideos = (root: string, ch: Channel) => {
  const dir = join(root, ch.paths.videos);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, {withFileTypes: true}).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();
};
/** A path inside the channel, never a hidden file (.env) or the folder itself. */
export const safePath = (root: string, rel: string) => {
  const abs = resolve(root, rel);
  const r = relative(resolve(root), abs);
  if (r.startsWith('..') || r.split(/[\\/]/).some((p) => p.startsWith('.')) || resolve(root) === abs) return null;
  return abs;
};
/** A video's title: the brief's first heading, else its folder name made readable. */
export const videoTitle = (vdir: string, slug: string) => {
  try { const h = /^#\s+(.+)$/m.exec(readFileSync(join(vdir, 'brief.md'), 'utf8'))?.[1]?.trim(); if (h) return h; } catch { /* no brief */ }
  const t = slug.replace(/[-_]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
