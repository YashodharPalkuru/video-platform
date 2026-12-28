/**
 * A song as a shot list: cut where phrases end, each shot's scene and the singer's place chosen from what is sung there.
 * Pure and browser-safe. The rules:
 *
 *   one note held long          -> the held scene, the singer close
 *   the voice climbs            -> the singer stands in front
 *   the voice comes down        -> the singer in the round corner window, the notes take the picture
 *   it stays where it is        -> the singer in the side panel
 *   the last shot               -> close
 */
import type {LyricLine} from './lyrics';
import type {Layout} from '../explainer/host';
import type {Alignment} from '../explainer/timing';
import type {Intent} from '../styles/intents';
import {LEAD, LESSONS, type Draws, type Extras, type LessonId, type Part} from './lessons';
import {say, type Letters} from './names';
import type {Note, Song} from './read';

/**
 * The song styles: the scene for a phrase and the one for a held note (video kit styles/song*.tsx), what a style can
 * draw beyond the notes, and the singer's place when it has one of its own (`window`: the middle of the round window
 * and its width, as shares of the frame; also where a singer goes who could not be cut out). Without one the singer moves with the tune (places).
 */
type StyleEntry = {/** Has room for the song's words. */ lyrics?: true; phrase: string; held: string; draws: readonly Draws[]; seat?: Layout; window?: {x: number; y: number; size: number}};
export const SONG_STYLES = {
  'dusk-river': {phrase: 'river-line', held: 'held-note', draws: ['scale'], lyrics: true},
  muggu: {phrase: 'petals', held: 'bloom', draws: ['scale']},
  'old-radio': {phrase: 'dial', held: 'tuned-in', draws: ['scale', 'turns'], seat: 'window', window: {x: 0.2083, y: 0.6806, size: 0.224}},
  'palm-leaf': {phrase: 'cut-in-leaf', held: 'one-word', draws: ['scale', 'words'], seat: 'window', window: {x: 0.8594, y: 0.8056, size: 0.18}},
  'lamp-hall': {phrase: 'beat-lamps', held: 'all-lit', draws: ['scale', 'beats'], seat: 'centre', window: {x: 0.5, y: 0.75, size: 0.23}},
  'star-path': {phrase: 'raga-shape', held: 'one-star', draws: ['scale'], seat: 'front', window: {x: 0.825, y: 0.52, size: 0.29}},
  'paper-steps': {phrase: 'climb', held: 'landing', draws: ['scale', 'offs'], seat: 'window', window: {x: 0.885, y: 0.8, size: 0.17}},
} as const satisfies Record<string, StyleEntry>;
export type SongStyle = keyof typeof SONG_STYLES;
export const songStyle = (id: SongStyle): StyleEntry => SONG_STYLES[id];
/** The styles that can show a kind of lesson; its own first. */
const OWN: Partial<Record<LessonId, SongStyle>> = {'repeat-after-me': 'old-radio', 'song-lines': 'palm-leaf', 'three-speeds': 'lamp-hall', 'meet-the-raga': 'star-path', 'fix-the-mistake': 'paper-steps'};
export const stylesFor = (lesson: LessonId): SongStyle[] => { const own = OWN[lesson], can = (Object.keys(SONG_STYLES) as SongStyle[]).filter((s) => songStyle(s).draws.includes(LESSONS[lesson].draws)); return own ? [own, ...can.filter((s) => s !== own)] : can; };

/** voice/notes.json: what the scenes draw from. `parts` and the rest: a lesson of known notes (lessons.ts). */
export type SongFile = Song & {letters: Letters; duration: number; lesson?: LessonId; piece?: string; /** The words, a line for each phrase. */ lyrics?: LyricLine[]} & Partial<Omit<Extras, 'notes'>>;

/** What is left of the recording before the first note and after the last one, at most. */
const BEFORE = 1, AFTER = 1;
/** The song without the wait before it and after it (switching the camera on and off). `from`: seconds cut off the start. */
export function trim(song: SongFile): {song: SongFile; from: number} {
  const last = song.notes[song.notes.length - 1], k = song.rate;
  const a = Math.floor(Math.max(0, song.notes[0].t - BEFORE) * k), from = a / k, to = Math.min(song.duration, last.t + last.d + AFTER), b = Math.ceil(to * k);
  const move = <T extends {from: number; to: number}>(v: T[]) => v.map((p) => ({...p, from: +Math.max(0, p.from - from).toFixed(3), to: +Math.min(to - from, p.to - from).toFixed(3)}));
  return {from, song: {...song, ...(song.parts ? {parts: move(song.parts)} : {}), ...(song.beats ? {beats: song.beats.map((b) => ({...b, t: +(b.t - from).toFixed(3)}))} : {}), duration: +(to - from).toFixed(3), notes: song.notes.map((n) => ({...n, t: +(n.t - from).toFixed(3)})), line: song.line.slice(a, b), loud: song.loud.slice(a, b)}};
}

/** Shots are 3 to 11 seconds, 6 when the song leaves it open. */
const LEAST = 3, MOST = 11, IDEAL = 6;
/** A note this long can carry a shot by itself. */
export const HELD = 1.8;

