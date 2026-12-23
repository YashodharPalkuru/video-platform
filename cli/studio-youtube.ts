/**
 * The studio's YouTube screens, server side: a video's YouTube tab (details, visibility, schedule, thumbnail, chapters,
 * captions, translations, the "Do in YouTube" list), the Releases dashboard (every video and its Shorts on one schedule),
 * All uploads (bulk privacy, playlist, delete), Playlists, the Channel page (description, banner, watermark), Comments
 * and Reach (impressions, click-through rate). Every write is the owner's click in the studio; nothing here runs on its
 * own. Quota is counted per call (src/youtube/quota.ts) and bulk work is refused before it would pass the daily cap.
 * Routes (under /api/channels/<ch>/):
 *   youtube/quota | releases | schedule | uploads | bulk | playlists[/<id>[/items]] | playlist-items/<id> | channel |
 *   banner | watermark | comments[/draft | /translate | /meaning | /to-language | /moderate | /<id>[/reply]] | reach | live
 *   videos/<slug>/youtube[/thumbnail | /captions | /translation | /translations | /chapters | /todo | /dub]
 */
import {cleanReply, replyPrompt} from '../src/youtube/reply';
import {hasLinkTo, studioEditUrl, withFullVideoLink} from '../src/youtube/shortlink';
import {cleanAnswer, meaningPrompt, toLanguagePrompt, translateComment} from '../src/youtube/translate';
import {existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, createWriteStream} from 'node:fs';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {dirname, join, relative} from 'node:path';
import type {Channel} from '../src/schema/channel';
import {apiFor, accountFor} from './youtube-session';
import {loadClient, loadToken} from '../src/youtube/auth';
import {readRecord, writeRecord, studioUrl, type PublishRecord} from '../src/youtube/record';
import {parsePack} from '../src/youtube/pack';
import {publishPaths, sha256File} from '../src/youtube/plan';
import {costOf, quotaLeft, quotaProblem, readQuota} from '../src/youtube/quota';
import {addReach, differences, isoSeconds, liveOf, needsReply, reachOf, REACH_REPORT, releaseState, scheduleProblem, toDo, changePrefs, parseSuggestions, suggestionsStale, type Suggestions, type ToDoPrefs, staggerTimes, threadOf, tidyChapters, todoFor, updateBody, withChapters, type Chapter, type LiveVideo, type ReleaseRow, type VideoEdits} from '../src/youtube/manage';
import {DAILY_UNITS, categoryId, CATEGORY_IDS} from '../src/youtube/limits';
import {listVideos, safePath, videoTitle} from '../src/studio/channels';
import {explainerFiles} from '../src/explainer/files';
import {shortSeconds} from '../src/explainer/shorts';
import type {YouTubeApi} from '../src/youtube/api';
import {fetchInsights, insightsStale, weightedAvgPct, type Insights} from '../src/youtube/insights';
import {channelCosts} from '../src/studio/analytics';

type Http = new (code: number, msg: string) => Error;
export type YtDeps = {
  HttpError: Http;
  send: (res: ServerResponse, code: number, body: unknown) => void;
  readBody: (req: IncomingMessage) => Promise<any>;
  /** Claude, read-only, for drafts the owner edits before anything is sent (chapters, translations, replies). */
  claude: (root: string, prompt: string) => Promise<string>;
  /** Starts a vp job under a video (the dub export). */
  startJob: (o: {channel: string; root: string; ch: Channel; slug: string; label: string; args: string[]}) => unknown;
  /** Tests swap the network. */
  api?: (ch: Channel, purpose: 'publish' | 'analytics') => YouTubeApi;
  /** A video's studio jobs, to show a Short whose upload is already running. */
  jobs?: (root: string, ch: Channel, slug: string) => {label: string; status: string}[];
  /** Channel-wide numbers from `vp analytics` (performance/history.csv), for the dashboard. */
  history?: (root: string, ch: Channel) => {totals: {subscribers?: number; subscribersGained?: number; views28d?: number; avgViewPct?: number}; videos: {slug: string; views?: number; avgViewPct?: number}[]};
};

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const VIDEO_ID = /^[\w-]{11}$/;
const readJson = (f: string): any => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return undefined; } };
const now = () => new Date().toISOString();

/** Every publish record in the channel: the video's own (youtube.json) and its Shorts' (youtube-short-<id>.json). */
export const recordsOf = (root: string, ch: Channel) => {
  const out: {slug: string; file: string; shortId?: string; rec: PublishRecord}[] = [];
  for (const slug of listVideos(root, ch)) {
    const pub = join(root, ch.paths.videos, slug, 'publish');
    if (!existsSync(pub)) continue;
    for (const f of readdirSync(pub)) {
      const m = /^youtube(?:-short-([\w-]+))?\.json$/.exec(f);
      if (!m) continue;
      try { out.push({slug, file: join(pub, f), ...(m[1] ? {shortId: m[1]} : {}), rec: readRecord(join(pub, f))}); } catch { /* a broken record is skipped, not fatal */ }
    }
  }
  return out;
};
/** The record entry that holds this YouTube id, to keep the studio's copy in step after a change. */
const entryFor = (root: string, ch: Channel, videoId: string) => {
  for (const r of recordsOf(root, ch)) for (const [lang, u] of Object.entries(r.rec.uploads)) if (u.videoId === videoId) return {...r, lang};
  return null;
};
/** The local render of a video (per language) or Short, channel-relative, when it is on this computer. */
const renderOf = (root: string, ch: Channel, slug: string, lang: string, shortId?: string) => {
  const f = explainerFiles(ch.paths.videos, ch.paths.out, slug, lang);
  const p = shortId ? f.short(shortId) : f.video;
  return existsSync(join(root, p)) ? p : undefined;
};
const noteLive = (root: string, ch: Channel, live: LiveVideo) => {
  const e = entryFor(root, ch, live.id);
  if (!e) return;
  const u = e.rec.uploads[e.lang];
  u.live = {privacy: live.privacy, ...(live.publishAt ? {publishAt: live.publishAt} : {}), at: now()};
  writeRecord(e.file, e.rec);
};

