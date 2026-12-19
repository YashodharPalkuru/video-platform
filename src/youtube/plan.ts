/**
 * Publish plan: everything `vp publish` would send, worked out from files only (no network). The dry run prints it;
 * `--upload` executes the same plan (publish.ts). Gates that need other tools (fact check) come in as `gates`.
 */
import {closeSync, existsSync, openSync, readFileSync, readSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import type {Channel} from '../schema/channel';
import type {VideoResource} from './api';
import {QUOTA, categoryId, metadataProblems, LIMITS, type ApiMethod} from './limits';
import {parsePack} from './pack';
import {readRecord, type PublishRecord, type UploadRecord} from './record';
import {fullVideoOf, watchUrl, withFullVideoLink} from './shortlink';
import {readSeries, readVideoSeries, seriesPlaylist, SERIES_DIR} from '../series/series';

export type Step = {id: 'upload' | 'thumbnail' | 'captions' | 'playlist'; method: ApiMethod; detail: string; skip?: string};
export type PublishPlan = {
  slug: string; lang: string;
  files: {pack: string; video: string | null; thumbnail: string | null; captions: string | null; record: string};
  video: VideoResource | null;
  notifySubscribers: boolean;
  playlist: string | null;
  sha256: {video?: string; thumbnail?: string; captions?: string};
  existing: UploadRecord | null;
  /** --new-upload: a second video even though youtube.json has one for this language. */
  newUpload: boolean;
  steps: Step[];
  blockers: string[];
  warnings: string[];
  quota: {units: number; uploads: number};
};

export type PlanOptions = {
  lang?: string;
  privacy?: 'private' | 'unlisted';
  /** ISO time: upload private and let YouTube make it public then (status.publishAt). Needs the owner's confirmation at the CLI. */
  publishAt?: string;
  video?: string; thumbnail?: string;
  /** Start a second upload although youtube.json already has one for this language. */
  newUpload?: boolean;
  /** Results of external gates (vp check --stage upload), as blocker lines. */
  gates?: string[];
  /** An explainer from the studio chat: no visual-standard result (the owner's review approves it; see src/explainer/gate.ts). */
  explainer?: boolean;
  /** A Short cut from the video (shorts/cuts.json): its own title and short description from the pack, captions burned in
   * (no caption track; a thumbnail only from thumbnail-short-<id>.png), and its own record publish/youtube-short-<id>.json so the long video's record is untouched. */
  short?: {id: string; title: string};
  now?: Date;
  /** The channel folder, where series/ is (default: the working folder, as vp runs in the channel). */
  root?: string;
};

export const sha256File = (file: string) => {
  const h = createHash('sha256'); const fd = openSync(file, 'r'); const buf = Buffer.alloc(1 << 20);
  try { for (let n; (n = readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n)); } finally { closeSync(fd); }
  return h.digest('hex');
};
const first = (...files: string[]) => files.find((f) => existsSync(f)) ?? null;

export const publishPaths = (ch: Channel, slug: string, lang: string) => {
  const pub = join(ch.paths.videos, slug, 'publish');
  const out = join(ch.paths.out, slug, lang);
  return {
    pack: lang === ch.baseLanguage ? first(join(pub, `pack.${lang}.md`), join(pub, 'pack.md')) ?? join(pub, 'pack.md') : join(pub, `pack.${lang}.md`),
    master: join(out, `${slug}-${lang}.master.mp4`), render: join(out, `${slug}-${lang}.mp4`), renderJson: join(out, 'render.json'),
    captions: join(out, `${slug}-${lang}.srt`),
    thumbnail: first(...['png', 'jpg', 'jpeg'].flatMap((e) => [join(pub, `thumbnail.${lang}.${e}`), join(pub, `thumbnail.${e}`)])),
    record: join(pub, 'youtube.json'),
  };
};

export const buildPublishPlan = (ch: Channel, slug: string, o: PlanOptions = {}): PublishPlan => {
  const lang = o.lang ?? ch.baseLanguage;
  const p = publishPaths(ch, slug, lang);
  if (o.short) p.record = join(ch.paths.videos, slug, 'publish', `youtube-short-${o.short.id}.json`);
  const blockers: string[] = [...(o.gates ?? [])];
  const warnings: string[] = [];
  if (!ch.languages.includes(lang)) blockers.push(`language "${lang}" is not in channel.yaml languages`);

  // Metadata from the pack, settings over channel defaults.
  let video: VideoResource | null = null;
  const d = ch.youtube.defaults;
  let playlist: string | null = d.playlists[lang] ?? d.playlists['*'] ?? null;
  // An episode of a series goes to the series' playlist (series/<id>/series.yaml), over the channel default.
  const vs = readVideoSeries(join(ch.paths.videos, slug));
  if (vs.series) {
    try {
      const sr = readSeries(o.root ?? '.', vs.series);
      const sp = sr && seriesPlaylist(sr, lang);
      if (sp) playlist = sp;
      else if (sr) warnings.push(`series "${sr.title}" has no playlist for ${lang} yet: vp series playlist ${sr.id} --create (or --set <id>)`);
      else warnings.push(`video.json names series "${vs.series}", but ${SERIES_DIR}/${vs.series}/series.yaml is missing`);
    } catch (e) { blockers.push((e as Error).message); }
  }
  if (!existsSync(p.pack)) blockers.push(`no publish pack at ${p.pack} (the video-publish skill writes it)`);
  else {
    const pack = parsePack(readFileSync(p.pack, 'utf8'));
    if (o.short) {
      // The long video's first paragraph (no chapters, no links block) under the Short's own title.
      const intro = pack.description.split(/\n\s*\n/)[0].split('\n').filter((l) => !/^\d{1,2}:\d{2}\s/.test(l)).join('\n').trim();
      pack.title = `${o.short.title} #Shorts`.slice(0, 100);
      pack.description = `${intro}\n\n#Shorts`.trim();
      // Every Short links to its full video (the upload from this folder): first line of the description.
      const full = fullVideoOf(join(o.root ?? '', ch.paths.videos, slug, 'publish'), lang);
      if (!full) warnings.push('the full video is not on YouTube yet, so this Short has no "Full video" link: upload the video first');
      else {
        pack.description = withFullVideoLink(pack.description, full.videoId);
        // When the Short goes public before the full video, its link shows "unavailable" until the full video is out.
        const shortAt = o.publishAt ? Date.parse(o.publishAt) : o.privacy ? Infinity : Date.now();
        const fullAt = full.privacy === 'public' ? 0 : full.publishAt ? Date.parse(full.publishAt) : Infinity;
        if (shortAt !== Infinity && fullAt > shortAt) warnings.push(`the full video is not public ${full.publishAt ? `until ${full.publishAt}` : 'yet'}: its link in this Short shows "unavailable" until then`);
        warnings.push(`set "Related video" on this Short in YouTube Studio after upload (the API can't): ${watchUrl(full.videoId)}`);
      }
    }
    blockers.push(...pack.problems, ...metadataProblems(pack));
    if (!o.short && !/^\d{1,2}:\d{2}\s/m.test(pack.description)) warnings.push('no chapters in the description (fine for Shorts)');
    const s = {...d, ...pack.settings};
    const cat = categoryId(String(s.category));
    if (!cat) blockers.push(`unknown category "${s.category}" (use a YouTube category name or numeric id)`);
    if (s.madeForKids == null) blockers.push('made for kids not decided: set youtube.defaults.madeForKids in channel.yaml or madeForKids in the pack Settings yaml');
    if (s.containsSyntheticMedia == null) blockers.push('AI use (altered or synthetic content) not decided: set youtube.defaults.containsSyntheticMedia or containsSyntheticMedia in the pack Settings yaml');
    if (pack.settings.playlist) playlist = pack.settings.playlist;
    const privacy = o.publishAt ? 'private' : (o.privacy ?? s.privacy);
    if (o.publishAt) {
      const t = Date.parse(o.publishAt);
      if (Number.isNaN(t) || !/[zZ]|[+-]\d\d:?\d\d$/.test(o.publishAt)) blockers.push(`--schedule "${o.publishAt}" is not an ISO time with a zone, e.g. 2026-12-20T14:30:00+05:30`);
      else if (t < (o.now ?? new Date()).getTime() + 15 * 60_000) blockers.push('--schedule must be at least 15 minutes ahead');
    }
    const language = pack.settings.language ?? lang;
    video = {
      snippet: {title: pack.title, description: pack.description, tags: pack.tags, categoryId: cat ?? '', defaultLanguage: language, defaultAudioLanguage: language},
      status: {privacyStatus: privacy, ...(o.publishAt ? {publishAt: new Date(o.publishAt).toISOString()} : {}), selfDeclaredMadeForKids: s.madeForKids ?? false, containsSyntheticMedia: s.containsSyntheticMedia ?? true, license: s.license, embeddable: s.embeddable},
      // Always explicit: since 2026-11-16 an upload without it is not declared free of paid placement (revision history).
      paidProductPlacementDetails: {hasPaidProductPlacement: !!s.paidPromotion},
    };
  }

  // Files.
  const videoFile = o.video ?? first(p.master, p.render);
  if (!videoFile) blockers.push(`no render at ${p.render} (vp render ${slug} --lang ${lang}, then vp master)`);
  else if (!existsSync(videoFile)) blockers.push(`video file not found: ${videoFile}`);
  else {
    if (/-draft\.mp4$/.test(videoFile)) blockers.push('that is a draft render; upload the final render');
    if (!o.video && videoFile === p.render && !o.explainer) warnings.push(`not mastered: run vp master ${p.render} (uploads ${p.master} when it exists)`);
    if (existsSync(p.renderJson)) { const r = JSON.parse(readFileSync(p.renderJson, 'utf8')); if (r.ok === false) blockers.push(`render broke the visual standard: ${(r.fails ?? []).join('; ')} (${p.renderJson})`); }
    else if (!o.explainer) blockers.push(`no visual standard result at ${p.renderJson} (vp render writes it)`);
  }
  // Shorts take a custom thumbnail too since 2026-11-03: --thumbnail, or publish/thumbnail-short-<id>.png when it exists.
  const thumb: string | null = o.short ? o.thumbnail ?? first(...['png', 'jpg', 'jpeg'].map((e) => join(ch.paths.videos, slug, 'publish', `thumbnail-short-${o.short!.id}.${e}`))) : o.thumbnail ?? p.thumbnail;
  if (!thumb) { if (!o.short) warnings.push(`no thumbnail (put it at ${join(ch.paths.videos, slug, 'publish')}/thumbnail.png or thumbnail.${lang}.png)`); }
  else if (!existsSync(thumb)) blockers.push(`thumbnail not found: ${thumb}`);
  else if (statSync(thumb).size > LIMITS.thumbnailBytes) blockers.push('thumbnail over 50 MB');
  const captions = !o.short && existsSync(p.captions) ? p.captions : null;
  if (!captions && !o.short) warnings.push(`no captions file ${p.captions}`);

  // What is already done (youtube.json).
  const record: PublishRecord = readRecord(p.record);
  const existing = record.uploads[lang] ?? null;
  const sha256 = {
    video: videoFile && existsSync(videoFile) ? sha256File(videoFile) : undefined,
    thumbnail: thumb && existsSync(thumb) ? sha256File(thumb) : undefined,
    captions: captions ? sha256File(captions) : undefined,
  };
  const reuse = existing && !o.newUpload ? existing : null;
  if (reuse && sha256.video && reuse.sha256 !== sha256.video)
    blockers.push(`youtube.json already has a ${lang} upload (${reuse.videoId ?? 'unfinished'}) of a different file. Replace the file in Studio, or pass --new-upload to upload a second video.`);
  if (reuse?.videoId && video && (o.privacy || o.publishAt)) warnings.push('the video is already uploaded: change privacy and schedule in the studio (YouTube › Releases), not with vp publish');

  const steps: Step[] = [
    {id: 'upload', method: 'videos.insert', detail: !videoFile || !video ? 'blocked (see below)' : `${videoFile} as ${video.status.privacyStatus}${o.publishAt ? `, public at ${o.publishAt}` : ''}`,
      skip: reuse?.videoId ? `already uploaded: ${reuse.videoId}` : undefined},
    {id: 'thumbnail', method: 'thumbnails.set', detail: thumb ?? '-', skip: !thumb ? (o.short ? 'no Short thumbnail (YouTube picks a frame)' : 'no thumbnail') : reuse?.thumbnail?.sha256 === sha256.thumbnail ? 'same thumbnail already set' : undefined},
    {id: 'captions', method: 'captions.insert', detail: captions ? `${captions} (${lang})` : '-', skip: o.short ? 'captions are burned into the Short' : !captions ? 'no captions file' : reuse?.captions[lang]?.sha256 === sha256.captions ? 'same captions already uploaded' : undefined},
    {id: 'playlist', method: 'playlistItems.insert', detail: playlist ?? '-', skip: !playlist ? 'no playlist set' : reuse?.playlists[playlist] ? 'already in playlist' : undefined},
  ];
  const run = steps.filter((s) => !s.skip);
  return {
    slug, lang,
    files: {pack: p.pack, video: videoFile, thumbnail: thumb, captions, record: p.record},
    video, notifySubscribers: d.notifySubscribers, playlist, sha256, existing: reuse, newUpload: !!o.newUpload, steps, blockers, warnings,
    quota: {units: run.filter((s) => s.method !== 'videos.insert').reduce((n, s) => n + QUOTA[s.method].units, 0), uploads: run.some((s) => s.method === 'videos.insert') ? 1 : 0},
  };
};
