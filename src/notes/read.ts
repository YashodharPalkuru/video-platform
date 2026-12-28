/**
 * Which notes a voice sings: from its pitch and loudness every 16 ms (cli/notes.py) to Sa, the scale and a list of
 * swaras with their times. Nothing is typed in. Pure and browser-safe, so the rules are tested on saved pitch data.
 *
 *   clean the pitch line -> tune -> cut it into notes -> find Sa -> keep the scale's own notes -> cut again -> name them
 *
 * Pitches are semitones above A1 (55 Hz) until Sa is known, then semitones above Sa.
 */
export type Heard = {duration: number; /** Seconds between readings, and the time of the first. */ step: number; start: number; hz: number[]; /** 0-1: how surely a voice is heard. */ sure: number[]; db: number[]};
export type Swara = 'S' | 'R' | 'G' | 'M' | 'P' | 'D' | 'N';
/** One sung note. `semi`: semitones above Sa; `oct`: 0 the middle octave, 1 the one above, -1 below. Seconds. */
export type Note = {n: Swara; oct: number; semi: number; t: number; d: number;
  /** The word sung on it, when the song is known; and how far off its step it was sung (semitones), when that is the lesson. */ w?: {en: string; te: string}; off?: number};
export type Song = {
  /** Sa in Hz, and how clear that was (0-1): under SA_CLEAR a person should confirm it. */
  sa: number; saClear: number;
  /** The semitones above Sa the song uses, in one octave. */
  scale: number[];
  notes: Note[];
  /** The voice's line and loudness for the picture, `rate` readings a second from 0 s: semitones above Sa (null = silent), 0-1. */
  rate: number; line: (number | null)[]; loud: number[];
  /** A tanpura or shruti box was heard under the voice. */
  drone: boolean;
};
export const SA_CLEAR = 0.15;

const A1 = 55;
const toSemi = (hz: number) => 12 * Math.log2(hz / A1);
const mod = (x: number, n: number) => ((x % n) + n) % n;
const quantile = (v: number[], q: number) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const near = (v: (number | null)[], i: number, w: number) => { let s = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(v.length - 1, i + w); j++) if (v[j] !== null) { s += v[j]!; n++; } return n ? s / n : null; };

/** Under a voice, a drone sounds in the gaps: quieter than the singing, and always on the same few pitches (in semitones). */
function droneGate(h: Heard): {gate: number; drone: number[]} {
  const heard = h.db.flatMap((d, i) => (h.sure[i] >= 0.5 ? [{d, c: Math.round(toSemi(h.hz[i]) * 2)}] : []));
  const top = quantile(heard.map((x) => x.d), 0.9), floor = {gate: top - 30, drone: []};
  if (heard.length < 40) return floor;
  // the loudness that best splits the readings into two groups
  const v = heard.map((x) => x.d).sort((a, b) => a - b), all = v.reduce((a, b) => a + b, 0);
  let left = 0, best = 0, gate = floor.gate;
  for (let i = 0; i < v.length - 1; i++) {
    left += v[i];
    const n = i + 1, m = v.length - n, gap = left / n - (all - left) / m, split = n * m * gap * gap;
    if (split > best) { best = split; gate = (left / n + (all - left) / m) / 2; }
  }
  // Between a voice's notes there is silence; between a voice's notes over a drone there is still a pitch.
  const gaps = h.db.flatMap((d, i) => (d < gate ? [h.sure[i] >= 0.5] : []));
  if (gaps.length * h.step < 0.5 || gaps.filter(Boolean).length < gaps.length * 0.5) return floor;
  const quiet = heard.filter((x) => x.d < gate && x.d > top - 45);
  const count = new Map<number, number>();
  for (const x of quiet) count.set(x.c, (count.get(x.c) ?? 0) + 1);
  const few = [...count].sort((a, b) => b[1] - a[1]).slice(0, 6), share = few.reduce((a, [, n]) => a + n, 0) / quiet.length;
  return share >= 0.7 ? {gate, drone: few.filter(([, n]) => n >= quiet.length * 0.1).map(([c]) => c / 2)} : floor;
}

type Piece = {p: number; from: number; to: number};
/**
 * Cuts the line into steady notes: the cheapest path through "which note is this" at every reading (Viterbi), where
 * changing note costs something. A shake or a slide around a note (gamaka) then stays that note.
 */
