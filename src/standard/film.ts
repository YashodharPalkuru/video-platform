/**
 * Film measures against a reference video: how often the picture changes, how calm it is between changes, and whether
 * sound sits under the voice. Pure (no fs, no ffmpeg); cli/film.ts measures with cli/film_measure.py and calls `judgeFilm`.
 *
 * Why these: a 13 Dec 2026 draft passed every pace gate yet read as "nervous and silent". Measured the same way, the
 * first channel's reference explainer changed the picture 8.5 times a minute, was calm between changes (90th/50th
 * percentile motion 4.3x) and kept a bed under the voice (quiet floor ~9 dB below the median); the draft changed 6.2
 * times a minute, pulsed all the time (2.4x) and dropped to digital silence (8.7 s). The defaults below sit around that
 * reference; a channel names its own (channel.yaml standard.film.reference, measured with this same code).
 * docs/standard.md §14.
 */

export type FilmMeasures = {
  duration: number;
  picture: {seconds: number; bigChangesPerMin: number; restShare: number; motionP50: number; motionP90: number;
    motionContrast: number | null; longestHoldS: number; colourShare: number; bigAt?: number[]};
  sound: {longestSilenceS: number; silences: [number, number][]; silenceShare: number; floorGapDb: number;
    integratedLufs: number | null; loudnessRangeLu: number | null};
};

/** On-screen text read by macOS Vision on one frame every 2 s (vp film --text). h = line height as a share of the frame. */
export type FilmText = {frames: number; framesWithText: number; medianLines: number; p90Lines: number; lines: number; smallShare: number; smallest: {h: number; text: string; t: number}[]};

export const textStats = (frames: {t: number; lines: {text: string; h: number}[]}[], small: number): FilmText => {
  const withText = frames.filter((f) => f.lines.length);
  const counts = withText.map((f) => f.lines.length).sort((a, b) => a - b);
  const all = frames.flatMap((f) => f.lines.map((l) => ({...l, t: f.t})));
  const q = (p: number) => (counts.length ? counts[Math.min(counts.length - 1, Math.floor(counts.length * p))] : 0);
  return {frames: frames.length, framesWithText: withText.length, medianLines: q(0.5), p90Lines: q(0.9), lines: all.length,
    smallShare: all.length ? Math.round((all.filter((l) => l.h < small).length / all.length) * 100) / 100 : 0,
    smallest: all.sort((a, b) => a.h - b.h).slice(0, 5).map((l) => ({h: Math.round(l.h * 1000) / 1000, text: l.text, t: l.t}))};
};

export type FilmReference = {
  name: string; url: string; measuredAt: string;
  picture: {bigChangesPerMin: number; restShare: number; motionP50: number; motionP90: number; motionContrast: number; longestHoldS: number; colourShare: number};
  sound: {floorGapDb: number; longestSilenceS: number};
};

export type FilmLimits = {
  minBigChangesPerMin: number; maxBigChangesPerMin: number;
  minMotionContrast: number;      // calm between changes: p90/p50 of the 1 s picture differences
  maxMotionP50: number;           // the "never still" floor: high = everything keeps pulsing
  maxSilenceS: number;            // no dead air
  maxFloorGapDb: number;          // a bed under the voice: the quiet 10% sits within this many dB of the median
  maxLoudnessRangeLu?: number | null; minLoudnessRangeLu?: number | null;
  /** Text lines shorter than this share of frame height are hard to read on a phone (3% = 32 px at 1080p). */
  smallText: number;
  /** Most text lines allowed under `smallText`, as a share of all lines read. */
  maxSmallTextShare: number;
};

/** Defaults: the reference with room either side; tuned on the test reel (qbe-reel). */
export const FILM_DEFAULTS: FilmLimits = {
  minBigChangesPerMin: 7, maxBigChangesPerMin: 16,
  minMotionContrast: 3, maxMotionP50: 9,
  maxSilenceS: 1.2, maxFloorGapDb: 18,
  minLoudnessRangeLu: 3, maxLoudnessRangeLu: 12,
  smallText: 0.03, maxSmallTextShare: 0.1,
};

export type FilmCheck = {key: string; label: string; value: number | null; want: string; ref?: string; ok: boolean; fix: string};

