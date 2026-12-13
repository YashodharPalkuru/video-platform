/**
 * Motion accuracy and variety, measured on the render (`vp film`, docs/standard.md §14).
 *
 * The storyboard declares when things move (scene `motion.beats` and meaning-driven `acts`, each tied to a spoken word
 * or marker). cli/film_measure.py finds what actually moved: onsets (a sample where clearly more of the frame changes
 * than just before) and events (runs of change, classed by shape: swap, build, travel, local, ambient). Here the two
 * are compared:
 *  - on time: a declared beat has an onset within [-0.3 s, +0.5 s] of its time;
 *  - unmotivated: an onset with no declared beat or scene start within 0.6 s (the picture moves for no word);
 *  - variety: how many kinds of motion the render shows and how much one kind dominates;
 *  - ambient: share of the video spent in motion that lasts seconds on end (drift, looping packets) - not a beat.
 */

export type MotionEvent = {start: number; end: number; peak: number; union: number; travel: number; kind: 'swap' | 'build' | 'travel' | 'local' | 'ambient'};
export type MotionTrack = {fps: number; events: MotionEvent[]; onsets: {t: number; area: number}[]};
export type DeclaredBeat = {t: number; scene: string; type?: string; what?: string};

type PlanWord = {text?: string; word?: string; from: number; to?: number};
type PlanScene = {id: string; from: number; durationInFrames: number; markers?: Record<string, number>; words?: PlanWord[];
  motion?: {beats?: {at?: unknown; type?: string; what?: string}[]}};
