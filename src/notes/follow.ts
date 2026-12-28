/**
 * Follows a voice through notes that are already known (a lesson from the list, src/notes/pieces.ts): the notes are
 * the written ones, the voice only says when each is sung and where the singer's Sa is. Far surer than reading the
 * notes from the pitch alone, because a shake, a slide or a note off its step cannot become another note.
 *
 * Every Sa in the voice's range is tried; for each, the cheapest way to cut the line into the written notes in order
 * (dynamic programming over where each note begins). Pure and browser-safe.
 */
import type {Note, Voice} from './read';
import {gridOf} from './read';

/** One written note: semitones above Sa, and how long it is in beats. */
export type Written = {n: Note['n']; semi: number; beats: number};
/** `off`: how far from its step the note was sung, in semitones. */
export type Sung = Note & {off: number};
export type Followed = {
  /** On the voice's grid (semitones above A1). */ sa: number;
  /** How much better this Sa fits than the next one (0-1). */ clear: number;
  /** How far the voice is from the written notes, in semitones a reading: under GOOD it is this lesson. */ miss: number;
  /** What this reading costs: of two ways to sing it, the cheaper is what was sung. */ cost: number;
  notes: Sung[];
};
export const GOOD = 0.75;

/** Notes are at least this many heard readings, and at most this many seconds. */
const LEAST = 4, MOST = 9;
/** A reading this far from the note is simply wrong; an octave misread is less wrong. */
const WRONG = 3, OCTAVE = 0.8;
const mod = (x: number, n: number) => ((x % n) + n) % n;
const middle = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1] ?? 0; };

type Line = {x: (number | null)[]; /** 0-1: how clearly the loudness drops here, as at a consonant. */ dip: number[]; step: number};
const dips = (db: number[], step: number) => {
  const w = Math.round(0.22 / step);
  return db.map((d, i) => {
    let a = -Infinity, b = -Infinity, low = Infinity;
    for (let j = Math.max(0, i - w); j <= Math.min(db.length - 1, i + w); j++) { if (j < i) a = Math.max(a, db[j]); if (j > i) b = Math.max(b, db[j]); if (Math.abs(j - i) <= 2) low = Math.min(low, db[j]); }
    return Math.max(0, Math.min(1, (Math.min(a, b) - low - 2) / 9));
  });
};
/** Every `k`th reading, by the middle one heard and the deepest dip. */
const thin = (l: Line, k: number): Line => ({step: l.step * k, x: Array.from({length: Math.floor(l.x.length / k)}, (_, i) => { const v = l.x.slice(i * k, i * k + k).filter((y): y is number => y !== null); return v.length ? middle(v) : null; }),
  dip: Array.from({length: Math.floor(l.x.length / k)}, (_, i) => Math.max(...l.dip.slice(i * k, i * k + k)))});

/** For every place in the line, where the singing before it stopped: a rest is not part of the note before it. */
const lastHeard = (x: (number | null)[]) => { const out = new Int32Array(x.length + 1); x.forEach((y, i) => { out[i + 1] = y === null ? out[i] : i + 1; }); return out; };

type Cut = {cost: number; /** Where each note begins, and where the last one ends. */ at: number[]};
/**
 * The cheapest cut. `length(k)`: what note k should last in readings, when the tempo is known, and at least that when it is `held`; `near`: where each note
 * begins in a rougher cut, to look only around it; `open`: singing after the last written note is expected.
 */
function cut(l: Line, notes: Written[], sa: number, o: {length?: (k: number) => number; held?: (k: number) => boolean; near?: {at: number[]; within: number}; open?: boolean} = {}): Cut {
  const T = l.x.length, N = notes.length, unit = l.step / 0.016, most = Math.round(MOST / l.step), least = Math.max(1, Math.round((LEAST * 0.016) / l.step));
  const heard = new Float64Array(T + 1); l.x.forEach((x, i) => { heard[i + 1] = heard[i] + (x === null ? 0 : 1); });
  const end = lastHeard(l.x);
  const sums = new Map<number, Float64Array>();
  const sum = (semi: number) => {
    let s = sums.get(semi);
    if (!s) {
      s = new Float64Array(T + 1); const p = sa + semi;
      for (let i = 0; i < T; i++) { const x = l.x[i], d = x === null ? 0 : x - p; s[i + 1] = s[i] + (x === null ? 0.05 : Math.min(Math.abs(d), Math.abs(mod(d + 6, 12) - 6) + OCTAVE, WRONG)) * unit; }
      sums.set(semi, s);
    }
    return s;
  };
  const skip = (o.open ? 0.35 : 1) * unit;
  let was = new Float64Array(T + 1); for (let i = 0; i <= T; i++) was[i] = heard[i] * unit;
  const from: Int32Array[] = [];
  for (let k = 0; k < N; k++) {
    const s = sum(notes[k].semi), same = k > 0 && notes[k - 1].semi === notes[k].semi, want = o.length?.(k), now = new Float64Array(T + 1).fill(Infinity), b = new Int32Array(T + 1).fill(-1);
    const range = (j: number): [number, number] => (o.near ? [Math.max(0, o.near.at[j] - o.near.within), Math.min(T, o.near.at[j] + o.near.within)] : [0, T]);
    const [a0, a1] = range(k), [e0, e1] = range(k + 1);
    for (let i = a0; i <= a1 && i < T; i++) {
      if (was[i] === Infinity) continue;
      const begin = was[i] + (same ? 7 : 1.5) * (1 - l.dip[i]) + (l.x[i] === null ? 0.5 : 0) - s[i];
      for (let e = Math.max(i + least, e0), last = Math.min(T, i + most, e1); e <= last; e++) {
        let c = begin + s[e];
        const h = heard[e] - heard[i]; if (h < least) c += (least - h) * 4 * unit;
        if (want) { const r = Math.log2(Math.max(1, end[e] - i) / want); if (r < 0 || !o.held?.(k)) c += 10 * Math.min(4, r * r); }
        if (c < now[e]) { now[e] = c; b[e] = i; }
      }
    }
    from.push(b); was = now;
  }
  let stop = T, cost = Infinity;
  for (let e = 0; e <= T; e++) { const c = was[e] + (heard[T] - heard[e]) * skip; if (c < cost) { cost = c; stop = e; } }
  const at = [stop];
  for (let k = N - 1; k >= 0; k--) at.unshift(from[k][at[0]]);
  return {cost, at};
}

