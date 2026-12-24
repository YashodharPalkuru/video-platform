/**
 * Everything a shot list is held to, in one table: add a check to SHOT_CHECKS and the pick, `vp explainer check` and the
 * build all use it. Browser-safe: the caller brings the files (CheckContext).
 *   block   the build cannot work with it
 *   fix     it would build, but a rule of its card, scene or style is broken
 *   advice  the format's numbers and taste limits; fine when the owner asked for it
 */
import type {Format, Style} from '../styles/spec';
import {guestProblems} from '../styles/guests';
import {lengthProblems} from '../styles/scene-contract';
import {shotCardProblems} from '../shots/check';
import type {ShotCard} from '../shots/card';
import {formatAdvice} from './format-check';
import {hostProblems, type Host} from './host';
import {shotProblems, type ShotList} from './shots';
import {teluguSpelt} from './speech';

export type CheckContext = {
  list: ShotList;
  exists: (rel: string) => boolean;
  /** Does the scenes project name this scene anywhere? Absent = not looked at. */
  written?: (scene: string) => boolean;
  /** Shot id -> [start, end] in the voice; empty before there is one. */
  times: Map<string, readonly [number, number]>;
  cards: () => ShotCard[];
  styles: () => Map<string, Style>;
  /** The video's style and format, when picked. */
  base?: string; format?: Format;
  /** The channel's guest styles; empty or absent = any. */
  guests?: string[];
  /** The scenes project is there but the video kit is not. */
  kitMissing: () => boolean;
  /** The person on screen (host.json), and why their picture no longer matches the narration. */
  host?: Host; hostVoice?: string;
  endCard: number;
};
export type CheckLevel = 'block' | 'fix' | 'advice';
export type CheckResult = Record<CheckLevel, string[]>;
export type ShotCheck = {id: string; run: (c: CheckContext) => Partial<CheckResult>};

/** The frame each format aspect is made in. */
export const FRAME: Record<Format['aspect'], [number, number]> = {'16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080]};

export const SHOT_CHECKS: ShotCheck[] = [
  {id: 'list', run: (c) => ({block: shotProblems(c.list, c.exists, c.written)})},
  {id: 'frame', run: ({list, format}) => {
    const want = format && FRAME[format.aspect];
    return want && Math.abs(list.size[0] / list.size[1] - want[0] / want[1]) > 0.02 ? {block: [`shots.json "size" is ${list.size.join(' x ')}; the ${format.title} format is ${format.aspect}: set "size": [${want.join(', ')}]`]} : {};
  }},
  {id: 'mixed-script', run: ({list}) => ({fix: list.shots.flatMap((x) => {
    const w = teluguSpelt(x.line);
    return w.length ? [`shot ${x.id}: write ${w.map((k) => `${k.said} as "${k.english}"`).join(', ')}: technical words stay in English letters`] : [];
  })})},
  {id: 'kit', run: (c) => {
    const lib = c.list.shots.filter((x) => x.library).map((x) => x.id);
    return lib.length && c.kitMissing() ? {fix: [`shot ${lib.join(', ')}: style library scenes can't render here, the video kit is not installed (the owner runs vp scenes setup --kit). Without it keep the style and give the shot its own scene`]} : {};
  }},
  {id: 'cards', run: (c) => (c.list.shots.some((x) => x.card) ? {fix: shotCardProblems(c.list.shots, c.cards(), c.times)} : {})},
  // A library scene has a set length: the line it plays under must be one it can fill at a readable pace.
  {id: 'scene-length', run: (c) => ({fix: c.list.shots.flatMap((sh) => {
    const span = sh.library && c.times.get(sh.id);
    return span ? lengthProblems(sh.library!.scene, span[1] - span[0], sh.library!.props?.pace, sh.library!.props?.beats).map((q) => `shot ${sh.id}: ${q}`) : [];
  })})},
  {id: 'guests', run: (c) => {
    if (!c.list.shots.some((x) => x.style || (c.base && x.library))) return {};
    const g = guestProblems({shots: c.list.shots, base: c.base ?? '', styles: c.styles(), format: c.format, times: c.times, allowed: c.guests});
    return {fix: g.problems, advice: g.advice};
  }},
  {id: 'host', run: (c) => (c.host ? {block: c.hostVoice ? [c.hostVoice] : [], fix: hostProblems(c.host, c.list)} : {})},
  {id: 'format', run: (c) => (c.format ? {advice: formatAdvice({format: c.format, shots: c.list.shots, times: c.times, base: c.base, styles: c.styles(), endCard: c.endCard})} : {})},
];
export const checkShots = (c: CheckContext, checks: ShotCheck[] = SHOT_CHECKS): CheckResult => {
  const out: CheckResult = {block: [], fix: [], advice: []};
  for (const k of checks) { const r = k.run(c); for (const l of ['block', 'fix', 'advice'] as const) out[l].push(...(r[l] ?? [])); }
  return out;
};
/** Problems that only say a later step has not run yet (images not painted, scenes not rendered). */
export const notMadeYet = (x: string) => /does not exist yet|is not rendered yet/.test(x);
