/** A video as its page shows it, and its line on Home. */
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {archiveNote} from '../../src/archive/archive';
import type {RailFile} from '../../src/explainer/freshness';
import {shotStarts} from '../../src/explainer/moment';
import {shortSeconds} from '../../src/explainer/shorts';
import {chatStepOf, holdAt, withRunning} from '../../src/explainer/progress';
import type {Channel} from '../../src/schema/channel';
import {readDone, readDropped, readSeries, readVideoSeries} from '../../src/series/series';
import type {VideoSummary, VideoView} from '../../src/studio/api-types';
import {videoTitle} from '../../src/studio/channels';
import {FileMemo} from '../../src/studio/file-memo';
import {needOf} from '../../src/studio/needs';
import {videoTemplate} from '../../src/templates/templates';
import {readRecord, studioUrl} from '../../src/youtube/record';
import type {Ctx} from '../studio-chat';
import {at, files, mtime, pickedVoice, readJson, uploadBlocked} from './files';
import {HttpError} from './http';
import {tools} from './jobs';
import {chat} from './lead';
import {railOf} from './rail';

/** A hand-made cuts.json may name no part of the video at all: the page still opens. */
const lengthOf = (x: Parameters<typeof shortSeconds>[0]) => { try { return shortSeconds(x) || 0; } catch { return 0; } };

export const videoView = (channel: string, root: string, ch: Channel, slug: string): VideoView => {
  const f = files(root, ch, slug);
  if (!existsSync(at(root, f.dir))) throw new HttpError(404, `no video ${slug}`);
  const c: Ctx = {channel, root, ch, slug};
  const read = (k: RailFile) => { try { return readFileSync(at(root, f[k]), 'utf8'); } catch { return undefined; } };
  const rec = existsSync(at(root, f.record)) ? readRecord(at(root, f.record)).uploads[ch.baseLanguage] : undefined;
  const cuts: ({id: string; title?: string; uploaded?: string} & Parameters<typeof shortSeconds>[0])[] = readJson(at(root, f.cuts))?.cuts ?? [];
  const chatState = chat.view(c);
  const dropped = readDropped(at(root, f.dir)), markedDone = readDone(at(root, f.dir));
  return {
    ...(dropped ? {dropped} : {}), ...(markedDone ? {markedDone} : {}),
    ...(uploadBlocked(root, f) ? {uploadBlocked: uploadBlocked(root, f)} : {}),
    ...(() => { const v = pickedVoice(root, f); return v && existsSync(at(root, f.shots)) ? {voice: v} : {}; })(),
    slug, title: videoTitle(at(root, f.dir), slug), steps: withRunning(holdAt(railOf(root, ch, slug), chatStepOf(chatState.messages)), tools.list(root, ch, slug)), chat: chatState,
    jobs: tools.list(root, ch, slug), busy: chat.busy(c),
    files: {folder: f.dir, ...(existsSync(at(root, f.video)) ? {video: f.video} : {}), ...(existsSync(at(root, f.draft)) ? {draft: f.draft} : {}),
      ...(existsSync(at(root, f.sheet)) ? {sheet: f.sheet} : {}), ...(existsSync(at(root, f.captions)) ? {captions: f.captions} : {})},
    ...(() => { const t = readJson(at(root, f.times)); return Array.isArray(t) ? {shotStarts: shotStarts(t, readJson(at(root, f.beatCuts)), readJson(at(root, f.shots))?.tail)} : {}; })(),
    ...(rec?.videoId ? {youtube: {videoId: rec.videoId, privacy: rec.privacy, publishAt: rec.publishAt, studio: studioUrl(rec.videoId),
      done: ['upload', ...(rec.thumbnail ? ['thumbnail'] : []), ...(Object.keys(rec.captions).length ? ['captions'] : []), ...(Object.keys(rec.playlists).length ? ['playlist'] : [])]}} : {}),
    // Uploaded: the Short's publish record (publish/youtube-short-<id>.json) has a video id; sending: its upload job runs.
    shorts: cuts.map((x) => {
      const id = String(x.id);
      const rec = readJson(join(root, ch.paths.videos, slug, 'publish', `youtube-short-${id}.json`));
      const vid = (Object.values(rec?.uploads ?? {}) as {videoId?: string}[]).find((u) => u.videoId)?.videoId;
      const job = tools.list(root, ch, slug).find((j) => j.label === `Upload Short ${id}` && (j.status === 'running' || j.status === 'queued'));
      return {id, title: x.title ?? `Short ${id}`, seconds: Math.round(lengthOf(x)), ...(existsSync(at(root, f.short(id))) ? {file: f.short(id)} : {}),
        ...(vid ? {uploaded: vid, url: `https://studio.youtube.com/video/${vid}/edit`} : x.uploaded ? {uploaded: x.uploaded} : {}), ...(job ? {sending: true} : {})};
    }),
    updated: Math.max(mtime(at(root, f.dir)), ...chatState.messages.slice(-1).map((m) => Date.parse(m.at))),
  };
};

