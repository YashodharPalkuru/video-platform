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

type VarietyScene = {id: string; component: string; ground?: string; section?: string; motion?: {transition?: string; beats?: {type: string; at?: string | number}[]}; sfx?: {sound: string; at?: string | number}[]; props?: unknown};
type VarietyBoard = {meta: {ground?: string; theme?: string}; scenes: VarietyScene[]; music?: {bed?: string}};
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
  /** Scenes each media file appears in. */
  mediaUse: Record<string, string[]>;
  /** Motion beats by type, and scenes that declare none. */
  motions: Record<string, number>;
  noMotion: string[];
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
    mediaUse: sb.scenes.reduce<Record<string, string[]>>((m, s) => { for (const f of new Set(mediaRefs({scenes: [s]}).map((r) => r.path))) (m[f] ??= []).push(s.id); return m; }, {}),
    motions: count(sb.scenes.flatMap((s) => (s.motion?.beats ?? []).map((b) => b.type))),
    noMotion: sb.scenes.filter((s) => !s.motion?.beats?.length).map((s) => s.id),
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
  if (rules.maxMediaReuse != null) for (const [f, at] of Object.entries(stats.mediaUse)) if (at.length > rules.maxMediaReuse) fails.push(`${f} in ${at.length} scenes (${at.join(', ')}; max ${rules.maxMediaReuse}): find a different image for the others (vp media search)`);
  if (rules.characterPerSection) {
    const isChar = (s: VarietyScene) => rules.characterComponents.includes(s.component) || !!(s.props && typeof s.props === 'object' && 'character' in (s.props as object));
    const without = stats.sections.filter((sec) => !sb.scenes.some((s) => sectionOf(s) === sec && isChar(s)));
    if (without.length) fails.push(`no presenter scene in section${without.length > 1 ? 's' : ''} ${without.join(', ')}: add one ${rules.characterComponents[0]} scene each (a question, a reaction, pointing at the key object)`);
  }
  if (rules.maxMotionShare != null || rules.minMotionTypes != null || rules.maxCameraPerScene != null) {
    if (stats.noMotion.length) fails.push(`scenes with no motion.beats: ${stats.noMotion.slice(0, 12).join(', ')}${stats.noMotion.length > 12 ? '...' : ''} (name each beat's motion: draw, reveal, enter, travel, count, transform, highlight, camera, swap)`);
    const total = Object.values(stats.motions).reduce((a, b) => a + b, 0);
    if (total && rules.maxMotionShare != null) for (const [t, n] of Object.entries(stats.motions)) if (n / total > rules.maxMotionShare) fails.push(`motion "${t}" in ${n} of ${total} beats (${Math.round((n / total) * 100)}%, max ${Math.round(rules.maxMotionShare * 100)}%): move some beats another way`);
    const kinds = Object.keys(stats.motions).length;
    if (total && rules.minMotionTypes != null && kinds < rules.minMotionTypes) fails.push(`${kinds} motion types (${Object.keys(stats.motions).join(', ')}), need ${rules.minMotionTypes}+`);
    if (rules.maxCameraPerScene != null) {
      const many = sb.scenes.filter((s) => (s.motion?.beats ?? []).filter((b) => b.type === 'camera').length > rules.maxCameraPerScene!).map((s) => s.id);
      if (many.length) fails.push(`more than ${rules.maxCameraPerScene} camera beat in ${many.join(', ')}: one move to a named detail per scene`);
    }
  }
  if (rules.requireMusic && !sb.music?.bed) fails.push('no music bed: set storyboard music.bed to one of the channel\'s beds (channel.yaml sounds, e.g. focus, curious, build); it ducks under the voice and fills the pauses. Use scene music "open" for a held picture with no voice');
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
