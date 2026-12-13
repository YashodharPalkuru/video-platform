/**
 * Meaning-driven motion in the storyboard renderer. Pure: no fs.
 *
 * Scenes with `acts` that follow each other form one run: the storyboard `cast` is drawn once and moved by the
 * video-core grammar (meaning/), so objects carry across the cuts. vp renders scenes one by one, so each scene of a run
 * gets `props.stage` = the whole run (cast, every scene's words/markers/acts in seconds, when each scene's voice starts)
 * plus its own index; video-core's MeaningStage draws that scene at the right point of the run.
 *
 * checkActs is the early gate on the storyboard: every actor is in the cast, every cue resolves against the voice
 * (draft voice or estimate), voiced scenes tie acts to words or markers (no labels swapping on a timer), and one focus
 * at a time.
 */
import type {PlannedScene} from './plan';
import {MEANINGS, type Act, type CastMember, type Storyboard} from '../schema/storyboard';

/** Seconds of lead-in each meaning needs before its hit, and settle after (kept in step with video-core GRAMMAR). */
export const MEANING_TIMING: Record<(typeof MEANINGS)[number], {lead: number; settle: number}> = {
  reveal: {lead: 0.3, settle: 0.35}, hide: {lead: 0.2, settle: 0.3}, grow: {lead: 0.3, settle: 0.4}, shrink: {lead: 0.3, settle: 0.4},
  count: {lead: 0.2, settle: 0.6}, become: {lead: 0.4, settle: 0.4}, travel: {lead: 0.5, settle: 0.3}, join: {lead: 0.45, settle: 0.25},
  break: {lead: 0.25, settle: 0.6}, hold: {lead: 0.3, settle: 0.5}, stall: {lead: 0.3, settle: 0.6}, cause: {lead: 0.35, settle: 0.45},
  point: {lead: 0.2, settle: 0.3},
};
/** Two focus acts closer than this (windows overlapping by more) compete for the eye. Same as video-core MIN_FOCUS_GAP. */
export const MIN_FOCUS_GAP = 0.15;

