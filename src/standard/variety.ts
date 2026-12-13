/**
 * Variety gate: checked on the storyboard, before voice or stills, so a video that would look the same from start to
 * finish is caught at Visuals (docs/standard.md §Variety). Pure: no fs, no Remotion.
 *
 * Section of a scene = `scene.section`, else the id before the first "-" (cold-01 -> cold).
 * Ground of a scene   = `scene.ground`, else the video's default ground (meta.ground, see defaultGround).
 */
import type {Standard} from '../schema/channel';
import {defaultGround} from '../schema/storyboard';
import {mediaRefs} from '../media/record';
import {soundStats} from '../audio/cues';

type VarietyScene = {id: string; component: string; ground?: string; section?: string; motion?: {transition?: string}; sfx?: {sound: string; at?: string | number}[]; props?: unknown};
type VarietyBoard = {meta: {ground?: string; theme?: string}; scenes: VarietyScene[]};
export type VarietyRules = Standard['variety'];

export type VarietyStats = {
  scenes: number;
  grounds: Record<string, number>;
  /** Longest run of scenes on one ground: [ground, length, first scene id]. */
  longestGroundRun: [string, number, string];
  components: Record<string, number>;
  longestComponentRun: [string, number, string];
  sections: string[];
  /** Section changes (scene id that opens the section) and whether each has a ground change / transition. */
  sectionChanges: {at: string; ground: boolean; transition: boolean}[];
  /** Scenes that show a real media file (vp media), and the longest run without one: [length, first scene id]. */
  mediaScenes: number;
  longestNoMediaRun: [number, string];
};
export type VarietyResult = {ok: boolean; skipped: boolean; fails: string[]; stats: VarietyStats};

export const sectionOf = (s: {id: string; section?: string}) => s.section ?? s.id.split('-')[0];
/** Names that draw the same ground (video-core GROUND_ALIASES): `dark` is `ink`, so dark -> ink is not a ground change. */
export const GROUND_ALIASES: Record<string, string> = {dark: 'ink'};
export const groundOf = (s: {ground?: string}, sb: {meta: {ground?: string; theme?: string}}) => {
  const g = s.ground ?? defaultGround(sb.meta);
  return GROUND_ALIASES[g] ?? g;
};

const longestRun = (xs: string[], ids: string[]): [string, number, string] => {
  let best: [string, number, string] = ['', 0, ''];
  for (let i = 0; i < xs.length;) {
    let j = i;
    while (j < xs.length && xs[j] === xs[i]) j++;
    if (j - i > best[1]) best = [xs[i], j - i, ids[i]];
    i = j;
  }
  return best;
};
const longestRunOf = (xs: string[], ids: string[], v: string): [number, string] => {
  let best: [number, string] = [0, ''];
  for (let i = 0; i < xs.length;) {
    if (xs[i] !== v) { i++; continue; }
    let j = i; while (j < xs.length && xs[j] === v) j++;
    if (j - i > best[0]) best = [j - i, ids[i]];
    i = j;
  }
  return best;
};
const count = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});

export const varietyStats = (sb: VarietyBoard): VarietyStats => {
  const ids = sb.scenes.map((s) => s.id);
  const gs = sb.scenes.map((s) => groundOf(s, sb));
  const cs = sb.scenes.map((s) => s.component);
  const secs = sb.scenes.map(sectionOf);
  const ms = sb.scenes.map((s) => (mediaRefs({scenes: [s]}).length ? 'y' : 'n'));
  const sectionChanges: VarietyStats['sectionChanges'] = [];
  for (let i = 1; i < sb.scenes.length; i++) {
    if (secs[i] === secs[i - 1]) continue;
    // The transition into scene i is set on scene i-1 (motion.transition = exit into the next scene).
    const t = sb.scenes[i - 1].motion?.transition;
    sectionChanges.push({at: ids[i], ground: gs[i] !== gs[i - 1], transition: !!t && t !== 'cut'});
  }
  return {
    scenes: sb.scenes.length, grounds: count(gs), longestGroundRun: longestRun(gs, ids), components: count(cs),
    longestComponentRun: longestRun(cs, ids), sections: [...new Set(secs)], sectionChanges,
    mediaScenes: ms.filter((m) => m === 'y').length, longestNoMediaRun: longestRunOf(ms, ids, 'n'),
  };
};