/** A video's line on Home. What its files say is remembered until they change; what runs now is asked each time. */
type FromFiles = Omit<VideoSummary, 'busy' | 'job' | 'waiting'>;
const summaries = new FileMemo<FromFiles>();

export const videoSummary = (channel: string, root: string, ch: Channel, slug: string): VideoSummary => {
  const f = files(root, ch, slug), c: Ctx = {channel, root, ch, slug};
  const looksAt = [f.dir, `${f.dir}/video.json`, `${f.dir}/archived.json`, `${f.dir}/images`, `${f.dir}/scenes`, `${f.dir}/publish`, dirname(f.video), 'channel.yaml',
    `${ch.paths.out}/studio/chat/${slug}.json`, ...Object.values(f).filter((x): x is string => typeof x === 'string')].map((p) => at(root, p));
  const job = tools.liveJob(root, slug), busy = chat.busy(c);
  const {need, ...rest} = summaries.get(`${root}|${slug}`, looksAt, () => fileSummary(c));
  // While the lead answers nothing waits; a job may go on beside a question, but not beside a plain answer (the lead carries on after it).
  const waits = need && !busy && !(job && need.kind === 'answer');
  return {...rest, ...(waits ? {need} : {}), waiting: !!waits && need.kind !== 'answer', busy: busy || !!job, ...(job ? {job} : busy ? {job: 'The lead is working'} : {})};
};

const fileSummary = (c: Ctx): FromFiles => {
  const {root, ch, slug} = c, f = files(root, ch, slug), dir = at(root, f.dir);
  const messages = chat.get(c).messages, need = needOf(messages);
  const last = [...messages].reverse().find((m) => m.role === 'claude');
  const now = railOf(root, ch, slug).find((x) => x.state === 'now');
  const rec = existsSync(at(root, f.record)) ? readRecord(at(root, f.record)).uploads[ch.baseLanguage] : undefined;
  const vs = readVideoSeries(dir);
  const sr = vs.series ? (() => { try { return readSeries(root, vs.series!); } catch { return null; } })() : null;
  const dropped = readDropped(dir), owner = readDone(dir), template = videoTemplate(dir);
  const done = rec?.videoId ? {by: 'published' as const, ...(rec.uploadedAt ? {at: rec.uploadedAt} : {})} : owner ? {by: 'owner' as const, at: owner.at} : undefined;
  return {
    slug, title: videoTitle(dir, slug), updated: Math.max(mtime(dir), last ? Date.parse(last.at) : 0),
    ...(need ? {need} : {}), ...(dropped ? {dropped} : {}), ...(done ? {done} : {}), ...(now ? {now: now.name} : {}), ...(rec?.videoId ? {published: true} : {}),
    ...(sr ? {series: {id: sr.id, title: sr.title, ...(vs.episode ? {episode: vs.episode} : {})}} : {}),
    ...(archiveNote(root, ch.paths.videos, slug) ? {archived: true} : {}), ...(template ? {template} : {}),
  };
};
