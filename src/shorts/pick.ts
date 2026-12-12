/**
 * Shorts picker: which runs of scenes in a long video stand on their own as a vertical short.
 * Pure (no I/O): takes the storyboard, its planned timing per language and the channel's shorts settings.
 *
 * A candidate is a contiguous run of scenes. It must fit maxSeconds in EVERY language (translations run longer),
 * must not touch an avoided scene, section or component, and is scored on:
 *   hook     the first line: a question, a number, talks to the viewer, short; never starts mid-thought ("So ...")
 *   payoff   ends where its section ends, on a full sentence
 *   shape    length near the target, stays in one section, more than one kind of visual
 * Each score comes with the reasons, so a reviewer sees why a cut was chosen.
 */
import {stripMarkers, type Storyboard} from '../schema/storyboard';
import type {Plan} from '../engine/plan';
import {pick as pickText} from '../engine/plan';
import type {ShortsConfig} from '../schema/channel';

export type Reason = {points: number; why: string};
export type Candidate = {
  /** Scene ids, first to last. */
  scenes: string[];
  /** Seconds per language (scene durations, first scene's lead-in removed, end card added). */
  seconds: Record<string, number>;
  score: number;
  reasons: Reason[];
  /** From storyboard shorts.picks: always kept, ahead of scored ones. */
  picked?: boolean;
  title?: Record<string, string | undefined>;
};

