/**
 * Series inside a channel (a YouTube playlist with a story): series/<id>/series.yaml (title, short code, playlist ids per
 * language) and series/<id>/bible.md (hero, format, recurring elements, story so far), which every episode's Claude
 * session reads first. A video joins a series by videos/<slug>/video.json {"series": "<id>", "episode": N}; videos stay
 * flat in videos/, so every tool keeps its paths. Node-only (reads files).
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseDocument, stringify} from 'yaml';
import {z} from 'zod';
import {slugify, uniqueSlug} from '../studio/naming';

export const SERIES_DIR = 'series';
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const SeriesDef = z.object({
  title: z.string().min(1).max(100),
  /** Starts each episode's folder name: <code>-e01-... */
  code: z.string().regex(/^[a-z0-9]{1,12}$/, 'a short code: lowercase letters and digits'),
  /** One line on what the series is. */
  about: z.string().max(1000).optional(),
  /** YouTube playlist id per language ("*" = every language). Publish adds each episode to it. */
  playlists: z.record(z.string(), z.string().regex(/^[\w-]{10,64}$/, 'a YouTube playlist id (PL...)')).default({}),
  /** Days between episodes: the next one is due this long after the last release (video ideas propose it). */
  cadence: z.number().int().min(1).max(365).optional(),
});
export type SeriesDef = z.infer<typeof SeriesDef>;
export type Series = SeriesDef & {id: string};

const yamlFile = (root: string, id: string) => join(root, SERIES_DIR, id, 'series.yaml');
export const bibleFile = (root: string, id: string) => join(root, SERIES_DIR, id, 'bible.md');