type PlanLike = {fps: number; scenes: PlanScene[]};
type BoardLike = {scenes: {id: string; acts?: {at?: unknown; means?: string; what?: string}[]}[]};

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Seconds from the scene start for a time reference: seconds, "@marker±s", "end-s", or an act cue "~word#n±s". */
export function resolveAt(at: unknown, s: PlanScene, fps: number): number | null {
  if (typeof at === 'number') return at;
  if (typeof at !== 'string') return null;
  const off = (rest: string) => (rest ? Number(rest.replace(/\s/g, '')) || 0 : 0);
  let m = /^@([\w-]+)\s*([+-]\s*[\d.]+)?$/.exec(at);
  if (m) { const f = s.markers?.[m[1]]; return f == null ? null : f / fps + off(m[2] ?? ''); }
  m = /^end\s*([+-]\s*[\d.]+)?$/.exec(at);
  if (m) return s.durationInFrames / fps + off(m[1] ?? '');
  m = /^~([^#+\-\s]+)(?:#(\d+))?\s*([+-]\s*[\d.]+)?$/u.exec(at);
  if (m) {
    const want = norm(m[1]), n = Number(m[2] ?? 1);
    const hits = (s.words ?? []).filter((w) => norm(w.text ?? w.word ?? '') === want);
    const w = hits[n - 1];
    return w ? w.from / fps + off(m[3] ?? '') : null;
  }
  return null;
}

/** Every declared beat in absolute seconds (scene beats and acts), plus how many could not be resolved. */
export function declaredBeats(plan: PlanLike, sb?: BoardLike): {beats: DeclaredBeat[]; unresolved: number; sceneStarts: number[]} {
  const beats: DeclaredBeat[] = []; let unresolved = 0;
  const acts = new Map((sb?.scenes ?? []).map((s) => [s.id, s.acts ?? []]));
  for (const s of plan.scenes) {
    const base = s.from / plan.fps;
    for (const b of s.motion?.beats ?? []) {
      const t = resolveAt(b.at, s, plan.fps);
      if (t == null) unresolved++; else beats.push({t: base + t, scene: s.id, type: b.type, what: b.what});
    }
    for (const a of acts.get(s.id) ?? []) {
      const t = resolveAt(a.at, s, plan.fps);
      if (t == null) unresolved++; else beats.push({t: base + t, scene: s.id, type: a.means, what: a.what});
    }
  }
  return {beats: beats.sort((a, b) => a.t - b.t), unresolved, sceneStarts: plan.scenes.map((s) => s.from / plan.fps)};
}

export type MotionStats = {
  declared: number; onTime: number; onTimeShare: number | null; late: DeclaredBeat[];
  onsets: number; unmotivated: number[]; unmotivatedPerMin: number;
  kinds: Record<string, number>; kindCount: number; maxKindShare: number; ambientShare: number;
};

export function motionStats(track: MotionTrack, decl: {beats: DeclaredBeat[]; sceneStarts: number[]}, duration: number): MotionStats {
  const on = (t: number) => track.onsets.some((o) => o.t >= t - 0.3 && o.t <= t + 0.5);
  const hit = decl.beats.filter((b) => on(b.t));
  const anchors = [...decl.beats.map((b) => b.t), ...decl.sceneStarts];
  const unmotivated = track.onsets.filter((o) => o.t > 0.5 && !anchors.some((t) => Math.abs(o.t - t) <= 0.6)).map((o) => o.t);
  const beatsOnly = track.events.filter((e) => e.kind !== 'ambient');
  const kinds: Record<string, number> = {};
  for (const e of beatsOnly) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
  const ambient = track.events.filter((e) => e.kind === 'ambient').reduce((a, e) => a + (e.end - e.start), 0);
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return {
    declared: decl.beats.length, onTime: hit.length, onTimeShare: decl.beats.length ? r2(hit.length / decl.beats.length) : null,
    late: decl.beats.filter((b) => !on(b.t)),
    onsets: track.onsets.length, unmotivated, unmotivatedPerMin: r2(unmotivated.length / Math.max(duration / 60, 1 / 60)),
    kinds, kindCount: Object.keys(kinds).length,
    maxKindShare: beatsOnly.length ? r2(Math.max(...Object.values(kinds)) / beatsOnly.length) : 0,
    ambientShare: r2(ambient / Math.max(duration, 1)),
  };
}

export type MotionLimits = {minOnTimeShare: number | null; maxUnmotivatedPerMin: number | null; minMotionKinds: number | null; maxKindShare: number | null; maxAmbientShare: number | null};
/** Defaults (v1.5, first set; tuned in the reel loop). */
export const MOTION_DEFAULTS: MotionLimits = {minOnTimeShare: 0.8, maxUnmotivatedPerMin: 4, minMotionKinds: 3, maxKindShare: 0.6, maxAmbientShare: 0.25};

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function motionChecks(m: MotionStats, lim: Partial<MotionLimits> = MOTION_DEFAULTS) {
  const L = {...MOTION_DEFAULTS, ...lim};
  const out: {key: string; label: string; value: number | null; want: string; ok: boolean; fix: string}[] = [];
  if (L.minOnTimeShare != null && m.onTimeShare != null) out.push({key: 'beatsOnTime', label: 'Declared moves that land on their word', value: m.onTimeShare, want: `>= ${L.minOnTimeShare}`,
    ok: m.onTimeShare >= L.minOnTimeShare,
    fix: `Visuals/kit: these moves do not show on screen within 0.5 s of their word: ${m.late.slice(0, 5).map((b) => `${b.scene} ${b.type ?? ''} at ${mmss(b.t)} ("${b.what ?? ''}")`).join('; ')}. Make the move big enough to see (1%+ of the frame) and tie it to the word, or drop the beat`});
  if (L.maxUnmotivatedPerMin != null) out.push({key: 'unmotivatedPerMin', label: 'Moves with no word behind them, a minute', value: m.unmotivatedPerMin, want: `<= ${L.maxUnmotivatedPerMin}`,
    ok: m.unmotivatedPerMin <= L.maxUnmotivatedPerMin,
    fix: `Kit/Visuals: the picture moves where the storyboard declares nothing, at ${m.unmotivated.slice(0, 6).map(mmss).join(', ')}: remove timers, label swaps and loops, or declare the beat on its word`});
  if (L.minMotionKinds != null) out.push({key: 'motionKinds', label: 'Kinds of motion on screen (swap, build, travel, local)', value: m.kindCount, want: `>= ${L.minMotionKinds}`,
    ok: m.kindCount >= L.minMotionKinds,
    fix: `Visuals: the render only shows ${Object.keys(m.kinds).join(', ') || 'no'} motion; let things draw or fill (build), move from A to B (travel) and change in place (local), not only cut`});
  if (L.maxKindShare != null) out.push({key: 'maxKindShare', label: 'Share of the most used kind of motion', value: m.maxKindShare, want: `<= ${L.maxKindShare}`,
    ok: m.maxKindShare <= L.maxKindShare,
    fix: `Visuals: one kind of motion dominates (${Object.entries(m.kinds).map(([k, n]) => `${k} ${n}`).join(', ')}); vary how ideas arrive`});
  if (L.maxAmbientShare != null) out.push({key: 'ambientShare', label: 'Share of time in looping or drifting motion', value: m.ambientShare, want: `<= ${L.maxAmbientShare}`,
    ok: m.ambientShare <= L.maxAmbientShare,
    fix: 'Kit: motion that runs for seconds on end (looping packets, drift, pulses) hides the real moves; stop it once its point is made'});
  return out;
}
