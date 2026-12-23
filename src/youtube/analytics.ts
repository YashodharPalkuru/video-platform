/**
 * Pulls a published video's numbers (YouTube Analytics + Data API), finds retention drops and maps them to scenes,
 * and keeps the channel's performance/history.csv current. It writes data, never lessons: the video-performance
 * skill reads these files and proposes lessons for the owner to approve.
 *
 * Impressions and CTR are not in the Analytics API (they are in the bulk Reporting API, channel_reach_basic_a1, or a
 * Studio export); those columns stay empty here and the skill fills them from a Studio CSV.
 */
import type {YouTubeApi} from './api';

export const BASIC_METRICS = ['views', 'estimatedMinutesWatched', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained', 'subscribersLost', 'likes', 'comments', 'shares'] as const;

export type RetentionPoint = {ratio: number; t: number; watch: number; relative: number | null};
export type VideoAnalytics = {
  videoId: string; title: string; privacy: string; publishedAt: string; durationS: number;
  fetchedAt: string; window: {startDate: string; endDate: string}; day: number;
  public: {views: number; likes: number | null; comments: number | null};
  metrics: Partial<Record<(typeof BASIC_METRICS)[number], number>>;
  retention: RetentionPoint[];
  traffic: {source: string; views: number; minutes: number}[];
  /** Same metrics over the first 7 and 28 days, once those windows are complete. */
  windows: {d7?: Partial<Record<string, number>>; d28?: Partial<Record<string, number>>};
};

/** ISO 8601 duration (PT#H#M#S) to seconds. */
export const isoSeconds = (d: string) => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(d);
  return m ? (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0) : 0;
};
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400_000);
/** YouTube Analytics data lags; a window counts as complete this many days after it ends. */
export const DATA_LAG_DAYS = 3;