function pieces(line: (number | null)[], allowed: number[], change: number): Piece[] {
  const S = allowed.length, REST = S, cost = new Float64Array(S + 1), back: Uint8Array[] = [];
  for (const x of line) {
    let from = 0;
    for (let s = 1; s <= S; s++) if (cost[s] < cost[from]) from = s;
    const jump = cost[from] + change, b = new Uint8Array(S + 1);
    for (let s = 0; s <= S; s++) {
      const stay = cost[s] <= jump;
      b[s] = stay ? s : from;
      const here = x === null ? (s === REST ? 0 : 0.6) : s === REST ? 1.6 : Math.min(Math.abs(x - allowed[s]), 2);
      cost[s] = (stay ? cost[s] : jump) + here;
    }
    back.push(b);
  }
  const path = new Array<number>(line.length);
  let s = cost.indexOf(Math.min(...cost));
  for (let i = line.length - 1; i >= 0; i--) { path[i] = s; s = back[i][s]; }
  const out: Piece[] = [];
  for (let i = 0; i < path.length;) { let e = i; while (e < path.length && path[e] === path[i]) e++; if (path[i] !== REST) out.push({p: allowed[path[i]], from: i, to: e}); i = e; }
  return out;
}

/** A note sung twice: the consonant between drops the loudness for a moment. Cut there. */
function splitRepeats(ps: Piece[], db: number[], step: number): Piece[] {
  const w = Math.round(0.16 / step), least = Math.round(0.13 / step);
  return ps.flatMap((p) => {
    const out: Piece[] = [];
    let from = p.from;
    for (let i = p.from + least; i < p.to - least; i++) {
      const around = db.slice(Math.max(p.from, i - w), Math.min(p.to, i + w));
      if (db[i] !== Math.min(...around) || i - from < least) continue;
      const before = Math.max(...db.slice(Math.max(from, i - w), i)), after = Math.max(...db.slice(i + 1, Math.min(p.to, i + w)));
      if (Math.min(before, after) - db[i] > 7) { out.push({p: p.p, from, to: i}); from = i; }
    }
    return [...out, {p: p.p, from, to: p.to}];
  });
}

/** The start of a syllable often slides to its note before the consonant: that sliver belongs to the note after it. */
function tidy(ps: Piece[], step: number): Piece[] {
  const sec = (p: Piece) => (p.to - p.from) * step, out: Piece[] = [];
  for (let i = 0; i < ps.length; i++) {
    const p = {...ps[i]}, next = ps[i + 1], last = out.at(-1);
    if (next && next.p === p.p && sec(p) < 0.24 && last && last.p !== p.p && (p.from - last.to) * step < 0.08 && (next.from - p.to) * step < 0.45) { ps[i + 1] = {...next, from: p.from}; continue; }
    if (next && last?.p === p.p && next.p !== p.p && sec(p) < 0.28 && (p.from - last.to) * step < 0.08 && (next.from - p.to) * step < 0.08) { ps[i + 1] = {...next, from: p.from}; continue; }
    if (sec(p) < 0.09) continue;
    // the consonant before a note is part of it
    if (last && (p.from - last.to) * step < 0.3) p.from = last.to;
    out.push(p);
  }
  return out;
}

/**
 * Over a drone the pitch reading can fall to a string far below the voice for a moment. Those readings are not the
 * voice: a drop inside one held note is filled in, a loud one just an octave (or an octave and a fifth) down is the voice
 * itself misread, and any other becomes silence.
 */
function offTheDrone(raw: (number | null)[], drone: number[], step: number, loud: (i: number) => boolean): (number | null)[] {
  if (!drone.length) return raw;
  const out = [...raw], back = Math.round(0.2 / step), on = (x: number | null) => x !== null && drone.some((d) => Math.abs(mod(d - x + 6, 12) - 6) <= 0.6);
  for (let i = 1; i < raw.length; i++) {
    const x = raw[i], voice = near(out.slice(Math.max(0, i - back), i), back, back);
    if (x === null || !on(x) || voice === null || voice - x < 9) continue;
    let e = i;
    while (e < raw.length && on(raw[e]) && voice - raw[e]! >= 9) e++;
    if ((e - i) * step < 0.7) {
      const after = near(raw.slice(e, e + 6), 0, 6), same = after !== null && Math.abs(after - voice) < 2.2;
      const up = [12, 19].find((u) => Math.abs(x + u - voice) < 1.6);
      for (let j = i; j < e; j++) out[j] = same ? voice + ((after - voice) * (j - i + 1)) / (e - i + 1) : up && loud(j) ? raw[j]! + up : null;
    }
    i = e - 1;
  }
  return out;
}

