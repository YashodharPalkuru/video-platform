/**
 * The Shorts of a video, videos/<slug>/shorts/cuts.json: tall 1080 x 1920 films that stand alone. Two ways to make one:
 *   script  new words for this Short (its own voice), over shots of the video. The default: it can ask and answer.
 *   parts   pieces of the video joined, with the video's own voice. Only when those words already ask and answer.
 * Pure (tested) and browser-safe: `vp explainer shorts` turns a Short into a plan, cli/explainer/build.py draws it.
 */
import {z} from 'zod';
import {type Word, wordsPerSecond} from './timing';

const Box = z.tuple([z.number(), z.number(), z.number(), z.number()]);
/** Part of the video, in seconds. Cuts land on whole words. Also read as [from, to, box?]. */
export const ShortPart = z.preprocess((x) => (Array.isArray(x) ? {from: x[0], to: x[1], ...(x[2] ? {box: x[2]} : {})} : x),
  z.object({from: z.number().min(0), to: z.number(), /** What of the frame shows ("fit" only). */ box: Box.optional()}));
/** One line of a Short's own script, and the shot of the video that plays under it. */
export const ShortLine = z.object({
  say: z.string().min(1), shot: z.string(),
  /** Seconds into that shot to start from. */
  at: z.number().min(0).optional(),
  box: Box.optional(),
  /** A delivery cue for the voice, never shown ("[curious]"). */
  cue: z.string().regex(/^\[[^\[\]]{1,60}\]$/, 'one tag in square brackets, e.g. [curious]').optional(),
});
export const Short = z.object({
  id: z.coerce.string().regex(/^[A-Za-z0-9][\w-]{0,30}$/), title: z.string().min(1),
  /** The big words on the picture. */
  hook: z.string().optional(),
  /** Exact words of this Short: the line that raises its question, and the line that answers it. */
  question: z.string().optional(), answer: z.string().optional(),
  script: z.array(ShortLine).min(1).optional(),
  parts: z.array(ShortPart).min(1).optional(),
  from: z.number().optional(), to: z.number().optional(),
  focus: z.union([z.number(), z.array(z.tuple([z.number(), z.number()])).min(1)]).optional(),
  frame: z.enum(['crop', 'fit']).optional(), box: Box.optional(), bg: z.tuple([z.number(), z.number(), z.number()]).optional(),
}).loose().refine((s) => s.script || s.parts || (s.from !== undefined && s.to !== undefined), 'needs "script" (new words) or "parts" (pieces of the video)');
export type Short = z.infer<typeof Short>;
export const ShortsFile = z.object({cuts: z.array(Short)}).loose();

export const partsOf = (s: Short) => s.parts ?? [{from: s.from!, to: s.to!}];
/** What a voice reads for a written Short; and the same with the delivery cues. */
export const shortScript = (s: Short) => (s.script ?? []).map((l) => l.say.replace(/\s+/g, ' ').trim()).join(' ');
export const shortSpoken = (s: Short) => (s.script ?? []).map((l) => (l.cue ? `${l.cue} ` : '') + l.say.replace(/\s+/g, ' ').trim()).join(' ');
/** The words of the video inside a part: a word belongs when its middle does, so a loose time never clips one. */
const inside = (all: Word[], p: {from: number; to: number}) => all.filter(([, a, b]) => (a + b) / 2 >= p.from && (a + b) / 2 < p.to);
/** Everything said in a Short. */
export const shortText = (s: Short, all: Word[]) => (s.script ? shortScript(s) : partsOf(s).map((p) => inside(all, p).map((w) => w[0]).join(' ')).join(' '));

/** How long it lasts, about: its parts, or its words at a narrator's pace. */
export const shortSeconds = (s: Pick<Short, 'script' | 'parts' | 'from' | 'to'>) => (s.script ? shortScript(s as Short).split(/\s+/).length / wordsPerSecond(shortScript(s as Short)) : partsOf(s as Short).reduce((n, p) => n + p.to - p.from, 0));

/** One stretch of the Short: `at` to `end` seconds in it, playing the video from `from` to `to`. */
export type Stretch = {at: number; end: number; from: number; to: number; box?: number[]};
/** A piece of voice: seconds `from` to `to` of the voice file, heard at `at`. */
export type ShortPlan = {seconds: number; stretches: Stretch[]; sound: {at: number; from: number; to: number}[]; words: Word[]};
/** Silence between joined parts, and how long the last picture holds: the last words must land before it loops. */
export const GAP = 0.25, HOLD = 0.8;
/** A shot of the video under a new line plays at most this many times faster. */
const FASTEST = 2;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** `shots`: each shot's start and end in the video. `own`: the written Short's own voice, its lines and words timed. */
export const shortPlan = (s: Short, all: Word[], shots: Map<string, readonly [number, number]>, own?: {lines: (readonly [string, number, number])[]; words: Word[]}): ShortPlan => {
  if (s.script) {
    if (!own) throw new Error(`Short ${s.id} has no voice yet`);
    const end = own.lines.at(-1)![2], stretches = s.script.map((l, i): Stretch => {
      const span = shots.get(l.shot);
      if (!span) throw new Error(`Short ${s.id}: no shot "${l.shot}" in the video`);
      const at = i ? own.lines[i][1] : 0, stop = i + 1 < own.lines.length ? own.lines[i + 1][1] : end + HOLD, d = stop - at;
      const from = Math.min(span[0] + (l.at ?? 0), span[1] - 0.1);
      // The shot plays so that its end lands with the line's, within a speed that still looks natural.
      return {at: r3(at), end: r3(stop), from: r3(from), to: r3(from + Math.min(span[1] - from, d * FASTEST)), ...(l.box ? {box: l.box} : {})};
    });
    return {seconds: r3(end + HOLD), stretches, sound: [{at: 0, from: 0, to: r3(end + HOLD)}], words: own.words};
  }
  const plan: ShortPlan = {seconds: 0, stretches: [], sound: [], words: []};
  const parts = partsOf(s);
  let t = 0;
  parts.forEach((p, i) => {
    const said = inside(all, p);
    if (!said.length) throw new Error(`Short ${s.id}: nothing is said between ${p.from} and ${p.to} s`);
    const k = all.indexOf(said[0]), n = all.indexOf(said.at(-1)!);
    // A little air around the words, never into the word before or after.
    const from = Math.max(0, said[0][1] - Math.min(0.08, (said[0][1] - (all[k - 1]?.[2] ?? 0)) / 2));
    const to = said.at(-1)![2] + Math.min(0.15, Math.max(0, (all[n + 1]?.[1] ?? Infinity) - said.at(-1)![2]) / 2);
    const at = t, end = at + (to - from) + (i + 1 < parts.length ? GAP : HOLD);
    // The picture starts on the word itself: the air before it still belongs to the shot before.
    plan.stretches.push({at: r3(at), end: r3(end), from: r3(said[0][1]), to: r3(to), ...(p.box ? {box: p.box} : {})});
    plan.sound.push({at: r3(at), from: r3(from), to: r3(to)});
    plan.words.push(...said.map(([w, a, b]): Word => [w, r3(a - from + at), r3(b - from + at)]));
    t = end;
  });
  plan.seconds = r3(t);
  return plan;
};
