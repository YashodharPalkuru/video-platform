import {z} from 'zod';
import {Quantity} from '../engine/quantities';

/** A language code (ISO 639-1, optional region): en, hi, te, es, pt-BR. The channel lists the ones it ships in channel.yaml. */
export const Lang = z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/, 'language code like "en", "hi" or "pt-BR"');
export type Lang = string;

/**
 * Text per language. The storyboard's base language (meta.base, default "en") is required; other languages fall back
 * to it with a validation warning.
 */
export const Localized = z.record(z.string(), z.string()).refine((o) => Object.values(o).some((v) => v.length > 0), 'text in at least one language');
export type Localized = Record<string, string | undefined>;

/**
 * A point in time inside a scene.
 *  - number        seconds from scene start            e.g. 1.2
 *  - "@marker"     when the narrator reaches {#marker}  e.g. "@peak"
 *  - "@marker+0.3" offset from a marker (seconds)
 *  - "end-0.5"     seconds before scene end
 * Markers are written inline in the narration, in every language: "It {#peak}collapsed."
 */
export const TimeRef = z.union([
  z.number().min(0),
  z.string().regex(/^(@[a-z0-9_-]+|end)([+-]\d+(\.\d+)?)?$/i, 'use "@marker", "@marker+0.3" or "end-0.5"'),
]);
export type TimeRef = z.infer<typeof TimeRef>;

export const Duration = z.object({
  /** Fixed length in seconds. Overrides voice timing. Use for silent beats. */
  fixed: z.number().positive().optional(),
  /** Floor in seconds when narration is short. */
  min: z.number().positive().default(1.5),
  /** Silence before the voice starts (seconds). */
  padBefore: z.number().min(0).default(0.35),
  /** Hold after the voice ends (seconds). */
  padAfter: z.number().min(0).default(0.6),
});

/**
 * The motion vocabulary (docs/standard.md §11). Every visual beat names how it moves, chosen from what the narration
 * does: draw builds a shape or connection, reveal uncovers, enter brings in an object, travel moves a thing from A to
 * B, count changes a number, transform turns one thing into another, highlight points at a part, camera moves
 * attention to a named detail (at most once a scene), swap replaces the picture. Nothing pulses, breathes or zooms
 * back and forth only to move: such motion is not a beat.
 */
/** Meanings of the video-core motion grammar (kept in step with @studio/video-core MEANINGS). */
export const MEANINGS = ['reveal', 'hide', 'grow', 'shrink', 'count', 'become', 'travel', 'join', 'break', 'hold', 'stall', 'cause', 'point'] as const;
export const MOTION_TYPES = ['draw', 'reveal', 'enter', 'travel', 'count', 'transform', 'highlight', 'camera', 'swap'] as const;
export const MotionBeat = z.object({
  /** When: "@marker", "@marker+0.4" or seconds. */
  at: z.union([z.string(), z.number()]).optional(),
  type: z.enum(MOTION_TYPES),
  /**
   * What the line DOES, which decides how it moves (video-core meaning grammar, docs/standard.md §13): reveal, hide,
   * grow, shrink, count, become, travel, join, break, hold, stall, cause, point. Optional while the prototype runs.
   */
  means: z.enum(MEANINGS).optional(),
  /** The cast member it acts on (the same id across scenes keeps the object on screen). */
  actor: z.string().optional(),
  /** What changes on screen (one short line), e.g. "wire draws from browser to website". */
  what: z.string().optional(),
});

export const Motion = z.object({
  /** The scene's visual beats and how each moves (MOTION_TYPES). Checked by vp variety: no type over 30%, 5+ types. */
  beats: z.array(MotionBeat).optional(),
  /** How the scene enters. Hard cuts are the default (reference style). */
  enter: z.enum(['cut', 'fade', 'slide']).default('cut'),
  /** Multiplies component animation durations. 1 = kit default. */
  pace: z.number().positive().default(1),
  /** Slow dot-grid drift. */
  drift: z.boolean().default(true),
  /** Transition into the next scene, by name. The channel's renderer supplies them (VideoConfig.Transition / transitions). */
  transition: z.string().min(1).optional(),
  /**
   * Seconds of the scene's animation to skip on screen (voice, captions and sounds are not moved). The first frame then
   * shows settled content instead of an empty entry state. Shorts open with it so frame 0 is the hook.
   */
  preroll: z.number().min(0).max(5).optional(),
});

