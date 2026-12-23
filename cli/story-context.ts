/** What a story or a hook is checked against, read from the channel and the video folder (src/explainer/story-check.ts). */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Channel} from '../src/schema/channel';
import {explainerFiles} from '../src/explainer/files';
import type {StoryContext} from '../src/explainer/story-check';
import {platformRoot} from '../src/scaffold/channel';
import {loadFormats} from '../src/styles/library';

/** Who watches, in one line for a judge. */
export const viewerOf = (ch: Channel) => [ch.audience.level, ch.audience.niche && `into ${ch.audience.niche}`, ch.audience.country].filter(Boolean).join(', ') || undefined;

export const storyContext = (root: string, ch: Channel, slug: string): Omit<StoryContext, 'text'> => {
  const f = explainerFiles(ch.paths.videos, ch.paths.out, slug);
  const text = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), 'utf8') : undefined);
  const format = (() => { try { const id = JSON.parse(text(f.format) ?? '').id; return loadFormats(platformRoot()).find((x) => x.id === id)?.spec; } catch { return undefined; } })();
  // The channel's example videos: what they say, to catch words copied from them.
  const examples = (existsSync(join(root, 'style')) ? readdirSync(join(root, 'style')) : []).flatMap((id) => { const t = text(join('style', id, 'transcript.txt')); return t ? [{name: id, text: t}] : []; });
  return {facts: text(f.facts), brief: text(f.brief), hook: text(f.hook), ...(format ? {format} : {}), banned: ch.factcheck.banned, examples};
};
