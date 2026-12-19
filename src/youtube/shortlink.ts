/**
 * Every Short links to its full video: the first line of its description is "Full video: <link>". The full video is
 * the one uploaded from the same video folder (publish/youtube.json), in the Short's language when there is one.
 * YouTube's own "Related video" field on a Short is not in the Data API, so the owner sets that in YouTube Studio.
 */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {readRecord} from './record';

export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const fullVideoLine = (id: string) => `Full video: ${watchUrl(id)}`;
/** YouTube Studio's edit page for a video, where "Related video" is set on a Short. */
export const studioEditUrl = (id: string) => `https://studio.youtube.com/video/${id}/edit`;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
/** Does the description already link to the video (any common link form)? */
export const hasLinkTo = (description: string, id: string) =>
  new RegExp(`(youtube\\.com/(watch\\?(?:[^\\s]*&)?v=|shorts/|live/)|youtu\\.be/)${esc(id)}(?![\\w-])`).test(description);

/** The description with the full-video line on top (unchanged when the link is already in it). Kept within YouTube's 5,000. */
export const withFullVideoLink = (description: string, id: string) => {
  if (hasLinkTo(description, id)) return description;
  const line = fullVideoLine(id), rest = description.trim();
  return (rest ? `${line}\n\n${rest}` : line).slice(0, 5000);
};

/** The full video of a video folder: its main upload's id, in `lang` when uploaded in it, else the first one. */
export const fullVideoOf = (publishDir: string, lang?: string): {videoId: string; lang: string; publishAt?: string; privacy?: string} | null => {
  const f = join(publishDir, 'youtube.json');
  if (!existsSync(f)) return null;
  let rec; try { rec = readRecord(f); } catch { return null; }
  const all = Object.entries(rec.uploads).filter(([, u]) => u.videoId);
  const hit = all.find(([l]) => l === lang) ?? all[0];
  if (!hit) return null;
  const [l, u] = hit;
  const live = u.live;
  return {videoId: u.videoId!, lang: l, ...((live?.publishAt ?? u.publishAt) ? {publishAt: live?.publishAt ?? u.publishAt} : {}), privacy: live?.privacy ?? u.privacy};
};