type Word = {text: string; start: number; end: number};
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** A cue in seconds from the scene's voice start, or the reason it does not resolve. */
export const resolveCue = (at: Act['at'], words: Word[], markers: Record<string, number>): {t: number} | {error: string} => {
  if (typeof at === 'number') return {t: at};
  const m = /^([@~])([^#]+?)(?:#(\d+))?([+-]\d+(?:\.\d+)?)?$/.exec(at);
  if (!m) return {error: `bad cue "${at}"`};
  const shift = m[4] ? Number(m[4]) : 0;
  if (m[1] === '@') return m[2] in markers ? {t: markers[m[2]] + shift} : {error: `no marker {#${m[2]}} in the narration`};
  const want = norm(m[2]); let seen = 0;
  for (const w of words) if (norm(w.text).startsWith(want) && ++seen === Number(m[3] ?? 1)) return {t: w.start + shift};
  return {error: `"${m[2]}"${m[3] ? ` #${m[3]}` : ''} is not said in this scene`};
};

export type StageScene = {id: string; duration: number; words: Word[]; markers: Record<string, number>; acts: Act[]; place?: Record<string, Record<string, number>>; exit?: string[]; ground?: string};
export type StageRun = {cast: Record<string, CastMember>; scenes: StageScene[]; offsets: number[]};
/** What a scene of a run receives as `props.stage`. */
export type StageProp = StageRun & {scene: number; lead: number};

const hasActs = (s: {acts?: unknown[]}) => Array.isArray(s.acts) && s.acts.length > 0;

/** Runs of consecutive scenes with acts, as scene indexes. */
export const stageRuns = (scenes: {acts?: unknown[]}[]): number[][] => {
  const runs: number[][] = []; let cur: number[] = [];
  scenes.forEach((s, i) => { if (hasActs(s)) cur.push(i); else if (cur.length) { runs.push(cur); cur = []; } });
  if (cur.length) runs.push(cur);
  return runs;
};

/** Seconds of the scene's voice, words and markers measured from the voice start (plan stores frames within the scene). */
const voiceOf = (p: PlannedScene, fps: number) => {
  const pre = p.audio?.startFrame ?? (p.words[0] ? Math.min(p.words[0].from, ...Object.values(p.markers)) : 0);
  const words = p.words.map((w) => ({text: w.text, start: (w.from - pre) / fps, end: (w.to - pre) / fps}));
  const markers = Object.fromEntries(Object.entries(p.markers).map(([k, f]) => [k, (f - pre) / fps]));
  const end = words.length ? words[words.length - 1].end : 0;
  return {pre, words, markers, duration: Math.max(end, (p.durationInFrames - pre) / fps * 0 + end) || (p.durationInFrames - pre) / fps};
};

/**
 * Give every scene of every run its `props.stage`. Mutates and returns the planned scenes. `sb.scenes[i]` must be the
 * storyboard scene of `planned[i]` (plan keeps the order).
 */
export const attachStage = (planned: PlannedScene[], sb: Pick<Storyboard, 'cast' | 'scenes'>, fps: number): PlannedScene[] => {
  if (!sb.cast) return planned;
  const byId = new Map(sb.scenes.map((s) => [s.id, s]));
  const src = planned.map((p) => byId.get(p.id) ?? {acts: undefined});
  for (const run of stageRuns(src)) {
    const t0 = planned[run[0]].from;
    const scenes: StageScene[] = []; const offsets: number[] = []; const leads: number[] = [];
    for (const i of run) {
      const p = planned[i]; const s = byId.get(p.id)!; const v = voiceOf(p, fps);
      scenes.push({id: p.id, duration: v.duration, words: v.words, markers: v.markers, acts: s.acts ?? [], ...(s.place ? {place: s.place} : {}), ...(s.exit ? {exit: s.exit} : {}), ground: p.ground});
      offsets.push((p.from - t0 + v.pre) / fps); leads.push(v.pre / fps);
    }
    run.forEach((i, k) => { planned[i].props = {...planned[i].props, stage: {cast: sb.cast!, scenes, offsets, scene: k, lead: leads[k]} satisfies StageProp}; });
  }
  return planned;
};

export type ActsReport = {ok: boolean; fails: string[]; warnings: string[]; scenes: string[]; runs: number; acts: number};

/**
 * Early check of cast and acts against the plan's voice timing (draft voice or estimate). `fileExists` checks a
 * cast photo's src under public/. Fails say what to change and in which scene.
 */
export const checkActs = (planned: PlannedScene[], sb: Pick<Storyboard, 'cast' | 'scenes'>, fps: number, fileExists: (src: string) => boolean = () => true): ActsReport => {
  const fails: string[] = []; const warnings: string[] = []; const bad = new Set<string>();
  const cast = sb.cast ?? {};
  const byId = new Map(sb.scenes.map((s) => [s.id, s]));
  const fail = (scene: string, msg: string) => { fails.push(`${scene}: ${msg}`); bad.add(scene); };
  let count = 0;
  const used = new Set<string>();
  for (const [id, m] of Object.entries(cast)) {
    if ((m.kind === 'photo' || m.kind === 'cutout') && !m.media) fails.push(`cast ${id}: a ${m.kind} needs media {src, w, h}`);
    if (m.media && !fileExists(m.media.src)) fails.push(`cast ${id}: ${m.media.src} is not in public/ (pick it in the Media step)`);
    if (m.between) for (const b of m.between) if (!cast[b]) fails.push(`cast ${id}: between "${b}" is not in the cast`);
  }
  const runs = stageRuns(planned.map((p) => byId.get(p.id) ?? {}));
  for (const run of runs) {
    type Hit = {scene: string; i: number; start: number; end: number; ambient: boolean; label: string};
    const hits: Hit[] = [];
    const t0 = planned[run[0]].from;
    for (const i of run) {
      const p = planned[i]; const s = byId.get(p.id)!; const v = voiceOf(p, fps);
      const voiced = v.words.length > 0;
      const off = (p.from - t0 + v.pre) / fps;
      (s.acts ?? []).forEach((a, k) => {
        count++;
        const label = `act ${k + 1} (${a.means} ${Array.isArray(a.actor) ? a.actor.join('+') : a.actor})`;
        for (const id of [...(Array.isArray(a.actor) ? a.actor : [a.actor]), ...Object.keys(a.toBy ?? {}), ...(a.effect ? (Array.isArray(a.effect) ? a.effect : [a.effect]).map((e) => e.actor) : [])]) {
          used.add(id);
          if (!cast[id]) fail(p.id, `${label}: "${id}" is not in the cast`);
        }
        if (a.effect && a.means !== 'cause') warnings.push(`${p.id}: ${label}: effect only plays on a cause`);
        if (voiced && typeof a.at === 'number') fail(p.id, `${label}: tie it to the word or {#marker} it shows ("~word" or "@marker"), not a time; motion on a timer is what reads as random`);
        const r = resolveCue(a.at, v.words, v.markers);
        if ('error' in r) { fail(p.id, `${label}: ${r.error}`); return; }
        if (r.t < -0.3 || r.t > v.duration + 0.5) fail(p.id, `${label}: at ${r.t.toFixed(2)} s is outside the scene's voice (0-${v.duration.toFixed(1)} s)`);
        const g = MEANING_TIMING[a.means]; const hit = off + r.t;
        hits.push({scene: p.id, i: k, start: hit - g.lead, end: hit + g.settle, ambient: !!a.ambient, label});
      });
      for (const id of [...Object.keys(s.place ?? {}), ...(s.exit ?? [])]) if (!cast[id]) fail(p.id, `place/exit "${id}" is not in the cast`);
    }
    hits.sort((a, b) => a.start - b.start);
    let last: Hit | null = null;
    for (const h of hits) {
      if (h.ambient) continue;
      if (last && last.end - h.start > MIN_FOCUS_GAP) fail(h.scene, `${h.label} starts while ${last.scene} ${last.label} is still playing (${(last.end - h.start).toFixed(2)} s overlap): one focus at a time, move it to a later word or mark it ambient`);
      else last = h;
    }
  }
  for (const id of Object.keys(cast)) if (!used.has(id) && (cast[id].props.o ?? 0) === 0) warnings.push(`cast ${id}: never acted on and starts hidden, so it never shows`);
  return {ok: fails.length === 0, fails, warnings, scenes: [...bad], runs: runs.length, acts: count};
};
