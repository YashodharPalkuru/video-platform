/**
 * Managing videos after the upload, without opening YouTube Studio: the live state of a video, the edits the owner
 * makes in the studio turned into whole-part videos.update bodies, release scheduling, chapters, the "Do in YouTube"
 * list (what no API can do), and the reach report (impressions, click-through rate). Pure: no files, no network.
 * API facts (checked 2026-12-17): https://developers.google.com/youtube/v3/docs/videos/update,
 * https://developers.google.com/youtube/v3/revision_history, https://developers.google.com/youtube/reporting/v1/reports/channel_reports
 */
import {chapterProblems, metadataProblems} from './limits';

export type Privacy = 'private' | 'unlisted' | 'public';

/** One video as YouTube has it now, flattened for the studio. */
export type LiveVideo = {
  id: string; title: string; description: string; tags: string[]; categoryId: string;
  defaultLanguage?: string; defaultAudioLanguage?: string;
  privacy: Privacy; publishAt?: string; publishedAt?: string;
  madeForKids: boolean; synthetic: boolean; paid: boolean; license: 'youtube' | 'creativeCommon'; embeddable: boolean;
  recordingDate?: string;
  localizations: Record<string, {title: string; description: string}>;
  uploadStatus?: string; thumbnail?: string; duration?: string;
  stats: {views?: number; likes?: number; comments?: number};
};

const n = (x: unknown) => (x === undefined || x === null || x === '' || isNaN(Number(x)) ? undefined : Number(x));

/** videos.list item (snippet,status,localizations,recordingDetails,paidProductPlacementDetails,statistics,contentDetails) → LiveVideo. */
export const liveOf = (raw: any): LiveVideo => ({
  id: raw.id,
  title: raw.snippet?.title ?? '', description: raw.snippet?.description ?? '', tags: raw.snippet?.tags ?? [], categoryId: raw.snippet?.categoryId ?? '',
  ...(raw.snippet?.defaultLanguage ? {defaultLanguage: raw.snippet.defaultLanguage} : {}),
  ...(raw.snippet?.defaultAudioLanguage ? {defaultAudioLanguage: raw.snippet.defaultAudioLanguage} : {}),
  privacy: raw.status?.privacyStatus ?? 'private',
  ...(raw.status?.publishAt ? {publishAt: raw.status.publishAt} : {}),
  ...(raw.snippet?.publishedAt ? {publishedAt: raw.snippet.publishedAt} : {}),
  madeForKids: !!(raw.status?.selfDeclaredMadeForKids ?? raw.status?.madeForKids),
  synthetic: !!raw.status?.containsSyntheticMedia,
  paid: !!raw.paidProductPlacementDetails?.hasPaidProductPlacement,
  license: raw.status?.license === 'creativeCommon' ? 'creativeCommon' : 'youtube',
  embeddable: raw.status?.embeddable !== false,
  ...(raw.recordingDetails?.recordingDate ? {recordingDate: raw.recordingDetails.recordingDate} : {}),
  localizations: Object.fromEntries(Object.entries((raw.localizations ?? {}) as Record<string, any>).map(([k, v]) => [k, {title: v.title ?? '', description: v.description ?? ''}])),
  ...(raw.status?.uploadStatus ? {uploadStatus: raw.status.uploadStatus} : {}),
  ...(raw.snippet?.thumbnails?.medium?.url ?? raw.snippet?.thumbnails?.default?.url ? {thumbnail: raw.snippet.thumbnails.medium?.url ?? raw.snippet.thumbnails.default.url} : {}),
  ...(raw.contentDetails?.duration ? {duration: raw.contentDetails.duration} : {}),
  stats: {views: n(raw.statistics?.viewCount), likes: n(raw.statistics?.likeCount), comments: n(raw.statistics?.commentCount)},
});

/** What the owner can change from the studio. `publishAt: null` cancels a schedule (the video stays private). */
export type VideoEdits = {
  title?: string; description?: string; tags?: string[]; categoryId?: string; defaultLanguage?: string;
  privacy?: Privacy; publishAt?: string | null;
  madeForKids?: boolean; synthetic?: boolean; paid?: boolean; license?: 'youtube' | 'creativeCommon'; embeddable?: boolean;
  recordingDate?: string | null;
  localizations?: Record<string, {title: string; description: string}>;
};

