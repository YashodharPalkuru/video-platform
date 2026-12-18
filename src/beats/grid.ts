// Beat grid for music: fit raw beat times to an even grid (true tempo + phase), find bar starts, and snap cut times
// onto beats. Pure (tested). librosa's tempo number alone can be 2% off and it misses soft beats; the fit uses every
// beat it did find, so the grid lands on the real beats even where it missed some.

export type BeatGrid = {
  /** Seconds between beats, and the time of beat 0 (may be negative: the grid extends both ways). */
  period: number; offset: number; bpm: number;
  /** Beats per bar and which beat index (0..barBeats-1) starts a bar. */
  barBeats: number; downbeat: number;
  /** Length of the track: a looped bed repeats the grid every `duration` seconds. */
  duration: number;
  /** How well the found beats sit on the grid: mean distance in ms. */
  fitMs: number;
};

/** Least-squares even grid through beat times. Each beat gets its index on the grid, so gaps (missed beats) are fine. */
export function fitGrid(beats: number[], duration: number, strength: number[] = [], barBeats = 4): BeatGrid | null {
  if (beats.length < 4) return null;
  const diffs = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b);
  let period = diffs[Math.floor(diffs.length / 2)]; // median step: robust to missed beats
  let offset = beats[0];
  // Index beats one step at a time (a gap of ~2 steps = a missed beat), so a rough first period can't drift the count.
  let k = [0]; for (let i = 1; i < beats.length; i++) k.push(k[i - 1] + Math.max(1, Math.round((beats[i] - beats[i - 1]) / period)));
  for (let pass = 0; pass < 3; pass++) { // fit period + offset to the indices, then re-index on the fitted grid
    if (pass) k = beats.map((b) => Math.round((b - offset) / period));
    const n = k.length, sk = k.reduce((a, b) => a + b, 0), sb = beats.reduce((a, b) => a + b, 0);
    const skk = k.reduce((a, b) => a + b * b, 0), skb = k.reduce((a, x, i) => a + x * beats[i], 0);
    const den = n * skk - sk * sk; if (!den) break;
    period = (n * skb - sk * sb) / den; offset = (sb - period * sk) / n;
  }
  k = beats.map((b) => Math.round((b - offset) / period));
  const fitMs = Math.round((beats.reduce((a, b, i) => a + Math.abs(b - (offset + k[i] * period)), 0) / beats.length) * 1000 * 10) / 10;
  // Bar starts: the phase whose beats carry the most accent.
  const score = Array.from({length: barBeats}, () => 0);
  k.forEach((ki, i) => { score[((ki % barBeats) + barBeats) % barBeats] += strength[i] ?? 0; });
  const downbeat = score.indexOf(Math.max(...score));
  return {period: round(period, 5), offset: round(offset, 4), bpm: round(60 / period, 2), barBeats, downbeat, duration, fitMs};
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

/** Beat times in [from, to] (seconds of video; the bed starts at 0 and loops every grid.duration). */
export function beatsIn(g: BeatGrid, from: number, to: number, bars = false): number[] {
  const out: number[] = [];
  const loop = g.duration > 0 ? g.duration : 0;
  const bases = loop ? Array.from({length: Math.floor(Math.max(0, to) / loop) - Math.floor(Math.max(0, from) / loop) + 1}, (_, n) => (Math.floor(Math.max(0, from) / loop) + n) * loop) : [0];
  for (const base of bases) {
    const lo = Math.max(from, base, 0), hi = loop ? Math.min(to, base + loop - 1e-6) : to;
    for (let k = Math.ceil((lo - base - g.offset) / g.period - 1e-9); base + g.offset + k * g.period <= hi + 1e-7; k++) {
      if (bars && ((k % g.barBeats) + g.barBeats) % g.barBeats !== g.downbeat) continue;
      out.push(round(base + g.offset + k * g.period, 4));
    }
  }
  return out;
}

/**
 * Move each cut to the nearest beat within the window: at most `early` seconds earlier, `late` seconds later.
 * Cuts with no beat in reach stay. Order is kept (a cut never passes its neighbours) and every shot keeps `minShot`.
 */
export function snapCuts(cuts: number[], g: BeatGrid, o: {early?: number; late?: number; minShot?: number; bars?: boolean} = {}): number[] {
  const early = o.early ?? 0.15, late = o.late ?? 0.15, minShot = o.minShot ?? 0.6;
  const out: number[] = [];
  cuts.forEach((c, i) => {
    const near = beatsIn(g, c - early, c + late, o.bars);
    let t = c;
    if (near.length) t = near.reduce((a, b) => (Math.abs(b - c) < Math.abs(a - c) ? b : a));
    const lo = (out[i - 1] ?? -Infinity) + minShot, hi = (cuts[i + 1] ?? Infinity) - minShot;
    out.push(t >= lo && t <= hi ? t : c);
  });
  return out;
}

/** Share of cuts that sit on a beat (within `tol` seconds): a report line, not a gate. */
export function onBeatShare(cuts: number[], g: BeatGrid, tol = 0.035): number {
  if (!cuts.length) return 1;
  return cuts.filter((c) => beatsIn(g, c - tol, c + tol).length > 0).length / cuts.length;
}
