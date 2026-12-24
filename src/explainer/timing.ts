/** Voice timing: where each shot's line falls in the voice (from ElevenLabs' character alignment). Pure (tested). */
export type Alignment = {characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[]};
export type Word = [word: string, start: number, end: number];
/** The spoken words with their times. */
export const words = (al: Alignment): Word[] => {
  const out: Word[] = [];
  let open = false;
  al.characters.forEach((c, i) => {
    if (/\s/.test(c)) { open = false; return; }
    if (open) { const w = out.at(-1)!; w[0] += c; w[2] = al.character_end_times_seconds[i]; return; }
    out.push([c, al.character_start_times_seconds[i], al.character_end_times_seconds[i]]); open = true;
  });
  return out;
};
const fail = (m: string): never => { throw new Error(m); };
/** Each shot's start and end in the voice: its line found in the spoken characters, in order. */
export function shotTimes(al: Alignment, shots: {id: string; line: string}[]): [string, number, number][] {
  const chars = al.characters.join('');
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ');
  let pos = 0;
  return shots.map((sh) => {
    const line = norm(sh.line);
    const i = chars.indexOf(line, pos);
    if (i < 0) fail(`shot ${sh.id}: its line is not in the spoken text: "${line.slice(0, 50)}"`);
    const j = i + line.length - 1;
    pos = j;
    return [sh.id, +al.character_start_times_seconds[i].toFixed(2), +al.character_end_times_seconds[j].toFixed(2)];
  });
}

/** Words a narrator speaks per second, for estimated timings (an even explainer pace). */
export const ESTIMATE_WPS = 2.6;
/** Telugu words are longer: 1.8 a second, measured on two Shorts of 80 words that mix in English technical words. */
const TELUGU_WPS = 1.8;
/** A Telugu script, also when half its words are English: one word in seven is written in Telugu letters. */
export const isTelugu = (text: string) => { const w = text.split(/\s+/).filter(Boolean); return w.filter((x) => /[\u0C00-\u0C7F]/.test(x)).length * 7 >= Math.max(1, w.length); };
export const wordsPerSecond = (text: string) => (isTelugu(text) ? TELUGU_WPS : ESTIMATE_WPS);
/** No estimated shot is shorter than this: a picture needs time to land. */
export const ESTIMATE_MIN = 4;
/**
 * Shot timings without a voice, from each line's word count: back to back, words / wordsPerSecond seconds each, at least
 * ESTIMATE_MIN. For dry runs and previews before the paid voice; `vp explainer voice` replaces them with real timings.
 */
export function estimateTimes(shots: {id: string; line: string}[], wps = wordsPerSecond(shots.map((x) => x.line).join(' ')), min = ESTIMATE_MIN): [string, number, number][] {
  let t = 0;
  return shots.map((sh) => {
    const words = sh.line.trim().split(/\s+/).filter(Boolean).length;
    const d = Math.max(min, words / wps), a = t;
    t += d;
    return [sh.id, +a.toFixed(2), +t.toFixed(2)];
  });
}

/**
 * A character alignment for lines spoken one after another (the free draft voice): each line's characters spread evenly
 * over its own span, one space between lines. Shot boundaries are exact; words inside a line are estimates.
 */
export const spanAlignment = (lines: string[], spans: [number, number][]): Alignment => {
  const al: Alignment = {characters: [], character_start_times_seconds: [], character_end_times_seconds: []};
  lines.forEach((line, i) => {
    const [a, b] = spans[i], chars = [...line], step = chars.length ? (b - a) / chars.length : 0;
    if (i > 0) { al.characters.push(' '); al.character_start_times_seconds.push(a); al.character_end_times_seconds.push(a); }
    chars.forEach((ch, k) => { al.characters.push(ch); al.character_start_times_seconds.push(+(a + k * step).toFixed(3)); al.character_end_times_seconds.push(+(a + (k + 1) * step).toFixed(3)); });
  });
  return al;
};

/** The language a script is written in, when its letters say so (Indian scripts); undefined for Latin text. */
export const scriptLanguage = (text: string): string | undefined => {
  const n = (re: RegExp) => (text.match(re) ?? []).length;
  const te = n(/[\u0C00-\u0C7F]/g), hi = n(/[\u0900-\u097F]/g), ta = n(/[\u0B80-\u0BFF]/g), kn = n(/[\u0C80-\u0CFF]/g);
  const best = Math.max(te, hi, ta, kn);
  if (best < 10) return undefined;
  return best === te ? 'te' : best === hi ? 'hi' : best === ta ? 'ta' : 'kn';
};
