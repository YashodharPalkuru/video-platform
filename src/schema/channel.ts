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
  /** Languages the channel ships. English is the base language of every storyboard. */
  languages: z.array(Lang).min(1).refine((l) => l.includes('en'), 'include "en" (base language)').default(['en']),
  /** Spoken and first-written unit system per language (quantities). Default: en = us, others metric. */
  units: z.record(z.string(), z.enum(['us', 'metric'])).default({}),
  /** Intl number-format locale per language, e.g. {hi: en-IN}. */
  locales: z.record(z.string(), z.string()).default({}),
  voices: z.object({
    /** Default narrator per language (the --final voice when a storyboard picks none). */
    default: z.record(z.string(), VoicePick).default({}),
    /** Optional library file with alternates ({provider, voices: {lang: [{name, voice_id}]}}). First voice is the default. */
    library: z.string().optional(),
  }).default({default: {}}),
  /** Paid-voice caps (credits). Env vars ELEVENLABS_MAX_CREDITS_PER_RUN / _PER_MONTH / AUDITION_MAX_CHARS override. */
  budget: z.object({perRun: z.number().int().positive().default(8000), perMonth: z.number().int().positive().default(25000), auditionChars: z.number().int().positive().default(200)}).default({perRun: 8000, perMonth: 25000, auditionChars: 200}),
  remotion: z.object({
    /** Remotion entry that calls registerRoot(createVideoRoot(...)). */
    entry: z.string().default('remotion/index.ts'),
    /** Module exporting `registry` (component name -> {component, props zod schema}). Used by validate. */
    registry: z.string().default('remotion/registry.ts'),
    publicDir: z.string().default('public'),
    /** Extra packages to pin to the channel's node_modules when bundling (linked packages bring their own copies). */
    shared: z.array(z.string()).default([]),
  }).default({entry: 'remotion/index.ts', registry: 'remotion/registry.ts', publicDir: 'public', shared: []}),
  paths: z.object({
    videos: z.string().default('videos').describe('one folder per video: videos/<slug>/storyboard.json'),
    out: z.string().default('out'),
    ledger: z.string().default('ledger/voice-credits.jsonl'),
    lessons: z.string().default('lessons').describe('performance lessons the skills read'),
  }).default({videos: 'videos', out: 'out', ledger: 'ledger/voice-credits.jsonl', lessons: 'lessons'}),
  /** Sound ids used in storyboards (sfx, music bed) -> file under publicDir, optionally with a default gain in dB. */
  sounds: z.record(z.string().regex(/^[a-z0-9_-]+$/), z.union([z.string(), z.object({file: z.string(), gain: z.number().max(0).optional()})])).default({}),
  /** Transition names the channel's renderer supports. When set, `vp validate` rejects others. */
  transitions: z.array(z.string()).optional(),
  /** Rules for `vp check` (numbers need claims, pacing, banned words). Omitted keys use the platform defaults. */
  factcheck: FactCheck.prefault({}),
  /** Free-form guidance the skills append to their prompts (tone, banned phrases, reference channels...). */
  content: z.record(z.string(), z.unknown()).default({}),
});
export type Channel = z.infer<typeof Channel>;
