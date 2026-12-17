/**
 * The dashboard's YouTube Analytics numbers: views per day and watch numbers per video for the studio's own uploads
 * (not the channel's older personal uploads), plus the live subscriber count. One refresh = 2 Analytics API queries
 * (their own quota, not the 10,000 Data API units) + 1 Data API unit; the result is kept in
 * <performance>/insights.json and refreshed at most every INSIGHTS_TTL_H hours.
 *
 * Analytics data lags: the last 2-3 days are missing or still growing. `through` is the last day YouTube reported, and
 * the dashboard shows live views not yet in Analytics as one separate "not counted yet" figure, never as a day.
 */
export type InsightsDay = {day: string; views: number; minutes: number; subs: number};
export type Insights = {
  at: string; since: string; through: string | null; days: InsightsDay[];
  videos: Record<string, {views: number; minutes: number; avgViewPct?: number; avgViewS?: number}>;
  subscribers?: number;
};
type Report = (q: {startDate: string; endDate: string; metrics: string[]; dimensions?: string[]; filters?: string; sort?: string; maxResults?: number}) => Promise<Record<string, any>[]>;

export const INSIGHTS_TTL_H = 6;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/** Every day from `from` to `to` (YYYY-MM-DD, inclusive). */
export const dayRange = (from: string, to: string) => {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); t <= end && out.length < 800; t += 86400000) out.push(ymd(new Date(t)));
  return out;
};

export const insightsStale = (i: Insights | undefined, ids: string[], now = new Date()) =>
  !i || now.getTime() - Date.parse(i.at) > INSIGHTS_TTL_H * 3600000 || ids.some((id) => !(id in i.videos));

/**
 * Fetch for these video ids, from `since` (the first publish day) to today. The video filter takes up to 500 ids;
 * a channel with more is cut to the newest 500 (caller passes them newest first).
 */
export const fetchInsights = async (y: {report: Report; channelDetails?: (recent?: number) => Promise<{subscribers?: number}>}, ids: string[], since: string, now = new Date()): Promise<Insights> => {
  const list = ids.slice(0, 500);
  const base = {startDate: since, endDate: ymd(now), filters: `video==${list.join(',')}`};
  const daily = list.length ? await y.report({...base, metrics: ['views', 'estimatedMinutesWatched', 'subscribersGained'], dimensions: ['day'], sort: 'day'}) : [];
  const per = list.length ? await y.report({...base, metrics: ['views', 'estimatedMinutesWatched', 'averageViewPercentage', 'averageViewDuration'], dimensions: ['video'], maxResults: 200}) : [];
  const got = new Map(daily.map((r) => [String(r.day), r]));
  const through = daily.length ? String(daily[daily.length - 1].day) : null;
  const days = through ? dayRange(since, through).map((day) => { const r = got.get(day); return {day, views: num(r?.views), minutes: num(r?.estimatedMinutesWatched), subs: num(r?.subscribersGained)}; }) : [];
  const videos: Insights['videos'] = Object.fromEntries(list.map((id) => [id, {views: 0, minutes: 0}]));
  for (const r of per) videos[String(r.video)] = {views: num(r.views), minutes: num(r.estimatedMinutesWatched),
    ...(r.averageViewPercentage != null ? {avgViewPct: Math.round(num(r.averageViewPercentage) * 10) / 10} : {}), ...(r.averageViewDuration != null ? {avgViewS: num(r.averageViewDuration)} : {})};
  let subscribers: number | undefined;
  try { subscribers = (await y.channelDetails?.(1))?.subscribers; } catch { /* the count is a nicety */ }
  return {at: now.toISOString(), since, through, days, videos, ...(subscribers !== undefined ? {subscribers} : {})};
};

/** Average watched across videos, weighted by views (a 2-view video does not count as much as a 2,000-view one). */
export const weightedAvgPct = (v: Insights['videos']) => {
  const xs = Object.values(v).filter((x) => x.avgViewPct !== undefined && x.views > 0);
  const n = xs.reduce((t, x) => t + x.views, 0);
  return n ? Math.round(xs.reduce((t, x) => t + x.avgViewPct! * x.views, 0) / n) : undefined;
};
