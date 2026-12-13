/**
 * Rendered-frame checks for `vp film` (docs/standard.md §14): text layers per frame, text collisions and empty frames.
 * Pure: cli/film.ts reads the text (macOS Vision, one frame every 2 s) and the picture (cli/film_measure.py) and calls
 * these.
 *
 * Why: a 13 Dec 2026 draft passed every pace gate but showed 3-4 text layers per frame (heading + label + source line +
 * monospace caption), a caption running into a counter ("25 countries") and plain grounds with nothing on them; the
 * reference explainer shows a heading and the labels that belong to the object, and never an empty ground.
 */

/** One line of text read by Vision: h/x/y/w are shares of the frame, origin bottom-left. */
export type TextLine = {text: string; h: number; x?: number; y?: number; w?: number};
export type TextFrame = {t: number; lines: TextLine[]};

/** Lines within this ratio of the smallest line of a layer are the same size class (one layer). */
export const LAYER_RATIO = 1.25;
/** A frame whose 32x18 luminance std dev is under this is a plain ground (calibrated on the 13 Dec draft: empty 0-2, a bar on a ground 4.8+). */
export const FLAT_STD = 3;

/** Vision misreads (a stray "n", ">") are not text layers: a line needs 2+ letters or digits. */
const real = (l: TextLine) => (l.text.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** m:ss of a time in seconds. */
export const at = (t: number) => { const s = Math.round(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** A frame's lines grouped by size class: sorted by height, a new layer starts when a line is > LAYER_RATIO x the layer's smallest. */
export function textLayers(lines: TextLine[], ratio = LAYER_RATIO): TextLine[][] {
  const ls = lines.filter(real).sort((a, b) => a.h - b.h);
  const out: TextLine[][] = [];
  for (const l of ls) {
    const cur = out[out.length - 1];
    if (cur && l.h <= cur[0].h * ratio) cur.push(l); else out.push([l]);
  }
  return out;
}

export type LayerStats = {framesWithText: number; framesOver: number; share: number; maxLayers: number;
  worst: {t: number; layers: number; lines: string[]}[]};

/** Frames with more than `max` text layers, as a share of frames with text; the worst first (most layers, then earliest). */
export function layerStats(frames: TextFrame[], max: number): LayerStats {
  const per = frames.map((f) => ({t: f.t, layers: textLayers(f.lines)})).filter((f) => f.layers.length);
  const over = per.filter((f) => f.layers.length > max);
  return {
    framesWithText: per.length, framesOver: over.length, share: per.length ? Math.round((over.length / per.length) * 100) / 100 : 0,
    maxLayers: Math.max(0, ...per.map((f) => f.layers.length)),
    worst: [...over].sort((a, b) => b.layers.length - a.layers.length || a.t - b.t).slice(0, 5)
      .map((f) => ({t: f.t, layers: f.layers.length, lines: [...f.layers].reverse().map((ly) => ly.map((l) => l.text).join(' / '))})),
  };
}

export type Collision = {t: number; a: string; b: string; overlap: number};

/**
 * Two lines whose boxes overlap by more than `min` of the smaller box. Lines without a box are skipped, and so are pairs
 * where one text contains the other ("NIST" / "NIST • THE LATTICE LOCK"): a caption swap caught mid-fade or a double read.
 * Text over a drawn shape is not seen (Vision reads text only).
 */
export function collisions(frames: TextFrame[], min = 0.1): Collision[] {
  const out: Collision[] = [];
  for (const f of frames) {
    const ls = f.lines.filter((l) => real(l) && l.x != null && l.y != null && l.w != null);
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
      const a = ls[i], b = ls[j];
      const ta = a.text.toLowerCase(), tb = b.text.toLowerCase();
      if (ta.includes(tb) || tb.includes(ta)) continue;
      const ix = Math.min(a.x! + a.w!, b.x! + b.w!) - Math.max(a.x!, b.x!);
      const iy = Math.min(a.y! + a.h, b.y! + b.h) - Math.max(a.y!, b.y!);
      if (ix <= 0 || iy <= 0) continue;
      const small = Math.min(a.w! * a.h, b.w! * b.h);
      const o = small > 0 ? (ix * iy) / small : 0;
      if (o > min) out.push({t: f.t, a: a.text, b: b.text, overlap: r3(o)});
    }
  }
  return out;
}

export type EmptyRun = {t: number; s: number};

/**
 * Runs of empty frames: a plain ground (picture std dev under `flat`) with no text read at the nearest text sample
 * (within 1 s), outside the first and last second. `std` = one value per picture sample at `fps`, from `from`.
 * `textAt` = times of text samples that read text, `textSampled` = all text sample times (undefined = no text read).
 */
export function emptyRuns(o: {std: number[]; fps: number; from: number; duration: number; flat?: number; textSampled?: number[]; textAt?: number[]}): EmptyRun[] {
  const flat = o.flat ?? FLAT_STD, step = 1 / o.fps;
  const withText = new Set(o.textAt ?? []);
  const hasText = (t: number) => {
    if (!o.textSampled?.length) return false;
    let best = o.textSampled[0];
    for (const s of o.textSampled) if (Math.abs(s - t) < Math.abs(best - t)) best = s;
    return Math.abs(best - t) <= 1 && withText.has(best);
  };
  const empty = o.std.map((s, k) => {
    const t = o.from + k * step;
    return s < flat && t >= o.from + 1 && t <= o.from + o.duration - 1 && !hasText(t);
  });
  const runs: EmptyRun[] = [];
  for (let k = 0; k < empty.length;) {
    if (!empty[k]) { k++; continue; }
    let j = k; while (j < empty.length && empty[j]) j++;
    runs.push({t: Math.round((o.from + k * step) * 100) / 100, s: Math.round((j - k) * step * 100) / 100});
    k = j;
  }
  return runs;
}

/** What `vp film` keeps from the text frames for the frame checks (the raw lines are not kept). */
export type FrameText = {layers: LayerStats; collisions: Collision[]; textSampled: number[]; textAt: number[]};

export const frameText = (frames: TextFrame[], maxLayers: number, minOverlap = 0.1): FrameText => ({
  layers: layerStats(frames, maxLayers), collisions: collisions(frames, minOverlap),
  textSampled: frames.map((f) => f.t), textAt: frames.filter((f) => f.lines.some(real)).map((f) => f.t),
});
