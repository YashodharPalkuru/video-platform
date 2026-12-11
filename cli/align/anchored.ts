/**
 * Built-in aligner, no model: anchors phrases to the pauses in the audio, then spreads words
 * inside each phrase by syllable weight. Better than a flat proportional guess, worse than MMS.
 * Timing label: 'anchored'.
 */
import {execFileSync, spawnSync} from 'node:child_process';
import type {Token} from '../voice/common';

const INDIC = /[ऀ-ൿ]/;
/** Rough syllable count: vowel groups for Latin, base letters (not combining marks) for Indic scripts. */
export const syllables = (w: string) => {
  const digits = (w.match(/\d/g) ?? []).length;
  if (INDIC.test(w)) return Math.max(1, (w.match(/\p{L}/gu) ?? []).length * 0.8 + digits * 1.5);
  return Math.max(1, (w.toLowerCase().match(/[aeiouy]+/g) ?? []).length + digits * 1.5);
};

/** Speech segments [start, end] from ffmpeg silencedetect. */
export const speechSegments = (wav: string, total: number, noise = '-35dB', minSil = 0.12): [number, number][] => {
  let out = '';
  try {
    out = execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', `silencedetect=noise=${noise}:d=${minSil}`, '-f', 'null', '-'], {stdio: ['ignore', 'pipe', 'pipe']}).toString();
  } catch (e) {
    out = String((e as {stderr?: Buffer}).stderr ?? '');
  }
  // ffmpeg logs to stderr; execFileSync returns stdout only, so re-run capturing stderr
  if (!out.includes('silence_')) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', `silencedetect=noise=${noise}:d=${minSil}`, '-f', 'null', '-']);
    out = r.stderr.toString();
  }
  const sil: [number, number][] = [];
  let s: number | null = null;
  for (const m of out.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const t = Math.max(0, parseFloat(m[2]));
    if (m[1] === 'start') s = t;
    else if (s !== null) { sil.push([s, t]); s = null; }
  }
  if (s !== null) sil.push([s, total]);
  const segs: [number, number][] = [];
  let cur = 0;
  for (const [a, b] of sil) { if (a > cur + 0.02) segs.push([cur, a]); cur = b; }
  if (total > cur + 0.02) segs.push([cur, total]);
  return segs.length ? segs : [[0, total]];
};

const PHRASE_END = /[,.;:!?।॥—–…)"”]$/;

export const anchoredAlign = (wav: string, tokens: Token[], total: number): {t0: number; t1: number}[] => {
  const segs = speechSegments(wav, total);
  const speechStart = segs[0][0], speechEnd = segs[segs.length - 1][1];
  // phrases = runs of tokens ending in punctuation
  const phrases: number[][] = [];
  let cur: number[] = [];
  tokens.forEach((t, i) => { cur.push(i); if (PHRASE_END.test(t.text) && i < tokens.length - 1) { phrases.push(cur); cur = []; } });
  if (cur.length) phrases.push(cur);
  const w = tokens.map((t) => syllables(t.text));
  const pw = phrases.map((p) => p.reduce((a, i) => a + w[i], 0));
  const W = pw.reduce((a, b) => a + b, 0);
  // speech-time axis: map cumulative weight to time over speech only (skip silences)
  const speechDur = segs.reduce((a, [x, y]) => a + (y - x), 0);
  const atSpeech = (frac: number) => {
    let left = frac * speechDur;
    for (const [x, y] of segs) { if (left <= y - x) return x + left; left -= y - x; }
    return speechEnd;
  };
  // expected phrase boundaries and candidate gaps (midpoints of silences between segments)
  const expected: number[] = [];
  let acc = 0;
  for (let i = 0; i < phrases.length - 1; i++) { acc += pw[i]; expected.push(atSpeech(acc / W)); }
  const gaps = segs.slice(1).map((s, j) => ({start: segs[j][1], end: s[0]}));
  // DP: match boundaries to gaps in order; a boundary may stay unmatched (penalty), a gap may be skipped (free)
  const B = expected.length, G = gaps.length, SKIP = 0.6;
  const cost = Array.from({length: B + 1}, () => new Array(G + 1).fill(Infinity));
  const back: (string | null)[][] = Array.from({length: B + 1}, () => new Array(G + 1).fill(null));
  for (let j = 0; j <= G; j++) cost[0][j] = 0;
  for (let i = 1; i <= B; i++) {
    for (let j = 0; j <= G; j++) {
      if (cost[i - 1][j] + SKIP < cost[i][j]) { cost[i][j] = cost[i - 1][j] + SKIP; back[i][j] = 'b'; }
      if (j > 0) {
        if (cost[i][j - 1] < cost[i][j]) { cost[i][j] = cost[i][j - 1]; back[i][j] = 'g'; }
        const mid = (gaps[j - 1].start + gaps[j - 1].end) / 2;
        const c = cost[i - 1][j - 1] + Math.abs(mid - expected[i - 1]);
        if (c < cost[i][j]) { cost[i][j] = c; back[i][j] = 'm'; }
      }
    }
  }
  const bounds: {end: number; next: number}[] = new Array(B);
  for (let i = B, j = G; i > 0; ) {
    const b = back[i][j];
    if (b === 'm') { bounds[i - 1] = {end: gaps[j - 1].start, next: gaps[j - 1].end}; i--; j--; }
    else if (b === 'g') j--;
    else { bounds[i - 1] = {end: expected[i - 1], next: expected[i - 1]}; i--; }
  }
  // spread words inside each phrase by syllable weight, over that phrase's speech span
  const times: {t0: number; t1: number}[] = new Array(tokens.length);
  phrases.forEach((p, k) => {
    const a = k === 0 ? speechStart : bounds[k - 1].next;
    const b = k === phrases.length - 1 ? speechEnd : bounds[k].end;
    const span = Math.max(0.05, b - a);
    let t = a;
    for (const i of p) { const d = (w[i] / pw[k]) * span; times[i] = {t0: t, t1: t + d}; t += d; }
  });
  return times;
};