export const readSeries = (root: string, id: string): Series | null => {
  if (!ID.test(id) || !existsSync(yamlFile(root, id))) return null;
  const r = SeriesDef.safeParse(parseDocument(readFileSync(yamlFile(root, id), 'utf8')).toJS());
  if (!r.success) throw new Error(`${SERIES_DIR}/${id}/series.yaml is invalid: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return {id, ...r.data};
};

export const listSeries = (root: string): Series[] => {
  const d = join(root, SERIES_DIR);
  if (!existsSync(d)) return [];
  return readdirSync(d, {withFileTypes: true}).filter((x) => x.isDirectory() && ID.test(x.name)).flatMap((x) => { try { const s = readSeries(root, x.name); return s ? [s] : []; } catch { return []; } })
    .sort((a, b) => a.title.localeCompare(b.title));
};

export type VideoSeries = {series?: string; episode?: number};
export const readVideoSeries = (vdir: string): VideoSeries => {
  try {
    const j = JSON.parse(readFileSync(join(vdir, 'video.json'), 'utf8'));
    return typeof j?.series === 'string' && ID.test(j.series) ? {series: j.series, ...(Number.isInteger(j.episode) && j.episode > 0 ? {episode: j.episode} : {})} : {};
  } catch { return {}; }
};

/**
 * An idea the owner dropped: video.json {"dropped": {"at", "reason"}}. Hidden from the home page and the library's lists
 * (a Dropped group keeps it reachable); every file stays. Not the same as archiving renders to a drive (src/archive).
 * Idea scouting reads the reason so it does not suggest the topic again.
 */
export type Dropped = {at: string; reason?: string};
export const readDropped = (vdir: string): Dropped | undefined => {
  try {
    const a = JSON.parse(readFileSync(join(vdir, 'video.json'), 'utf8'))?.dropped;
    return a && typeof a.at === 'string' ? {at: a.at, ...(typeof a.reason === 'string' && a.reason ? {reason: a.reason} : {})} : undefined;
  } catch { return undefined; }
};
/** Drop (with an optional reason) or restore (null); the rest of video.json stays. */
export const setDropped = (vdir: string, s: Dropped | null) => {
  const f = join(vdir, 'video.json');
  const cur = existsSync(f) ? (() => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } })() : {};
  delete cur.dropped;
  mkdirSync(vdir, {recursive: true});
  writeFileSync(f, JSON.stringify({...cur, ...(s ? {dropped: s} : {})}, null, 2) + '\n');
};

/** Marked done by the owner (a video finished without an upload here): video.json {"done": {"at"}}. */
export const readDone = (vdir: string): {at: string} | undefined => {
  try { const d = JSON.parse(readFileSync(join(vdir, 'video.json'), 'utf8'))?.done; return d && typeof d.at === 'string' ? {at: d.at} : undefined; } catch { return undefined; }
};
export const setDone = (vdir: string, d: {at: string} | null) => {
  const f = join(vdir, 'video.json');
  const cur = existsSync(f) ? (() => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } })() : {};
  delete cur.done;
  mkdirSync(vdir, {recursive: true});
  writeFileSync(f, JSON.stringify({...cur, ...(d ? {done: d} : {})}, null, 2) + '\n');
};

/** Puts a video in a series (or takes it out with series null); the rest of video.json stays. */
export const setVideoSeries = (vdir: string, series: string | null, episode?: number) => {
  const f = join(vdir, 'video.json');
  const cur = existsSync(f) ? (() => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } })() : {};
  delete cur.series; delete cur.episode;
  mkdirSync(vdir, {recursive: true});
  writeFileSync(f, JSON.stringify({...cur, ...(series ? {series, ...(episode ? {episode} : {})} : {})}, null, 2) + '\n');
};

/** The series' episodes, in order: [{slug, episode}]. */
export const episodesOf = (videosDir: string, id: string) => {
  if (!existsSync(videosDir)) return [];
  return readdirSync(videosDir, {withFileTypes: true}).filter((d) => d.isDirectory()).flatMap((d) => {
    const v = readVideoSeries(join(videosDir, d.name));
    return v.series === id ? [{slug: d.name, episode: v.episode ?? 0}] : [];
  }).sort((a, b) => a.episode - b.episode || a.slug.localeCompare(b.slug));
};
export const nextEpisode = (videosDir: string, id: string) => Math.max(0, ...episodesOf(videosDir, id).map((e) => e.episode)) + 1;

/** First word when short ("AI, from the name to now" → ai), else initials ("Electronics from the inside" → ei). */
export const suggestCode = (title: string) => {
  const w = slugify(title, 6).split('-').filter((x) => !['the', 'a', 'an', 'of', 'and', 'to', 'from', 'in', 'at', 'on', 'for', 'with'].includes(x));
  if (!w.length) return 's';
  return (w[0].length <= 6 ? w[0] : w.slice(0, 3).map((x) => x[0]).join('')).slice(0, 12);
};

export const bibleTemplate = (s: {title: string; about?: string}) => `# ${s.title}: series bible

Every episode's Claude reads this first. Keep it short and true; the owner edits it.

## What the series is
${s.about?.trim() || '(one paragraph: the question the whole series answers, and for whom)'}

## Hero and cast
(who carries the story from episode to episode: a character, a narrator voice, an object)

## Episode format
(cold open, acts, recap, the hook to the next episode; target length)

## Recurring elements
(visual motifs, sounds, phrases, the end card; what must look and sound the same every time)

## Rules
(what never changes; what each episode must not repeat)

## Story so far
(one line per published episode: what it explained and where it left off)
`;

/** New series: series/<id>/series.yaml + bible.md. Returns it. */
export const createSeries = (root: string, a: {title: string; code?: string; about?: string}): Series => {
  const def = SeriesDef.parse({title: a.title.trim(), code: a.code?.trim() || suggestCode(a.title), ...(a.about?.trim() ? {about: a.about.trim()} : {}), playlists: {}});
  const base = slugify(def.title, 6, 40) || def.code;
  const id = uniqueSlug(base, (x) => existsSync(join(root, SERIES_DIR, x)));
  mkdirSync(join(root, SERIES_DIR, id), {recursive: true});
  writeFileSync(yamlFile(root, id), `# A series in this channel. Episodes: videos/<slug>/video.json {"series": "${id}", "episode": N}.\n${stringify(def)}`);
  writeFileSync(bibleFile(root, id), bibleTemplate(def));
  return {id, ...def};
};

/** Remembers a playlist id for a language ("*" = all), keeping the file's comments. */
export const savePlaylist = (root: string, id: string, lang: string, playlistId: string) => {
  if (!readSeries(root, id)) throw new Error(`no series ${id}`);
  const doc = parseDocument(readFileSync(yamlFile(root, id), 'utf8'));
  doc.setIn(['playlists', lang], playlistId);
  SeriesDef.parse(doc.toJS());
  writeFileSync(yamlFile(root, id), doc.toString());
};

export const seriesPlaylist = (s: Pick<Series, 'playlists'>, lang: string): string | null => s.playlists[lang] ?? s.playlists['*'] ?? null;
