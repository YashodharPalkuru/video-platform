import {readFileSync} from 'node:fs';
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
export type VarietyResult = {ok: boolean; skipped: boolean; fails: string[]; stats: VarietyStats;
  /** Findings of the advisory rules (rules.advisory): shown to the reviewer, never blocking on their own. */
  advice?: string[]};
/** Scene start and end in seconds (from the render plan), when known. */
export type SceneTiming = {id: string; from: number; to: number};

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

/** Props keys whose string value names an icon or glyph. */
export const ICON_KEYS = ['icon', 'glyph', 'symbol', 'emoji', 'pictogram'];
/** A derived file (cutout, halftone...) is the same subject as the photo it came from: media/qbe-padlock-cut.png = media/qbe-padlock. */
export const mediaSubject = (f: string) => f.replace(/\.[a-z0-9]+$/i, '').replace(/[-_](cut|cutout|halftone|small|crop|bw|duo)$/i, '');
const camelWords = (c: string) => (c.match(/[A-Z][a-z]+/g) ?? []).map((w) => w.toLowerCase()).filter((w) => w.length >= 3);
/** Props keys (any depth) with a truthy value -> whether one of them is literally `true` (a flag). */
const truthyKeys = (v: unknown, out = new Map<string, boolean>()): Map<string, boolean> => {
  if (Array.isArray(v)) v.forEach((x) => truthyKeys(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
    if (x !== false && x != null && x !== 0 && x !== '') out.set(k, !!out.get(k) || x === true);
    truthyKeys(x, out);
  }
  return out;
};

/**
 * What each scene shows again and again: media subjects (`media:<subject>`) and icons (`icon:<name>`). Icons: an
 * icon/glyph/symbol/emoji prop value; `iconComponents` (channel); and a flag prop named after a drawn object that a
 * component is also named for (`lock: true` and QLock both draw the lock).
 */
export const sceneIcons = (sb: VarietyBoard, iconComponents: Record<string, string> = {}): Record<string, Set<string>> => {
  const props = sb.scenes.map((s) => truthyKeys(s.props));
  const flagWords = new Set(props.flatMap((m) => [...m].filter(([, flag]) => flag).map(([k]) => k.toLowerCase())));
  const compWords = new Set(sb.scenes.flatMap((s) => camelWords(s.component)));
  const out: Record<string, Set<string>> = {};
  sb.scenes.forEach((s, i) => {
    const set = (out[s.id] = new Set<string>());
    for (const r of mediaRefs({scenes: [s]})) set.add(`media:${mediaSubject(r.path)}`);
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (ICON_KEYS.includes(k) && typeof x === 'string' && x && !/^[$@]/.test(x)) set.add(`icon:${x.toLowerCase()}`); walk(x); }
    };
    walk(s.props);
    for (const [k, flag] of props[i]) if (flag && compWords.has(k.toLowerCase())) set.add(`icon:${k.toLowerCase()}`);
    for (const w of camelWords(s.component)) if (flagWords.has(w)) set.add(`icon:${w}`);
    for (const [key, name] of Object.entries(iconComponents)) {
      const [comp, prop] = key.includes('.') ? key.split('.', 2) : [key, undefined];
      if ((comp === '*' || comp === s.component) && (prop == null || props[i].has(prop))) set.add(`icon:${name.toLowerCase()}`);
    }
  });
  return out;
};

const isPresenter = (s: VarietyScene, rules: VarietyRules) => rules.characterComponents.includes(s.component) || !!(s.props && typeof s.props === 'object' && 'character' in (s.props as object));
const secs = (t: number) => `${Math.round(t * 10) / 10} s`;

/** Pass/fail against the channel's variety rules. Each failure says what to change. `timing` = scene times from the render plan, when there is one. */
export const checkVariety = (sb: VarietyBoard, rules: VarietyRules, timing?: SceneTiming[]): VarietyResult => {
  const soft = (rules.advisory ?? []).filter((k) => k in rules && (rules as Record<string, unknown>)[k] != null);
  if (!soft.length) return checkAll(sb, rules, timing);
  // Run once with every rule and once with the advisory rules off: what only the first finds is advice.
  const all = checkAll(sb, rules, timing);
  const hard = checkAll(sb, {...rules, ...Object.fromEntries(soft.map((k) => [k, null]))} as VarietyRules, timing);
  const advice = all.fails.filter((f) => !hard.fails.includes(f));
  return {...hard, ...(advice.length ? {advice} : {})};
};

