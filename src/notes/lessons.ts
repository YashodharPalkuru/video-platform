/**
 * Kinds of music lesson. Each says which recordings it can be made from and how the parts of the recording are named;
 * a style that draws what the kind needs (SONG_STYLES `draws`) shows it. A new kind is one entry in LESSONS, one format
 * of the same id (templates/formats) and one video template. Pure and browser-safe.
 */
import type {Followed, Sung, Written} from './follow';
import {isRaga, isSong, TALAS, wordsOf, written, type Piece, type PieceLine} from './pieces';
import {ENGLISH} from './names';
import type {Note} from './read';
import {swaraOf} from './read';

/** A named stretch of the song, for the plate a scene shows. */
export type PartKind = 'listen' | 'sing' | 'line' | 'speed' | 'up' | 'down' | 'tune' | 'wrong' | 'right' | 'whole';
export type Part = {
  kind: PartKind; from: number; to: number; te: string; en: string;
  /** Its notes in the song's list: [first, one past the last]. A learner's turn names the notes of the turn before it. */ notes: [number, number];
  /** A learner's turn: the teacher sang the same this many seconds earlier. */ back?: number;
  /** A song's line in plain words. */ meaning?: string;
  /** speed: notes in a beat. */ rate?: number;
};
export type Beat = {t: number; /** 0-based place in the tala. */ n: number; hand: string};
/** What a kind of lesson adds to a song: everything a scene can draw beyond the notes. */
export type Extras = {title?: {en: string; te: string}; tala?: {en: string; te: string; beats: number}; parts: Part[]; beats?: Beat[]; notes: Note[]};

type Turn = {kind: PartKind; te: string; en: string; notes: Written[]; line?: PieceLine; rate?: number};
/** One way the teacher may have sung it. */
export type Plan = Turn[];
export type Draws = 'turns' | 'words' | 'beats' | 'scale' | 'offs';
export type LessonKind = {
  title: string; /** What a style must be able to draw. */ draws: Draws;
  /** The piece it needs, in words, and whether this one will do. Left out: any recording will do. */
  needs?: string; fits?: (p: Piece) => boolean;
  /** The ways it may have been sung, for the voice to choose between. */ plans: (p: Piece) => Plan[];
  /** The teacher may sing on after the written notes; that part is read freely. */ open?: boolean;
  /** The learner's turns are put in after each part. */ turns?: boolean;
  /** Last touches once the voice has been followed. Throws when the recording is not this lesson. */ finish?: (x: Extras, p: Piece, sung: Followed) => Extras;
};

const all = (p: Piece) => p.lines.flatMap((l) => written(l.notes));
const LISTEN = {kind: 'listen', te: 'వినండి', en: 'Listen'} as const;
export const SING = {kind: 'sing', te: 'మీరు పాడండి', en: 'Now you sing'} as const;
export const TUNE = {kind: 'tune', te: 'పాటలో వినండి', en: 'Now hear it in a tune'} as const;
const SPEEDS = [{te: 'మొదటి కాలం', en: '1 note a beat', rate: 1}, {te: 'రెండో కాలం', en: '2 notes a beat', rate: 2}, {te: 'మూడో కాలం', en: '4 notes a beat', rate: 4}] as const;
const times = <T>(v: T[], n: number): T[] => Array.from({length: n}, () => v).flat();

/** The beats under notes whose lengths in beats are known: a straight line through where they were sung. */
const beatsUnder = (notes: Sung[], lengths: number[], rate: number): number[] => {
  let b = 0; const at = lengths.map((x) => { const here = b; b += x / rate; return here; }), n = at.length;
  const mb = at.reduce((a, x) => a + x, 0) / n, mt = notes.reduce((a, x) => a + x.t, 0) / n;
  const step = at.reduce((a, x, i) => a + (x - mb) * (notes[i].t - mt), 0) / at.reduce((a, x) => a + (x - mb) ** 2, 0);
  return Array.from({length: Math.ceil(b - 1e-6)}, (_, i) => mt + (i - mb) * step);
};

