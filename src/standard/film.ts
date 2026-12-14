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

import {FLAT_STD, at, emptyRuns, type FrameText} from './frames';

export type FilmMeasures = {
  duration: number;
  /** Start of the measured clip in the video, seconds (vp film --from). */
  from?: number;
  picture: {seconds: number; bigChangesPerMin: number; restShare: number; motionP50: number; motionP90: number;
    motionContrast: number | null; longestHoldS: number; colourShare: number; bigAt?: number[];
    /** Luminance std dev of 32x18 frames at `fps` (empty-frame detection, src/standard/frames.ts). */
    flat?: {fps: number; std: number[]}};
  sound: {longestSilenceS: number; silences: [number, number][]; silenceShare: number; floorGapDb: number;
    integratedLufs: number | null; loudnessRangeLu: number | null};
};

/** On-screen text read by macOS Vision on one frame every 2 s (vp film --text). h = line height as a share of the frame. */
export type FilmText = {frames: number; framesWithText: number; medianLines: number; p90Lines: number; lines: number; smallShare: number; smallest: {h: number; text: string; t: number}[]}
  & Partial<FrameText>;

export const textStats = (frames: {t: number; lines: {text: string; h: number}[]}[], small: number): FilmText => {
  const withText = frames.filter((f) => f.lines.length);
  const counts = withText.map((f) => f.lines.length).sort((a, b) => a - b);
  const all = frames.flatMap((f) => f.lines.map((l) => ({...l, t: f.t})));
  const q = (p: number) => (counts.length ? counts[Math.min(counts.length - 1, Math.floor(counts.length * p))] : 0);
  return {frames: frames.length, framesWithText: withText.length, medianLines: q(0.5), p90Lines: q(0.9), lines: all.length,
    // Lines under half the limit are screenshot body text (texture inside a browser frame), not captions: not counted.
    smallShare: all.length ? Math.round((all.filter((l) => l.h < small && l.h >= small / 2).length / all.length) * 100) / 100 : 0,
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
  /**
   * Hero media (vp stills): a scene "shows a real object big" when real media (photo, cutout, footage) covers at least
   * heroMediaArea of its settled frame; at least minHeroMediaShare of scenes must. null = off. The reference makes its
   * photoreal objects the picture (an engine cutout, a chip); the test reels' small grey photo cards scored 3-5/10.
   */
  heroMediaArea?: number | null; minHeroMediaShare?: number | null;
  /** Text layers (size classes: line heights within 25% = one layer) a frame may show. null = off. */
  maxTextLayers?: number | null;
  /** Share of frames with text allowed to show more than `maxTextLayers` layers. */
  maxLayerFrameShare?: number | null;
  /** Text lines whose boxes overlap (> 10% of the smaller box) allowed in the whole video. null = off. */
  maxCollisions?: number | null;
  /** Longest run of empty frames (a plain ground, no text) allowed, seconds. null = off. */
  maxEmptyRunS?: number | null;
  /** 32x18 luminance std dev under which a frame is a plain ground. */
  flatStd?: number | null;
};

/** Defaults: the reference with room either side; tuned on the test reel (qbe-reel). */
export const FILM_DEFAULTS: FilmLimits = {
  minBigChangesPerMin: 7, maxBigChangesPerMin: 16,
  minMotionContrast: 3, maxMotionP50: 9,
  maxSilenceS: 1.2, maxFloorGapDb: 18,
  minLoudnessRangeLu: 3, maxLoudnessRangeLu: 12,
  smallText: 0.03, maxSmallTextShare: 0.1,
  heroMediaArea: 0.15, minHeroMediaShare: 0.25,
  maxTextLayers: 2, maxLayerFrameShare: 0.2, maxCollisions: 0, maxEmptyRunS: 1, flatStd: FLAT_STD,
};

export type FilmCheck = {key: string; label: string; value: number | null; want: string; ref?: string; ok: boolean; fix: string};

export function judgeFilm(m: FilmMeasures & {text?: FilmText}, lim: FilmLimits = FILM_DEFAULTS, ref?: FilmReference): {ok: boolean; checks: FilmCheck[]} {
  const p = m.picture, s = m.sound;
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
  checks.push(...textChecks(m.text, lim), ...frameChecks(m, lim, false));
  return {ok: checks.every((c) => c.ok), checks};
}

/** Small text, text layers and collisions: the checks that need only the text read off frames (film and stills share them). */
export function textChecks(t: FilmText | undefined, lim: FilmLimits): FilmCheck[] {
  const checks: FilmCheck[] = [];
  if (t && t.lines) checks.push({key: 'smallTextShare', label: `Text lines under ${Math.round(lim.smallText * 100)}% of frame height`, value: t.smallShare, want: `<= ${lim.maxSmallTextShare}`,
    ok: t.smallShare <= lim.maxSmallTextShare,
    fix: `Visuals/kit: small text is unreadable on a phone (smallest: ${t.smallest.slice(0, 3).map((l) => `"${l.text}" at ${at(l.t)}`).join(', ')}). Drop source lines and monospace captions from the frame, or set them at ${Math.round(lim.smallText * 100)}%+`});
  return [...checks, ...frameChecks({text: t} as FilmMeasures & {text?: FilmText}, lim, true)];
}

/** Text layers and collisions (textOnly) or empty frames (src/standard/frames.ts). Each is skipped when its limit is null or nothing was measured. */
function frameChecks(m: FilmMeasures & {text?: FilmText}, lim: FilmLimits, textOnly: boolean): FilmCheck[] {
  const out: FilmCheck[] = [];
  const ly = m.text?.layers;
  if (textOnly && lim.maxTextLayers != null && ly && ly.framesWithText) {
    const share = lim.maxLayerFrameShare ?? 0;
    out.push({key: 'textLayers', label: `Frames with more than ${lim.maxTextLayers} text layers (share of frames with text)`, value: ly.share, want: `<= ${share}`,
      ok: ly.share <= share,
      fix: `Visuals/kit: ${ly.framesOver} of ${ly.framesWithText} frames with text show ${lim.maxTextLayers + 1}+ sizes of text; worst ${ly.worst.slice(0, 3).map((w) => `${at(w.t)} (${w.layers}: ${w.lines.map((l) => `"${l.slice(0, 40)}"`).join(', ')})`).join('; ')}. Keep one heading or keyword plus the labels on the object; drop source lines, small captions and monospace notes from the frame`});
  }
  const col = m.text?.collisions;
  if (textOnly && lim.maxCollisions != null && col) out.push({key: 'textCollisions', label: 'Text lines that overlap', value: col.length, want: `<= ${lim.maxCollisions}`,
    ok: col.length <= lim.maxCollisions,
    fix: `Visuals/kit: text runs into other text at ${col.slice(0, 5).map((c) => `${at(c.t)} ("${c.a}" over "${c.b}")`).join(', ')}; move one, or show them at different times`});
  if (textOnly) return out;
  const fl = m.picture.flat;
  if (lim.maxEmptyRunS != null && fl?.std.length) {
    const runs = emptyRuns({std: fl.std, fps: fl.fps, from: m.from ?? 0, duration: m.duration, flat: lim.flatStd ?? FLAT_STD, textSampled: m.text?.textSampled, textAt: m.text?.textAt});
    const longest = Math.max(0, ...runs.map((r) => r.s));
    const list = [...runs].sort((a, b) => b.s - a.s).slice(0, 6).map((r) => `${at(r.t)} (${r.s} s)`).join(', ');
    out.push({key: 'emptyRunS', label: 'Longest empty frame run (plain ground, no text), s', value: longest, want: `< ${lim.maxEmptyRunS}`,
      ok: longest < lim.maxEmptyRunS,
      fix: `Visuals: nothing on the ground at ${list}; keep the last picture up through the change, or bring the next object in at once${m.text ? '' : ' (text not read: --no-text or not macOS)'}`});
  }
  return out;
}

export const filmTable = (checks: FilmCheck[], refName = 'Reference') => [`| Measure | Ours | Want | ${refName} |`, '|---|---|---|---|',
  ...checks.map((c) => `| ${c.ok ? '✓' : '✗'} ${c.label} | ${c.value ?? '-'} | ${c.want} | ${c.ref ?? '-'} |`)].join('\n');

export const FILM_AREAS = ['hook', 'picture variety', 'motion that means something', 'real media', 'text and legibility', 'sound', 'presenter or running example', 'ending', 'overall'] as const;

/** One brief for every video, the reference included: an absolute scale with no score given away, so the reference
 * can be measured the same way and its score (not an assumed one) is the target. */
export const filmBrief = (o: {seconds: number; frames: string; sheet: string; video: string; scratch: string; narration: string; table: string; anchor: string}) => `You are a strict, experienced critic of explainer videos (the kind made by top YouTube explainer channels). Score this ${o.seconds}-second explainer on an absolute scale. Be blunt; do not be generous, and do not be harsh to seem rigorous. Judge craft per second of screen time, not length: a short reel and a long video are scored on the same scale.

Scale for every area: 10 = as good as the best explainer channels on YouTube; 8 = clearly professional; 6 = competent but plainly below professional; 4 = amateur with real problems; 2 = broken.

What the channel aims for (context only; do not score against it):
${o.anchor}

The video: frames ${o.frames}/t001.png ... (one per second), overview sheet ${o.sheet}, video file ${o.video} (ffmpeg is available; write extra frames under ${o.scratch}/; sample 4 frames a second where motion matters). Look at enough of it to judge every area.
You cannot hear it. Its sound, measured:
${o.table}

Narration: "${o.narration}"

Report, under 700 words:
1. A score /10 for each of: ${FILM_AREAS.join(', ')}.
2. The 6 worst problems: time | what a viewer sees | why | the fix.
3. The 3 best moments (time).
End with one line of JSON: {"scores": {"hook": n, ...}} using exactly those area names.
`;