/** `parts`: the written notes of each part of the recording (a line, a speed): the tempo may change between them. */
export function follow(v: Voice, parts: Written[][], o: {/** Sa in Hz, when it is known. */ sa?: number; open?: boolean} = {}): Followed {
  const notes = parts.flat(), quiet = (i: number) => v.drone.length > 0 && v.h.db[i] < v.middling;
  // over a tanpura, what is heard where the voice is quiet is the tanpura
  const line = v.line.map((x, i) => (quiet(i) ? null : x)), whole: Line = {x: line, dip: dips(v.h.db, v.h.step), step: v.h.step}, K = 3, rough = thin(whole, K);
  const semis = notes.map((n) => n.semi), voiced = line.filter((x): x is number => x !== null).sort((a, b) => a - b);
  const q = (p: number) => voiced[Math.min(voiced.length - 1, Math.floor(p * voiced.length))];
  // a known Sa may be a little off (the singer sings a hair higher today), never a whole step
  const all = o.sa ? [Math.round(gridOf(v, o.sa) * 4) / 4] : Array.from({length: Math.ceil(q(0.98) - Math.max(...semis)) + 5 - Math.floor(q(0.02) - Math.min(...semis)) + 5}, (_, i) => Math.floor(q(0.02) - Math.min(...semis)) - 4 + i);
  const tries = all.map((sa) => ({sa, ...cut(rough, notes, sa, {open: o.open})})).filter((x) => x.cost < Infinity).sort((a, b) => a.cost - b.cost), best = tries[0];
  if (!best) throw new Error('the recording is too short for the notes of this lesson');
  // each part's tempo from the rough cut; the last note of a part is often held
  let at = best.at;
  const partOf = parts.flatMap((p, i) => p.map((_, j) => ({part: i, last: j === p.length - 1})));
  const ends = lastHeard(rough.x), held = (k: number) => partOf[k].last;
  const beat = (at: number[]) => parts.map((_, i) => middle(notes.flatMap((n, k) => (partOf[k].part === i && !partOf[k].last ? [(ends[at[k + 1]] - at[k]) / n.beats] : []))));
  for (let i = 0; i < 2; i++) { const b = beat(at); at = cut(rough, notes, best.sa, {open: o.open, held, length: (k) => b[partOf[k].part] * notes[k].beats}).at; }
  const b = beat(at).map((x) => x * K);
  const fine = cut(whole, notes, best.sa, {open: o.open, near: {at: at.map((x) => x * K), within: K * 5}, held, length: (k) => b[partOf[k].part] * notes[k].beats});
  at = fine.at;
  // the singer's own Sa, to a few hundredths: where the notes really sit
  const step = v.h.step, on = (k: number) => { const n = at[k + 1] - at[k], a = at[k] + Math.floor(n * 0.3); return line.slice(a, Math.max(a + 2, at[k + 1] - Math.floor(n * 0.15))).filter((x): x is number => x !== null); };
  const centre = notes.map((n, k) => { const x = on(k); return x.length ? middle(x) - n.semi : undefined; }), drift = middle(centre.filter((x): x is number => x !== undefined && Math.abs(x - best.sa) < 0.6)) || best.sa, sa = o.sa ? best.sa + Math.max(-0.5, Math.min(0.5, drift - best.sa)) : drift;
  const out: Sung[] = notes.map((n, k) => {
    // a note starts where it is heard and lasts to the next, unless there is a rest
    let a = at[k], e = at[k + 1];
    while (e > a + 1 && line[e - 1] === null) e--;
    while (a < e - 1 && line[a] === null) a++;
    return {n: n.n, oct: Math.floor(n.semi / 12), semi: n.semi, t: a, d: e, off: centre[k] === undefined ? 0 : +(mod(centre[k]! - sa + 6, 12) - 6).toFixed(2)};
  }).map((n, k, all) => {
    const next = all[k + 1], e = next && (next.t - n.d) * step < 0.3 ? next.t : n.d;
    return {...n, t: +(v.h.start + n.t * step).toFixed(3), d: +((e - n.t) * step).toFixed(3)};
  });
  const near = notes.flatMap((n, k) => on(k).map((x) => Math.min(WRONG, Math.abs(mod(x - n.semi - sa + 6, 12) - 6))));
  return {sa, cost: fine.cost, clear: tries[1] ? +((tries[1].cost - best.cost) / tries[1].cost).toFixed(2) : 1, miss: +(near.reduce((a, x) => a + x, 0) / Math.max(1, near.length)).toFixed(2), notes: out};
}
