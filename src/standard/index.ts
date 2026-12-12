import type {Standard} from '../schema/channel';

/** Scores measured on a finished render (cli/motion_bench.py, plain and --framing). */
export type StandardScores = {
  longestFrozenS: number; longestGapS: number; sPerBeat: number;
  solidMedian?: number; centreX?: number; centreY?: number;
  margins?: {left: number; right: number; top: number; bottom: number};
  /** Narration words per minute of speech. */
  speechWpm?: number;
};

/** Narration speed from a render plan: words / speaking time, where speaking time is first to last word of each scene. */
export const speechWpm = (plan: {fps: number; scenes: {words: {from: number; to: number}[]}[]}) => {
  let words = 0, frames = 0;
  for (const s of plan.scenes) if (s.words.length) { words += s.words.length; frames += s.words[s.words.length - 1].to - s.words[0].from; }
  return frames > 0 ? Math.round(words / (frames / plan.fps / 60)) : undefined;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const outside = (x: number | undefined, r: readonly [number, number] | undefined) => x != null && r != null && (x < r[0] || x > r[1]);

/** Pass/fail against the channel's standard. Limits the channel leaves out are skipped. */
export const checkScores = (s: Partial<StandardScores>, std: Standard) => {
  const fails: string[] = [];
  const {pace, framing} = std;
  if (s.longestFrozenS != null && s.longestFrozenS > pace.maxFrozenS) fails.push(`still ${s.longestFrozenS}s > ${pace.maxFrozenS}s`);
  if (s.longestGapS != null && s.longestGapS > pace.maxBeatGapS) fails.push(`gap ${s.longestGapS}s > ${pace.maxBeatGapS}s`);
  if (s.speechWpm != null && pace.maxWpm != null && s.speechWpm > pace.maxWpm) fails.push(`narration ${s.speechWpm} wpm > ${pace.maxWpm}`);
  if (outside(s.solidMedian, framing.solid)) fails.push(`solid ${pct(s.solidMedian!)} outside ${pct(framing.solid![0])}-${pct(framing.solid![1])}`);
  if (outside(s.centreX, framing.focalBand)) fails.push(`centre ${pct(s.centreX!)} outside ${pct(framing.focalBand![0])}-${pct(framing.focalBand![1])}`);
  return {ok: fails.length === 0, fails};
};

/** One-line summary for the render log. */
export const describeScores = (s: StandardScores, std: Standard, r: {ok: boolean; fails: string[]}) => {
  const parts = [`still ${s.longestFrozenS}s (max ${std.pace.maxFrozenS}s)`, `gap ${s.longestGapS}s (max ${std.pace.maxBeatGapS}s)`];
  if (s.solidMedian != null) parts.push(`solid ${pct(s.solidMedian)}${std.framing.solid ? ` (${pct(std.framing.solid[0])}-${pct(std.framing.solid[1])})` : ''}`);
  if (s.centreX != null && s.centreY != null) parts.push(`centre ${pct(s.centreX)}, ${pct(s.centreY)}`);
  if (s.speechWpm != null) parts.push(`narration ${s.speechWpm} wpm${std.pace.maxWpm ? ` (max ${std.pace.maxWpm})` : ''}`);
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