/** Built-in word lists. Other languages: add them in channel.yaml shorts.language. */
export const LANGUAGE_DEFAULTS: Record<string, {direct: string[]; dangling: string[]; backRefs: string[]}> = {
  en: {
    direct: ['you', 'your', "you're", 'yours'],
    dangling: ['so', 'and', 'but', 'also', 'then', 'this', 'that', 'these', 'those', 'it', "it's", 'they', 'which', 'now', 'here', 'because', 'or', 'plus', 'still', 'instead'],
    backRefs: ['as we saw', 'as i said', 'remember', 'earlier', 'like before', 'we just', 'back to', 'from before', 'in the last'],
  },
};

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}'\s]/gu, ' ').split(/\s+/).filter(Boolean);
const firstSentence = (s: string) => (/^(.+?[.!?।])(\s|$)/u.exec(s)?.[1] ?? s).trim();
const hasNumber = (s: string) => /\d|\{q:/.test(s);

/** Narration of a scene in the base language, markers removed. */
const spoken = (sb: Storyboard, id: string) => {
  const sc = sb.scenes.find((s) => s.id === id)!;
  return stripMarkers(pickText(sc.narration, sb.meta.base, sb.meta.base));
};

export type PickInput = {
  storyboard: Storyboard;
  /** buildPlan per language the short ships in (same scenes, voice timing where it exists). */
  plans: Plan[];
  config: ShortsConfig;
};

/** Every run of scenes that may become a short, with its score. Sorted best first. Explicit picks come first. */
export const scoreCandidates = ({storyboard: sb, plans, config: cfg}: PickInput): Candidate[] => {
  const base = sb.meta.base;
  const lists = {...(LANGUAGE_DEFAULTS[base] ?? {direct: [], dangling: [], backRefs: []}), ...stripUndef(cfg.language[base] ?? {})};
  const scenes = sb.scenes;
  const avoid = new Set(sb.shorts?.avoid ?? []);
  const blocked = scenes.map((s) =>
    avoid.has(s.id) || !!s.vertical?.skip || !!cfg.components[s.component]?.skip || (!!s.section && cfg.sections.avoid.includes(s.section)));
  const endCard = cfg.endCard ? cfg.endCard.seconds : 0;
  // Frames per scene per language, and the lead-in removed from a short's first scene.
  const secs = (i: number, j: number) => Object.fromEntries(plans.map((p) => {
    let f = 0;
    for (let k = i; k <= j; k++) f += p.scenes[k].durationInFrames;
    const lead = Math.round(scenes[i].duration.padBefore * p.fps);
    return [p.lang, +((f - lead) / p.fps + endCard).toFixed(2)];
  }));
  const sectionEnd = (k: number) => k === scenes.length - 1 || scenes[k + 1].section !== scenes[k].section;
  const sectionStart = (k: number) => k === 0 || scenes[k - 1].section !== scenes[k].section;

  const out: Candidate[] = [];
  for (let i = 0; i < scenes.length; i++) {
    if (blocked[i]) continue;
    for (let j = i; j < scenes.length; j++) {
      if (blocked[j]) break;
      const seconds = secs(i, j);
      const longest = Math.max(...Object.values(seconds));
      if (longest > cfg.maxSeconds) break;
      if (Math.min(...Object.values(seconds)) < cfg.minSeconds) continue;
      const reasons: Reason[] = [];
      const add = (points: number, why: string) => reasons.push({points, why});
      const ids = scenes.slice(i, j + 1).map((s) => s.id);

      // Hook: the first spoken line.
      const firstIdx = ids.findIndex((id) => spoken(sb, id));
      if (firstIdx < 0) continue; // nothing spoken: not a short
      if (firstIdx > 0) add(-10, 'opens on a silent scene');
      const open = firstSentence(spoken(sb, ids[firstIdx]));
      const ow = words(open);
      if (lists.dangling.includes(ow[0] ?? '')) add(-30, `starts mid-thought ("${ow[0]} ...")`);
      if (/[?¿]/.test(open)) add(15, 'opens with a question');
      if (hasNumber(open)) add(10, 'opens with a number');
      if (ow.some((w) => lists.direct.includes(w))) add(8, 'talks to the viewer');
      if (ow.length <= 12) add(7, `short first line (${ow.length} words)`);
      else if (ow.length > 20) add(-5, `long first line (${ow.length} words)`);
      if (i === 0) add(8, "the video's own opening");
      else if (sectionStart(i)) add(10, 'starts where a section starts');
      if (scenes[i].section && cfg.sections.prefer.includes(scenes[i].section!)) add(10, `section "${scenes[i].section}" is preferred`);

      // Stands alone: no pointers back to the long video.
      const all = ids.map((id) => spoken(sb, id).toLowerCase()).join(' ');
      const back = lists.backRefs.filter((p) => all.includes(p));
      if (back.length) add(-12 * back.length, `refers back ("${back.join('", "')}")`);

      // Payoff.
      const lastSpoken = [...ids].reverse().map((id) => spoken(sb, id)).find(Boolean) ?? '';
      if (sectionEnd(j)) add(10, 'ends where a section ends');
      if (/[.!?।]["”')]?$/u.test(lastSpoken)) add(5, 'ends on a full sentence');
      else add(-10, 'ends mid-sentence');
      if (hasNumber(all)) add(4, 'has a number to show');

      // Shape.
      const [lo, hi] = cfg.targetSeconds;
      if (longest >= lo && longest <= hi) add(15, `${Math.round(longest)} s, in the ${lo}-${hi} s target`);
      else add(Math.round(15 - Math.min(15, (longest < lo ? lo - longest : longest - hi) / 2)), `${Math.round(longest)} s (target ${lo}-${hi} s)`);
      const sections = new Set(scenes.slice(i, j + 1).map((s) => s.section ?? ''));
      if (sections.size > 1) add(-6 * (sections.size - 1), `crosses ${sections.size} sections`);
      const kinds = new Set(scenes.slice(i, j + 1).map((s) => s.component));
      if (kinds.size >= 2) add(4, `${kinds.size} kinds of visual`);

      out.push({scenes: ids, seconds, score: reasons.reduce((a, r) => a + r.points, 0), reasons});
    }
  }
  out.sort((a, b) => b.score - a.score || a.scenes.length - b.scenes.length);

  // Writer's picks first, as given (scored the same way so the reviewer still sees the numbers).
  const picks: Candidate[] = [];
  for (const p of sb.shorts?.picks ?? []) {
    const i = scenes.findIndex((s) => s.id === p.from), j = scenes.findIndex((s) => s.id === p.to);
    if (i < 0 || j < i) throw new Error(`shorts.picks: "${p.from}" to "${p.to}" is not a run of scenes`);
    const ids = scenes.slice(i, j + 1).map((s) => s.id);
    const found = out.find((c) => c.scenes.join() === ids.join());
    picks.push({...(found ?? {scenes: ids, seconds: secs(i, j), score: 0, reasons: []}), picked: true, title: p.title, reasons: [{points: 0, why: 'picked in the storyboard'}, ...(found?.reasons ?? [])]});
  }
  return [...picks, ...out.filter((c) => !picks.some((p) => p.scenes.join() === c.scenes.join()))];
};

/** Best `count` candidates that share no scene. Writer's picks first. A pick that is too long still goes, with a warning from the caller. */
export const chooseShorts = (candidates: Candidate[], count: number): Candidate[] => {
  const used = new Set<string>();
  const chosen: Candidate[] = [];
  for (const c of candidates) {
    if (chosen.length >= count) break;
    if (c.scenes.some((id) => used.has(id))) continue;
    chosen.push(c);
    c.scenes.forEach((id) => used.add(id));
  }
  return chosen;
};

function stripUndef<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