export const fetchVideoAnalytics = async (api: YouTubeApi, videoId: string, now = new Date()): Promise<VideoAnalytics> => {
  const [v] = await api.videos([videoId]);
  if (!v) throw new Error(`video ${videoId} not found on the signed-in channel`);
  const publishedAt = v.snippet?.publishedAt as string;
  const pub = new Date(publishedAt);
  const day = Math.max(0, Math.floor((now.getTime() - pub.getTime()) / 86400_000));
  const window = {startDate: ymd(pub), endDate: ymd(now)};
  const filters = `video==${videoId}`;
  const durationS = isoSeconds(v.contentDetails?.duration ?? '');
  const num = (x: unknown) => (x == null ? null : Number(x));
  const [basic] = await api.report({...window, metrics: [...BASIC_METRICS], filters});
  const ret = await api.report({...window, metrics: ['audienceWatchRatio', 'relativeRetentionPerformance'], dimensions: ['elapsedVideoTimeRatio'], filters, sort: 'elapsedVideoTimeRatio'});
  const traffic = await api.report({...window, metrics: ['views', 'estimatedMinutesWatched'], dimensions: ['insightTrafficSourceType'], filters, sort: '-views', maxResults: 25});
  const windows: VideoAnalytics['windows'] = {};
  for (const [k, n] of [['d7', 7], ['d28', 28]] as const) {
    const end = addDays(pub, n - 1);
    if (addDays(end, DATA_LAG_DAYS) <= now) [windows[k]] = await api.report({startDate: ymd(pub), endDate: ymd(end), metrics: ['views', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained'], filters});
  }
  return {
    videoId, title: v.snippet?.title ?? '', privacy: v.status?.privacyStatus ?? '', publishedAt, durationS, fetchedAt: now.toISOString(), window, day,
    public: {views: Number(v.statistics?.viewCount ?? 0), likes: num(v.statistics?.likeCount), comments: num(v.statistics?.commentCount)},
    metrics: basic ?? {},
    retention: ret.map((r) => ({ratio: Number(r.elapsedVideoTimeRatio), t: Math.round(Number(r.elapsedVideoTimeRatio) * durationS * 10) / 10, watch: Number(r.audienceWatchRatio), relative: num(r.relativeRetentionPerformance)})),
    traffic: traffic.map((r) => ({source: String(r.insightTrafficSourceType), views: Number(r.views), minutes: Number(r.estimatedMinutesWatched)})),
    windows,
  };
};

/** Scene timing from a render plan (out/<slug>/<lang>/plan.json). */
export type SceneSpan = {id: string; from: number; to: number; words: string};
export const scenesFromPlan = (plan: {fps: number; scenes: {id: string; from: number; durationInFrames: number; words?: {text: string}[]}[]}): SceneSpan[] =>
  plan.scenes.map((s) => ({id: s.id, from: s.from / plan.fps, to: (s.from + s.durationInFrames) / plan.fps, words: (s.words ?? []).map((w) => w.text).join(' ')}));

/** Scene timing from a video's voice (voice/shot-times.json) and shot list: what was said when. */
export const scenesFromShots = (starts: [id: string, start: number][], shots: {id: string | number; line?: string}[]): SceneSpan[] => {
  const line = new Map(shots.map((s) => [String(s.id), s.line ?? '']));
  return starts.flatMap(([id, from], i) => (id && starts[i + 1] ? [{id, from, to: starts[i + 1][1], words: line.get(id) ?? ''}] : []));
};

/** Audience still watching at `t` seconds (linear between points), as a fraction. */
export const watchAt = (r: RetentionPoint[], t: number) => {
  if (!r.length) return null;
  const i = r.findIndex((p) => p.t >= t);
  if (i <= 0) return i === 0 ? r[0].watch : r[r.length - 1].watch;
  const a = r[i - 1], b = r[i];
  return a.watch + ((b.watch - a.watch) * (t - a.t)) / (b.t - a.t || 1);
};

export type Dip = {at: number; to: number; drop: number; scene?: string; narration?: string};
/**
 * Drops of more than `minDrop` points within `windowS` seconds after `afterS` (diagnosis.md stage 4),
 * biggest first, not overlapping, each mapped to the scene where it starts.
 */
export const findDips = (r: RetentionPoint[], scenes: SceneSpan[] = [], o = {minDrop: 5, windowS: 15, afterS: 30}): Dip[] => {
  const cands: Dip[] = [];
  for (let i = 0; i < r.length; i++) {
    if (r[i].t < o.afterS) continue;
    let j = i; while (j + 1 < r.length && r[j + 1].t - r[i].t <= o.windowS) j++;
    const drop = (r[i].watch - r[j].watch) * 100;
    if (j > i && drop > o.minDrop) cands.push({at: r[i].t, to: r[j].t, drop: Math.round(drop * 10) / 10});
  }
  const picked: Dip[] = [];
  for (const c of cands.sort((a, b) => b.drop - a.drop)) {
    if (picked.some((p) => c.at < p.to && c.to > p.at)) continue;
    const s = scenes.find((x) => c.at >= x.from && c.at < x.to);
    picked.push(s ? {...c, scene: s.id, narration: s.words.split(' ').slice(0, 16).join(' ')} : c);
  }
  return picked.sort((a, b) => a.at - b.at);
};

export const signals = (a: VideoAnalytics, scenes: SceneSpan[] = []) => {
  const ret30 = watchAt(a.retention, 30);
  const rel = a.retention.map((p) => p.relative).filter((x): x is number => x != null);
  const views = a.metrics.views ?? 0;
  return {
    ret30: ret30 == null ? null : Math.round(ret30 * 1000) / 10,
    relRetention: rel.length ? Math.round((rel.reduce((x, y) => x + y, 0) / rel.length) * 100) / 100 : null,
    dips: findDips(a.retention, scenes),
    /** The steepest losses in the first 30 seconds, where a hook wins or loses. */
    opening: findDips(a.retention.filter((p) => p.t <= 30), scenes, {minDrop: 5, windowS: 10, afterS: 0}),
    topSource: a.traffic[0]?.source ?? null,
    subsPer1k: views ? Math.round((((a.metrics.subscribersGained ?? 0) - (a.metrics.subscribersLost ?? 0)) / views) * 10000) / 10 : null,
    confidence: views < 500 ? 'low' : views <= 5000 ? 'medium' : 'high',
  };
};

// history.csv (columns from skills/video-performance/SKILL.md, plus lang). Columns vp does not know are kept as they are.
export const HISTORY_COLUMNS = ['slug', 'publish_date', 'format', 'length_s', 'topic_type', 'views_7d', 'views_28d', 'impressions_7d', 'ctr_7d', 'ret_30s', 'avd_s', 'avg_pct', 'rel_retention', 'subs_7d', 'top_traffic_source', 'thumbnail_variant', 'notes', 'lang'];

const csvCell = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
};

/** Inserts or updates the row for (slug, lang). Only fills what the API measured; keeps every other cell. */
export const upsertHistory = (csv: string | null, slug: string, lang: string, a: VideoAnalytics, sig: ReturnType<typeof signals>) => {
  const rows = csv ? parseCsv(csv) : [];
  const header = rows.length ? rows[0] : [...HISTORY_COLUMNS];
  for (const c of HISTORY_COLUMNS) if (!header.includes(c)) header.push(c);
  const body = rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
  let row = body.find((r) => r.slug === slug && (r.lang || lang) === lang);
  if (!row) { row = Object.fromEntries(header.map((h) => [h, ''])); body.push(row); }
  const set = (k: string, v: unknown) => { if (v != null && v !== '') row![k] = String(v); };
  set('slug', slug); set('lang', lang); set('publish_date', a.publishedAt.slice(0, 10)); set('length_s', Math.round(a.durationS));
  set('views_7d', a.windows.d7?.views); set('views_28d', a.windows.d28?.views); set('subs_7d', a.windows.d7?.subscribersGained);
  set('ret_30s', sig.ret30); set('avd_s', a.metrics.averageViewDuration); set('avg_pct', a.metrics.averageViewPercentage);
  set('rel_retention', sig.relRetention); set('top_traffic_source', sig.topSource);
  return [header, ...body.map((r) => header.map((h) => r[h]))].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
};

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Data summary for the skill (videos/<slug>/performance/d<N>-<lang>.md). The diagnosis and lessons are the skill's job. */
export const summaryMarkdown = (slug: string, lang: string, a: VideoAnalytics, sig: ReturnType<typeof signals>) => {
  const m = a.metrics; const v = (x: unknown) => (x == null ? 'n/a' : String(x));
  return [
    `# ${a.title} (${slug}, ${lang}): day ${a.day} data`,
    '',
    `Fetched ${a.fetchedAt} by \`vp analytics\` · window ${a.window.startDate} to ${a.window.endDate} · privacy ${a.privacy} · confidence ${sig.confidence} (diagnosis.md). Analytics lag 2-3 days.`,
    '',
    '| Metric | Value | Source |',
    '|---|---|---|',
    `| Views | ${v(m.views)} | Analytics |`,
    `| Views (public counter) | ${a.public.views} | Data API |`,
    `| Watch time (min) | ${v(m.estimatedMinutesWatched)} | Analytics |`,
    `| Avg view duration (s) | ${v(m.averageViewDuration)} of ${Math.round(a.durationS)} | Analytics |`,
    `| Avg % viewed | ${v(m.averageViewPercentage)} | Analytics |`,
    `| Retention at 0:30 | ${sig.ret30 == null ? 'n/a' : `${sig.ret30}%`} | Analytics audienceWatchRatio |`,
    `| Relative retention (mean) | ${v(sig.relRetention)} | Analytics relativeRetentionPerformance |`,
    `| Subs gained / lost | ${v(m.subscribersGained)} / ${v(m.subscribersLost)} | Analytics |`,
    `| Net subs per 1K views | ${v(sig.subsPer1k)} | computed |`,
    `| Likes / comments / shares | ${v(m.likes)} / ${v(m.comments)} / ${v(m.shares)} | Analytics |`,
    '| Impressions, CTR | n/a | not in the Analytics API: Studio export (Advanced mode) into videos/<slug>/inputs/ |',
    '',
    '## Retention drops (> 5 pts in 15 s, after 0:30)',
    '',
    ...(sig.dips.length ? ['| From | To | Drop (pts) | Scene | Narration starts |', '|---|---|---|---|---|', ...sig.dips.map((d) => `| ${fmtT(d.at)} | ${fmtT(d.to)} | ${d.drop} | ${d.scene ?? '?'} | ${d.narration ?? ''} |`)] : ['None found.']),
    '',
    '## Traffic sources',
    '',
    ...(a.traffic.length ? ['| Source | Views | Minutes |', '|---|---|---|', ...a.traffic.map((t) => `| ${t.source} | ${t.views} | ${t.minutes} |`)] : ['No data yet.']),
    '',
    'Next: the video-performance skill writes the report and lesson candidates from this file.',
    '',
  ].join('\n');
};