/** A sound: an id the channel maps in channel.yaml `sounds` (click, whoosh, focus...), or a file path under public/, or an https URL. */
export const SoundRef = z.string().min(1);
export const Sfx = z.object({
  sound: SoundRef,
  /** When it plays: seconds, "@marker", "@marker+0.2" or "end-0.5". Default scene start. */
  at: TimeRef.default(0),
  /** dB (0 or less). Default: channel.yaml sounds gain, else -14. */
  gain: z.number().max(0).optional(),
});
export const Music = z.object({
  bed: SoundRef,
  /** dB while the voice is audible. Default -18. */
  under: z.number().max(0).optional(),
  /** dB with no voice. Default -8. */
  open: z.number().max(0).optional(),
  /** Duck under the voice. Default true. */
  duck: z.boolean().optional(),
  /** Fades at the start and end of the video, ms. */
  fadeIn: z.number().min(0).optional(),
  fadeOut: z.number().min(0).optional(),
});

/**
 * Meaning-driven motion (video-core `meaning/`). The storyboard's `cast` lists the objects of the story once (a lock, a
 * wall, a real photo); a scene's `acts` say what each one does and when, tied to a spoken word or marker. Consecutive
 * scenes with acts form one run: the cast carries across the cuts. The renderer hands each such scene `props.stage`.
 */
