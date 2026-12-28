/**
 * The two platform libraries behind every video, besides the channel and the story:
 *   STYLE  (templates/styles/<id>/style.json + style.md): what the medium looks and sounds like, and how its camera,
 *          transitions and motion feel. Never a story, sections or pacing.
 *   FORMAT (templates/formats/<id>/format.json + format.md): what the video does, in what order, at what pace, with
 *          which shot intents and how much text. Never a colour, font or character.
 * A video picks one of each (videos/<slug>/style.json + format.json, copies made when picked). docs/styles.md explains
 * the split. Browser-safe: zod only.
 */
import {z} from 'zod';
import {INTENT_IDS, MOVE_IDS, NEED_IDS, STYLE_FAMILIES, type Intent, type Need} from './intents';

const Intent = z.enum(INTENT_IDS as [Intent, ...Intent[]]);
const Move = z.enum(MOVE_IDS as [string, ...string[]]);
const Id = z.string().regex(/^[a-z][a-z0-9-]{0,30}$/);
/** Steps of the explainer a style or format makes unnecessary (e.g. a code-drawn style needs no Look or Images; a recorded song needs no script). */
const Steps = z.array(z.enum(['facts', 'hook', 'story', 'look', 'images', 'scenes', 'soundtrack']));

export const Style = z.object({
  id: Id,
  title: z.string().min(1),
  summary: z.string().min(1),
  /** How pictures are made: drawn as Remotion code, generated images moved by the camera, or both. Realistic people
   *  need images (a code-drawn face reads as a mannequin); flat and craft looks draw well in code. */
  render: z.enum(['scenes', 'painted', 'hybrid']),
  skip: Steps.default([]),
  /** Whether shots are Remotion scenes (the channel needs a scenes project). */
  scenes: z.boolean().default(false),
  /** The one sentence that can never change: change it and it is another style. */
  essence: z.string().min(1),
  /** Fonts per script; every style covers Latin, Devanagari and Telugu. */
  fonts: z.object({display: z.record(z.string(), z.string()), text: z.record(z.string(), z.string())}).optional(),
  palette: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{6}$/)).optional(),
  fps: z.number().int().min(12).max(60).default(30),
  /** Camera grammar: one answer per shot intent, a move plus how it looks in this medium. */
  camera: z.record(Intent, z.object({move: Move, how: z.string().min(1)})),
  /** How motion feels: the easing every move uses, and the fastest a move may run (share of the frame per second).
   *  Optional (FEEL_DEFAULTS when missing): `hold`, the fewest seconds a key reading, lock-on or landed label stays
   *  still enough to read; `zoom`, how scale changes ('log-even': the same time for every doubling, for dives across
   *  orders of magnitude; 'eased': one eased push or pull); `minLine`, the thinnest line that carries meaning, in px at
   *  1080p (decoration may be thinner). */
  feel: z.object({
    ease: z.enum(['in-out', 'out', 'linear', 'overshoot', 'stepped']), maxSpeed: z.number().min(0.02).max(3).default(0.25),
    hold: z.number().min(0.5).max(10).optional(), zoom: z.enum(['log-even', 'eased']).optional(), minLine: z.number().min(1).max(40).optional(),
    notes: z.string().optional(),
  }),
  /** The style's own transitions, made from the medium (a page turn, a lamp flare), never a default fade. */
  transitions: z.array(z.object({id: z.string(), how: z.string()})).min(1),
  sound: z.object({sfx: z.string(), instruments: z.string(), ambience: z.string().optional()}),
  /** Dimensions that change from video to video, so two videos in one style do not look alike. */
  variation: z.array(z.string()).min(4),
  pitfalls: z.array(z.string()).default([]),
  /** Where the style can be used: as the whole video's base, for single guest scenes inside another style's video, or
   *  for titles (openers, chapter cards, end cards). */
  uses: z.array(z.enum(['video', 'scene', 'title'])).min(1).default(['video']),
  /** How it enters and leaves another style's video as a guest: e.g. "the host's panel becomes this screen and the
   *  camera pushes through it". A guest scene always comes in and goes out through one of these. */
  bridges: z.array(z.object({id: z.string(), how: z.string().min(1)})).default([]),
  /** The style's signature scenes: ready-made moments a guest shot can call, each with the content it fits. */
  signatures: z.array(z.object({id: Id, fits: z.string().min(1), intents: z.array(Intent).min(1), how: z.string().min(1)})).default([]),
  /** The gallery shelf it sits on, by what the picture looks like. */
  family: z.enum(STYLE_FAMILIES).optional(),
  /** What content it is best for, in plain words ("a place on Earth", "how a machine works inside"). The style
   *  suggester matches a video's topic and shot lines against these, and the gallery shows them under the name. */
  bestFor: z.array(z.string().min(3)).default([]),
  /** Content needs it serves, from NEEDS: the suggester's tags. */
  needs: z.array(z.enum(NEED_IDS as [Need, ...Need[]])).default([]),
  /** Where the style's drawn scenes live: the design-studio style library (@studio/video-core styles). `style` is the
   *  library's style id (it may differ from this id), `scenes` its scene ids in library order. The platform never
   *  draws scenes itself; a channel imports them from the package. */
  library: z.object({style: z.string().regex(/^[a-z][a-z0-9-]{0,40}$/), scenes: z.array(z.string().min(1)).default([])}).optional(),
  /** The finished-look review: Claude scores the preview frames by eye (skills/video-style AUDIT), 0-10 per area. `against`
   *  says what it was compared with: a reference (a channel's example-video study sheet; always used when one exists) or
   *  only the essence. The file audit says the style is complete; this says whether a video in it looks finished. */
  review: z.object({
    score: z.number().min(0).max(10),
    areas: z.record(z.enum(['finish', 'hero', 'composition', 'type', 'colour', 'motion']), z.number().min(0).max(10)),
    against: z.enum(['reference', 'essence']),
    reference: z.string().optional(),
    at: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
    notes: z.array(z.string()).default([]),
  }).optional(),
  /** A short look at the style: a 5 s looping clip and a poster still, files inside the style's folder. */
  preview: z.object({video: z.string().min(1).optional(), poster: z.string().min(1)}).optional(),
  /** Whether it ships: `draft` until its demo film is built and its look review is 8 or more (READY_SCORE in
   *  src/styles/audit.ts), then `ready`. A new style starts as draft; `vp styles audit <id> --review` sets it. Missing
   *  on older styles: the auditor works it out from the same bar. */
  status: z.enum(['draft', 'ready']).optional(),
}).strict();
export type Style = z.infer<typeof Style>;
/** What a style's `feel` means when it leaves the optional fields out. */
export const FEEL_DEFAULTS = {hold: 1.5, zoom: 'eased', minLine: 6} as const;

