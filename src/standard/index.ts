import {DEFAULT_STANDARD, type Standard} from '../schema/channel';

export {DEFAULT_STANDARD};
export {checkVariety, varietyStats, describeVariety, sectionOf, groundOf, type VarietyResult, type VarietyStats, type VarietyRules} from './variety';

/** Scores measured on a finished render (cli/motion_bench.py, plain and --framing). */
export type StandardScores = {
  longestFrozenS: number; longestGapS: number; sPerBeat: number;
  solidMedian?: number; centreX?: number; centreY?: number;
  margins?: {left: number; right: number; top: number; bottom: number};
  /** Narration words per minute of speech. */
  speechWpm?: number;
  /** Median over sampled frames of the largest content-free tonal panel (share of frame). */
  emptyPanel?: number;
  /** Report only (motion_bench --richness): ground cuts per minute and the longest stretch on one ground, in the render. */
  groundChangesPerMin?: number;
  longestGroundS?: number;
};

/** Narration speed from a render plan: words / speaking time, where speaking time is first to last word of each scene. */
export const speechWpm = (plan: {fps: number; scenes: {words: {from: number; to: number}[]}[]}) => {
  let words = 0, frames = 0;
  for (const s of plan.scenes) if (s.words.length) { words += s.words.length; frames += s.words[s.words.length - 1].to - s.words[0].from; }
  return frames > 0 ? Math.round(words / (frames / plan.fps / 60)) : undefined;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const outside = (x: number | undefined, r: readonly [number, number] | null | undefined) => x != null && r != null && (x < r[0] || x > r[1]);

/** The limits for one frame shape: vertical renders (height > width) use `vertical.framing`; pace is shared. */
export const standardFor = (std: Standard, size?: {width: number; height: number}): Standard =>
  size && size.height > size.width ? {...std, framing: std.vertical.framing} : std;

/** Pass/fail against the channel's resolved standard (platform defaults + channel overrides). Limits set to null are skipped. */
export const checkScores = (s: Partial<StandardScores>, std: Standard) => {
  const fails: string[] = [];
  const {pace, framing} = std;
  if (s.longestFrozenS != null && s.longestFrozenS > pace.maxFrozenS) fails.push(`still ${s.longestFrozenS}s > ${pace.maxFrozenS}s`);
  if (s.longestGapS != null && s.longestGapS > pace.maxBeatGapS) fails.push(`gap ${s.longestGapS}s > ${pace.maxBeatGapS}s`);
  if (s.speechWpm != null && pace.maxWpm != null && s.speechWpm > pace.maxWpm) fails.push(`narration ${s.speechWpm} wpm > ${pace.maxWpm}`);
  if (outside(s.solidMedian, framing.solid)) fails.push(`solid ${pct(s.solidMedian!)} outside ${pct(framing.solid![0])}-${pct(framing.solid![1])}`);
  if (s.emptyPanel != null && std.maxEmptyPanel != null && s.emptyPanel > std.maxEmptyPanel) fails.push(`empty panel ${pct(s.emptyPanel)} > ${pct(std.maxEmptyPanel)} (decoration that frames nothing)`);
  if (outside(s.centreX, framing.focalBand)) fails.push(`centre ${pct(s.centreX!)} outside ${pct(framing.focalBand![0])}-${pct(framing.focalBand![1])}`);
  return {ok: fails.length === 0, fails};
};

/** One-line summary for the render log. */
export const describeScores = (s: StandardScores, std: Standard, r: {ok: boolean; fails: string[]}) => {
  const parts = [`still ${s.longestFrozenS}s (max ${std.pace.maxFrozenS}s)`, `gap ${s.longestGapS}s (max ${std.pace.maxBeatGapS}s)`];
  if (s.solidMedian != null) parts.push(`solid ${pct(s.solidMedian)}${std.framing.solid ? ` (${pct(std.framing.solid[0])}-${pct(std.framing.solid[1])})` : ''}`);
  if (s.centreX != null && s.centreY != null) parts.push(`centre ${pct(s.centreX)}, ${pct(s.centreY)}`);
  if (s.groundChangesPerMin != null) parts.push(`grounds ${s.groundChangesPerMin}/min, longest ${s.longestGroundS ?? '?'} s`);
  if (s.emptyPanel != null) parts.push(`empty panel ${pct(s.emptyPanel)}${std.maxEmptyPanel != null ? ` (max ${pct(std.maxEmptyPanel)})` : ''}`);
  if (s.speechWpm != null) parts.push(`narration ${s.speechWpm} wpm${std.pace.maxWpm != null ? ` (max ${std.pace.maxWpm})` : ''}`);
  if (s.margins) parts.push(`margins l/r/t/b ${[s.margins.left, s.margins.right, s.margins.top, s.margins.bottom].map(pct).join('/')}`);
  return `standard v${std.version}: ${parts.join(' · ')}  ${r.ok ? 'PASS' : 'FAIL: ' + r.fails.join('; ')}`;
};

/** Write a render's scores into a review manifest (steps[id=render].standard[mode]); returns the updated object or null. */
export const withReviewScores = (man: {steps?: {id: string; standard?: Record<string, unknown>}[]; updated?: string}, mode: string, entry: {version: string; ok: boolean; fails: string[]; scores: StandardScores; checkedAt: string}) => {
  const step = man.steps?.find((s) => s.id === 'render');
  if (!step) return null;
  step.standard = {...(step.standard ?? {}), [mode]: entry};
  man.updated = entry.checkedAt.slice(0, 10);
  return man;
};

/** Keys where a resolved standard differs from the platform default, e.g. ['pace.maxFrozenS']. Empty = pure default. */
export const standardOverrides = (std: Standard): string[] => {
  const d = DEFAULT_STANDARD;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const out: string[] = [];
  if (std.version !== d.version) out.push('version');
  for (const k of ['maxFrozenS', 'maxBeatGapS', 'maxWpm'] as const) if (std.pace[k] !== d.pace[k]) out.push(`pace.${k}`);
  for (const k of ['solid', 'focalBand'] as const) if (!same(std.framing[k], d.framing[k])) out.push(`framing.${k}`);
  if (std.maxEmptyPanel !== d.maxEmptyPanel) out.push('maxEmptyPanel');
  for (const k of Object.keys(d.variety) as (keyof typeof d.variety)[]) if (!same(std.variety[k], d.variety[k])) out.push(`variety.${k}`);
  for (const k of ['solid', 'focalBand'] as const) if (!same(std.vertical.framing[k], d.vertical.framing[k])) out.push(`vertical.framing.${k}`);
  return out;
};

/** One line for `vp channel`: the limits a render is held to and where they come from. */
export const describeStandard = (std: Standard) => {
  const r = (x: readonly [number, number] | null) => (x ? `${pct(x[0])}-${pct(x[1])}` : 'not checked');
  const o = standardOverrides(std);
  return `standard v${std.version}: still <= ${std.pace.maxFrozenS}s, gap <= ${std.pace.maxBeatGapS}s, narration <= ${std.pace.maxWpm ?? 'any'} wpm, solid ${r(std.framing.solid)}, centre ${r(std.framing.focalBand)}; vertical solid ${r(std.vertical.framing.solid)}, centre ${r(std.vertical.framing.focalBand)} (platform default${o.length ? `; channel overrides ${o.join(', ')}` : ''})`;
};
