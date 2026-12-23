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
import type {Layout} from '../explainer/host';
import type {Alignment} from '../explainer/timing';
import {say, type Letters} from './names';
import type {Note, Song} from './read';

/** The song styles: the scene for a phrase and the one for a held note (video kit styles/song.tsx). */
export const SONG_STYLES = {
  'dusk-river': {phrase: 'river-line', held: 'held-note'},
  muggu: {phrase: 'petals', held: 'bloom'},
} as const;
export type SongStyle = keyof typeof SONG_STYLES;
/** voice/notes.json: what the scenes draw from. */
export type SongFile = Song & {letters: Letters; duration: number};

/** What is left of the recording before the first note and after the last one, at most. */
const BEFORE = 1, AFTER = 1;
/** The song without the wait before it and after it (switching the camera on and off). `from`: seconds cut off the start. */
export function trim(song: SongFile): {song: SongFile; from: number} {
  const last = song.notes[song.notes.length - 1], k = song.rate;
  const a = Math.floor(Math.max(0, song.notes[0].t - BEFORE) * k), from = a / k, to = Math.min(song.duration, last.t + last.d + AFTER), b = Math.ceil(to * k);
  return {from, song: {...song, duration: +(to - from).toFixed(3), notes: song.notes.map((n) => ({...n, t: +(n.t - from).toFixed(3)})), line: song.line.slice(a, b), loud: song.loud.slice(a, b)}};
}

/** Shots are 3 to 11 seconds, 6 when the song leaves it open. */
const LEAST = 3, MOST = 11, IDEAL = 6;
/** A cut comes this long before the note it opens on. */
const LEAD = 0.12;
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

export type Lesson = {
  shots: {id: string; line: string; scene: string; library: {scene: string}; intent: 'establish' | 'focus' | 'context' | 'reveal' | 'breath'}[];
  times: [string, number, number][]; alignment: Alignment; places: Layout[];
};
/** The shot list, its times and the captions' timing: each shot's line is the notes sung in it. */
export function lessonOf(song: Pick<SongFile, 'notes' | 'duration'>, style: SongStyle, telugu = false): Lesson {
  const ps = phrases(song.notes, song.duration), scenes = SONG_STYLES[style], pad = String(ps.length).length;
  const id = (i: number) => `p${String(i + 1).padStart(Math.max(2, pad), '0')}`;
  const shots = ps.map((p, i) => {
    const held = heldIn(p), scene = held ? scenes.held : scenes.phrase;
    return {id: id(i), line: p.notes.map((n) => say(n, telugu)).join(' '), scene: `${id(i)}-${scene}`, library: {scene: `${style}/${scene}`}, intent: i === 0 ? 'establish' as const : held ? 'breath' as const : climb(p) > 2 ? 'focus' as const : 'context' as const};
  });
  const alignment: Alignment = {characters: [], character_start_times_seconds: [], character_end_times_seconds: []};
  const put = (c: string, a: number, b: number) => { alignment.characters.push(c); alignment.character_start_times_seconds.push(+a.toFixed(3)); alignment.character_end_times_seconds.push(+b.toFixed(3)); };
  song.notes.forEach((n, i) => {
    if (i) put(' ', song.notes[i - 1].t + song.notes[i - 1].d, n.t);
    const cs = [...say(n, telugu)]; cs.forEach((c, k) => put(c, n.t + (n.d * k) / cs.length, n.t + (n.d * (k + 1)) / cs.length));
  });
  return {shots, times: ps.map((p, i) => [id(i), +p.from.toFixed(3), +p.to.toFixed(3)]), alignment, places: places(ps)};
}