/** Sa, from what songs do: they rest on it at the end, start on it, stay on it and on Pa, and a drone holds it. */
function findSa(ps: Piece[], drone: number[]): {sa: number; clear: number} {
  const long = ps.reduce((a, p) => a + p.to - p.from, 0), share = new Array<number>(12).fill(0);
  for (const p of ps) share[mod(p.p, 12)] += (p.to - p.from) / long;
  const held = (c: number) => (drone.some((d) => Math.min(mod(d - c, 12), mod(c - d, 12)) <= 0.5) ? 1 : 0);
  const score = share.map((x, c) => x + 0.6 * share[(c + 7) % 12] + (mod(ps.at(-1)!.p, 12) === c ? 0.3 : 0) + (mod(ps[0].p, 12) === c ? 0.2 : 0)
    + (drone.length ? 0.8 * held(c) + 0.5 * held(c + 7) : 0));
  const order = score.map((_, c) => c).sort((a, b) => score[b] - score[a]), c = order[0];
  // the octave that leaves the song sitting on and above Sa
  const mid = quantile(ps.flatMap((p) => new Array<number>(p.to - p.from).fill(p.p)), 0.35);
  return {sa: c + 12 * Math.floor((mid - c + 2) / 12), clear: (score[c] - score[order[1]]) / score[c]};
}

/** Notes heard only in passing are slides, not part of the scale: each is dropped when a neighbour is far stronger. */
function scaleOf(ps: Piece[], sa: number): number[] {
  const n = new Array<number>(12).fill(0);
  for (const p of ps) n[mod(p.p - sa, 12)] += p.to - p.from;
  const all = n.reduce((a, b) => a + b, 0);
  return n.flatMap((x, i) => (i === 0 || (x > all * 0.02 && x > 0.1 * Math.max(n[(i + 1) % 12], n[(i + 11) % 12])) ? [i] : []));
}

/** Every way to take one place for each of the seven swaras: the parent scales all ragas come from. */
const PARENTS: number[][] = [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]].flatMap((rg) => [5, 6].flatMap((m) => [[8, 9], [8, 10], [8, 11], [9, 10], [9, 11], [10, 11]].map((dn) => [0, ...rg, m, 7, ...dn])));
/** Two places side by side under one swara's other name (Ri as Ga's place, and so on): real, but rare. */
const rare = (s: number[]) => 0.015 * (Number(s[2] === 2 || s[1] === 3) + Number(s[6] === 9 || s[5] === 10));
/**
 * A real voice shakes and slides between its notes, and touches more places than its raga has. When more than seven
 * were heard, the scale is the parent scale the line stays closest to, less the swaras it never sings.
 */
function parentOf(line: (number | null)[], sa: number, heard: number[]): number[] {
  if (heard.length <= 7) return heard;
  const x = line.flatMap((y) => (y === null ? [] : [mod(y - sa, 12)]));
  const far = (y: number, s: number[]) => Math.min(1, ...s.map((p) => Math.abs(mod(y - p + 6, 12) - 6)));
  const best = PARENTS.map((s) => ({s, cost: x.reduce((a, y) => a + far(y, s), 0) / x.length + rare(s)})).reduce((a, b) => (b.cost < a.cost ? b : a)).s;
  return best.filter((p) => p === 0 || x.filter((y) => far(y, [p]) < 0.5).length > x.length * 0.02);
}

/** The swara of a semitone. 3 and 9-10 have two names; the one that leaves every swara used once is right. */
export const swaraOf = (semi: number, scale: number[]): Swara => {
  const has = (x: number) => scale.includes(x);
  const names: Swara[] = ['S', 'R', has(1) && has(2) && !has(3) && !has(4) ? 'G' : 'R', has(4) && !has(1) && !has(2) ? 'R' : 'G', 'G', 'M', 'M', 'P', 'D',
    has(8) && !has(10) && !has(11) ? 'N' : 'D', has(11) && !has(8) && !has(9) ? 'D' : 'N', 'N'];
  return names[mod(semi, 12)];
};

