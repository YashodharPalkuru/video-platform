/** Settings › This computer: how much each video takes, and moving finished ones to a drive. */
import {existsSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {archiveNote, drives, freeSpace, planArchive} from '../../src/archive/archive';
import type {Channel} from '../../src/schema/channel';
import {listVideos, loadChannelAt} from '../../src/studio/channels';
import {readConfig as readStudioConfig} from '../../src/studio/workspaces';
import type {Ctx} from '../studio-chat';
import {HttpError} from './http';
import {tools} from './jobs';
import {chat} from './lead';
import {RAIL_SNAP, railOf} from './rail';
import {videoSummary} from './video';
import {channels, WS_DIR} from './workspace';

/** Settings › This computer. Sizes walk each video folder (a few hundred ms for 40k frames), so only on this request. */
export const storageView = () => {
  const a = readStudioConfig().archive;
  const videos = channels().flatMap((c) => { try { const ch = loadChannelAt(c.root); return listVideos(c.root, ch).map((slug) => {
    const p = planArchive(c.root, {videos: ch.paths.videos, out: ch.paths.out}, slug), n = archiveNote(c.root, ch.paths.videos, slug), v = videoSummary(c.id, c.root, ch, slug);
    const running = tools.list(c.root, ch, slug).find((j) => (j.status === 'running' || j.status === 'queued') && /^(Archive|Bring back)/.test(j.label));
    return {channel: c.id, channelName: ch.name, slug, title: v.title, published: !!v.published, busy: v.busy, here: p.moveBytes, ...(n ? {archived: n} : {}), ...(running ? {job: running.label} : {})};
  }); } catch { return []; } }).sort((x, y) => y.here - x.here);
  return {archive: a ? {...a, present: existsSync(a.dir), ...(existsSync(a.dir) ? {space: freeSpace(a.dir)} : {})} : null, drives: drives(), here: freeSpace(WS_DIR), videos};
};

/** Archive or bring back, as a job in the video's "Running for you" lane. */
export const archiveJob = (channel: string, root: string, ch: Channel, slug: string, restore: boolean) => {
  const c: Ctx = {channel, root, ch, slug};
  if (chat.busy(c)) throw new HttpError(409, 'The lead is working on this video: archive it when that is done');
  const other = tools.list(root, ch, slug).find((j) => j.status === 'running' || j.status === 'queued');
  if (other) throw new HttpError(409, `wait until "${other.label}" finishes`);
  if (!restore && !readStudioConfig().archive) throw new HttpError(400, 'pick where archives go first: Settings › This computer');
  if (!restore) writeFileSync(join(root, ch.paths.videos, slug, RAIL_SNAP), `${JSON.stringify({at: new Date().toISOString(), steps: railOf(root, ch, slug)}, null, 1)}\n`);
  return tools.start({channel, root, ch, slug, label: restore ? 'Bring back from the drive' : 'Archive to the drive', args: restore ? ['archive', 'restore', slug] : ['archive', slug]});
};