/** Pass/fail against the channel's variety rules. Each failure says what to change. */
export const checkVariety = (sb: VarietyBoard, rules: VarietyRules): VarietyResult => {
  const stats = varietyStats(sb);
  if (stats.scenes < rules.minScenes) return {ok: true, skipped: true, fails: [], stats};
  const fails: string[] = [];
  const [g, gn, gAt] = stats.longestGroundRun;
  if (rules.maxGroundRun != null && gn > rules.maxGroundRun) fails.push(`${gn} scenes in a row on "${g}" from ${gAt} (max ${rules.maxGroundRun}): change the ground (scene.ground)`);
  const nGrounds = Object.keys(stats.grounds).length;
  if (rules.minGrounds != null && nGrounds < rules.minGrounds) fails.push(`${nGrounds} ground${nGrounds === 1 ? '' : 's'} (${Object.keys(stats.grounds).join(', ')}), need ${rules.minGrounds}+`);
  if (rules.sectionChangesGround) {
    const same = stats.sectionChanges.filter((c) => !c.ground).map((c) => c.at);
    if (same.length) fails.push(`section opens on the same ground as the scene before: ${same.join(', ')}`);
  }
  if (rules.transitionAtSections) {
    const none = stats.sectionChanges.filter((c) => !c.transition).map((c) => c.at);
    if (none.length) fails.push(`no transition into section start: ${none.join(', ')} (set motion.transition on the scene before)`);
  }
  if (rules.maxComponentShare != null) {
    const limit = Math.max(1, Math.floor(rules.maxComponentShare * stats.scenes));
    for (const [c, n] of Object.entries(stats.components)) if (n > limit) fails.push(`${c} in ${n} of ${stats.scenes} scenes (max ${limit}, ${Math.round(rules.maxComponentShare * 100)}%): use another layout for some`);
  }
  if (rules.minMediaShare != null && stats.mediaScenes / stats.scenes < rules.minMediaShare) fails.push(`real media in ${stats.mediaScenes} of ${stats.scenes} scenes (${Math.round((stats.mediaScenes / stats.scenes) * 100)}%, need ${Math.round(rules.minMediaShare * 100)}%+): add photos, footage or cutouts (vp media search, MediaSplit, FullBleed, CardRow...)`);
  const [nm, nmAt] = stats.longestNoMediaRun;
  if (rules.maxNoMediaRun != null && nm > rules.maxNoMediaRun) fails.push(`${nm} scenes in a row without real media from ${nmAt} (max ${rules.maxNoMediaRun})`);
  if (rules.minSfxShare != null || rules.sfxAtTransitions) {
    const snd = soundStats(sb);
    if (rules.minSfxShare != null && snd.scenesWithSfx / stats.scenes < rules.minSfxShare) fails.push(`sound cues in ${snd.scenesWithSfx} of ${stats.scenes} scenes (${Math.round((snd.scenesWithSfx / stats.scenes) * 100)}%, need ${Math.round(rules.minSfxShare * 100)}%+): run vp sfx <video> --write, then adjust`);
    if (rules.sfxAtTransitions && snd.silentTransitions.length) fails.push(`transition with no sound after: ${snd.silentTransitions.join(', ')} (vp sfx <video> --write)`);
  }
  const [c, cn, cAt] = stats.longestComponentRun;
  if (rules.maxComponentRun != null && cn > rules.maxComponentRun) fails.push(`${c} ${cn} times in a row from ${cAt} (max ${rules.maxComponentRun})`);
  return {ok: fails.length === 0, skipped: false, fails, stats};
};

/** One line for logs and the studio. */
export const describeVariety = (r: VarietyResult) => {
  const s = r.stats;
  const g = Object.entries(s.grounds).map(([k, n]) => `${k} ${n}`).join(', ');
  const head = `variety: ${s.scenes} scenes, grounds ${g}, ${Object.keys(s.components).length} components, ${s.sectionChanges.length} section changes, media in ${s.mediaScenes}`;
  if (r.skipped) return `${head}  SKIPPED (short storyboard)`;
  return `${head}  ${r.ok ? 'PASS' : 'FAIL: ' + r.fails.join('; ')}`;
};