export const Format = z.object({
  id: Id,
  title: z.string().min(1),
  summary: z.string().min(1),
  purpose: z.string().min(1),
  skip: Steps.default([]),
  aspect: z.enum(['16:9', '9:16', '1:1']).default('16:9'),
  /** Length in seconds [min, max]. */
  length: z.tuple([z.number().min(5), z.number().min(5)]),
  /** Sections in order, each a share of the length and the intents its shots use most. */
  sections: z.array(z.object({id: z.string(), name: z.string(), share: z.number().min(0).max(1), intents: z.array(Intent).min(1)})).min(1),
  pace: z.object({wpm: z.tuple([z.number(), z.number()]), maxStill: z.number().min(0.5).max(10), breaths: z.number().int().min(0).default(1)}),
  /** Camera budget: at least this many different moves, at most this many hits (whip, crash), one signature shot,
   *  and never the same move this many shots in a row. */
  camera: z.object({minMoves: z.number().int().min(1).default(4), maxHits: z.number().int().min(0).default(1), signature: z.boolean().default(true), maxRepeat: z.number().int().min(2).default(3)}),
  /** On-screen text: characters a viewer reads per second, plus a fixed hold; titles hold at least `title` seconds. */
  text: z.object({cps: z.number().min(5).max(40).default(15), hold: z.number().min(0).max(5).default(1.5), minimum: z.number().min(0.5).default(1.8), title: z.number().min(1).default(4)}),
  required: z.array(z.string()).default([]),
  /** Guest scenes from other styles: at most `max` different guest styles, at most `share` of the runtime, each guest
   *  run at least `minRun` seconds (a flash of another look reads as a mistake). */
  guests: z.object({max: z.number().int().min(0).default(3), share: z.number().min(0).max(1).default(0.3), minRun: z.number().min(0).default(4)}).default({max: 3, share: 0.3, minRun: 4}),
  audit: z.record(z.string(), z.number().min(1).max(10)).default({}),
}).strict();
export type Format = z.infer<typeof Format>;

/** A style must answer every intent, or a shot list could ask for a moment it cannot show. */
export const styleProblems = (s: Style): string[] => [
  ...INTENT_IDS.filter((i) => !s.camera[i]).map((i) => `style ${s.id}: no camera answer for intent "${i}"`),
  ...(s.uses.includes('scene') && !s.bridges.length ? [`style ${s.id}: usable as a guest scene but has no bridge (how it enters and leaves)`] : []),
];
/** Section shares add up to about 1; every intent a format names exists. */
export const formatProblems = (f: Format): string[] => {
  const out: string[] = [];
  const total = f.sections.reduce((a, s) => a + s.share, 0);
  if (Math.abs(total - 1) > 0.05) out.push(`format ${f.id}: section shares add up to ${total.toFixed(2)}, not 1`);
  if (f.length[0] > f.length[1]) out.push(`format ${f.id}: length min is above max`);
  return out;
};
/**
 * How alike two formats run, 0 to 1: at 20 points through the video, the share of shot intents both use there. Two
 * formats that score high tell the story the same way, whatever their names.
 */
export const formatLikeness = (a: Format, b: Format): number => {
  const at = (f: Format, t: number) => {
    let end = 0;
    return (f.sections.find((s) => (end += s.share) > t) ?? f.sections.at(-1)!).intents;
  };
  const points = Array.from({length: 20}, (_, i) => (i + 0.5) / 20);
  return points.reduce((sum, t) => {
    const x = new Set(at(a, t)), y = new Set(at(b, t));
    return sum + [...x].filter((i) => y.has(i)).length / new Set([...x, ...y]).size;
  }, 0) / points.length;
};