export const youtubeRoutes = (d: YtDeps) => {
  const {HttpError, send, readBody} = d;
  const api = (ch: Channel, p: 'publish' | 'analytics' = 'publish') => (d.api ?? apiFor)(ch, p);
  const need = (ch: Channel) => {
    try { loadClient(); } catch { throw new HttpError(409, 'YouTube is not connected yet: open Settings › Profile.'); }
    if (!loadToken(accountFor(ch))) throw new HttpError(409, 'YouTube is not connected yet: open Settings › Profile and sign in.');
  };
  const budget = (ch: Channel, units: number) => { const p = quotaProblem(readQuota(accountFor(ch)), units); if (p) throw new HttpError(429, p); };
  const fail = (e: unknown): never => { throw e instanceof HttpError ? e : new HttpError(502, (e as Error).message); };
  const quota = (ch: Channel) => { const q = readQuota(accountFor(ch)); return {...q, left: quotaLeft(q), limit: DAILY_UNITS}; };

  /** Releases: one row per upload (video per language, each Short), newest video first, with YouTube's state. */
  const releases = async (root: string, ch: Channel, live: boolean) => {
    const recs = recordsOf(root, ch);
    const ids = recs.flatMap((r) => Object.values(r.rec.uploads).map((u) => u.videoId).filter((x): x is string => !!x));
    let lv = new Map<string, LiveVideo>(); let error: string | undefined;
    if (live && ids.length) {
      try { lv = new Map((await api(ch).videos(ids)).map((x) => [x.id, liveOf(x)])); } catch (e) { error = (e as Error).message; }
    }
    const cuts = (slug: string) => readJson(join(root, ch.paths.videos, slug, 'shorts', 'cuts.json'))?.cuts ?? [];
    const rows: ReleaseRow[] = [];
    for (const r of recs) {
      for (const [lang, u] of Object.entries(r.rec.uploads)) {
        const l = u.videoId ? lv.get(u.videoId) : undefined;
        const title = l?.title ?? (r.shortId ? String(cuts(r.slug).find((c: any) => String(c.id) === r.shortId)?.title ?? `Short ${r.shortId}`) : videoTitle(join(root, ch.paths.videos, r.slug), r.slug));
        rows.push({key: `${r.slug}/${r.shortId ?? 'main'}/${lang}`, slug: r.slug, kind: r.shortId ? 'short' : 'video', lang, ...(r.shortId ? {shortId: r.shortId} : {}), title,
          ...(u.videoId ? {videoId: u.videoId} : {}), ...releaseState(u, l), ...(l?.stats.views !== undefined ? {views: l.stats.views} : {}), ...(l?.thumbnail ? {thumbnail: l.thumbnail} : {})});
      }
    }
    // Shorts cut but not uploaded yet: shown so the schedule is complete (they upload from the video page).
    for (const slug of [...new Set(recs.map((r) => r.slug))]) for (const c of cuts(slug)) {
      if (!rows.some((x) => x.slug === slug && x.shortId === String(c.id))) rows.push({key: `${slug}/${c.id}/-`, slug, kind: 'short', lang: ch.baseLanguage, shortId: String(c.id), title: String(c.title ?? `Short ${c.id}`)});
    }
    for (const r of rows) { const f = renderOf(root, ch, r.slug, r.lang, r.shortId); if (f) r.file = f; }
    const t = (slug: string) => { try { return statSync(join(root, ch.paths.videos, slug)).mtimeMs; } catch { return 0; } };
    rows.sort((a, b) => t(b.slug) - t(a.slug) || a.slug.localeCompare(b.slug) || (a.kind === 'video' ? -1 : b.kind === 'video' ? 1 : (a.shortId ?? '').localeCompare(b.shortId ?? '', undefined, {numeric: true})));
    return {rows, ...(error ? {error} : {}), quota: quota(ch)};
  };

  /** Set, change or cancel release times, or change visibility now. One videos.update (50 units) per video. */
  const schedule = async (root: string, ch: Channel, items: {videoId: string; publishAt?: string | null; privacy?: 'private' | 'unlisted' | 'public'}[]) => {
    if (!items.length) throw new HttpError(400, 'nothing to change');
    if (items.length > 50) throw new HttpError(400, 'at most 50 at a time');
    for (const i of items) {
      if (!VIDEO_ID.test(i.videoId)) throw new HttpError(400, `bad video id ${i.videoId}`);
      if (i.publishAt) { const p = scheduleProblem(i.publishAt); if (p) throw new HttpError(400, p); }
    }
    budget(ch, costOf({'videos.list': Math.ceil(items.length / 50), 'videos.update': items.length}));
    const y = api(ch);
    const raws = new Map((await y.videos(items.map((i) => i.videoId)).catch(fail)).map((x: any) => [x.id, x]));
    const done: {videoId: string; privacy: string; publishAt?: string}[] = []; const failed: {videoId: string; error: string}[] = [];
    for (const i of items) {
      const raw = raws.get(i.videoId);
      if (!raw) { failed.push({videoId: i.videoId, error: 'not found on this channel'}); continue; }
      const edits: VideoEdits = {...(i.privacy ? {privacy: i.privacy} : {}), ...(i.publishAt !== undefined ? {publishAt: i.publishAt} : {})};
      try {
        // videos.list's part set is enough for a status update (status is a whole part on its own)
        const r = await y.updateVideo(updateBody(raw, edits) as any);
        const l = liveOf({...raw, status: r.status ?? raw.status});
        noteLive(root, ch, l); done.push({videoId: i.videoId, privacy: l.privacy, ...(l.publishAt ? {publishAt: l.publishAt} : {})});
      } catch (e) { failed.push({videoId: i.videoId, error: (e as Error).message}); }
    }
    return {done, failed, quota: quota(ch)};
  };

  /** The YouTube tab of one video: each upload's live details, the pack beside them, and what is left to do. */
  const videoTab = async (root: string, ch: Channel, slug: string) => {
    const rec = readRecord(join(root, ch.paths.videos, slug, 'publish', 'youtube.json'));
    const uploads = Object.entries(rec.uploads).filter(([, u]) => u.videoId);
    let error: string | undefined;
    const raws = new Map<string, any>();
    if (uploads.length) {
      try { for (const [, u] of uploads) { const r = await api(ch).video(u.videoId!); if (r) raws.set(u.videoId!, r); } } catch (e) { error = (e as Error).message; }
    }
    const langs = ch.languages;
    const packOf = (lang: string) => { const p = join(root, publishPaths(ch, slug, lang).pack); return existsSync(p) ? parsePack(readFileSync(p, 'utf8')) : null; };
    const base = packOf(ch.baseLanguage);
    const out = join(root, ch.paths.out, slug);
    return {
      slug, connected: (() => { try { loadClient(); return !!loadToken(accountFor(ch)); } catch { return false; } })(), ...(error ? {error} : {}), quota: quota(ch),
      categories: Object.entries(CATEGORY_IDS).map(([name, id]) => ({id, name: name.replace(/\b\w/g, (c) => c.toUpperCase())})),
      uploads: uploads.map(([lang, u]) => {
        const raw = raws.get(u.videoId!);
        const live = raw ? liveOf(raw) : undefined;
        const pack = packOf(lang);
        return {lang, videoId: u.videoId!, studio: studioUrl(u.videoId!), ...(live ? {live} : {}), state: releaseState(u, live),
          ...(live && pack ? {differences: differences(live, pack)} : {}),
          captions: Object.fromEntries(Object.entries(u.captions).map(([k, c]) => [k, c.at])),
          localized: u.localized ?? {}, todo: todoFor(u.videoId!, u.todo),
          thumbnailSet: u.thumbnail?.at};
      }),
      pack: base ? {title: base.title, description: base.description, tags: base.tags} : null,
      languages: langs.map((lang) => {
        const p = packOf(lang);
        const srt = join(root, publishPaths(ch, slug, lang).captions);
        const render = join(out, lang, `${slug}-${lang}.mp4`);
        const dub = join(out, lang, `${slug}-${lang}.dub.wav`);
        return {lang, base: lang === ch.baseLanguage, ...(p ? {title: p.title, description: p.description} : {}), subtitles: existsSync(srt), render: existsSync(render),
          ...(existsSync(dub) ? {dub: relative(root, dub)} : {})};
      }),
      thumbnails: (() => {
        const pub = join(root, ch.paths.videos, slug, 'publish');
        return existsSync(pub) ? readdirSync(pub).filter((f) => /^thumbnail[\w.-]*\.(png|jpe?g)$/i.test(f)).map((f) => relative(root, join(pub, f))) : [];
      })(),
    };
  };

  /** Writes title / description / tags back to the pack, so the studio's copy matches what is on YouTube. */
  const writePack = (root: string, ch: Channel, slug: string, lang: string, m: {title?: string; description?: string; tags?: string[]}) => {
    const file = join(root, publishPaths(ch, slug, lang).pack);
    const old = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const cur = old ? parsePack(old) : {title: '', description: '', tags: [] as string[]};
    const fence = (x: string) => '```\n' + x + '\n```\n';
    const settings = /^## Settings[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/m.exec(old)?.[0];
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, `# Publish pack${lang === ch.baseLanguage ? '' : ` (${lang})`}\n\n## Title\n${fence(m.title ?? cur.title)}\n## Description\n${fence(m.description ?? cur.description)}\n## Tags\n${fence((m.tags ?? cur.tags).join(', '))}${settings ? `\n${settings.trimEnd()}\n` : ''}`);
  };

  const uploadOf = (root: string, ch: Channel, slug: string, lang?: string) => {
    const file = join(root, ch.paths.videos, slug, 'publish', 'youtube.json');
    const rec = readRecord(file);
    const l = lang ?? ch.baseLanguage;
    const u = rec.uploads[l];
    if (!u?.videoId) throw new HttpError(409, `this video is not on YouTube yet${lang ? ` in ${lang}` : ''}: upload it first`);
    return {file, rec, lang: l, u, videoId: u.videoId};
  };

  const chaptersPrompt = (root: string, ch: Channel, slug: string, duration?: number) => {
    const v = join(root, ch.paths.videos, slug);
    const shots = readJson(join(v, 'shots.json'))?.shots ?? [];
    const times = new Map(((readJson(join(v, 'voice', 'shot-times.json')) ?? []) as [string, number, number][]).map(([id, a]) => [id, a]));
    const lines = shots.map((s: any) => `${times.has(s.id) ? Math.floor(times.get(s.id)!) : '?'}s: ${s.line}`).join('\n');
    if (!lines) throw new HttpError(409, 'no shot list with voice timing yet: chapters come from the timed script');
    return `Write YouTube chapters for the video "${videoTitle(v, slug)}" (channel ${ch.name}).\nThe narration, each line with the second it starts:\n${lines}\n\n` +
      `Rules: 4 to 8 chapters, the first at 0, each at least 30 seconds long${duration ? `, none after ${Math.floor(duration - 20)} s` : ''}. Start each where its topic starts in the narration. Titles: 2-6 plain words, ` +
      `curious not clickbait, no numbering, no emoji, in the video's language. Answer with JSON only: {"chapters":[{"at":0,"title":"..."}]}`;
  };

  const connected = (ch: Channel) => { try { need(ch); return true; } catch { return false; } };
  const suggestionsFile = (root: string, ch: Channel) => join(root, ch.paths.performance, 'suggestions.json');
  const readSuggestions = (root: string, ch: Channel): Suggestions | undefined => readJson(suggestionsFile(root, ch));

  /** The owner's To do choices (skipped items, sections turned off): local studio state, not in git. */
  const prefsFile = (root: string, ch: Channel) => join(root, ch.paths.out, 'studio', 'youtube-todo.json');
  const readPrefs = (root: string, ch: Channel): ToDoPrefs => { const j = readJson(prefsFile(root, ch)); return {skipped: j?.skipped ?? {}, off: Array.isArray(j?.off) ? j.off : []}; };

  /** The To do list (GET youtube/todo): about 3 units (videos.list, channels.list, commentThreads.list). */
  const todoList = async (root: string, ch: Channel, live: boolean) => {
    const rel = await releases(root, ch, live);
    const recs = recordsOf(root, ch);
    const cut = listVideos(root, ch).map((slug) => {
      const f = explainerFiles(ch.paths.videos, ch.paths.out, slug, ch.baseLanguage);
      const cuts: any[] = readJson(join(root, f.cuts))?.cuts ?? [];
      const jobs = d.jobs?.(root, ch, slug) ?? [];
      const shorts = cuts.filter((c) => !c.uploaded && existsSync(join(root, f.short(String(c.id))))
        && !recs.some((r) => r.slug === slug && r.shortId === String(c.id) && Object.values(r.rec.uploads).some((u) => u.videoId))
        && !jobs.some((j) => j.label === `Upload Short ${c.id}` && j.status === 'done'))
        .map((c) => {
          let seconds = 0; try { seconds = shortSeconds(c); } catch { /* a cut that names no part: no length */ }
          return {id: String(c.id), title: String(c.title ?? `Short ${c.id}`), file: f.short(String(c.id)), ...(seconds > 0 ? {seconds: Math.round(seconds)} : {}),
            ...(jobs.some((j) => j.label === `Upload Short ${c.id}` && (j.status === 'running' || j.status === 'queued')) ? {sending: true} : {})};
        });
      return {slug, title: videoTitle(join(root, ch.paths.videos, slug), slug), shorts};
    });
    const uploads = recs.filter((r) => !r.shortId).flatMap((r) => Object.entries(r.rec.uploads).filter(([, u]) => u.videoId)
      .map(([lang, u]) => ({slug: r.slug, lang, videoId: u.videoId!, title: rel.rows.find((x) => x.videoId === u.videoId)?.title ?? r.slug, ...(u.todo ? {todo: u.todo} : {}), ...(u.uploadedAt ? {uploadedAt: u.uploadedAt} : {})})));
    let threads: any[] = []; let replyError: string | undefined;
    if (live) {
      try {
        const y = api(ch); const me = await y.myChannel();
        const r = await y.commentThreads({channelId: me.id, status: 'published', max: 50});
        // Which video each comment is on: the studio's own uploads first, then YouTube for the rest (older uploads), 1 unit per 50.
        const known = new Map<string, {title: string; thumbnail?: string; file?: string}>(rel.rows.filter((x) => x.videoId).map((x) => [x.videoId!, {title: x.title, thumbnail: x.thumbnail, file: x.file}]));
        const list = r.items.map((t) => threadOf(t, me.id));
        const missing = [...new Set(list.map((t) => t.videoId).filter((x): x is string => !!x && !known.has(x)))];
        if (missing.length) for (const v of await y.videos(missing).catch(() => [])) { const l = liveOf(v); known.set(l.id, {title: l.title, thumbnail: l.thumbnail}); }
        threads = list.map((t) => { const k = known.get(t.videoId ?? '');
          return {...t, videoTitle: k?.title ?? '', ...(k?.thumbnail ? {videoThumb: k.thumbnail} : {}), ...(k?.file ? {videoFile: k.file} : {})}; });
      } catch (e) { replyError = (e as Error).message; }
    }
    return {...toDo({rows: rel.rows, cut, uploads, threads, ...(replyError ? {replyError} : {}), multiLanguage: ch.languages.length > 1, prefs: readPrefs(root, ch)}),
      connected: live, ...(rel.error ? {error: rel.error} : {}), quota: quota(ch)};
  };

  /** The dashboard (GET youtube/dashboard): live views, impressions and click rate, watch numbers, Claude's suggestions. */
  const dashboard = async (root: string, ch: Channel, live: boolean) => {
    const rel = await releases(root, ch, live);
    const hist = d.history?.(root, ch);
    const reachDir = join(root, ch.paths.performance, 'reach');
    const agg = new Map<string, {impressions: number; clicks: number; days: Set<string>}>();
    if (existsSync(reachDir)) for (const f of readdirSync(reachDir).filter((x) => x.endsWith('.csv')).sort()) addReach(agg, readFileSync(join(reachDir, f), 'utf8'));
    const uploaded = rel.rows.filter((r) => r.videoId);
    const videos = uploaded.map((r) => {
      const re = agg.get(r.videoId!); const h = r.kind === 'video' ? hist?.videos.find((x) => x.slug === r.slug) : undefined;
      return {slug: r.slug, kind: r.kind, title: r.title, videoId: r.videoId!, lang: r.lang, ...(r.shortId ? {shortId: r.shortId} : {}), privacy: r.privacy, ...(r.publishAt ? {publishAt: r.publishAt} : {}),
        ...(r.publishedAt ? {publishedAt: r.publishedAt} : {}), ...(r.views !== undefined ? {views: r.views} : {}), ...(r.thumbnail ? {thumbnail: r.thumbnail} : {}), ...(r.file ? {file: r.file} : {}),
        ...(re ? reachOf(re) : {}), ...(h?.avgViewPct !== undefined ? {avgViewPct: h.avgViewPct} : {})};
    });
    const imp = [...agg.values()].reduce((t, x) => ({impressions: t.impressions + x.impressions, clicks: t.clicks + x.clicks}), {impressions: 0, clicks: 0});
    const views = videos.reduce((t, v) => t + (v.views ?? 0), 0);
    const reachJob = readJson(join(reachDir, 'job.json'));
    const s = readSuggestions(root, ch);
    // YouTube Analytics (views per day, watch numbers) for the studio's own uploads, kept for a few hours.
    const insFile = join(root, ch.paths.performance, 'insights.json');
    let ins = readJson(insFile) as Insights | undefined; let insightsError: string | undefined;
    const ids = [...videos].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).map((v) => v.videoId);
    const out = videos.filter((v) => v.publishedAt && v.privacy !== 'private');
    if (live && out.length && insightsStale(ins, out.map((v) => v.videoId))) {
      const since = out.map((v) => v.publishedAt!.slice(0, 10)).sort()[0];
      try { ins = await fetchInsights(api(ch, 'analytics'), ids.filter((id) => out.some((v) => v.videoId === id)), since); mkdirSync(dirname(insFile), {recursive: true}); writeFileSync(insFile, JSON.stringify(ins, null, 1) + '\n'); }
      catch (e) { insightsError = (e as Error).message; }
    }
    for (const v of videos) { const x = ins?.videos[v.videoId]; if (x?.avgViewPct !== undefined) Object.assign(v, {avgViewPct: x.avgViewPct}); }
    const counted = ins ? ins.days.reduce((t, d) => t + d.views, 0) : 0;
    const costs = channelCosts(root, ch);
    const up = new Set(videos.map((v) => v.slug));
    const studio = listVideos(root, ch).filter((slug) => !up.has(slug)).map((slug) => ({slug, title: videoTitle(join(root, ch.paths.videos, slug), slug), costUsd: costs.videos[slug]?.costUsd ?? 0, claudeUsd: costs.videos[slug]?.claudeUsd ?? 0}))
      .filter((v) => !/\(sample\)\s*$/i.test(v.title));
    const avg = ins ? weightedAvgPct(ins.videos) : undefined;
    return {
      totals: {views, ...(ins?.subscribers !== undefined ? {subscribers: ins.subscribers} : hist?.totals.subscribers !== undefined ? {subscribers: hist.totals.subscribers} : {}),
        ...(ins ? {subscribersGained: ins.days.reduce((t, d) => t + d.subs, 0)} : {}),
        ...(imp.impressions ? {impressions: imp.impressions, ctr: +(100 * imp.clicks / imp.impressions).toFixed(2)} : {}), ...(avg !== undefined ? {avgViewPct: avg} : {}),
        ...(ins ? {minutes: Math.round(ins.days.reduce((t, d) => t + d.minutes, 0))} : {})},
      videos, live, reach: reachJob ? {started: reachJob.createTime ?? null, checkedAt: reachJob.checkedAt ?? null, files: existsSync(reachDir) ? readdirSync(reachDir).filter((x) => x.endsWith('.csv')).length : 0} : null,
      daily: ins ? {days: ins.days.map((d) => ({day: d.day, views: d.views})), through: ins.through, at: ins.at, notCounted: Math.max(0, views - counted)} : null,
      ...(insightsError ? {insightsError} : {}), costs, studio,
      ...(s ? {suggestions: s} : {}), suggestionsStale: suggestionsStale(s), ...(rel.error ? {error: rel.error} : {}), quota: quota(ch),
    };
  };

  /** Claude reads the numbers and writes up to 3 suggestions for the channel and per video (POST youtube/suggest). */
  const suggest = async (root: string, ch: Channel) => {
    const dash = await dashboard(root, ch, connected(ch));
    const slugs = [...new Set(dash.videos.map((v) => v.slug))];
    const perVideo = slugs.map((slug) => {
      const dir = join(root, ch.paths.videos, slug, 'performance');
      const last = existsSync(dir) ? readdirSync(dir).filter((f) => /^d\d+-[\w-]+\.json$/.test(f) && f.endsWith(`-${ch.baseLanguage}.json`)).sort((a, b) => Number(a.slice(1).split('-')[0]) - Number(b.slice(1).split('-')[0])).pop() : undefined;
      const a = last ? readJson(join(dir, last)) : undefined;
      return {slug, ...(a ? {day: a.day, metrics: a.metrics, signals: a.signals, traffic: (a.traffic ?? []).slice(0, 5)} : {})};
    });
    const lessons = (() => { try { return readFileSync(join(root, ch.paths.lessons, 'youtube.md'), 'utf8').slice(-3000); } catch { return ''; } })();
    const prompt = `You coach the owner of the YouTube channel "${ch.name}". From the numbers below, suggest what to change. ` +
      `Each suggestion: one concrete change ("text", under 120 characters), the number behind it ("why", under 160 characters, quote the number), ` +
      `and "action": "thumbnail" (try another thumbnail), "release" (publish or space out waiting Shorts), "lesson" (a rule for future scripts or edits), or "none". ` +
      `Only suggest what the numbers support; with too little data (under about 100 views or no reach data yet) say so in one "none" suggestion instead of guessing. ` +
      `Do not repeat a lesson the owner already kept.\nAt most 3 for the channel and 3 per video. Answer with JSON only: {"channel":[...],"videos":{"<slug>":[...]}} using these slugs only: ${slugs.join(', ')}.\n\n` +
      `Channel totals: ${JSON.stringify(dash.totals)}\nVideos and Shorts (views live; impressions and ctr % from the reach report): ${JSON.stringify(dash.videos.map(({thumbnail: _t, ...v}) => v))}\n` +
      `Per-video analytics (retention signals, drops, traffic): ${JSON.stringify(perVideo).slice(0, 12000)}\nLessons already kept:\n${lessons || 'none'}\nNow: ${now()}.`;
    const answer = await d.claude(root, prompt).catch((e) => { throw new HttpError(502, (e as Error).message); });
    let s: Suggestions;
    try { s = parseSuggestions(answer, slugs); } catch (e) { throw new HttpError(502, (e as Error).message); }
    mkdirSync(dirname(suggestionsFile(root, ch)), {recursive: true});
    writeFileSync(suggestionsFile(root, ch), JSON.stringify(s, null, 2) + '\n');
    return s;
  };

  /** One video's numbers (GET videos/<slug>/youtube/numbers): the latest `vp analytics` file, reach and suggestions. */
  const numbers = (root: string, ch: Channel, slug: string) => {
    const dir = join(root, ch.paths.videos, slug, 'performance');
    const last = existsSync(dir) ? readdirSync(dir).filter((f) => new RegExp(`^d\\d+-${ch.baseLanguage}\\.json$`).test(f)).sort((a, b) => Number(a.slice(1).split('-')[0]) - Number(b.slice(1).split('-')[0])).pop() : undefined;
    const a = last ? readJson(join(dir, last)) : undefined;
    const ids = recordsOf(root, ch).filter((r) => r.slug === slug && !r.shortId).flatMap((r) => Object.values(r.rec.uploads).map((u) => u.videoId).filter(Boolean));
    const reachDir = join(root, ch.paths.performance, 'reach');
    const agg = new Map<string, {impressions: number; clicks: number; days: Set<string>}>();
    if (existsSync(reachDir)) for (const f of readdirSync(reachDir).filter((x) => x.endsWith('.csv')).sort()) addReach(agg, readFileSync(join(reachDir, f), 'utf8'));
    const re = ids.map((id) => agg.get(id!)).find(Boolean);
    return {slug, title: videoTitle(join(root, ch.paths.videos, slug), slug), ...(a ? {day: a.day, metrics: a.metrics ?? {}, retention: a.retention ?? [], traffic: a.traffic ?? [], signals: a.signals ?? {}} : {}),
      ...(re ? {reach: reachOf(re)} : {}), suggestions: readSuggestions(root, ch)?.videos[slug] ?? []};
  };

  const channel = async (req: IncomingMessage, res: ServerResponse, url: URL, parts: string[], root: string, ch: Channel): Promise<boolean> => {
    const sub = parts[4]; const m = req.method;
    if (sub === 'quota' && m === 'GET') { send(res, 200, quota(ch)); return true; }
    // Shorts on YouTube that don't link to their full video yet: the planned description, applied only on confirm.
    if (sub === 'shorts-links' && (m === 'GET' || m === 'POST')) {
      need(ch);
      const rows = (await releases(root, ch, false)).rows;
      const shorts = rows.filter((r) => r.kind === 'short' && r.videoId);
      const fullOf = (r: ReleaseRow) => rows.find((x) => x.slug === r.slug && x.kind === 'video' && x.videoId && x.lang === r.lang) ?? rows.find((x) => x.slug === r.slug && x.kind === 'video' && x.videoId);
      const b = m === 'POST' ? await readBody(req) : {};
      const pick: string[] | null = m === 'POST' ? (Array.isArray(b.ids) ? b.ids.map(String) : []) : null;
      if (pick && b.confirm !== 'yes') throw new HttpError(400, 'confirm: "yes" (this changes the Shorts on YouTube)');
      const todo = pick ? shorts.filter((r) => pick.includes(r.videoId!)) : shorts;
      budget(ch, costOf({'videos.list': Math.ceil(todo.length / 50), ...(pick ? {'videos.update': todo.length} : {})}));
      const y = api(ch);
      const raws = new Map((await y.videos(todo.map((r) => r.videoId!)).catch(fail)).map((x: any) => [x.id, x]));
      const items = todo.map((r) => {
        const full = fullOf(r), raw = raws.get(r.videoId!), now = String(raw?.snippet?.description ?? '');
        const state = !raw ? 'not found' : !full ? 'no full video' : hasLinkTo(now, full.videoId!) ? 'linked' : 'missing';
        return {videoId: r.videoId!, slug: r.slug, title: raw?.snippet?.title ?? r.title, ...(full ? {full: {videoId: full.videoId!, title: full.title}} : {}), state,
          description: now, ...(state === 'missing' ? {planned: withFullVideoLink(now, full!.videoId!)} : {}), related: studioEditUrl(r.videoId!)};
      });
      if (!pick) { send(res, 200, {items, cost: {perShort: costOf({'videos.update': 1})}, quota: quota(ch)}); return true; }
      const done: string[] = [], failed: {videoId: string; error: string}[] = [];
      for (const it of items) {
        if (it.state !== 'missing') { if (it.state !== 'linked') failed.push({videoId: it.videoId, error: it.state}); continue; }
        try { await y.updateVideo(updateBody(raws.get(it.videoId), {description: it.planned!}) as any); done.push(it.videoId); }
        catch (e) { failed.push({videoId: it.videoId, error: (e as Error).message}); }
      }
      send(res, 200, {done, failed, quota: quota(ch)}); return true;
    }
    if (sub === 'releases' && m === 'GET') { send(res, 200, await releases(root, ch, url.searchParams.get('live') !== '0' && (() => { try { need(ch); return true; } catch { return false; } })())); return true; }
    if (sub === 'todo' && m === 'GET') { send(res, 200, await todoList(root, ch, connected(ch))); return true; }
    if (sub === 'todo' && m === 'POST') {
      // Skip one item (it stays off the list), show skipped ones again, or turn a whole section off or on.
      const b = await readBody(req);
      let p: ToDoPrefs;
      try { p = changePrefs(readPrefs(root, ch), {...(typeof b.skip === 'string' ? {skip: b.skip} : {}), ...(b.unskipAll === true ? {unskipAll: true} : {}),
        ...(typeof b.section === 'string' ? {section: b.section, on: b.on === true} : {})}); } catch (e) { throw new HttpError(400, (e as Error).message); }
      mkdirSync(dirname(prefsFile(root, ch)), {recursive: true});
      writeFileSync(prefsFile(root, ch), JSON.stringify(p, null, 2) + '\n');
      send(res, 200, p); return true;
    }
    if (sub === 'dashboard' && m === 'GET') { send(res, 200, await dashboard(root, ch, connected(ch))); return true; }
    if (sub === 'lesson' && m === 'POST') {
      // A suggestion the owner keeps: one dated line in lessons/youtube.md, which the skills read for the next video.
      const b = await readBody(req);
      const text = String(b.text ?? '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 600) throw new HttpError(400, 'a lesson of 1-600 characters');
      const file = join(root, ch.paths.lessons, 'youtube.md');
      mkdirSync(dirname(file), {recursive: true});
      const head = existsSync(file) ? readFileSync(file, 'utf8') : '# Lessons from YouTube numbers\n\nKept from the studio\'s suggestions. Newest last.\n';
      writeFileSync(file, `${head.replace(/\n*$/, '\n')}- ${now().slice(0, 10)}${b.slug && SLUG.test(String(b.slug)) ? ` (${b.slug})` : ''}: ${text}\n`);
      send(res, 200, {ok: true, file: relative(root, file)}); return true;
    }
    if (sub === 'suggest' && m === 'POST') { send(res, 200, await suggest(root, ch)); return true; }
    need(ch);
    if (sub === 'pull' && m === 'POST') {
      // New numbers: `vp analytics --all` as a channel job (Analytics API, its own quota), then the reach reports on the next dashboard load.
      rmSync(join(root, ch.paths.performance, 'insights.json'), {force: true}); // views per day and watch numbers come fresh on the next load
      send(res, 200, {ok: true, job: d.startJob({channel: parts[2], root, ch, slug: '_channel', label: 'Get YouTube numbers', args: ['analytics', '--all']})}); return true;
    }
    if (sub === 'schedule' && m === 'POST') {
      const b = await readBody(req);
      const items = Array.isArray(b.items) ? b.items : [];
      send(res, 200, await schedule(root, ch, items.map((i: any) => ({videoId: String(i.videoId ?? ''), ...(i.publishAt === null ? {publishAt: null} : typeof i.publishAt === 'string' ? {publishAt: i.publishAt} : {}),
        ...(['private', 'unlisted', 'public'].includes(i.privacy) ? {privacy: i.privacy} : {})}))));
      return true;
    }
    if (sub === 'stagger' && m === 'POST') {
      const b = await readBody(req);
      try { send(res, 200, {times: staggerTimes(String(b.start ?? ''), Math.min(50, Number(b.count) || 0), Number(b.everyHours) || 24, Number(b.firstAfterHours ?? 24))}); } catch (e) { throw new HttpError(400, (e as Error).message); }
      return true;
    }
    if (sub === 'uploads' && m === 'GET') {
      const page = url.searchParams.get('page') ?? undefined;
      const r = await api(ch).uploads(page).catch(fail);
      const known = new Map(recordsOf(root, ch).flatMap((x) => Object.values(x.rec.uploads).map((u) => [u.videoId, {slug: x.slug, ...(x.shortId ? {shortId: x.shortId} : {})}] as const)));
      send(res, 200, {items: r.items.map((x) => { const l = liveOf(x); return {...l, description: l.description.slice(0, 300), ...(known.get(l.id) ? {studio: known.get(l.id)} : {}), seconds: isoSeconds(l.duration)}; }),
        ...(r.next ? {next: r.next} : {}), ...(r.total !== undefined ? {total: r.total} : {}), quota: quota(ch)});
      return true;
    }
    if (sub === 'bulk' && m === 'POST') {
      const b = await readBody(req);
      const ids: string[] = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x: string) => VIDEO_ID.test(x)).slice(0, 50);
      const action = String(b.action ?? '');
      if (!ids.length) throw new HttpError(400, 'pick videos first');
      if (action === 'delete') {
        if (b.confirm !== `delete ${ids.length}`) throw new HttpError(400, `type "delete ${ids.length}" to confirm: YouTube has no undo for this`);
        budget(ch, costOf({'videos.delete': ids.length}));
        const out = {done: [] as string[], failed: [] as {videoId: string; error: string}[]};
        for (const id of ids) { try { await api(ch).deleteVideo(id); out.done.push(id); } catch (e) { out.failed.push({videoId: id, error: (e as Error).message}); } }
        send(res, 200, {...out, quota: quota(ch)}); return true;
      }
      if (action === 'playlist') {
        const pl = String(b.playlistId ?? '');
        if (!/^[\w-]{10,64}$/.test(pl)) throw new HttpError(400, 'pick a playlist');
        budget(ch, costOf({'playlistItems.insert': ids.length}));
        const out = {done: [] as string[], failed: [] as {videoId: string; error: string}[]};
        for (const id of ids) { try { await api(ch).addToPlaylist(pl, id); out.done.push(id); } catch (e) { out.failed.push({videoId: id, error: (e as Error).message}); } }
        send(res, 200, {...out, quota: quota(ch)}); return true;
      }
      if (!['private', 'unlisted', 'public'].includes(action)) throw new HttpError(400, 'action: private, unlisted, public, playlist or delete');
      const r = await schedule(root, ch, ids.map((videoId) => ({videoId, privacy: action as 'private'})));
      send(res, 200, {done: r.done.map((x) => x.videoId), failed: r.failed, quota: r.quota}); return true;
    }
    if (sub === 'playlists') {
      const id = parts[5];
      if (!id && m === 'GET') { send(res, 200, {playlists: await api(ch).playlists().catch(fail), quota: quota(ch)}); return true; }
      if (!id && m === 'POST') {
        const b = await readBody(req);
        const t = String(b.title ?? '').trim();
        if (!t) throw new HttpError(400, 'title: the playlist name');
        budget(ch, 50);
        send(res, 200, {id: await api(ch).createPlaylist(t, String(b.description ?? ''), ['private', 'unlisted', 'public'].includes(b.privacy) ? b.privacy : 'public').catch(fail)}); return true;
      }
      if (id && !/^[\w-]{10,64}$/.test(id)) throw new HttpError(400, 'bad playlist id');
      if (id && parts[6] === 'items' && m === 'GET') { send(res, 200, {items: await api(ch).playlistItems(id).catch(fail), quota: quota(ch)}); return true; }
      if (id && parts[6] === 'items' && m === 'POST') {
        const b = await readBody(req); const v = String(b.videoId ?? '');
        if (!VIDEO_ID.test(v)) throw new HttpError(400, 'videoId');
        budget(ch, 50); send(res, 200, {id: await api(ch).addToPlaylist(id, v, typeof b.position === 'number' ? b.position : undefined).catch(fail)}); return true;
      }
      if (id && !parts[6] && m === 'PUT') {
        const b = await readBody(req);
        const t = String(b.title ?? '').trim();
        if (!t) throw new HttpError(400, 'title');
        budget(ch, 50); await api(ch).updatePlaylist(id, {title: t, description: String(b.description ?? ''), privacy: ['private', 'unlisted', 'public'].includes(b.privacy) ? b.privacy : 'public'}).catch(fail);
        send(res, 200, {ok: true}); return true;
      }
      if (id && !parts[6] && m === 'DELETE') {
        if (url.searchParams.get('confirm') !== 'yes') throw new HttpError(400, 'confirm=yes: the playlist goes for good (its videos stay)');
        budget(ch, 50); await api(ch).deletePlaylist(id).catch(fail); send(res, 200, {ok: true}); return true;
      }
    }
    if (sub === 'playlist-items' && parts[5]) {
      const item = parts[5];
      if (!/^[\w-]{10,100}$/.test(item)) throw new HttpError(400, 'bad item id');
      if (m === 'PUT') {
        const b = await readBody(req);
        if (!/^[\w-]{10,64}$/.test(String(b.playlistId)) || !VIDEO_ID.test(String(b.videoId)) || !Number.isInteger(b.position) || b.position < 0) throw new HttpError(400, 'playlistId, videoId and position (0 = first)');
        budget(ch, 50); await api(ch).movePlaylistItem(item, b.playlistId, b.videoId, b.position).catch(fail); send(res, 200, {ok: true}); return true;
      }
      if (m === 'DELETE') { budget(ch, 50); await api(ch).removePlaylistItem(item).catch(fail); send(res, 200, {ok: true}); return true; }
    }
    if (sub === 'channel' && m === 'GET') {
      const c = await api(ch).channelBranding().catch(fail);
      const bc = c.brandingSettings?.channel ?? {};
      send(res, 200, {id: c.id, title: c.snippet?.title ?? '', handle: c.snippet?.customUrl, description: bc.description ?? c.snippet?.description ?? '', keywords: bc.keywords ?? '',
        country: bc.country ?? '', defaultLanguage: bc.defaultLanguage ?? '', trailer: bc.unsubscribedTrailer ?? '', banner: c.brandingSettings?.image?.bannerExternalUrl,
        avatar: c.snippet?.thumbnails?.medium?.url ?? c.snippet?.thumbnails?.default?.url, subscribers: Number(c.statistics?.subscriberCount) || undefined, videos: Number(c.statistics?.videoCount) || undefined,
        todo: [{id: 'avatar', label: 'Profile picture and handle', why: 'No API for these.', url: `https://studio.youtube.com/channel/${c.id}/editing/profile`}], quota: quota(ch)});
      return true;
    }
    if (sub === 'channel' && m === 'PUT') {
      const b = await readBody(req);
      const y = api(ch);
      const c = await y.channelBranding().catch(fail);
      const bs = {...(c.brandingSettings ?? {})}; const bc = {...(bs.channel ?? {})};
      if (typeof b.description === 'string') { if (b.description.length > 1000) throw new HttpError(400, 'the channel description is at most 1,000 characters'); bc.description = b.description; }
      if (typeof b.keywords === 'string') { if (b.keywords.length > 500) throw new HttpError(400, 'keywords: at most 500 characters'); bc.keywords = b.keywords; }
      if (typeof b.country === 'string') { if (b.country && !/^[A-Z]{2}$/.test(b.country)) throw new HttpError(400, 'country: two letters, e.g. IN'); bc.country = b.country || undefined; }
      if (typeof b.defaultLanguage === 'string') bc.defaultLanguage = b.defaultLanguage || undefined;
      if (typeof b.trailer === 'string') { if (b.trailer && !VIDEO_ID.test(b.trailer)) throw new HttpError(400, 'trailer: a video id'); bc.unsubscribedTrailer = b.trailer || undefined; }
      budget(ch, 50);
      await y.updateChannelBranding(c.id, {...bs, channel: bc}).catch(fail);
      send(res, 200, {ok: true, quota: quota(ch)}); return true;
    }
    if ((sub === 'banner' || sub === 'watermark') && m === 'PUT') {
      const ext = /png/i.test(String(req.headers['content-type'])) ? 'png' : 'jpg';
      const dir = join(root, ch.paths.out, 'studio', 'uploads'); mkdirSync(dir, {recursive: true});
      const file = join(dir, `${sub}-${Date.now().toString(36)}.${ext}`);
      let n = 0; const o = createWriteStream(file);
      try {
        for await (const c of req) { n += (c as Buffer).length; if (n > (sub === 'banner' ? 6e6 : 1e6)) throw new HttpError(413, sub === 'banner' ? 'a banner is at most 6 MB' : 'a watermark is at most 1 MB'); o.write(c); }
        await new Promise<void>((r, j) => o.end((e?: Error | null) => (e ? j(e) : r())));
        if (n < 100) throw new HttpError(400, 'the image was empty');
        const y = api(ch);
        if (sub === 'banner') {
          budget(ch, 100);
          const c = await y.channelBranding().catch(fail);
          const u = await y.uploadBanner(file).catch(fail);
          const bs = {...(c.brandingSettings ?? {})};
          await y.updateChannelBranding(c.id, {...bs, image: {...(bs.image ?? {}), bannerExternalUrl: u}}).catch(fail);
        } else {
          budget(ch, 50);
          const me = await y.myChannel().catch(fail);
          await y.setWatermark(me.id, file, Math.min(60, Math.max(5, Number(url.searchParams.get('seconds')) || 15))).catch(fail);
        }
      } finally { rmSync(file, {force: true}); }
      send(res, 200, {ok: true, quota: quota(ch)}); return true;
    }
    if (sub === 'watermark' && m === 'DELETE') { budget(ch, 50); const y = api(ch); const me = await y.myChannel().catch(fail); await y.unsetWatermark(me.id).catch(fail); send(res, 200, {ok: true}); return true; }
    if (sub === 'comments') {
      const id = parts[5];
      if (!id && m === 'GET') {
        const status = url.searchParams.get('status');
        const video = url.searchParams.get('video') ?? undefined;
        if (video && !VIDEO_ID.test(video)) throw new HttpError(400, 'bad video id');
        const y = api(ch);
        const me = await y.myChannel().catch(fail);
        const r = await y.commentThreads({channelId: me.id, ...(video ? {videoId: video} : {}), status: status === 'heldForReview' || status === 'likelySpam' ? status : 'published', ...(url.searchParams.get('page') ? {pageToken: url.searchParams.get('page')!} : {})}).catch(fail);
        const threads = r.items.map((t) => threadOf(t, me.id));
        const vids = [...new Set(threads.map((t) => t.videoId).filter((x): x is string => !!x))];
        const titles = new Map((await y.videos(vids).catch(() => [])).map((v: any) => [v.id, v.snippet?.title ?? v.id]));
        send(res, 200, {threads: threads.map((t) => ({...t, videoTitle: titles.get(t.videoId ?? '') ?? '', needsReply: needsReply(t)})), ...(r.next ? {next: r.next} : {}), me: me.id, quota: quota(ch)});
        return true;
      }
      if (id === 'draft' && m === 'POST') {
        const b = await readBody(req);
        const text = String(b.text ?? '').slice(0, 3000);
        if (!text) throw new HttpError(400, 'the comment to answer');
        const rules = existsSync(join(root, 'CLAUDE.md')) ? readFileSync(join(root, 'CLAUDE.md'), 'utf8').slice(0, 4000) : '';
        // The real links Claude may use: the comment's video, the full video when it is a Short, and the channel's public videos.
        const vid = typeof b.videoId === 'string' ? b.videoId : undefined;
        const pub = (await releases(root, ch, false)).rows.filter((r) => r.videoId && (r.privacy === 'public' || (!!r.publishAt && Date.parse(r.publishAt) <= Date.now())));
        const here = vid ? pub.find((r) => r.videoId === vid) : undefined;
        const full = here?.kind === 'short' ? (pub.find((r) => r.slug === here.slug && r.kind === 'video' && r.lang === here.lang) ?? pub.find((r) => r.slug === here.slug && r.kind === 'video')) : undefined;
        const links = {...(full ? {full: {title: full.title, videoId: full.videoId!, kind: 'video' as const}} : {}), videos: pub.map((r) => ({title: r.title, videoId: r.videoId!, kind: r.kind}))};
        const reply = await d.claude(root, replyPrompt({...links,channel: ch.name, rules, videoTitle: String(b.videoTitle ?? ''), ...(b.videoId ? {videoId: String(b.videoId)} : {}), author: String(b.author ?? 'a viewer'), text,
          ...(b.context ? {context: String(b.context)} : {}), ...(b.previous ? {previous: String(b.previous)} : {}), ...(b.change ? {change: String(b.change)} : {})}))
          .catch((e) => { throw new HttpError(502, (e as Error).message); });
        send(res, 200, {text: cleanReply(reply)}); return true;
      }
      if (id === 'translate' && m === 'POST') {
        const b = await readBody(req);
        const cid = String(b.id ?? ''), text = String(b.text ?? '');
        if (!/^[\w.-]{1,100}$/.test(cid) || !text.trim()) throw new HttpError(400, 'the comment id and text');
        const t = await translateComment({id: cid, text, cacheFile: join(root, ch.paths.out, 'studio', 'comment-translations.json'), claude: (p) => d.claude(root, p)})
          .catch((e) => { throw new HttpError(502, (e as Error).message); });
        send(res, 200, t); return true;
      }
      if ((id === 'meaning' || id === 'to-language') && m === 'POST') {
        const b = await readBody(req);
        const text = String(b.text ?? '').slice(0, 9000);
        if (!text.trim()) throw new HttpError(400, 'the reply text');
        const prompt = id === 'meaning' ? meaningPrompt(text) : toLanguagePrompt(text, String(b.comment ?? '').slice(0, 3000));
        const out = await d.claude(root, prompt).catch((e) => { throw new HttpError(502, (e as Error).message); });
        send(res, 200, {text: cleanAnswer(out)}); return true;
      }
      if (id === 'moderate' && m === 'POST') {
        const b = await readBody(req);
        const ids: string[] = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x: string) => /^[\w.-]{10,100}$/.test(x)).slice(0, 50);
        if (!ids.length || !['published', 'rejected'].includes(b.status)) throw new HttpError(400, 'ids and status (published or rejected)');
        budget(ch, 50); await api(ch).moderate(ids, b.status).catch(fail); send(res, 200, {ok: true, quota: quota(ch)}); return true;
      }
      if (id && /^[\w.-]{10,100}$/.test(id) && parts[6] === 'reply' && m === 'POST') {
        const b = await readBody(req);
        const text = String(b.text ?? '').trim();
        if (!text || text.length > 9000) throw new HttpError(400, 'a reply of 1-9,000 characters');
        budget(ch, 50); send(res, 200, {id: await api(ch).reply(id, text).catch(fail), quota: quota(ch)}); return true;
      }
      // Change a reply the channel already posted (comments.update). YouTube only lets the author edit, and shows it as edited.
      if (id && /^[\w.-]{10,100}$/.test(id) && !parts[6] && m === 'PUT') {
        const b = await readBody(req);
        const text = String(b.text ?? '').trim();
        if (!text || text.length > 9000) throw new HttpError(400, 'a reply of 1-9,000 characters');
        budget(ch, 50); send(res, 200, {text: await api(ch).editComment(id, text).catch(fail), quota: quota(ch)}); return true;
      }
      if (id && /^[\w.-]{10,100}$/.test(id) && !parts[6] && m === 'DELETE') { budget(ch, 50); await api(ch).deleteComment(id).catch(fail); send(res, 200, {ok: true}); return true; }
    }
    if (sub === 'live' && m === 'GET') {
      const ids = recordsOf(root, ch).flatMap((r) => Object.values(r.rec.uploads).map((u) => u.videoId).filter((x): x is string => !!x));
      const lv = (await api(ch).videos(ids).catch(fail)).map(liveOf);
      send(res, 200, {videos: lv.map((l) => ({id: l.id, title: l.title, privacy: l.privacy, publishedAt: l.publishedAt, stats: l.stats})), at: now(), quota: quota(ch)}); return true;
    }
    if (sub === 'reach') {
      const dir = join(root, ch.paths.performance, 'reach');
      const state = join(dir, 'job.json');
      const summary = () => {
        const agg = new Map<string, {impressions: number; clicks: number; days: Set<string>}>();
        if (existsSync(dir)) for (const f of readdirSync(dir).filter((x) => x.endsWith('.csv')).sort()) addReach(agg, readFileSync(join(dir, f), 'utf8'));
        const j = readJson(state);
        return {job: j ?? null, videos: Object.fromEntries([...agg].map(([k, v]) => [k, reachOf(v)])), files: existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.csv')).length : 0};
      };
      if (m === 'GET') { send(res, 200, summary()); return true; }
      if (m === 'POST') {
        // Creates the daily reach job once (YouTube starts writing reports about a day later), then downloads new reports.
        const y = api(ch, 'analytics');
        mkdirSync(dir, {recursive: true});
        let j = readJson(state);
        if (!j?.id) {
          const jobs = await y.reportingJobs().catch(fail);
          const have = jobs.find((x) => x.reportTypeId === REACH_REPORT);
          const job = have ?? await y.createReportingJob(REACH_REPORT, 'vp studio reach').catch(fail);
          j = {id: job.id, createTime: job.createTime, fetched: []};
          writeFileSync(state, JSON.stringify(j, null, 2) + '\n');
        }
        const reps = await y.reports(j.id).catch(fail);
        let added = 0;
        for (const r of reps) {
          if ((j.fetched as string[]).includes(r.id)) continue;
          const csv = await y.download(r.downloadUrl).catch(fail);
          writeFileSync(join(dir, `${r.startTime.slice(0, 10)}-${r.id}.csv`), csv);
          j.fetched.push(r.id); added++;
        }
        j.checkedAt = now(); writeFileSync(state, JSON.stringify(j, null, 2) + '\n');
        send(res, 200, {...summary(), added, waiting: reps.length === 0}); return true;
      }
    }
    return false;
  };

  const video = async (req: IncomingMessage, res: ServerResponse, parts: string[], root: string, ch: Channel, channelId: string, slug: string): Promise<boolean> => {
    if (!SLUG.test(slug)) throw new HttpError(400, 'bad video name');
    if (!existsSync(join(root, ch.paths.videos, slug))) throw new HttpError(404, `no video ${slug}`);
    const sub = parts[6]; const m = req.method;
    if (!sub && m === 'GET') { send(res, 200, await videoTab(root, ch, slug)); return true; }
    if (sub === 'numbers' && m === 'GET') { send(res, 200, numbers(root, ch, slug)); return true; }
    need(ch);
    if (!sub && m === 'PUT') {
      const b = await readBody(req);
      const {file, rec, lang, u, videoId} = uploadOf(root, ch, slug, typeof b.lang === 'string' ? b.lang : undefined);
      const e = (b.edits ?? {}) as VideoEdits;
      const edits: VideoEdits = {};
      for (const k of ['title', 'description', 'defaultLanguage', 'privacy', 'license', 'recordingDate'] as const) if (k in e) (edits as any)[k] = e[k] === null ? null : String(e[k]);
      if ('categoryId' in e) { const c = categoryId(String(e.categoryId)); if (!c) throw new HttpError(400, 'unknown category'); edits.categoryId = c; }
      if ('tags' in e) edits.tags = (Array.isArray(e.tags) ? e.tags : []).map(String).map((t) => t.trim()).filter(Boolean).slice(0, 60);
      if ('publishAt' in e) edits.publishAt = e.publishAt === null ? null : String(e.publishAt);
      for (const k of ['madeForKids', 'synthetic', 'paid', 'embeddable'] as const) if (k in e) edits[k] = !!e[k];
      if (edits.privacy && !['private', 'unlisted', 'public'].includes(edits.privacy)) throw new HttpError(400, 'privacy: private, unlisted or public');
      budget(ch, 51);
      const y = api(ch);
      const raw = await y.video(videoId).catch(fail);
      if (!raw) throw new HttpError(404, `YouTube has no video ${videoId} on this channel (deleted?)`);
      let body: ReturnType<typeof updateBody>;
      try { body = updateBody(raw, edits); } catch (err) { throw new HttpError(400, (err as Error).message); }
      const r = await y.updateVideo(body as any).catch(fail);
      const live = liveOf({...raw, ...r});
      u.live = {privacy: live.privacy, ...(live.publishAt ? {publishAt: live.publishAt} : {}), at: now()};
      rec.uploads[lang] = u; writeRecord(file, rec);
      if (b.syncPack !== false && ('title' in edits || 'description' in edits || 'tags' in edits)) writePack(root, ch, slug, lang, edits);
      send(res, 200, {live, quota: quota(ch)}); return true;
    }
    if (sub === 'thumbnail' && m === 'POST') {
      const b = await readBody(req);
      const {file, rec, lang, u, videoId} = uploadOf(root, ch, slug, typeof b.lang === 'string' ? b.lang : undefined);
      const thumb = safePath(join(root, ch.paths.videos, slug), String(b.file ?? ''));
      if (!thumb || !existsSync(thumb) || !/\.(png|jpe?g)$/i.test(thumb)) throw new HttpError(400, 'pick a PNG or JPEG in the video folder');
      if (statSync(thumb).size > 50 * 1024 * 1024) throw new HttpError(400, 'a thumbnail is at most 50 MB');
      budget(ch, 50);
      await api(ch).setThumbnail(videoId, thumb).catch(fail);
      u.thumbnail = {file: relative(root, thumb), sha256: sha256File(thumb), at: now()}; rec.uploads[lang] = u; writeRecord(file, rec);
      send(res, 200, {ok: true, quota: quota(ch)}); return true;
    }
    if (sub === 'captions' && m === 'POST') {
      // Every language's subtitles onto the main upload: new tracks are inserted (400), changed files replace theirs (450).
      const {file, rec, lang, u, videoId} = uploadOf(root, ch, slug);
      const todo = ch.languages.map((l) => ({l, srt: join(root, publishPaths(ch, slug, l).captions)})).filter((x) => existsSync(x.srt))
        .map((x) => ({...x, sha: sha256File(x.srt)})).filter((x) => u.captions[x.l]?.sha256 !== x.sha);
      if (!todo.length) { send(res, 200, {done: [], note: 'every language is already up to date', quota: quota(ch)}); return true; }
      budget(ch, todo.reduce((t, x) => t + (u.captions[x.l] ? 450 : 400), 0));
      const y = api(ch); const done: string[] = []; const failed: {lang: string; error: string}[] = [];
      for (const x of todo) {
        try {
          const id = u.captions[x.l] ? await y.updateCaption(u.captions[x.l].id, x.srt) : await y.insertCaption(videoId, x.l, x.l, x.srt);
          u.captions[x.l] = {id, file: relative(root, x.srt), sha256: x.sha, at: now()}; rec.uploads[lang] = u; writeRecord(file, rec); done.push(x.l);
        } catch (e) { failed.push({lang: x.l, error: (e as Error).message}); }
      }
      send(res, 200, {done, failed, quota: quota(ch)}); return true;
    }
    if (sub === 'translation' && m === 'PUT') {
      const b = await readBody(req);
      const l = String(b.lang ?? '');
      if (!ch.languages.includes(l) || l === ch.baseLanguage) throw new HttpError(400, `lang: one of ${ch.languages.filter((x) => x !== ch.baseLanguage).join(', ') || '(no other languages in channel.yaml)'}`);
      writePack(root, ch, slug, l, {title: String(b.title ?? '').trim(), description: String(b.description ?? '')});
      send(res, 200, {ok: true}); return true;
    }
    if (sub === 'translation-draft' && m === 'POST') {
      const b = await readBody(req);
      const l = String(b.lang ?? '');
      if (!ch.languages.includes(l) || l === ch.baseLanguage) throw new HttpError(400, 'lang');
      const base = join(root, publishPaths(ch, slug, ch.baseLanguage).pack);
      if (!existsSync(base)) throw new HttpError(409, 'write the publish pack first (title and description)');
      const p = parsePack(readFileSync(base, 'utf8'));
      const text = await d.claude(root, `Translate this YouTube title and description from ${ch.baseLanguage} to ${l} for viewers of the channel "${ch.name}". ` +
        `Natural, the way a native creator would write it, not word for word; keep technical terms people search in English as they are; keep timestamps, links and line breaks; title at most 100 characters; description at most 5,000 bytes; no < or >.\n` +
        `Title:\n${p.title}\n\nDescription:\n${p.description}\n\nAnswer with JSON only: {"title":"...","description":"..."}`).catch((e) => { throw new HttpError(502, (e as Error).message); });
      const mm = text.match(/\{[\s\S]*\}/);
      try { const j = JSON.parse(mm?.[0] ?? ''); send(res, 200, {title: String(j.title ?? ''), description: String(j.description ?? '')}); } catch { throw new HttpError(502, 'Claude did not answer with a title and description'); }
      return true;
    }
    if (sub === 'translations' && m === 'POST') {
      // Translated titles and descriptions from pack.<lang>.md onto the main upload (videos.update localizations, 50 units).
      const {file, rec, lang, u, videoId} = uploadOf(root, ch, slug);
      const loc: Record<string, {title: string; description: string}> = {}; const shas: Record<string, string> = {};
      for (const l of ch.languages.filter((x) => x !== ch.baseLanguage)) {
        const p = join(root, publishPaths(ch, slug, l).pack);
        if (!existsSync(p)) continue;
        const k = parsePack(readFileSync(p, 'utf8'));
        if (k.title) { loc[l] = {title: k.title, description: k.description}; shas[l] = sha256File(p); }
      }
      if (!Object.keys(loc).length) throw new HttpError(409, 'no translations yet: write or draft one first');
      budget(ch, 51);
      const y = api(ch);
      const raw = await y.video(videoId).catch(fail);
      if (!raw) throw new HttpError(404, 'YouTube has no such video');
      let body: ReturnType<typeof updateBody>;
      try { body = updateBody(raw, {localizations: loc, ...(raw.snippet?.defaultLanguage ? {} : {defaultLanguage: ch.baseLanguage})}); } catch (err) { throw new HttpError(400, (err as Error).message); }
      await y.updateVideo(body as any).catch(fail);
      u.localized = {...(u.localized ?? {}), ...Object.fromEntries(Object.entries(shas).map(([k, s]) => [k, {sha256: s, at: now()}]))};
      rec.uploads[lang] = u; writeRecord(file, rec);
      send(res, 200, {done: Object.keys(loc), quota: quota(ch)}); return true;
    }
    if (sub === 'chapters' && m === 'POST') {
      const {videoId} = uploadOf(root, ch, slug);
      const raw = await api(ch).video(videoId).catch(() => null);
      const duration = isoSeconds(raw?.contentDetails?.duration);
      const text = await d.claude(root, chaptersPrompt(root, ch, slug, duration)).catch((e) => { throw e instanceof HttpError ? e : new HttpError(502, (e as Error).message); });
      let list: Chapter[];
      try { list = (JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '').chapters ?? []).map((c: any) => ({at: Number(c.at), title: String(c.title ?? '')})); } catch { throw new HttpError(502, 'Claude did not answer with chapters'); }
      const tidy = tidyChapters(list, duration);
      if (tidy.length < 3) throw new HttpError(502, 'Claude found fewer than 3 chapters: write them by hand');
      const desc = raw?.snippet?.description ?? (existsSync(join(root, publishPaths(ch, slug, ch.baseLanguage).pack)) ? parsePack(readFileSync(join(root, publishPaths(ch, slug, ch.baseLanguage).pack), 'utf8')).description : '');
      send(res, 200, {chapters: tidy, description: withChapters(desc, tidy)}); return true;
    }
    if (sub === 'todo' && m === 'POST') {
      const b = await readBody(req);
      const {file, rec, lang, u} = uploadOf(root, ch, slug, typeof b.lang === 'string' ? b.lang : undefined);
      const id = String(b.id ?? '');
      if (!/^[a-z-]{2,30}$/.test(id)) throw new HttpError(400, 'bad item');
      const t = {...(u.todo ?? {})};
      if (b.done) t[id] = now(); else delete t[id];
      u.todo = t; rec.uploads[lang] = u; writeRecord(file, rec);
      send(res, 200, {ok: true}); return true;
    }
    if (sub === 'dub' && m === 'POST') {
      const b = await readBody(req);
      const l = String(b.lang ?? '');
      if (!ch.languages.includes(l) || l === ch.baseLanguage) throw new HttpError(400, 'lang: another language of the channel');
      const render = join(root, ch.paths.out, slug, l, `${slug}-${l}.mp4`);
      if (!existsSync(render)) throw new HttpError(409, `no ${l} render yet: build the ${l} video first`);
      send(res, 200, {ok: true, job: d.startJob({channel: channelId, root, ch, slug, label: `Export ${l} audio track`, args: ['youtube', 'dub', slug, '--lang', l]})}); return true;
    }
    return false;
  };

  return {channel, video, releases, schedule};
};
