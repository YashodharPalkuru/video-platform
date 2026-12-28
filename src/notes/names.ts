/** How notes are written: Telugu letters and English names, with a dot above or below for another octave. Browser-safe. */
import type {Note, Swara} from './read';

export const TELUGU: Record<Swara, string> = {S: 'స', R: 'రి', G: 'గ', M: 'మ', P: 'ప', D: 'ద', N: 'ని'};
export const ENGLISH: Record<Swara, string> = {S: 'Sa', R: 'Ri', G: 'Ga', M: 'Ma', P: 'Pa', D: 'Da', N: 'Ni'};
export const LETTERS = ['te', 'en', 'both'] as const;
export type Letters = (typeof LETTERS)[number];
/** Plain text for a terminal, a caption or a shot's line: "Sa", "Sa'" an octave up, "Sa," an octave down. */
export const say = (n: Pick<Note, 'n' | 'oct'>, telugu = false) => (telugu ? TELUGU : ENGLISH)[n.n] + (n.oct > 0 ? "'" : ',').repeat(Math.abs(n.oct));

const PITCHES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** The nearest key of a harmonium or keyboard: 146.8 -> "D3". */
export const keyOf = (hz: number) => { const m = Math.round(69 + 12 * Math.log2(hz / 440)); return `${PITCHES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`; };