export type Phrase = {from: number; to: number; notes: Note[]};
/** Where the song is cut: the best set of cuts, each just before a note. A rest, a long note's end and a turn of the tune are good places. */
export function phrases(notes: Note[], duration: number): Phrase[] {
  const at = notes.map((n, i) => (i === 0 ? 0 : Math.max(n.t - LEAD, notes[i - 1].t + notes[i - 1].d * 0.5)));
  const good = notes.map((n, i) => {
    if (i === 0) return 0;
    const p = notes[i - 1], rest = n.t - (p.t + p.d), next = notes[i + 1], turn = i > 1 && next && Math.sign(p.semi - notes[i - 2].semi) * Math.sign(next.semi - n.semi) < 0;
    return Math.min(2, rest * 4) + (p.d >= 1.2 ? 1.2 : 0) + (turn ? 0.5 : 0) + (n.d >= HELD ? 0.8 : 0) + (p.n === 'S' ? 0.2 : 0);
  });
  const cost = (from: number, to: number) => { const d = to - from; return ((d - IDEAL) / 3) ** 2 + (d < LEAST ? (LEAST - d) * 6 : 0) + (d > MOST ? (d - MOST) * 2 : 0); };
  const best = [0, ...notes.map(() => Infinity)], from = [0, ...notes.map(() => 0)];
  for (let e = 1; e <= notes.length; e++) for (let s = 0; s < e; s++) {
    const c = best[s] + cost(at[s], e === notes.length ? duration : at[e]) - (e === notes.length ? 0 : good[e]);
    if (c < best[e]) { best[e] = c; from[e] = s; }
  }
  const out: Phrase[] = [];
  for (let e = notes.length; e > 0; e = from[e]) out.unshift({from: at[from[e]], to: e === notes.length ? duration : at[e], notes: notes.slice(from[e], e)});
  return out;
}

/** The note that fills a phrase, if one does. */
const heldIn = (p: Phrase) => { const n = p.notes.reduce((a, x) => (x.d > a.d ? x : a)); return n.d >= HELD && n.d >= (p.to - p.from) * 0.4 && p.notes.length <= 3; };
/** Semitones the voice climbs (or falls) over a phrase, by its longer notes. */
const climb = (p: Phrase) => { const k = Math.max(1, Math.ceil(p.notes.length / 3)), mean = (v: Note[]) => v.reduce((a, n) => a + n.semi * n.d, 0) / v.reduce((a, n) => a + n.d, 0); return mean(p.notes.slice(-k)) - mean(p.notes.slice(0, k)); };
/** Where the singer is in each phrase. */
export const places = (ps: Phrase[]): Layout[] => ps.map((p, i): Layout => {
  if (heldIn(p) || (i === ps.length - 1 && i > 0)) return 'close';
  const up = climb(p);
  return i === 0 || up > 2 ? 'front' : up < -2 ? 'corner' : 'panel';
});

/** A lesson of known notes is cut where its parts change; parts too short to look at alone, and a turn with its answer, share a shot. */
export function partShots(parts: Part[], notes: Note[]): (Phrase & {parts: Part[]})[] {
  const out: (Phrase & {parts: Part[]})[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && (p.kind === 'sing' || last.to - last.from < LEAST)) { last.to = p.to; last.parts.push(p); } else out.push({from: p.from, to: p.to, notes: [], parts: [p]});
  }
  if (out.length > 1 && out[out.length - 1].to - out[out.length - 1].from < LEAST) { const p = out.pop()!, last = out[out.length - 1]; last.to = p.to; last.parts.push(...p.parts); }
  for (const s of out) s.notes = s.parts.filter((p) => p.kind !== 'sing').flatMap((p) => notes.slice(...p.notes));
  return out;
}
/** What a part is for; the formats' sections say the same. */
const INTENT = {listen: 'focus', sing: 'cause', line: 'section', speed: 'count', up: 'establish', down: 'context', tune: 'focus', wrong: 'compare', right: 'punchline', whole: 'context'} as const satisfies Record<Part['kind'], Intent>;

export type Lesson = {
  shots: {id: string; line: string; scene: string; library: {scene: string}; intent: Intent}[];
  times: [string, number, number][]; alignment: Alignment; places: Layout[];
};
/** The shot list, its times and the captions' timing: each shot's line is the notes sung in it, or the song's words. */
export function lessonOf(song: Pick<SongFile, 'notes' | 'duration' | 'parts'>, style: SongStyle, telugu = false): Lesson {
  const known = song.parts?.length ? partShots(song.parts, song.notes) : undefined, ps: (Phrase & {parts?: Part[]})[] = known ?? phrases(song.notes, song.duration), look = songStyle(style), pad = String(ps.length).length;
  const id = (i: number) => `p${String(i + 1).padStart(Math.max(2, pad), '0')}`;
  const spoken = (n: Note) => n.w?.[telugu ? 'te' : 'en'] ?? say(n, telugu);
  const shots = ps.map((p, i) => {
    const held = !p.parts && heldIn(p), scene = held ? look.held : look.phrase;
    return {id: id(i), line: p.notes.map(spoken).join(' '), scene: `${id(i)}-${scene}`, library: {scene: `${style}/${scene}`},
      intent: p.parts ? INTENT[p.parts[0].kind] : i === 0 ? 'establish' as const : held ? 'breath' as const : climb(p) > 2 ? 'focus' as const : 'context' as const};
  });
  const alignment: Alignment = {characters: [], character_start_times_seconds: [], character_end_times_seconds: []};
  const put = (c: string, a: number, b: number) => { alignment.characters.push(c); alignment.character_start_times_seconds.push(+a.toFixed(3)); alignment.character_end_times_seconds.push(+b.toFixed(3)); };
  song.notes.forEach((n, i) => {
    if (i) put(' ', song.notes[i - 1].t + song.notes[i - 1].d, n.t);
    const cs = [...spoken(n)]; cs.forEach((c, k) => put(c, n.t + (n.d * k) / cs.length, n.t + (n.d * (k + 1)) / cs.length));
  });
  return {shots, times: ps.map((p, i) => [id(i), +p.from.toFixed(3), +p.to.toFixed(3)]), alignment, places: look.seat ? ps.map(() => look.seat!) : places(ps)};
}
