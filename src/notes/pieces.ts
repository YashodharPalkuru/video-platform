/**
 * Known exercises, ragas and songs: templates/pieces/<id>.json, and the channel's own in <channel>/pieces/. With one of
 * these the notes on screen are the written ones, and the recording only says when each is sung (follow.ts).
 * Browser-safe; piece-library.ts reads the files.
 *
 * Notes are written "S R1 G3:2 P, S'": the step's own number says which one it is, `'` or `,` an octave up or down, and
 * `:2` two beats long. Words go one to a note; "-" is a note that carries the word before it.
 */
import {z} from 'zod';
import type {Note, Swara} from './read';
import type {Written} from './follow';

/** Semitones above Sa of every step. S and P have one place; the others are always written with their number. */
export const STEPS: Record<string, number> = {S: 0, R1: 1, R2: 2, R3: 3, G1: 2, G2: 3, G3: 4, M1: 5, M2: 6, P: 7, D1: 8, D2: 9, D3: 10, N1: 9, N2: 10, N3: 11};
const TOKEN = /^([SRGMPDN][123]?)('*|,*)(?::(\d+(?:\.\d+)?))?$/;
export const written = (text: string): Written[] => text.trim().split(/\s+/).map((t) => {
  const m = TOKEN.exec(t), step = m ? STEPS[m[1]] : undefined;
  if (!m || step === undefined) throw new Error(`"${t}" is not a note: write S R1 R2 R3 G1 G2 G3 M1 M2 P D1 D2 D3 N1 N2 N3, with ' or , for another octave and :2 for two beats`);
  const oct = m[2].length * (m[2].startsWith("'") ? 1 : -1);
  return {n: m[1][0] as Swara, semi: step + 12 * oct, beats: Number(m[3] ?? 1)};
});

/** Talas: what the hand does on each beat. */
export const TALAS = {
  adi: {en: 'Adi tala', te: 'ఆది తాళం', hands: ['clap', 'little finger', 'ring finger', 'middle finger', 'clap', 'wave', 'clap', 'wave']},
  rupaka: {en: 'Rupaka tala', te: 'రూపక తాళం', hands: ['clap', 'clap', 'wave']},
  misrachapu: {en: 'Misra Chapu', te: 'మిశ్ర చాపు', hands: ['clap', '', '', 'clap', '', 'clap', '']},
} as const;
export type Tala = keyof typeof TALAS;

const Name = z.object({en: z.string().min(1), te: z.string().min(1)}).strict();
const NoteLine = z.string().superRefine((s, c) => { try { written(s); } catch (e) { c.addIssue({code: 'custom', message: (e as Error).message}); } });
const Words = z.object({en: z.string(), te: z.string()}).strict();
export const Piece = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,40}$/), title: Name, raga: Name.optional(), tala: z.enum(Object.keys(TALAS) as [Tala, ...Tala[]]).optional(),
  /** `way`: a raga's scale going up or coming down. */
  lines: z.array(z.object({notes: NoteLine, words: Words.optional(), meaning: z.string().max(70).optional(), way: z.enum(['up', 'down']).optional()}).strict()).min(1),
  /** Where the notes come from, and what nobody who knows has checked yet. */
  source: z.string().min(1), unchecked: z.array(z.string()).default([]),
}).strict().superRefine((p, c) => p.lines.forEach((l, i) => {
  if (!l.words) return;
  for (const k of ['en', 'te'] as const) { const n = l.words[k].trim().split(/\s+/).length, of = l.notes.trim().split(/\s+/).length; if (n !== of) c.addIssue({code: 'custom', path: ['lines', i, 'words', k], message: `${n} words for ${of} notes: one for each, "-" where a note carries the word before it`}); }
}));
export type Piece = z.infer<typeof Piece>;
export type PieceLine = Piece['lines'][number];
/** What a piece can be used for. */
export const isRaga = (p: Piece) => p.lines.length === 2 && p.lines[0].way === 'up' && p.lines[1].way === 'down';
export const isSong = (p: Piece) => p.lines.every((l) => l.words);
/** The semitones a piece uses, in one octave. */
export const scaleIn = (p: Piece) => [...new Set(p.lines.flatMap((l) => written(l.notes).map((n) => ((n.semi % 12) + 12) % 12)))].sort((a, b) => a - b);
/** The words of a line, one for each note; undefined where a note carries the word before it. */
export const wordsOf = (l: PieceLine): (Note['w'] | undefined)[] => {
  if (!l.words) return written(l.notes).map(() => undefined);
  const en = l.words.en.trim().split(/\s+/), te = l.words.te.trim().split(/\s+/);
  return en.map((w, i) => (w === '-' ? undefined : {en: w, te: te[i]}));
};
