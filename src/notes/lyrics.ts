/**
 * The words of a song, shown a line at a time under its notes: one row for each phrase, in the order they are sung, the
 * Telugu first and, after a "|", how it is said in English letters. A row of "-" is a phrase without words. Pure.
 */
export type LyricLine = {from: number; to: number; te: string; en: string};
type Row = {te: string; en: string} | undefined;

export const lyricRows = (text: string): Row[] => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l, i) => {
  if (l === '-') return undefined;
  const [te, en = '', ...more] = l.split('|').map((x) => x.trim());
  if (!te || more.length) throw new Error(`line ${i + 1} of the lyrics, "${l}": write the Telugu, then | and the English letters`);
  return {te, en};
});

/** Each row on its phrase. `phrases`: when each starts and ends, in seconds. */
export function placeLyrics(rows: Row[], phrases: [from: number, to: number][]): LyricLine[] {
  if (rows.length !== phrases.length) throw new Error(`the lyrics have ${rows.length} lines and ${phrases.length} phrases were sung: one line for each, a repeated line written again, "-" for a phrase without words. The phrases start at ${phrases.map(([a]) => a.toFixed(1)).join(', ')} s`);
  return rows.flatMap((r, i) => (r ? [{from: phrases[i][0], to: phrases[i][1], ...r}] : []));
}