/** Earliest a schedule may be: YouTube needs a future time; a few minutes ahead avoids racing the clock. */
const SCHEDULE_LEAD_MS = 5 * 60_000;

export const scheduleProblem = (at: string, now = new Date()) => {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return `"${at}" is not a date and time`;
  if (t < now.getTime() + SCHEDULE_LEAD_MS) return 'the release time must be at least 5 minutes from now';
  if (t > now.getTime() + 365 * 86400_000) return 'the release time is more than a year away';
  return null;
};

/**
 * The videos.update body for the edits: whole parts only (a part sent replaces that part on YouTube, so unchanged
 * fields are copied from the live video). Throws a plain sentence for an edit YouTube would refuse.
 */
export const updateBody = (raw: any, e: VideoEdits, now = new Date()) => {
  const live = liveOf(raw);
  const body: {id: string; snippet?: object; status?: object; localizations?: object; recordingDetails?: object; paidProductPlacementDetails?: object} = {id: live.id};
  const problems: string[] = [];
  if (['title', 'description', 'tags', 'categoryId', 'defaultLanguage'].some((k) => k in e)) {
    const snippet = {
      title: e.title ?? live.title, description: e.description ?? live.description, tags: e.tags ?? live.tags, categoryId: e.categoryId ?? live.categoryId,
      ...(e.defaultLanguage ?? live.defaultLanguage ? {defaultLanguage: e.defaultLanguage ?? live.defaultLanguage} : {}),
      ...(live.defaultAudioLanguage ? {defaultAudioLanguage: live.defaultAudioLanguage} : {}),
    };
    if (!snippet.categoryId) problems.push('the video has no category: pick one');
    problems.push(...metadataProblems(snippet));
    body.snippet = snippet;
  }
  if (['privacy', 'publishAt', 'madeForKids', 'synthetic', 'license', 'embeddable'].some((k) => k in e)) {
    let privacy: Privacy = e.privacy ?? live.privacy;
    let publishAt: string | undefined = e.publishAt === null ? undefined : e.publishAt ?? live.publishAt;
    if (e.publishAt) {
      // A schedule needs a private video that was never public (videos resource, status.publishAt).
      if (live.privacy === 'public') problems.push('this video has been public already, so YouTube cannot schedule it: change its visibility instead');
      const p = scheduleProblem(e.publishAt, now);
      if (p) problems.push(p);
      privacy = 'private';
      publishAt = new Date(e.publishAt).toISOString();
    }
    if (privacy !== 'private') publishAt = undefined; // going public or unlisted now ends any schedule
    body.status = {
      privacyStatus: privacy, ...(publishAt ? {publishAt} : {}),
      selfDeclaredMadeForKids: e.madeForKids ?? live.madeForKids, containsSyntheticMedia: e.synthetic ?? live.synthetic,
      license: e.license ?? live.license, embeddable: e.embeddable ?? live.embeddable,
    };
  }
  if ('paid' in e) body.paidProductPlacementDetails = {hasPaidProductPlacement: !!e.paid};
  if (e.localizations) {
    const loc = {...live.localizations, ...e.localizations};
    for (const [k, v] of Object.entries(loc)) {
      if (!/^[a-z]{2,3}(-[A-Za-z0-9]+)?$/.test(k)) problems.push(`"${k}" is not a language code`);
      problems.push(...metadataProblems({title: v.title, description: v.description, tags: []}).map((x) => `${k}: ${x}`));
    }
    if (!(e.defaultLanguage ?? live.defaultLanguage)) problems.push('set the video language first: YouTube needs it before translations');
    body.localizations = loc;
    // localizations need snippet.defaultLanguage in the same request when the video has none set yet
    if (!body.snippet && !live.defaultLanguage && e.defaultLanguage) body.snippet = {title: live.title, description: live.description, tags: live.tags, categoryId: live.categoryId, defaultLanguage: e.defaultLanguage};
  }
  if ('recordingDate' in e) body.recordingDetails = e.recordingDate ? {recordingDate: new Date(e.recordingDate).toISOString()} : {};
  if (problems.length) throw new Error(problems.join('; '));
  return body;
};

