/**
 * What viewers did with the channel's own videos, in plain lines for whoever writes the next hook and story: how many
 * still watched at 0:30, and the words that were spoken where they left. Read from the numbers `vp analytics` keeps in
 * videos/<slug>/performance/d<N>-<lang>.json. Advice with its sample size beside it, never a gate.
 */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Channel} from '../schema/channel';
import {listVideos} from '../studio/channels';
import {readChoices} from '../taste/choices';
import type {Dip, signals, VideoAnalytics} from './analytics';

/** When a video's numbers are worth a new look, in days after publishing. Early days count most and change fastest. */
const LOOKS = [3, 7, 28, 90];
/** Is a video due? `lastDay`: the day of the newest numbers on disk. */
export const lookDue = (day: number, lastDay?: number) => { const look = LOOKS.filter((d) => d <= day).at(-1); return look !== undefined && (lastDay === undefined || lastDay < look); };

export type Numbers = VideoAnalytics & {signals: ReturnType<typeof signals>};
/** The newest numbers of one video in one language. */
export const latestNumbers = (vdir: string, lang: string): Numbers | undefined => {
  const dir = join(vdir, 'performance');
  if (!existsSync(dir)) return undefined;
  const day = readdirSync(dir).flatMap((f) => { const m = /^d(\d+)-(.+)\.json$/.exec(f); return m && m[2] === lang ? [+m[1]] : []; }).sort((a, b) => b - a)[0];
  try { return day === undefined ? undefined : JSON.parse(readFileSync(join(dir, `d${day}-${lang}.json`), 'utf8')); } catch { return undefined; }
};

/** Below this YouTube's curve is a handful of people. */
const MIN_VIEWS = 20;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const lost = (d: Dip) => `${Math.round(d.drop)} of 100 left between ${clock(d.at)} and ${clock(d.to)}${d.narration ? `, from the words "${d.narration}"` : ''}`;

/** One video's line, or nothing when too few watched to say anything. */
export const viewerLine = (n: Numbers): string | undefined => {
  const views = n.metrics.views ?? 0, {ret30, dips, opening = []} = n.signals;
  if (views < MIN_VIEWS || !n.retention.length) return undefined;
  const worst = (ds: Dip[], k: number) => [...ds].sort((a, b) => b.drop - a.drop).slice(0, k);
  const later = worst(dips, 2).filter((d) => !opening.some((o) => o.at === d.at));
  return [`- "${n.title}" (${views} views${views < 500 ? ', few: a hint only' : ''}):`,
    ...(n.durationS >= 30 && ret30 !== null ? [`${Math.round(ret30)}% still watched at 0:30.`] : []),
    ...(n.metrics.averageViewPercentage !== undefined ? [`${Math.round(n.metrics.averageViewPercentage)}% of it was watched on average.`] : []),
    ...(opening.length ? [`In the opening: ${worst(opening, 1).map(lost)[0]}.`] : []),
    ...(later.length ? [`Later: ${later.map(lost).join('; ')}.`] : [])].join(' ');
};

/** The channel's lines, most viewed first. Videos the owner set aside (a test) say nothing. */
export const viewerNotes = (root: string, ch: Channel, limit = 6): string => listVideos(root, ch).flatMap((slug) => {
  const vdir = join(root, ch.paths.videos, slug);
  try {
    if (readChoices(vdir).ignore) return [];
    const n = latestNumbers(vdir, ch.baseLanguage), line = n && viewerLine(n);
    return line ? [{views: n.metrics.views ?? 0, line}] : [];
  } catch { return []; } // one broken file must not hide the rest
}).sort((a, b) => b.views - a.views).slice(0, limit).map((x) => x.line).join('\n');