export const RATE = 30;
/** What is heard, ready to be cut: the voice's line in the singer's own tuning (`tune`: semitones off the grid), without the drone. */
export type Voice = {h: Heard; tune: number; raw: (number | null)[]; /** Semitones above A1, less `tune`. */ line: (number | null)[]; drone: number[]; /** Loudness: under `gate` nobody sings; `middling` is half way to `loudest`. */ gate: number; middling: number; loudest: number};
export function voiceOf(h: Heard, sa?: number): Voice {
  const {gate, drone} = droneGate(h);
  const heard = h.hz.map((x, i) => (h.sure[i] >= 0.5 && h.db[i] > gate && x > 0 ? toSemi(x) : null));
  const loudest = quantile(h.db.filter((_, i) => heard[i] !== null), 0.9), middling = (gate + loudest) / 2;
  const raw = offTheDrone(heard, drone, h.step, (i) => h.db[i] > middling);
  const smooth = raw.map((x, i) => (x === null ? null : near(raw, i, 2)));
  const voiced = smooth.filter((x): x is number => x !== null);
  if (voiced.length * h.step < 1) throw new Error('less than a second of singing was heard in this recording');
  // tuning: how far the singer's notes sit from A440's
  const a = voiced.reduce(([c, s], x) => [c + Math.cos(2 * Math.PI * x), s + Math.sin(2 * Math.PI * x)], [0, 0]);
  const tune = sa ? mod(toSemi(sa), 1) : mod(Math.atan2(a[1], a[0]) / (2 * Math.PI), 1);
  return {h, tune, raw, line: smooth.map((x) => (x === null ? null : x - tune)), drone, gate, middling, loudest};
}
/** A song from its notes: `sa` in semitones above A1 on the voice's own grid. The line and loudness are for the picture. */
export function songFrom(v: Voice, sa: number, saClear: number, scale: number[], notes: Note[]): Song {
  const {h, raw, line} = v, count = Math.ceil(h.duration * RATE);
  const at = Array.from({length: count}, (_, i) => Math.min(raw.length - 1, Math.max(0, Math.round((i / RATE - h.start) / h.step))));
  return {sa: +(A1 * 2 ** ((sa + v.tune) / 12)).toFixed(2), saClear: +saClear.toFixed(2), scale, notes, drone: v.drone.length > 0, rate: RATE,
    line: at.map((i) => (line[i] === null ? null : +(line[i]! - sa).toFixed(2))),
    loud: at.map((i) => (raw[i] === null ? 0 : +Math.min(1, 10 ** ((h.db[i] - v.loudest) / 20)).toFixed(2)))};
}
/** A pitch in Hz on a voice's grid. */
export const gridOf = (v: Voice, hz: number) => toSemi(hz) - v.tune;

/** Reads a whole recording. `sa` (Hz) and `scale`, when a person gave them, are taken as they are; `after`: only what is sung from there on (seconds). */
export function readSong(h: Heard, given: {sa?: number; scale?: number[]; after?: number} = {}): Song {
  const v = voiceOf(h, given.sa), {drone, middling} = v, skip = ((given.after ?? 0) - h.start) / h.step, line = v.line.map((x, i) => (i < skip ? null : x)), voiced = line.filter((x): x is number => x !== null);
  const lo = Math.floor(quantile(voiced, 0.01)) - 1, hi = Math.ceil(quantile(voiced, 0.99)) + 1;
  const every = Array.from({length: hi - lo + 1}, (_, i) => lo + i), change = 0.075 / h.step;
  // where the voice fades under a drone, the drone is what is left to hear
  const sung = (p: Piece) => !drone.length || Math.max(...h.db.slice(p.from, p.to)) > middling;
  const cut = (allowed: number[]) => tidy(splitRepeats(pieces(line, allowed, change).filter(sung), h.db, h.step), h.step);
  const first = cut(every);
  if (!first.length) throw new Error('no steady notes were heard in this recording');
  const found = given.sa ? {sa: Math.round(gridOf(v, given.sa)), clear: 1} : findSa(first, drone), sa = found.sa;
  const scale = given.scale ?? parentOf(line, sa, scaleOf(first, sa));
  const notes = cut(every.filter((p) => scale.includes(mod(p - sa, 12)))).map((p): Note => {
    const semi = p.p - sa;
    return {n: swaraOf(semi, scale), oct: Math.floor(semi / 12), semi, t: +(h.start + p.from * h.step).toFixed(3), d: +((p.to - p.from) * h.step).toFixed(3)};
  });
  return songFrom(v, sa, found.clear, scale, notes);
}
