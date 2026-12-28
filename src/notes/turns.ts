/**
 * Repeat after me: after each phrase the teacher waits, and the learner sings it back. The recording is cut to its
 * phrases and a silent turn as long as the phrase goes in after each, so nobody has to leave the gaps while singing.
 * Pure: the new song, and the pieces of the recording to join (explainer/sing-edit.ts does the files).
 */
import type {SongFile} from './lesson';
import {SING, type Part} from './lessons';

/** Seconds of the recording, then how long the picture waits on its last frame. */
export type Clip = {from: number; to: number; hold: number};
/** Kept before a phrase, after it, and between the turn and the next phrase. */
const BEFORE = 0.35, AFTER = 0.2, REST = 0.45;

export function withTurns(song: SongFile): {song: SongFile; clips: Clip[]} {
  const clips: Clip[] = [], parts: Part[] = [], notes = song.notes.map((n) => ({...n})), k = song.rate, line: (number | null)[] = [], loud: number[] = [];
  let now = 0, end = 0;
  for (const p of song.parts ?? []) {
    const mine = song.notes.slice(...p.notes), first = mine[0].t, last = mine[mine.length - 1], stop = last.t + last.d;
    // on the picture's own grid, so that the notes, the sound and the frames stay together
    const from = Math.floor(Math.max(end, first - BEFORE) * k) / k, to = Math.ceil(Math.min(p.to, stop + AFTER) * k) / k, hold = Math.ceil((BEFORE + stop - first + REST) * k) / k;
    const shift = now - from, turn = now + (to - from);
    for (let i = p.notes[0]; i < p.notes[1]; i++) notes[i].t = +(notes[i].t + shift).toFixed(3);
    parts.push({...p, from: +now.toFixed(3), to: +turn.toFixed(3)}, {...SING, from: +turn.toFixed(3), to: +(turn + hold).toFixed(3), notes: p.notes, back: +(turn + BEFORE - first - shift).toFixed(3)});
    const a = Math.round(from * k), n = Math.round((to - from) * k), h = Math.round(hold * k);
    for (let i = 0; i < n + h; i++) { line.push(i < n ? song.line[a + i] ?? null : null); loud.push(i < n ? song.loud[a + i] ?? 0 : 0); }
    clips.push({from, to, hold}); now = turn + hold; end = to;
  }
  return {clips, song: {...song, notes, parts, line, loud, duration: +now.toFixed(3)}};
}