export function judgeFilm(m: FilmMeasures & {text?: FilmText}, lim: FilmLimits = FILM_DEFAULTS, ref?: FilmReference): {ok: boolean; checks: FilmCheck[]} {
  const p = m.picture, s = m.sound;
  const at = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
  const checks: FilmCheck[] = [
    {key: 'bigChangesPerMin', label: 'New pictures a minute', value: p.bigChangesPerMin, want: `${lim.minBigChangesPerMin}-${lim.maxBigChangesPerMin}`, ref: ref && String(ref.picture.bigChangesPerMin),
      ok: p.bigChangesPerMin >= lim.minBigChangesPerMin && p.bigChangesPerMin <= lim.maxBigChangesPerMin,
      fix: p.bigChangesPerMin < lim.minBigChangesPerMin ? 'Visuals: change the picture when the idea changes (a new object, a cut, a reveal), not more small motion' : 'Visuals: too many cuts; let one picture build across lines'},
    {key: 'motionContrast', label: 'Calm between changes (p90 / p50 motion)', value: p.motionContrast, want: `>= ${lim.minMotionContrast}`, ref: ref && String(ref.picture.motionContrast),
      ok: (p.motionContrast ?? 99) >= lim.minMotionContrast, fix: 'Kit/Visuals: remove filler motion (camera pulse, pill flips, timers); keep motion for meaning so big changes stand out'},
    {key: 'motionP50', label: 'Typical motion between changes', value: p.motionP50, want: `<= ${lim.maxMotionP50}`, ref: ref && String(ref.picture.motionP50),
      ok: p.motionP50 <= lim.maxMotionP50, fix: 'Kit: the frame never settles; slow the ambient drift and drop repeating zooms'},
    {key: 'longestSilenceS', label: 'Longest dead air', value: s.longestSilenceS, want: `<= ${lim.maxSilenceS} s`, ref: ref && String(ref.sound.longestSilenceS),
      ok: s.longestSilenceS <= lim.maxSilenceS, fix: `Voice/Sound: silence at ${s.silences.slice(0, 3).map(([t, d]) => `${at(t)} (${d} s)`).join(', ')}; close the gap in the timeline or score it with music/sfx`},
    {key: 'floorGapDb', label: 'Bed under the voice (median minus quiet 10%, dB)', value: s.floorGapDb, want: `<= ${lim.maxFloorGapDb}`, ref: ref && String(ref.sound.floorGapDb),
      ok: s.floorGapDb <= lim.maxFloorGapDb, fix: 'Sound: add a music bed ducked under the voice (it fills the pauses)'},
  ];
  if (lim.minLoudnessRangeLu != null && s.loudnessRangeLu != null)
    checks.push({key: 'loudnessRangeLu', label: 'Loudness range (LU)', value: s.loudnessRangeLu, want: `${lim.minLoudnessRangeLu}-${lim.maxLoudnessRangeLu ?? '∞'}`,
      ok: s.loudnessRangeLu >= lim.minLoudnessRangeLu && (lim.maxLoudnessRangeLu == null || s.loudnessRangeLu <= lim.maxLoudnessRangeLu),
      fix: 'Sound: flat; give section changes a sting and let music swell at turns'});
  if (m.text && m.text.lines) checks.push({key: 'smallTextShare', label: `Text lines under ${Math.round(lim.smallText * 100)}% of frame height`, value: m.text.smallShare, want: `<= ${lim.maxSmallTextShare}`,
    ok: m.text.smallShare <= lim.maxSmallTextShare,
    fix: `Visuals/kit: small text is unreadable on a phone (smallest: ${m.text.smallest.slice(0, 3).map((l) => `"${l.text}" at ${at(l.t)}`).join(', ')}). Drop source lines and monospace captions from the frame, or set them at ${Math.round(lim.smallText * 100)}%+`});
  return {ok: checks.every((c) => c.ok), checks};
}

export const filmTable = (checks: FilmCheck[], refName = 'Reference') => [`| Measure | Ours | Want | ${refName} |`, '|---|---|---|---|',
  ...checks.map((c) => `| ${c.ok ? '✓' : '✗'} ${c.label} | ${c.value ?? '-'} | ${c.want} | ${c.ref ?? '-'} |`)].join('\n');

export const FILM_AREAS = ['hook', 'picture variety', 'motion that means something', 'real media', 'text and legibility', 'sound', 'presenter or running example', 'ending', 'overall'] as const;

export const filmBrief = (o: {seconds: number; frames: string; sheet: string; video: string; scratch: string; narration: string; table: string; anchor: string}) => `You are a strict video critic. Score a ${o.seconds}-second explainer draft against a reference video. Be blunt; do not be generous, and do not be harsh to seem rigorous.

The reference (it scores 9/10 on every area), as the channel describes it:
${o.anchor}

The draft: frames ${o.frames}/t001.png ... (one per second), overview sheet ${o.sheet}, video file ${o.video} (ffmpeg is available; write extra frames under ${o.scratch}/; sample 4 frames a second where motion matters).
You cannot hear it. Its sound, measured the same way as the reference:
${o.table}

Narration: "${o.narration}"

Report, under 700 words:
1. A score /10 for each of: ${FILM_AREAS.join(', ')} (the reference is 9 on each).
2. The 6 worst problems: time | what a viewer sees | why it is below the reference | the fix.
3. The 3 best moments (time).
End with one line of JSON: {"scores": {"hook": n, ...}} using exactly those area names.
`;