/** Fields where the studio's pack differs from YouTube (so the owner sees what Save would change). */
export const differences = (live: LiveVideo, want: {title: string; description: string; tags: string[]}) => {
  const d: {field: 'title' | 'description' | 'tags'; youtube: string; studio: string}[] = [];
  if (live.title !== want.title) d.push({field: 'title', youtube: live.title, studio: want.title});
  if (live.description.trim() !== want.description.trim()) d.push({field: 'description', youtube: live.description, studio: want.description});
  if (live.tags.join(', ') !== want.tags.join(', ')) d.push({field: 'tags', youtube: live.tags.join(', '), studio: want.tags.join(', ')});
  return d;
};

// ---- Chapters --------------------------------------------------------------------------------------------------

export type Chapter = {at: number; title: string};
const stamp = (s: number) => {
  const t = Math.max(0, Math.floor(s)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
/** Cleans Claude's (or the owner's) chapters into ones YouTube accepts: first at 0:00, ascending, 10 s apart. */
export const tidyChapters = (list: Chapter[], duration?: number): Chapter[] => {
  const sorted = list.filter((c) => c.title.trim() && Number.isFinite(c.at)).map((c) => ({at: Math.max(0, Math.floor(c.at)), title: c.title.trim().replace(/\s+/g, ' ').slice(0, 80)})).sort((a, b) => a.at - b.at);
  const out: Chapter[] = [];
  for (const c of sorted) {
    if (duration !== undefined && c.at > duration - 10) continue;
    if (!out.length) { out.push({...c, at: 0}); continue; }
    if (c.at - out[out.length - 1].at >= 10) out.push(c);
  }
  return out;
};
export const chapterBlock = (list: Chapter[]) => list.map((c) => `${stamp(c.at)} ${c.title}`).join('\n');
const CHAPTER_LINE = /^\s*\d{1,2}(?::\d{2}){1,2}\s+\S/;
/** The description with its chapter lines replaced by these (or added after the first paragraph). */
export const withChapters = (description: string, list: Chapter[]) => {
  const lines = description.split('\n');
  const first = lines.findIndex((l) => CHAPTER_LINE.test(l));
  const block = chapterBlock(list);
  if (first >= 0) {
    let last = first; while (last + 1 < lines.length && (CHAPTER_LINE.test(lines[last + 1]) || (!lines[last + 1].trim() && CHAPTER_LINE.test(lines[last + 2] ?? '')))) last++;
    return [...lines.slice(0, first), ...(block ? block.split('\n') : []), ...lines.slice(last + 1)].join('\n');
  }
  if (!block) return description;
  const paras = description.split(/\n\s*\n/);
  return [paras[0], block, ...paras.slice(1)].filter((x) => x.trim()).join('\n\n');
};
export const chaptersOk = (description: string) => chapterProblems(description);

/** Seconds in an ISO 8601 duration (PT12M3S). */
export const isoSeconds = (d?: string) => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(d ?? '');
  return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + (+(m[4] ?? 0)) : undefined;
};

// ---- Do in YouTube: what no public API can do -------------------------------------------------------------------

export type TodoItem = {id: string; label: string; why: string; url: string; shortsToo?: boolean; done?: string};
/** Checked against the Data API reference 2026-12-17: none of these has a method. Links open the exact Studio page. */
export const TODO_ITEMS = (videoId: string): Omit<TodoItem, 'done'>[] => [
  {id: 'end-screen', label: 'Add the end screen', why: 'No API for end screens. The render keeps the last 20 s clear for it.', url: `https://studio.youtube.com/video/${videoId}/editor`},
  {id: 'cards', label: 'Add cards (optional)', why: 'No API for cards.', url: `https://studio.youtube.com/video/${videoId}/editor`},
  {id: 'audio-tracks', label: 'Add dubbed audio tracks, check auto-dubbing', why: 'No API for audio tracks or auto-dubbing. The studio exports each language\'s audio file.', url: `https://studio.youtube.com/video/${videoId}/translations`, shortsToo: true},
  {id: 'settings', label: 'Check comments setting and age restriction', why: 'Not in videos.update.', url: `https://studio.youtube.com/video/${videoId}/edit`, shortsToo: true},
];
export const todoFor = (videoId: string, done: Record<string, string> = {}, short = false): TodoItem[] =>
  TODO_ITEMS(videoId).filter((t) => !short || t.shortsToo).map((t) => ({...t, ...(done[t.id] ? {done: done[t.id]} : {})}));

// ---- Releases: videos and their Shorts on one schedule ------------------------------------------------------------

export type ReleaseRow = {
  key: string; slug: string; kind: 'video' | 'short'; lang: string; shortId?: string; title: string;
  videoId?: string; privacy?: Privacy; publishAt?: string; publishedAt?: string; views?: number; thumbnail?: string;
  /** The local render (channel-relative), to watch it in the studio before acting. */
  file?: string;
  /** Uploaded but YouTube's copy was not read (quota or offline): the record's last known state. */
  stale?: boolean;
};
/** Release times for n Shorts: the first `firstAfterHours` after `start`, then one every `everyHours`. */
export const staggerTimes = (start: string, count: number, everyHours = 24, firstAfterHours = 24) => {
  const t0 = Date.parse(start);
  if (Number.isNaN(t0)) throw new Error('start: a date and time');
  return Array.from({length: count}, (_, i) => new Date(t0 + (firstAfterHours + i * everyHours) * 3600_000).toISOString());
};
/** The state to show: live data when we have it, else the record's. */
export const releaseState = (rec: {privacy: 'private' | 'unlisted'; publishAt?: string; live?: {privacy: Privacy; publishAt?: string}}, live?: LiveVideo) =>
  live ? {privacy: live.privacy, ...(live.publishAt ? {publishAt: live.publishAt} : {}), ...(live.publishedAt ? {publishedAt: live.publishedAt} : {})}
    : rec.live ? {privacy: rec.live.privacy, ...(rec.live.publishAt ? {publishAt: rec.live.publishAt} : {}), stale: true} : {privacy: rec.privacy, ...(rec.publishAt ? {publishAt: rec.publishAt} : {}), stale: true};

// ---- Reach (Reporting API channel_reach_basic_a1): impressions and click-through rate ---------------------------

export const REACH_REPORT = 'channel_reach_basic_a1';
export type Reach = {impressions: number; ctr?: number; days: number};
/** Sums a reach report CSV (date, channel_id, video_id, video_thumbnail_impressions, video_thumbnail_impressions_ctr) per video. */
export const addReach = (into: Map<string, {impressions: number; clicks: number; days: Set<string>}>, csv: string) => {
  const [head, ...rows] = csv.trim().split(/\r?\n/).map((l) => l.split(','));
  if (!head) return into;
  const ix = (k: string) => head.indexOf(k);
  const [iv, id, ii, ic] = [ix('video_id'), ix('date'), ix('video_thumbnail_impressions'), ix('video_thumbnail_impressions_ctr')];
  if (iv < 0 || ii < 0) return into;
  for (const r of rows) {
    const v = r[iv]; const imp = Number(r[ii]) || 0; const ctr = Number(r[ic]) || 0;
    if (!v) continue;
    const a = into.get(v) ?? {impressions: 0, clicks: 0, days: new Set<string>()};
    a.impressions += imp; a.clicks += imp * ctr; if (id >= 0) a.days.add(r[id]);
    into.set(v, a);
  }
  return into;
};
export const reachOf = (a: {impressions: number; clicks: number; days: Set<string>}): Reach =>
  ({impressions: a.impressions, ...(a.impressions ? {ctr: +(100 * a.clicks / a.impressions).toFixed(2)} : {}), days: a.days.size});

// ---- Comments -----------------------------------------------------------------------------------------------------

export type Comment = {id: string; threadId: string; videoId?: string; author: string; authorChannel?: string; text: string; at: string; likes: number; mine: boolean; status?: string};
export type Thread = Comment & {replies: Comment[]; replyCount: number};
const comment = (c: any, threadId: string, me?: string): Comment => ({
  id: c.id, threadId, ...(c.snippet?.videoId ? {videoId: c.snippet.videoId} : {}), author: c.snippet?.authorDisplayName ?? '',
  ...(c.snippet?.authorChannelId?.value ? {authorChannel: c.snippet.authorChannelId.value} : {}),
  text: c.snippet?.textOriginal ?? c.snippet?.textDisplay ?? '', at: c.snippet?.publishedAt ?? '', likes: c.snippet?.likeCount ?? 0,
  mine: !!me && c.snippet?.authorChannelId?.value === me, ...(c.snippet?.moderationStatus ? {status: c.snippet.moderationStatus} : {}),
});
export const threadOf = (t: any, me?: string): Thread => ({
  ...comment(t.snippet.topLevelComment, t.id, me), videoId: t.snippet.videoId ?? t.snippet.topLevelComment?.snippet?.videoId,
  replies: ((t.replies?.comments ?? []) as any[]).map((r) => comment(r, t.id, me)), replyCount: t.snippet.totalReplyCount ?? 0,
});
/** A thread still needs the owner when the channel has not replied after the last comment from someone else. */
export const needsReply = (t: Thread) => !t.mine && !(t.replies.length && t.replies[t.replies.length - 1].mine);

// ---- To do: everything on the channel that needs the owner, in one list ------------------------------------------

export type ShortToUpload = {id: string; title: string; seconds?: number; sending?: boolean; file?: string};
export type ToDoInput = {
  rows: ReleaseRow[];
  /** Per video: its cut Shorts with a rendered file and no upload yet. */
  cut: {slug: string; title: string; shorts: ShortToUpload[]}[];
  /** Uploaded long videos (one per language), with their "Do in YouTube" ticks. */
  uploads: {slug: string; lang: string; videoId: string; title: string; todo?: Record<string, string>; uploadedAt?: string}[];
  threads?: (Thread & {videoTitle?: string; videoThumb?: string; videoFile?: string})[];
  replyError?: string;
  multiLanguage: boolean;
  now?: number;
  /** The owner's choices: items skipped (by todoKey) and sections turned off. */
  prefs?: ToDoPrefs;
};
export const TODO_SECTIONS = ['release', 'upload', 'reply', 'inYouTube'] as const;
export type ToDoSection = (typeof TODO_SECTIONS)[number];
export type ToDoPrefs = {skipped: Record<string, string>; off: ToDoSection[]};
/** One key per To do item, so a skip survives reloads: a release by YouTube id, a cut Short, a comment thread, a YouTube-only step. */
export const todoKey = {
  release: (videoId: string) => `r:${videoId}`,
  upload: (slug: string, shortId: string) => `u:${slug}/${shortId}`,
  reply: (threadId: string) => `c:${threadId}`,
  inYouTube: (videoId: string, item: string) => `y:${videoId}/${item}`,
};
export type ToDo = {
  release: {slug: string; title: string; items: ReleaseRow[]}[];
  upload: {slug: string; title: string; shorts: ShortToUpload[]}[];
  reply: {count: number; threads: (Thread & {videoTitle?: string; videoThumb?: string; videoFile?: string})[]; error?: string};
  inYouTube: {slug: string; videoId: string; title: string; lang: string; item: TodoItem}[];
  upcoming: ReleaseRow[];
  count: number;
  /** Items the owner skipped that would otherwise show, and the sections turned off. */
  skipped: number; off: ToDoSection[];
};
/** Days a published video's "Do in YouTube" items stay on the list; older ones only show on the video's own page. */
export const TODO_DAYS = 30;
/**
 * The To do list: uploads waiting for a release (private, not scheduled), cut Shorts not on YouTube, comments that need
 * a reply, and what only YouTube Studio can do for recent long videos (end screen, settings, audio tracks when the
 * channel has more languages; cards are optional so they stay off the list). Scheduled releases are "Coming up".
 */
export const toDo = (i: ToDoInput): ToDo => {
  const now = i.now ?? Date.now();
  const skip = i.prefs?.skipped ?? {}; const off = new Set(i.prefs?.off ?? []);
  let skipped = 0;
  const keep = (k: string) => (skip[k] ? (skipped++, false) : true);
  const waiting = off.has('release') ? [] : i.rows.filter((r) => r.videoId && r.privacy === 'private' && !r.publishAt && keep(todoKey.release(r.videoId)));
  const release: ToDo['release'] = [];
  for (const r of waiting) {
    const g = release.find((x) => x.slug === r.slug) ?? (release.push({slug: r.slug, title: i.rows.find((x) => x.slug === r.slug && x.kind === 'video')?.title ?? r.slug, items: []}), release[release.length - 1]);
    g.items.push(r);
  }
  const upcoming = i.rows.filter((r) => r.videoId && r.publishAt && Date.parse(r.publishAt) > now).sort((a, b) => Date.parse(a.publishAt!) - Date.parse(b.publishAt!));
  const upload = off.has('upload') ? [] : i.cut.map((c) => ({...c, shorts: c.shorts.filter((s) => keep(todoKey.upload(c.slug, s.id)))})).filter((c) => c.shorts.length);
  const want = new Set(['end-screen', 'settings', ...(i.multiLanguage ? ['audio-tracks'] : [])]);
  const inYouTube = off.has('inYouTube') ? [] : i.uploads
    .filter((u) => !u.uploadedAt || now - Date.parse(u.uploadedAt) < TODO_DAYS * 86_400_000)
    .flatMap((u) => todoFor(u.videoId, u.todo).filter((t) => want.has(t.id) && !t.done && keep(todoKey.inYouTube(u.videoId, t.id))).map((item) => ({slug: u.slug, videoId: u.videoId, title: u.title, lang: u.lang, item})));
  const threads = off.has('reply') ? [] : (i.threads ?? []).filter((t) => needsReply(t) && keep(todoKey.reply(t.threadId)));
  const reply = {count: threads.length, threads, ...(i.replyError && !off.has('reply') ? {error: i.replyError} : {})};
  return {release, upload, reply, inYouTube, upcoming, skipped, off: [...off],
    count: waiting.length + upload.reduce((n, c) => n + c.shorts.length, 0) + threads.length + inYouTube.length};
};
/** A skip or a section switch from the studio, applied to the saved choices. */
export const changePrefs = (p: ToDoPrefs, c: {skip?: string; unskipAll?: boolean; section?: ToDoSection; on?: boolean}, at = new Date().toISOString()): ToDoPrefs => {
  const skipped = c.unskipAll ? {} : {...p.skipped};
  if (c.skip) { if (!/^[rucy]:[\w./-]{1,120}$/.test(c.skip)) throw new Error('bad item'); skipped[c.skip] = at; }
  let off = [...p.off];
  if (c.section) { if (!TODO_SECTIONS.includes(c.section)) throw new Error('bad section'); off = c.on ? off.filter((x) => x !== c.section) : [...new Set([...off, c.section])]; }
  return {skipped, off};
};

// ---- Suggestions: what Claude would change, from the numbers ------------------------------------------------------

export type SuggestAction = 'thumbnail' | 'release' | 'lesson' | 'none';
export type Suggestion = {text: string; why: string; action: SuggestAction; slug?: string};
export type Suggestions = {at: string; channel: Suggestion[]; videos: Record<string, Suggestion[]>};
const ACTIONS: SuggestAction[] = ['thumbnail', 'release', 'lesson', 'none'];
const tip = (x: any, slugs: Set<string>): Suggestion | null => {
  if (!x || typeof x.text !== 'string' || !x.text.trim()) return null;
  const slug = typeof x.slug === 'string' && slugs.has(x.slug) ? x.slug : undefined;
  return {text: x.text.trim().slice(0, 300), why: String(x.why ?? '').trim().slice(0, 300), action: ACTIONS.includes(x.action) ? x.action : 'none', ...(slug ? {slug} : {})};
};
/** Claude's answer → suggestions; anything it made up (a video that is not the channel's, an unknown action) is dropped. */
export const parseSuggestions = (answer: string, slugs: string[], at = new Date().toISOString()): Suggestions => {
  let j: any;
  try { j = JSON.parse(answer.match(/\{[\s\S]*\}/)?.[0] ?? ''); } catch { throw new Error('Claude did not answer with suggestions'); }
  const ok = new Set(slugs);
  const channel = (Array.isArray(j.channel) ? j.channel : []).map((x: any) => tip(x, ok)).filter(Boolean).slice(0, 3) as Suggestion[];
  const videos: Record<string, Suggestion[]> = {};
  for (const [slug, list] of Object.entries(j.videos ?? {})) {
    if (!ok.has(slug) || !Array.isArray(list)) continue;
    const t = list.map((x: any) => tip({...x, slug}, ok)).filter(Boolean).slice(0, 3) as Suggestion[];
    if (t.length) videos[slug] = t;
  }
  return {at, channel, videos};
};
/** Suggestions are made at most once a day unless the owner asks again. */
export const suggestionsStale = (s: Suggestions | undefined, now = Date.now()) => !s || now - Date.parse(s.at) > 86_400_000;