const checkAll = (sb: VarietyBoard, rules: VarietyRules, timing?: SceneTiming[]): VarietyResult => {
  const stats = varietyStats(sb);
  if (stats.scenes < rules.minScenes) return {ok: true, skipped: true, fails: [], stats};
  const fails: string[] = [];
  const [g, gn, gAt] = stats.longestGroundRun;
  if (rules.maxGroundRun != null && gn > rules.maxGroundRun) fails.push(`${gn} scenes in a row on "${g}" from ${gAt} (max ${rules.maxGroundRun}): change the ground (scene.ground)`);
  const nGrounds = Object.keys(stats.grounds).length;
  if (rules.minGrounds != null && nGrounds < rules.minGrounds) fails.push(`${nGrounds} ground${nGrounds === 1 ? '' : 's'} (${Object.keys(stats.grounds).join(', ')}), need ${rules.minGrounds}+`);
  if (rules.maxGrounds != null && nGrounds > rules.maxGrounds) fails.push(`${nGrounds} grounds (${Object.keys(stats.grounds).join(', ')}), max ${rules.maxGrounds}: keep one home ground and at most ${rules.maxGrounds - 1} field${rules.maxGrounds === 2 ? '' : 's'}; change the picture, not the background`);
  if (rules.minHomeShare != null && sb.scenes.length) {
    const [home, n] = Object.entries(stats.grounds).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
    if (n / sb.scenes.length < rules.minHomeShare) fails.push(`home ground "${home}" in ${n} of ${sb.scenes.length} scenes, need ${Math.round(rules.minHomeShare * 100)}%+: put most scenes on one ground (meta.ground) and use the others as fields for a section's key moment`);
  }
  if (rules.sectionChangesGround) {
    const same = stats.sectionChanges.filter((c) => !c.ground).map((c) => c.at);
    if (same.length) fails.push(`section opens on the same ground as the scene before: ${same.join(', ')}`);
  }
  const clearing = sb.scenes.filter((s) => s.motion?.transition && (rules.clearingTransitions ?? []).includes(s.motion.transition));
  if (clearing.length) fails.push(`transition that clears the whole frame (reads as a glitch): ${clearing.map((s) => `${s.motion!.transition} after ${s.id}`).join(', ')}; use cut, fade, push or pan`);
  if (rules.transitionAtSections) {
    const none = stats.sectionChanges.filter((c) => !c.transition).map((c) => c.at);
    if (none.length) fails.push(`no transition into section start: ${none.join(', ')} (set motion.transition on the scene before)`);
  }
  if (rules.maxComponentShare != null) {
    const limit = Math.max(1, Math.floor(rules.maxComponentShare * stats.scenes));
    for (const [c, n] of Object.entries(stats.components)) if (n > limit && !(rules.stageComponents ?? []).includes(c)) fails.push(`${c} in ${n} of ${stats.scenes} scenes (max ${limit}, ${Math.round(rules.maxComponentShare * 100)}%): use another layout for some`);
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
    // Sections of 3+ scenes only: in a short reel a presenter in every 1- or 2-scene section takes over the picture (13 Dec).
    const size = (sec: string) => sb.scenes.filter((s) => sectionOf(s) === sec).length;
    const without = stats.sections.filter((sec) => size(sec) >= 3 && !sb.scenes.some((s) => sectionOf(s) === sec && isPresenter(s, rules)));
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
  // Canvas scenes (Stage) are one running example, not a repeated layout: they get their own share and run limits.
  const stageSet = new Set(rules.stageComponents ?? []);
  const isStage = sb.scenes.map((s) => stageSet.has(s.component));
  const [c, cn, cAt] = longestRun(sb.scenes.map((s, i) => (isStage[i] ? `\u0000${i}` : s.component)), sb.scenes.map((s) => s.id));
  if (rules.maxComponentRun != null && cn > rules.maxComponentRun) fails.push(`${c} ${cn} times in a row from ${cAt} (max ${rules.maxComponentRun})`);
  const stageN = isStage.filter(Boolean).length;
  if (rules.maxStageShare != null && stageN > Math.max(1, Math.floor(rules.maxStageShare * stats.scenes))) fails.push(`the running example (${[...stageSet].join('/')}) in ${stageN} of ${stats.scenes} scenes (max ${Math.round(rules.maxStageShare * 100)}%): carry the example through the key sections and show the real thing in between (photos, footage, a presenter, a chart)`);
  const [sn, sAt] = longestRunOf(isStage.map((x) => (x ? 'y' : 'n')), sb.scenes.map((s) => s.id), 'y');
  if (rules.maxStageRun != null && sn > rules.maxStageRun) fails.push(`the running example ${sn} scenes in a row from ${sAt} (max ${rules.maxStageRun}): break it with a real picture or the presenter`);
  if (rules.maxIconShare != null) {
    const icons = sceneIcons(sb, rules.iconComponents ?? {});
    const use: Record<string, string[]> = {};
    for (const [id, set] of Object.entries(icons)) for (const k of set) (use[k] ??= []).push(id);
    const limit = Math.max(1, Math.floor(rules.maxIconShare * stats.scenes));
    for (const [k, at] of Object.entries(use).sort((a, b) => b[1].length - a[1].length)) {
      if (at.length <= limit) continue;
      const [kind, name] = k.split(/:(.*)/s);
      fails.push(`${kind === 'media' ? `the ${name} photo (and its cutouts)` : `the ${name} icon`} in ${at.length} of ${stats.scenes} scenes (${at.slice(0, 10).join(', ')}${at.length > 10 ? '...' : ''}; max ${limit}, ${Math.round(rules.maxIconShare * 100)}%): a running image wears out; show the idea another way in some (a real object, a number, a person)`);
    }
  }
  const time = timing?.length ? new Map(timing.map((t) => [t.id, t])) : undefined;
  if (rules.hookMediaS != null && sb.scenes.length) {
    const hook = time ? sb.scenes.filter((s) => (time.get(s.id)?.from ?? Infinity) < rules.hookMediaS!) : sb.scenes.slice(0, 2);
    const bare = hook.filter((s) => !mediaRefs({scenes: [s]}).length && !isPresenter(s, rules));
    if (bare.length) fails.push(`hook without real media: ${bare.map((s) => (time ? `${s.id} (from ${secs(time.get(s.id)!.from)})` : s.id)).join(', ')} ${time ? `start${bare.length > 1 ? '' : 's'} in the first ${rules.hookMediaS} s` : `(no timings yet, so the first 2 scenes were checked)`} with no photo, footage, cutout or screenshot and no presenter: open on a real thing (props media src; MediaSplit, FullBleed) or the ${rules.characterComponents[0] ?? 'presenter'}`);
  }
  if (rules.endingNew && sb.scenes.length > 1) {
    const last = sb.scenes[sb.scenes.length - 1];
    const end = time?.get(last.id) ? Math.max(...timing!.map((t) => t.to)) : undefined;
    let first = sb.scenes.length - 1;
    if (end != null) while (first > 1 && (time!.get(sb.scenes[first - 1].id)?.from ?? -1) >= end - 20) first--;
    const ending = sb.scenes.slice(first), before = sb.scenes.slice(0, first);
    const used = new Set(before.flatMap((s) => [s.component, ...mediaRefs({scenes: [s]}).map((r) => r.path)]));
    const fresh = ending.flatMap((s) => [s.component, ...mediaRefs({scenes: [s]}).map((r) => r.path)]).filter((x) => !used.has(x));
    if (!fresh.length) {
      const shown = [...new Set(ending.flatMap((s) => [s.component, ...mediaRefs({scenes: [s]}).map((r) => r.path)]))];
      fails.push(`the ending (${ending.map((s) => s.id).join(', ')}${end != null ? ', the last 20 s' : ''}) only repeats earlier pictures (${shown.join(', ')} all used before): end on something new, a layout or a photo not shown yet (the payoff, the real thing, the viewer's own screen)`);
    }
  }
  if (rules.endingCallback && sb.scenes.length > 2) {
    const last = sb.scenes[sb.scenes.length - 1];
    const end = time?.get(last.id) ? Math.max(...timing!.map((t) => t.to)) : undefined;
    let first = sb.scenes.length - 1;
    if (end != null) while (first > 1 && (time!.get(sb.scenes[first - 1].id)?.from ?? -1) >= end - 20) first--;
    const ending = sb.scenes.slice(first);
    const hookN = Math.max(1, time ? sb.scenes.filter((s) => (time.get(s.id)?.from ?? Infinity) < (rules.hookMediaS ?? 10)).length : 2);
    const hook = sb.scenes.slice(0, Math.min(hookN, first));
    // A cutout of a photo counts as the photo: compare file stems without a -cut / -cutout suffix.
    const stem = (p: string) => p.replace(/^.*\//, '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_](cut|cutout|bg|nobg)$/i, '');
    const hookMedia = new Set(hook.flatMap((s) => mediaRefs({scenes: [s]}).map((r) => stem(r.path))));
    const presenter = hook.some((s) => isPresenter(s, rules));
    const back = ending.some((s) => mediaRefs({scenes: [s]}).some((r) => hookMedia.has(stem(r.path))) || (presenter && isPresenter(s, rules)));
    if (!back && (hookMedia.size || presenter)) {
      const what = [...[...hookMedia].map((m) => `the ${m} photo`), ...(presenter ? [`the ${rules.characterComponents[0] ?? 'presenter'}`] : [])];
      fails.push(`the ending (${ending.map((s) => s.id).join(', ')}) never comes back to the hook (${hook.map((s) => s.id).join(', ')}): close on ${what.slice(0, 3).join(' or ')}, now answered, so the opening question pays off`);
    }
  }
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

/** Advice for the Visuals reviewer: the advisory rules' findings on a storyboard file ([] if none or unreadable). */
export const varietyAdvice = (file: string, rules: VarietyRules): string[] => {
  try { return checkVariety(JSON.parse(readFileSync(file, 'utf8')), rules).advice ?? []; } catch { return []; }
};
