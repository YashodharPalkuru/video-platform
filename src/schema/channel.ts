/**
 * channel.yaml: everything that makes a channel different. The platform (CLI, engine, skills) reads only this;
 * nothing channel-specific lives in video-platform. Validate with `vp channel`.
 */
import {z} from 'zod';
import {Lang} from './storyboard';

const VoicePick = z.object({
  provider: z.string().min(1).describe('draft | espeak | elevenlabs | google | azure | sarvam'),
  voice: z.string().min(1).describe('provider voice id'),
  name: z.string().optional(),
  model: z.string().optional().describe('provider model, e.g. eleven_multilingual_v2'),
});

export const FactCheck = z.object({
  wpm: z.object({target: z.number().positive(), max: z.number().positive()}).default({target: 155, max: 175}),
  /** Most narration seconds on one scene before a split is suggested. */
  sceneSeconds: z.number().positive().default(15),
  /** Most words in one on-screen string. */
  screenWords: z.number().int().positive().default(6),
  readWordsPerSecond: z.number().positive().default(3),
  coldOpenSeconds: z.number().positive().default(45),
  /** Other languages may run this much longer than English. */
  langRatio: z.number().positive().default(1.4),
  maxSourceAgeDays: z.number().int().positive().default(365),
  shortSentenceShare: z.tuple([z.number(), z.number()]).default([0.45, 0.65]),
  /** Phrases never allowed in narration (case-insensitive). */
  banned: z.array(z.string()).default(['like and subscribe', 'smash that']),
  /** Sections a full-length video must have (scene.section), checked with --target. */
  sections: z.array(z.string()).default([]),
  /** Target length in minutes for a full video, e.g. [5, 8]. */
  targetMinutes: z.tuple([z.number(), z.number()]).optional(),
});
export type FactCheckRules = Omit<z.infer<typeof FactCheck>, 'targetMinutes'>;

const Range = z.tuple([z.number(), z.number()]);
/**
 * The platform's default visual standard (words: docs/standard.md, shipped in the package). A channel's
 * channel.yaml `standard` only lists what it changes; every key it leaves out takes these values.
 */
export const DEFAULT_STANDARD = {
  version: '1.0',
  pace: {maxFrozenS: 1.5, maxBeatGapS: 2.8},
  framing: {solid: [0.08, 0.15] as [number, number], focalBand: [0.45, 0.55] as [number, number]},
} as const;
/** Measurable visual standard checked on every render (scores from cli/motion_bench.py). */
export const Standard = z.object({
  /** Standard version. Defaults to the platform standard's; set your own only if the channel changes the rules. */
  version: z.string().default(DEFAULT_STANDARD.version),
  /** The channel's additions to the platform standard (brand, sizes, type), e.g. playbook/visual-standard.md. */
  doc: z.string().optional(),
  pace: z.object({
    /** Longest run with no visible change, seconds. */
    maxFrozenS: z.number().positive().default(DEFAULT_STANDARD.pace.maxFrozenS),
    /** Longest gap between big changes, seconds. */
    maxBeatGapS: z.number().positive().default(DEFAULT_STANDARD.pace.maxBeatGapS),
  }).prefault({}),
  framing: z.object({
    /** Median share of the screen that is solid content, [min, max]. null = not checked. */
    solid: Range.nullable().default(DEFAULT_STANDARD.framing.solid),
    /** Horizontal centre of content, share of width, [min, max]. null = not checked. */
    focalBand: Range.nullable().default(DEFAULT_STANDARD.framing.focalBand),
  }).prefault({}),
});
export type Standard = z.infer<typeof Standard>;

/** Margins a profile keeps clear of text, as shares of the frame. */
const SafeArea = z.object({top: z.number().min(0).max(0.5), bottom: z.number().min(0).max(0.5), left: z.number().min(0).max(0.5), right: z.number().min(0).max(0.5)});
/**
 * Platform defaults for `vp qa` (docs/qa.md). Long-form safe area = standard rule 7 (5% sides, 7% top/bottom).
 * Shorts: YouTube publishes no pixel numbers; these keep text clear of the title/caption block (bottom), the action
 * buttons (right) and the top bar, after common creator guides (Dec 2026). Tune per channel if the app changes.
 */
export const DEFAULT_QA = {
  skip: [] as string[],
  safeArea: {
    long: {top: 0.07, bottom: 0.07, left: 0.05, right: 0.05},
    short: {top: 0.12, bottom: 0.25, left: 0.06, right: 0.14},
  },
  blankMinS: 0.5,
  silenceMaxS: 3,
  loudnessToleranceLU: 1,
  captionDriftS: 0.25,
  captionMaxCps: 22,
  textSamplesPerScene: 4,
};
/** `vp qa` thresholds. Every key is optional; omitted keys take DEFAULT_QA. */
export const Qa = z.object({
  /** Check ids to switch off for this channel, e.g. [captions]. */
  skip: z.array(z.string()).default(DEFAULT_QA.skip),
  safeArea: z.object({long: SafeArea.default(DEFAULT_QA.safeArea.long), short: SafeArea.default(DEFAULT_QA.safeArea.short)}).prefault({}),
  /** Uniform (blank or black) frames for at least this long are flagged, seconds. */
  blankMinS: z.number().positive().default(DEFAULT_QA.blankMinS),
  /** Longest silence in the final mix before it is flagged, seconds. */
  silenceMaxS: z.number().positive().default(DEFAULT_QA.silenceMaxS),
  /** Allowed distance from the master loudness target (src/audio/mix.ts LEVELS.master), LU. */
  loudnessToleranceLU: z.number().positive().default(DEFAULT_QA.loudnessToleranceLU),
  /** Word timings vs the voice track: warn above this, error above twice this, seconds. */
  captionDriftS: z.number().positive().default(DEFAULT_QA.captionDriftS),
  /** Caption reading speed, characters (graphemes) per second. */
  captionMaxCps: z.number().positive().default(DEFAULT_QA.captionMaxCps),
  /** Frames per scene the text check measures (settled end, mid, after markers). */
  textSamplesPerScene: z.number().int().min(1).max(12).default(DEFAULT_QA.textSamplesPerScene),
});
export type Qa = z.infer<typeof Qa>;