export const CastMedia = z.object({
  /** Image path under public/ (from the Media step's picks). */
  src: z.string().min(1),
  w: z.number().positive(),
  h: z.number().positive(),
  treatment: z.string().optional(),
  alt: z.string().optional(),
  credit: z.string().optional(),
  focus: z.tuple([z.number(), z.number()]).optional(),
});
export const CastMember = z.object({
  /** Actor kind in video-core (padlock, steps, dot, bar, note, link, wire, counter, window, server, photo, cutout). */
  kind: z.string().min(1),
  /** Starting props (x, y in 1920x1080 px, s, o …). o 0 = not on screen until an act reveals it. */
  props: z.record(z.string(), z.number()).default({}),
  text: z.string().optional(),
  tone: z.enum(['ink', 'accent', 'muted']).optional(),
  size: z.number().positive().optional(),
  unit: z.string().optional(),
  between: z.tuple([z.string(), z.string()]).optional(),
  rotate: z.number().optional(),
  z: z.number().optional(),
  geo: z.object({x0: z.number(), base: z.number(), w: z.number(), h: z.number(), rampRise: z.number(), n: z.number().int().optional()}).optional(),
  media: CastMedia.optional(),
});
export type CastMember = z.infer<typeof CastMember>;
/** A cue: seconds into the scene's voice, "@marker", or "~word" / "~word#2" (nth time it is said), optional "+0.2"/"-0.3". */
export const Cue = z.union([z.number().min(0), z.string().regex(/^[@~][^#]+?(#\d+)?([+-]\d+(\.\d+)?)?$/, 'cue like "@marker", "~word#2+0.2" or seconds')]);
export const Act = z.object({
  at: Cue,
  means: z.enum(MEANINGS),
  actor: z.union([z.string(), z.array(z.string()).min(1)]),
  to: z.record(z.string(), z.number()).optional(),
  toBy: z.record(z.string(), z.record(z.string(), z.number())).optional(),
  /** cause only: what the cause changes on another actor (0.18 s after it). */
  effect: z.union([z.object({actor: z.string(), to: z.record(z.string(), z.number())}), z.array(z.object({actor: z.string(), to: z.record(z.string(), z.number())}))]).optional(),
  /** Background change that may overlap the one focus (a note settling in). */
  ambient: z.boolean().optional(),
  /** What the viewer should understand from this act, in plain words (reviewers read it). */
  what: z.string().optional(),
});
export type Act = z.infer<typeof Act>;

export const Scene = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'kebab-case id'),
  /** Spoken text. May be empty for a silent beat. May contain {#marker} tokens. */
  narration: Localized.optional(),
  /** Name of a component in the channel's registry (channel.yaml remotion.registry). */
  component: z.string().min(1),
  /**
   * Component props. Two substitutions run before the component sees them:
   *  - "$text.key"  -> the scene's on-screen text `text.key` in the render language
   *  - time fields  -> any key named `at` or ending in `At` is a TimeRef, converted to frames
   */
  props: z.record(z.string(), z.unknown()).default({}),
  /** On-screen text, per language. Referenced from props as "$text.key". */
  text: z.record(z.string(), Localized).default({}),
  motion: Motion.default({enter: 'cut', pace: 1, drift: true}),
  duration: Duration.default({min: 1.5, padBefore: 0.35, padAfter: 0.6}),
  /**
   * The ground this scene sits on (e.g. paper, ink, accent, blueprint, deep, photo; channel.yaml grounds). Unset = the
   * video's default ground (meta.ground). Change it at section changes and every few scenes (vp variety).
   */
  ground: z.string().regex(/^[a-z][a-z0-9-]*$/, 'ground name like "paper"').optional(),
  /** Script section this scene belongs to (e.g. cold_open, mechanism, close). Checked against channel.yaml factcheck.sections. */
  section: z.string().regex(/^[a-z0-9_]+$/).optional(),
  /** Sound effects in this scene. */
  sfx: z.array(Sfx).optional(),
  /** Music bed in this scene: on (ducks under voice, default), open (no duck), off. */
  music: z.enum(['on', 'open', 'off']).optional(),
  /** Free-form note for the reviewer. Never rendered. */
  note: z.string().optional(),
  /**
   * How this scene changes when it is cut into a vertical video (vp shorts): another component and/or props merged
   * over `props`. `skip: true` keeps the scene out of every short.
   */
  vertical: z.object({component: z.string().min(1).optional(), props: z.record(z.string(), z.unknown()).optional(), skip: z.boolean().optional()}).optional(),
  /** Units typed by hand on purpose (e.g. a US rule-of-thumb analogy). Silences the hand-typed-unit warning for this scene. */
  manualUnits: z.boolean().optional(),
  /** Meaning-driven motion: what the cast does in this scene (see `cast`). */
  acts: z.array(Act).optional(),
  /** Where cast members stand when this scene starts (only the ones that move; they glide there). */
  place: z.record(z.string(), z.record(z.string(), z.number())).optional(),
  /** Cast members that leave at the start of this scene. */
  exit: z.array(z.string()).optional(),
});
export type Scene = z.infer<typeof Scene>;

export const Storyboard = z.object({
  $schema: z.string().optional(),
  version: z.literal(1),
  meta: z.object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    title: Localized,
    fps: z.number().int().default(30),
    width: z.number().int().default(1920),
    height: z.number().int().default(1080),
    /**
     * Ground for scenes without their own `ground` (default `light`). Videos have no light/dark mode: colour comes
     * from each scene's ground.
     */
    ground: z.string().regex(/^[a-z][a-z0-9-]*$/, 'ground name like "paper"').optional(),
    /** Deprecated: the old video light/dark mode. Read as meta.ground (light -> light, dark -> ink). Use meta.ground. */
    theme: z.enum(['light', 'dark']).optional(),
    /** Burn word-by-word captions into the video. Off by default: upload the .srt instead. */
    burnCaptions: z.boolean().default(false),
    /** Caption style name passed to the channel's Caption component (e.g. karaoke, build, standard). Kit default when unset. */
    captionStyle: z.string().min(1).optional(),
    /** Set by `vp shorts` on the storyboards it writes: the long video and scenes this one was cut from. */
    derivedFrom: z.object({slug: z.string(), kind: z.string(), scenes: z.array(z.string()), hash: z.string().optional()}).optional(),
    /** Languages this storyboard must render in. */
    langs: z.array(Lang).default(['en']),
    /**
     * On-screen text in other languages: 'own' = each language's `text` (translated), 'base' = the base language's
     * text everywhere, so every language shows the same picture and only the voice and captions change. Unset = the
     * channel's `screenText` (channel.yaml), else 'own'.
     */
    screenText: z.enum(['own', 'base']).optional(),
    /** Language the script is written in; every other language is a translation of it. Default "en" (channel.yaml baseLanguage). */
    base: Lang.default('en'),
  }),
  voice: z
    .object({
      /** Provider per language, e.g. {en: "elevenlabs", te: "azure"}. Overrides channel.yaml voices. See cli/voice/. */
      provider: z.record(z.string(), z.string()).default({}),
      /** Voice id per language. */
      voice: z.record(z.string(), z.string()).default({}),
    })
    .default({provider: {}, voice: {}}),
  /**
   * Physical numbers, stored once with their source. Text: "{q:key}" or a whole "$q.key" value shows both
   * systems; narration: "{q:key}" speaks each language's system (channel.yaml units; default US units in English for US audiences, metric otherwise). See src/engine/quantities.ts.
   */
  /** Set only by `vp approve` (src/engine/gates.ts). Each stage records the narration fingerprint it approved. */
  approved: z.object({script: z.object({hash: z.string(), at: z.string()}).optional(), draft: z.object({hash: z.string(), at: z.string()}).optional()}).optional(),
  /** Music bed under the whole video (loops), ducked under the voice. */
  music: Music.optional(),
  /** The objects of the story for meaning-driven motion, by id (scene `acts` move them). */
  cast: z.record(z.string().regex(/^[a-zA-Z0-9_-]+$/), CastMember).optional(),
  quantities: z.record(z.string().regex(/^[a-z0-9_]+$/, 'snake_case key'), Quantity).default({}),
  /** Hints for `vp shorts`. Without them the cutter scores every run of scenes on its own. */
  shorts: z.object({
    /** Segments the writer wants as Shorts, first to last scene id. Always picked first, in this order. */
    picks: z.array(z.object({from: z.string(), to: z.string(), title: Localized.optional()})).default([]),
    /** Scene ids never used in a short (e.g. "as we saw earlier" bridges, sponsor lines). */
    avoid: z.array(z.string()).default([]),
  }).optional(),
  scenes: z.array(Scene).min(1),
}).superRefine((sb, ctx) => {
  // The base language must be present wherever text is given.
  const base = sb.meta.base;
  const need = (o: Localized | undefined, path: (string | number)[]) => {
    if (o && !o[base]) ctx.addIssue({code: 'custom', path, message: `missing ${base} (the base language, meta.base)`});
  };
  need(sb.meta.title, ['meta', 'title']);
  sb.scenes.forEach((sc, i) => {
    need(sc.narration, ['scenes', i, 'narration']);
    for (const [k, t] of Object.entries(sc.text)) need(t, ['scenes', i, 'text', k]);
  });
});
export type Storyboard = z.infer<typeof Storyboard>;

/** The base language of a storyboard (meta.base, default en). */
export const baseOf = (sb: {meta: {base?: string}}) => sb.meta.base ?? 'en';
export type StoryboardInput = z.input<typeof Storyboard>;

/** Ground of scenes without their own: meta.ground, else the deprecated meta.theme (dark -> ink), else light. */
export const defaultGround = (meta: {ground?: string; theme?: string}): string => meta.ground ?? (meta.theme === 'dark' ? 'ink' : 'light');

/** Narration with markers removed, as sent to TTS. */
export const MARKER_RE = /\{#([a-z0-9_-]+)\}/gi;
export const stripMarkers = (s: string) => s.replace(MARKER_RE, '').replace(/\s{2,}/g, ' ').trim();