export const LESSONS = {
  'music-lesson': {title: 'Sing it through', draws: 'scale', plans: (p) => [[{kind: 'whole', te: p.title.te, en: p.title.en, notes: all(p)}]], finish: (x) => ({...x, parts: []})},
  'repeat-after-me': {title: 'Repeat after me', draws: 'turns', turns: true, plans: (p) => [p.lines.map((l) => ({...LISTEN, notes: written(l.notes), line: l}))]},
  'song-lines': {title: 'A song, line by line', draws: 'words', needs: 'a song with its words', fits: isSong,
    plans: (p) => [p.lines.map((l, i) => ({kind: 'line', te: `${i + 1}`, en: `Line ${i + 1}`, notes: written(l.notes), line: l}))]},
  'three-speeds': {title: 'Three speeds', draws: 'beats', needs: 'an exercise with a tala and even notes', fits: (p) => !!p.tala && !isSong(p) && all(p).every((n) => n.beats === 1),
    plans: (p) => {
      const once = all(p), cycle = TALAS[p.tala!].hands.length;
      // each speed once through; each speed as long as the first; each speed one round of the tala
      const ways = [[1, 1, 1].map((k) => times(once, k)), [1, 2, 4].map((k) => times(once, k)), ...(once.length % cycle === 0 && once.length > cycle ? [[1, 2, 4].map((k) => times(once, 4).slice(0, cycle * k))] : [])];
      // many teachers come back to rest on the first note
      return ways.flatMap((w) => [w, [w[0], w[1], [...w[2], once[0]]]]).map((w) => w.map((notes, i) => ({kind: 'speed' as const, ...SPEEDS[i], notes})));
    },
    finish: (x, p, sung) => {
      const hands = TALAS[p.tala!].hands, beats: Beat[] = [];
      for (const part of x.parts) { const [a, b] = part.notes; for (const t of beatsUnder(sung.notes.slice(a, b), times([1], b - a), part.rate!)) beats.push({t: +t.toFixed(3), n: beats.length % hands.length, hand: hands[beats.length % hands.length]}); }
      return {...x, beats};
    }},
  'meet-the-raga': {title: 'Meet the raga', draws: 'scale', needs: 'a raga', fits: isRaga, open: true,
    plans: (p) => [[{kind: 'up', te: 'ఆరోహణ', en: 'Going up', notes: written(p.lines[0].notes)}, {kind: 'down', te: 'అవరోహణ', en: 'Coming down', notes: written(p.lines[1].notes)}]]},
  'fix-the-mistake': {title: 'Fix the mistake', draws: 'offs', needs: 'a short line (up to 8 notes)', fits: (p) => written(p.lines[0].notes).length <= 8 && !isRaga(p),
    plans: (p) => {
      const l = written(p.lines[0].notes), turn = (notes: Written[]): Turn => ({...LISTEN, notes}), upTo = l.map((_, i) => l.slice(0, i + 1)).slice(1);
      // she may stop at the wrong note or sing to the end; first sing it right, or not
      return upTo.flatMap((k) => [[k, k, l], [l, k, k, l], [l, k, l]]).filter((w, i, v) => v.findIndex((x) => x.map((y) => y.length).join() === w.map((y) => y.length).join()) === i).map((w) => w.map(turn));
    },
    finish: (x, _p, sung) => {
      const last = x.parts.length - 1, worst = sung.notes.map((n, i) => ({i, off: Math.abs(n.off)})).filter(({i}) => i < x.parts[last].notes[0]).sort((a, b) => b.off - a.off)[0];
      if (!worst || worst.off < 0.35) throw new Error('no wrong note was heard: every note sits on its step. Sing the mistake clearly, then the right way');
      const wrong = x.parts.findIndex((q) => worst.i >= q.notes[0] && worst.i < q.notes[1]), n = sung.notes[worst.i];
      const name = ENGLISH[n.n], how = n.off < 0 ? {te: 'కొంచెం తక్కువ', en: `${name} is too low`} : {te: 'కొంచెం ఎక్కువ', en: `${name} is too high`};
      return {...x, notes: x.notes.map((q, i) => (i === worst.i ? {...q, off: n.off} : q)),
        parts: x.parts.map((q, i) => (i < wrong ? q : i === wrong ? {...q, kind: 'wrong' as const, ...how} : i === last ? {...q, kind: 'whole' as const, te: 'ఇప్పుడు మొత్తం', en: 'Now the whole line'} : {...q, kind: 'right' as const, te: 'ఇదీ సరి', en: 'This is right'}))};
    }},
} as const satisfies Record<string, LessonKind>;
export type LessonId = keyof typeof LESSONS;
export const LESSON_IDS = Object.keys(LESSONS) as LessonId[];
export const lessonKind = (id: LessonId): LessonKind => LESSONS[id];

/** The followed notes as a song's, with the parts they were sung in. A part runs until the next one starts. */
export function extrasOf(plan: Plan, sung: Followed, p: Piece, duration: number): Extras {
  const scale = [...new Set(plan.flatMap((t) => t.notes.map((n) => ((n.semi % 12) + 12) % 12)))];
  let k = 0;
  const notes: Note[] = [], spans: [number, number][] = [];
  for (const t of plan) {
    const words = t.line ? wordsOf(t.line) : [], a = k;
    for (const [j, w] of t.notes.entries()) { const {off: _, ...n} = sung.notes[k++]; notes.push({...n, n: w.n ?? swaraOf(w.semi, scale), ...(words[j] ? {w: words[j]} : {})}); }
    spans.push([a, k]);
  }
  const from = spans.map(([a], i) => (i ? cutBefore(notes, a) : 0));
  return {title: p.raga && isRaga(p) ? {en: p.raga.en, te: `${p.raga.te} రాగం`} : p.title, ...(p.tala ? {tala: {en: TALAS[p.tala].en, te: TALAS[p.tala].te, beats: TALAS[p.tala].hands.length}} : {}), notes,
    parts: plan.map((t, i) => ({kind: t.kind, te: t.te, en: t.en, from: from[i], to: from[i + 1] ?? duration, notes: spans[i], ...(t.rate ? {rate: t.rate} : {}), ...(t.line?.meaning ? {meaning: t.line.meaning} : {})}))};
}
/** A cut sits just before a note, and never inside the one before it. */
export const LEAD = 0.12;
export const cutBefore = (notes: Pick<Note, 't' | 'd'>[], i: number) => +Math.max(notes[i].t - LEAD, notes[i - 1].t + notes[i - 1].d * 0.5).toFixed(3);

/** Phrases of a recording nobody wrote down: where the voice rests. */
export function byRests(notes: Note[], duration: number, rest = 0.45): Part[] {
  const starts = notes.flatMap((n, i) => (i === 0 || n.t - (notes[i - 1].t + notes[i - 1].d) >= rest ? [i] : []));
  return starts.map((a, i) => ({...LISTEN, from: i ? cutBefore(notes, a) : 0, to: i + 1 < starts.length ? cutBefore(notes, starts[i + 1]) : duration, notes: [a, starts[i + 1] ?? notes.length]}));
}