export const Channel = z.object({
  $schema: z.string().optional(),
  version: z.literal(1),
  name: z.string().min(1),
  handle: z.string().regex(/^@[\w.-]+$/).optional(),
  description: z.string().optional(),
  audience: z.object({
    country: z.string().optional().describe('main viewer country, e.g. US, IN'),
    level: z.string().optional().describe('e.g. curious adults, students'),
    niche: z.string().optional().describe('e.g. engineering and how things work'),
  }).default({}),
  /** Languages the channel ships; must include baseLanguage. */
  languages: z.array(Lang).min(1).default(['en']),
  /** Language scripts are written in; the others are translations. Storyboards default to it (meta.base). Default en. */
  baseLanguage: Lang.default('en'),
  /** Spoken and first-written unit system per language (quantities). Default: en = us when audience.country is US (or unset), otherwise metric; other languages metric. */
  units: z.record(z.string(), z.enum(['us', 'metric'])).default({}),
  /** Intl number-format locale per language, e.g. {hi: en-IN}. */
  locales: z.record(z.string(), z.string()).default({}),
  voices: z.object({
    /** Default narrator per language (the --final voice when a storyboard picks none). */
    default: z.record(z.string(), VoicePick).default({}),
    /** Optional library file with alternates ({provider, voices: {lang: [{name, voice_id}]}}). First voice is the default. There is no platform default: pick voices from the platform catalogue (voices/library.json, `vp audition`). */
    library: z.string().optional(),
    /** Line per language for `vp audition` (keep it under the audition cap, 200 characters by default). */
    auditionText: z.record(z.string(), z.string().min(1)).optional(),
  }).default({default: {}}),
  /** Paid-voice caps (credits). Env vars VOICE_MAX_CREDITS_PER_RUN / _PER_MONTH / VOICE_AUDITION_MAX_CHARS override (old names ELEVENLABS_MAX_CREDITS_* / AUDITION_MAX_CHARS still read). */
  budget: z.object({perRun: z.number().int().positive().default(8000), perMonth: z.number().int().positive().default(25000), auditionChars: z.number().int().positive().default(200)}).default({perRun: 8000, perMonth: 25000, auditionChars: 200}),
  remotion: z.object({
    /** Remotion entry that calls registerRoot(createVideoRoot(...)). */
    entry: z.string().default('remotion/index.ts'),
    /** Module exporting `registry` (component name -> {component, props zod schema}). Used by validate. */
    registry: z.string().default('remotion/registry.ts'),
    publicDir: z.string().default('public'),
    /** Extra libraries to pin to the channel's node_modules when bundling (linked packages bring their own copies). Not the linked package itself: an alias skips its exports map. */
    shared: z.array(z.string()).default([]),
  }).default({entry: 'remotion/index.ts', registry: 'remotion/registry.ts', publicDir: 'public', shared: []}),
  paths: z.object({
    videos: z.string().default('videos').describe('one folder per video: videos/<slug>/storyboard.json'),
    out: z.string().default('out'),
    ledger: z.string().default('ledger/voice-credits.jsonl'),
    lessons: z.string().default('lessons').describe('performance lessons the skills read'),
    /** Optional folder of review manifests (<slug>.json with a steps[] entry id "render"); vp render writes its scores there. */
    review: z.string().optional(),
  }).default({videos: 'videos', out: 'out', ledger: 'ledger/voice-credits.jsonl', lessons: 'lessons'}),
  /** Visual standard overrides, merged over the platform default (docs/standard.md). A final render that breaks it fails (vp render --allow-below-standard to override). */
  standard: Standard.prefault({}),
  /** `vp qa` thresholds over the platform defaults (DEFAULT_QA, docs/qa.md). */
  qa: Qa.prefault({}),
  /** Sound ids used in storyboards (sfx, music bed) -> file under publicDir, optionally with a default gain in dB. */
  sounds: z.record(z.string().regex(/^[a-z0-9_-]+$/), z.union([z.string(), z.object({file: z.string(), gain: z.number().max(0).optional()})])).default({}),
  /** Transition names the channel's renderer supports. When set, `vp validate` rejects others. */
  transitions: z.array(z.string()).optional(),
  /** Rules for `vp check` (numbers need claims, pacing, banned words). Omitted keys use the platform defaults. */
  factcheck: FactCheck.prefault({}),
  /** Free-form guidance the skills append to their prompts (tone, banned phrases, reference channels...). */
  content: z.record(z.string(), z.unknown()).default({}),
}).superRefine((c, ctx) => {
  if (!c.languages.includes(c.baseLanguage)) ctx.addIssue({code: 'custom', path: ['languages'], message: `include "${c.baseLanguage}" (baseLanguage)`});
});
export type Channel = z.infer<typeof Channel>;
