/**
 * Watched motion review: does the motion explain what the voice says? Pure (no fs, no ffmpeg) so tests can check it.
 *
 * Counting motion types (vp variety) only stops repetition. A reviewer that WATCHES short clips, with the words and
 * their times beside the frames, can judge what matters: the picture acts out each line, lands on the stressed word,
 * keeps one thing in focus and carries objects across cuts. cli/watch.ts writes the frames and one brief per reviewer;
 * each brief goes to a fresh agent; the panel's median decides (docs/standard.md §13).
 */

export const WATCH_KEYS = ['explains', 'sync', 'focus', 'continuity', 'calm'] as const;
export type WatchKey = (typeof WATCH_KEYS)[number];

/** What each score means (0-10). Shown to the reviewer; keep them concrete. */
export const WATCH_RUBRIC: Record<WatchKey, string> = {
  explains: 'Each line is ACTED OUT by the picture: "grows" makes something grow, "breaks" breaks it, "both" brings two together. 10 = a viewer with the sound off could follow the idea; 0 = the picture only shows words or decoration.',
  sync: 'The meaningful change lands on the word that carries it (within about a third of a second), with a small wind-up before and a settle after. 0 = changes happen at random times or long before/after their words.',
  focus: 'One main move at a time; the eye always knows where to look. 0 = several things change at once, or labels keep swapping while something else moves.',
  continuity: 'The same object (a lock, a wall, a key) stays on screen and changes or moves across lines and scene cuts, instead of being cut away and redrawn. 0 = every line is a new picture.',
  calm: 'No motion that means nothing: no label pills swapping text, no pulsing, zooming in and out, or popping on a timer. 10 = every movement carries meaning; 0 = most movement is filler.',
};

export type Cue = {start: number; end: number; text: string};
export type Word = {text: string; start: number; end: number};

/** Lines (cues) from word timings: break at sentence ends and commas, or after `max` words. */
export function cuesFromWords(words: Word[], max = 9): Cue[] {
  const out: Cue[] = []; let cur: Word[] = [];
  const flush = () => { if (cur.length) out.push({start: cur[0].start, end: cur[cur.length - 1].end, text: cur.map((w) => w.text).join(' ')}); cur = []; };
  for (const w of words) { cur.push(w); if (/[.?!:,;]$/.test(w.text) || cur.length >= max) flush(); }
  flush();
  return out;
}

/** SubRip (.srt) to cues, optionally cut to [from, to) seconds and shifted so `from` is 0. */
export function parseSrt(srt: string, from = 0, to = Infinity): Cue[] {
  const ts = (s: string) => { const [h, m, rest] = s.split(':'); const [sec, ms] = rest.split(','); return +h * 3600 + +m * 60 + +sec + +ms / 1000; };
  const out: Cue[] = [];
  for (const block of srt.replace(/\r/g, '').split(/\n\n+/)) {
    const m = /(\d+:\d+:\d+,\d+)\s*-->\s*(\d+:\d+:\d+,\d+)\n([\s\S]+)/.exec(block);
    if (!m) continue;
    const start = ts(m[1]), end = ts(m[2]);
    if (end <= from || start >= to) continue;
    out.push({start: +(start - from).toFixed(2), end: +(end - from).toFixed(2), text: m[3].replace(/\n/g, ' ').trim()});
  }
  return out;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/**
 * The brief for one reviewer. `sheets`: contact sheets in time order, each covering `perSheet` seconds at `fps` frames a
 * second, every tile stamped with its time. The reviewer answers with JSON only (parseVerdict reads it).
 */
export function watchBrief(o: {seconds: number; sheets: string[]; fps: number; perSheet: number; cues: Cue[]; clip?: string}): string {
  return `You are reviewing the MOTION of a ${o.seconds.toFixed(1)}-second piece of an explainer video (1920x1080). You cannot hear it, so the narration is given below with times. Judge one thing: does the motion explain what the voice says, when it says it? Do not judge colours, fonts or layout except where they hide the motion.

Frames: ${o.sheets.length} contact sheet(s), in time order, ${o.fps} frames a second, ${o.perSheet} s per sheet. Every tile has its time (seconds) in the corner. Open every sheet.
${o.sheets.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}
${o.clip ? `The clip itself: ${o.clip} (ffmpeg is available if you need more frames).\n` : ''}
Narration (start-end seconds, then the words):
${o.cues.map((c) => `  ${fmt(c.start)}-${fmt(c.end)}  ${c.text}`).join('\n')}

For every narration line, write down what changes on screen during it and whether that change acts out the line. Then score 0-10:
${WATCH_KEYS.map((k) => `- ${k}: ${WATCH_RUBRIC[k]}`).join('\n')}

Be strict and truthful. Score what you see, not what was probably intended. A picture that only shows the words as text labels does not explain.

Answer with JSON only, no other text:
{"lines":[{"t":"0:01.2","says":"short quote","screen":"what changes","acts_out":true}],"scores":{${WATCH_KEYS.map((k) => `"${k}":0`).join(',')}},"worst":["the 3 worst moments, with times"],"verdict":"one sentence"}`;
}

export type Verdict = {scores: Record<WatchKey, number>; lines?: {t: string; says: string; screen: string; acts_out: boolean}[]; worst?: string[]; verdict?: string};

/** Reads a reviewer's answer: the first JSON object in the text, with all five scores 0-10. */
export function parseVerdict(text: string): Verdict {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('no JSON in the review');
  const v = JSON.parse(text.slice(a, b + 1)) as Verdict;
  for (const k of WATCH_KEYS) {
    const n = v.scores?.[k];
    if (typeof n !== 'number' || n < 0 || n > 10) throw new Error(`score "${k}" missing or not 0-10`);
  }
  return v;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Panel result: median per score, overall = mean of the medians, spread = largest max-min gap across reviewers. */
export function panelScore(vs: Verdict[]) {
  const med = Object.fromEntries(WATCH_KEYS.map((k) => [k, median(vs.map((v) => v.scores[k]))])) as Record<WatchKey, number>;
  const overall = +(WATCH_KEYS.reduce((s, k) => s + med[k], 0) / WATCH_KEYS.length).toFixed(2);
  const spread = Math.max(...WATCH_KEYS.map((k) => Math.max(...vs.map((v) => v.scores[k])) - Math.min(...vs.map((v) => v.scores[k]))));
  const actedOut = vs.flatMap((v) => v.lines ?? []);
  return {median: med, overall, spread, reviewers: vs.length, linesActedOut: actedOut.length ? +(actedOut.filter((l) => l.acts_out).length / actedOut.length).toFixed(2) : null};
}

/** Pass when the median `explains` and the overall both reach the target (channel.yaml standard.watch). */
export const watchPasses = (p: ReturnType<typeof panelScore>, target: {explains: number; overall: number} = {explains: 7, overall: 7}) =>
  p.median.explains >= target.explains && p.overall >= target.overall;
