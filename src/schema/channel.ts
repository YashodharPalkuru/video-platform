/**
 * channel.yaml: everything that makes a channel different. The platform (CLI, engine, skills) reads only this;
 * nothing channel-specific lives in video-platform. Validate with `vp channel`.
 */
import {z} from 'zod';
import {Lang} from './storyboard';
import {MODULE_CONFIG} from './config.gen';

const VoicePick = z.object({
  provider: z.string().min(1).describe('draft | sapi | espeak | elevenlabs | google | azure | sarvam'),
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
  version: '1.5',
  pace: {maxFrozenS: 1.5, maxBeatGapS: 2.8, maxWpm: 160, maxVoiceGapS: 2 as number | null},
  framing: {solid: [0.08, 0.15] as [number, number], focalBand: [0.45, 0.55] as [number, number]},
  /**
   * Vertical frames (9:16 Shorts). PROPOSED 12 Dec 2026, not yet confirmed: the Shorts UI keeps ~half the frame clear
   * (top 15%, bottom 33%, right 18%), so less of it is solid and the usable centre sits left of the middle. See docs/standard.md §2.
   */
  vertical: {framing: {solid: [0.04, 0.15] as [number, number], focalBand: [0.4, 0.52] as [number, number]}},
  /** Largest frame share a content-free tonal panel may cover (decoration that frames nothing). Median over sampled frames. */
  maxEmptyPanel: 0.12,
  /**
   * Variety, checked on the storyboard before anything renders (`vp variety`, src/standard/variety.ts). Skipped for
   * storyboards with fewer than `minScenes` scenes (Shorts, demos). null = rule off.
   */
  variety: {
    minScenes: 8,
    /**
     * Grounds (v1.5): one home world, like the reference (warm paper with charcoal and burgundy fields). v1.2 asked for
     * 4+ grounds and a new ground at every section; in the 13 Dec reel all three blind critics read that as a template
     * carousel. Variety now comes from the pictures (vp film: new pictures a minute), not from the background.
     */
    maxGroundRun: null as number | null,
    /** Different grounds in the video. */
    minGrounds: 2 as number | null,
    /** Most grounds in the video: the home ground plus fields. */
    maxGrounds: 3 as number | null,
    /**
     * Share of scenes on the most used (home) ground (v1.6: 0.8). The reference keeps 91% of its time on paper (vp film
     * colourShare 0.09); round 2 of the 14 Dec reel loop had 6 of 10 scenes on paper and all three critics still read the
     * cream/black/maroon switches as stitched-together films. Fields are for a section's key moment.
     */
    minHomeShare: 0.8 as number | null,
    /** Every section opens on a different ground from the scene before it (v1.2; off from v1.5). */
    sectionChangesGround: false as boolean | null,
    /** No component in more than this share of scenes. */
    maxComponentShare: 0.2,
    /** Most scenes in a row with the same component. */
    maxComponentRun: 2,
    /** A transition at every section change (docs/standard.md: cut by default, transitions at section changes). */
    transitionAtSections: true,
    /**
     * Transitions that clear the whole frame at the cut (video-core: dotWipe, iris, lineWipe) and are not allowed. On
     * the 14 Dec test reels every critic read the cleared lineWipe frame as a render glitch; the reference never shows
     * an empty frame. Use cut, fade, push or pan. [] = all allowed.
     */
    clearingTransitions: ['dotWipe', 'iris', 'lineWipe'] as string[],
    /**
     * Taste rules that advise instead of block (14 Dec, the owner: "if that's not an issue, let it go"). Their findings go
     * to the Visuals reviewer as advice; Visuals is sent back only when the reviewer sees the problem in the video.
     * Rules not listed here still block. [] = every rule blocks, as before.
     */
    advisory: ['maxGroundRun', 'minGrounds', 'maxGrounds', 'minHomeShare', 'sectionChangesGround', 'maxComponentShare', 'maxComponentRun', 'maxIconShare', 'maxMotionShare', 'minMotionTypes', 'maxStageShare', 'maxStageRun'] as string[],
    /** Share of scenes that show real media (a photo, footage, GIF or cutout file). */
    minMediaShare: 0.3,
    /** Most scenes in a row with no real media. */
    maxNoMediaRun: 6,
    /** Share of scenes with at least one sound cue (sfx). Sound follows the picture: vp sfx <video> --write proposes the cues. */
    minSfxShare: 0.5 as number | null,
    /** Every sounded transition (not cut/fade) has a cue at the scene's end. */
    sfxAtTransitions: true as boolean | null,
    /** Most scenes one media file may appear in (a photo in six scenes reads as a placeholder). */
    maxMediaReuse: 2 as number | null,
    /** Every section has at least one scene with the presenter character (a component in characterComponents). */
    characterPerSection: true as boolean | null,
    /** Components that draw the presenter (a scene also counts when its props have a `character`). */
    characterComponents: ['Character', 'Avatar'] as string[],
    /** Canvas components (meaning-driven motion): one running example drawn across scenes. They are not layouts, so the
     *  layout share and run limits skip them; their own limits keep the example from taking over the video. */
    stageComponents: ['Stage'] as string[],
    maxStageShare: 0.5 as number | null,
    maxStageRun: 4 as number | null,
    /** Motion vocabulary (motion.beats): every scene declares its beats; no type above this share of beats. */
    maxMotionShare: 0.3 as number | null,
    /** Different motion types in the video. */
    minMotionTypes: 5 as number | null,
    /** Camera beats in one scene (always to a named detail; never a cycle). */
    maxCameraPerScene: 1 as number | null,
    /** A music bed under the voice (storyboard music.bed) when the channel has sounds. The 13 Dec draft had none and read as dead between sentences. */
    requireMusic: true as boolean | null,
    /**
     * No one media subject or icon in more than this share of scenes (v1.5; the 13 Dec draft showed a padlock in ~half
     * its frames). Counts a media file (derived cutouts with the photo they came from), an icon/glyph/symbol/emoji prop
     * value, and the icons named in `iconComponents`.
     */
    maxIconShare: 0.25 as number | null,
    /**
     * Components (and flag props) that draw an icon the props do not name, e.g. {QLock: 'padlock', '*.lock': 'padlock'}:
     * key "Component", "Component.prop" or "*.prop" (prop at any depth, truthy).
     */
    iconComponents: {} as Record<string, string>,
    /** Every scene that starts in the first this many seconds shows real media or the presenter (no timings: the first 2 scenes). */
    hookMediaS: 10 as number | null,
    /** The ending (the last scene, or every scene starting in the last 20 s) brings a component or media file not used before. */
    endingNew: true as boolean | null,
    /**
     * The ending comes back to the hook (v1.6): a scene in the ending shows a media file (or its cutout) or the presenter
     * from the hook. On the 14 Dec test reels all critics scored endings 4/10 for never returning to the opening
     * question (the soup, the padlock); the reference closes on its running example.
     */
    endingCallback: true as boolean | null,
  },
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
    /** Narration speed, words per minute of speech (first to last word of each scene). null = not checked. */
    maxWpm: z.number().positive().nullable().default(DEFAULT_STANDARD.pace.maxWpm),
    /** Longest pause between two spoken words anywhere in the video, seconds (dead air). null = not checked. */
    maxVoiceGapS: z.number().positive().nullable().default(DEFAULT_STANDARD.pace.maxVoiceGapS),
  }).prefault({}),
  framing: z.object({
    /** Median share of the screen that is solid content, [min, max]. null = not checked. */
    solid: Range.nullable().default(DEFAULT_STANDARD.framing.solid),
    /** Horizontal centre of content, share of width, [min, max]. null = not checked. */
    focalBand: Range.nullable().default(DEFAULT_STANDARD.framing.focalBand),
  }).prefault({}),
  /** Framing limits for vertical renders (height > width, e.g. Shorts). Pace is the same for every shape. */
  vertical: z.object({
    framing: z.object({
      solid: Range.nullable().default(DEFAULT_STANDARD.vertical.framing.solid),
      focalBand: Range.nullable().default(DEFAULT_STANDARD.vertical.framing.focalBand),
    }).prefault({}),
  }).prefault({}),
  /** Content-free tonal panels: largest share of the frame (median of sampled frames). null = not checked. */
  maxEmptyPanel: z.number().min(0).max(1).nullable().default(DEFAULT_STANDARD.maxEmptyPanel),
  /** Variety rules checked on the storyboard (`vp variety`). Each null = off. */
  variety: z.object({
    minScenes: z.number().int().min(0).default(DEFAULT_STANDARD.variety.minScenes),
    maxGroundRun: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.maxGroundRun),
    minGrounds: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.minGrounds),
    maxGrounds: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.maxGrounds),
    minHomeShare: z.number().min(0).max(1).nullable().default(DEFAULT_STANDARD.variety.minHomeShare),
    sectionChangesGround: z.boolean().nullable().default(DEFAULT_STANDARD.variety.sectionChangesGround),
    maxComponentShare: z.number().positive().max(1).nullable().default(DEFAULT_STANDARD.variety.maxComponentShare),
    maxComponentRun: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.maxComponentRun),
    transitionAtSections: z.boolean().nullable().default(DEFAULT_STANDARD.variety.transitionAtSections),
    clearingTransitions: z.array(z.string()).default(DEFAULT_STANDARD.variety.clearingTransitions),
    advisory: z.array(z.string()).default(DEFAULT_STANDARD.variety.advisory),
    minMediaShare: z.number().min(0).max(1).nullable().default(DEFAULT_STANDARD.variety.minMediaShare),
    maxNoMediaRun: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.maxNoMediaRun),
    minSfxShare: z.number().min(0).max(1).nullable().default(DEFAULT_STANDARD.variety.minSfxShare),
    sfxAtTransitions: z.boolean().nullable().default(DEFAULT_STANDARD.variety.sfxAtTransitions),
    maxMediaReuse: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.maxMediaReuse),
    characterPerSection: z.boolean().nullable().default(DEFAULT_STANDARD.variety.characterPerSection),
    characterComponents: z.array(z.string()).default(DEFAULT_STANDARD.variety.characterComponents),
    stageComponents: z.array(z.string()).default(DEFAULT_STANDARD.variety.stageComponents),
    maxStageShare: z.number().positive().max(1).nullable().default(DEFAULT_STANDARD.variety.maxStageShare),
    maxStageRun: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.maxStageRun),
    maxMotionShare: z.number().positive().max(1).nullable().default(DEFAULT_STANDARD.variety.maxMotionShare),
    minMotionTypes: z.number().int().positive().nullable().default(DEFAULT_STANDARD.variety.minMotionTypes),
    maxCameraPerScene: z.number().int().min(0).nullable().default(DEFAULT_STANDARD.variety.maxCameraPerScene),
    requireMusic: z.boolean().nullable().default(DEFAULT_STANDARD.variety.requireMusic),
    maxIconShare: z.number().positive().max(1).nullable().default(DEFAULT_STANDARD.variety.maxIconShare),
    iconComponents: z.record(z.string(), z.string()).default(DEFAULT_STANDARD.variety.iconComponents),
    hookMediaS: z.number().positive().nullable().default(DEFAULT_STANDARD.variety.hookMediaS),
    endingNew: z.boolean().nullable().default(DEFAULT_STANDARD.variety.endingNew),
    endingCallback: z.boolean().nullable().default(DEFAULT_STANDARD.variety.endingCallback),
  }).prefault({}),
  /**
   * Film measures (`vp film`, src/standard/film.ts): the channel's reference video measured with the same code, the
   * limits (defaults sit around the first channel's reference) and a short description of the reference for critics.
   */
  film: z.object({
    reference: z.object({
      name: z.string(), url: z.string().optional(), measuredAt: z.string().optional(),
      picture: z.object({bigChangesPerMin: z.number(), restShare: z.number(), motionP50: z.number(), motionP90: z.number(), motionContrast: z.number(), longestHoldS: z.number(), colourShare: z.number()}),
      sound: z.object({floorGapDb: z.number(), longestSilenceS: z.number()}),
    }).optional(),
    /** Path (channel repo) of a markdown description of the reference: what it looks and sounds like, with times. */
    anchor: z.string().optional(),
    /**
     * Limits over FILM_DEFAULTS (src/standard/film.ts); any key there may be set. The frame checks (v1.5): maxTextLayers
     * (2) text sizes per frame, allowed in at most maxLayerFrameShare (0.2) of frames with text; maxCollisions (0)
     * overlapping text lines; maxEmptyRunS (2) seconds of plain ground with no text; flatStd (3) the plain-ground
     * threshold. null = check off.
     */
    limits: z.object({
      maxTextLayers: z.number().int().positive().nullable().optional(),
      maxLayerFrameShare: z.number().min(0).max(1).nullable().optional(),
      maxCollisions: z.number().int().min(0).nullable().optional(),
      maxEmptyRunS: z.number().positive().nullable().optional(),
      flatStd: z.number().positive().nullable().optional(),
    }).catchall(z.number().nullable()).optional(),
  }).prefault({}),
  /** Blind design audit (`vp audit`): auditors per panel and the median scores a draft must reach (0-10). */
  audit: z.object({
    panel: z.number().int().positive().default(3),
    /** Keys: hierarchy, legibility, scale, framing, collisions, pacing, style, polish. Empty = no target. */
    target: z.record(z.string(), z.number().min(0).max(10)).default({}),
    /** What the targets were measured on, e.g. a reference video rated with the same brief. */
    reference: z.string().optional(),
  }).prefault({}),
  /** Watched motion review (vp watch, docs/standard.md §13): panel size and the medians a clip must reach. */
  watch: z.object({
    panel: z.number().int().positive().default(3),
    explains: z.number().min(0).max(10).default(7),
    overall: z.number().min(0).max(10).default(7),
    /** The studio's Watch step (Autopilot gate before Render): run the panel. false = the step passes without watching. */
    gate: z.boolean().default(true),
    /** Clip length for the gate: one script section, or scenes grouped into about min-max seconds. */
    clipS: z.tuple([z.number().positive(), z.number().positive()]).default([20, 40]),
  }).prefault({}),
});
export type Standard = z.infer<typeof Standard>;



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
  /**
   * On-screen text in other languages: 'own' (translated, default) or 'base' (the base language's words on screen in
   * every language; only narration, voice and captions are translated). A storyboard's meta.screenText wins.
   */
  screenText: z.enum(['own', 'base']).default('own'),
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
  budget: z.object({
    perRun: z.number().int().positive().default(8000),
    perMonth: z.number().int().positive().default(25000),
    auditionChars: z.number().int().positive().default(200),
    /** Money caps over ALL paid work (voice, auditions, priced APIs), checked before a paid run starts. Omit = no money cap. */
    spend: z.object({
      currency: z.enum(['USD', 'INR']).default('USD'),
      perMonth: z.number().positive().optional(),
      perVideo: z.number().positive().optional(),
    }).optional(),
  }).default({perRun: 8000, perMonth: 25000, auditionChars: 200}),
  /**
   * Video ideas on the studio's home page (`vp ideas scout`, src/ideas): run times on this computer's clock (default
   * 08:00 once a day), how many ideas to keep, the Claude model (default: the channel's research model), topics and news
   * sites to start from, and whether news ideas are wanted (a kids or devotional channel may say no).
   */
  ideas: z.object({
    enabled: z.boolean().default(true),
    times: z.array(z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24-hour')).max(6).optional(),
    count: z.number().int().min(1).max(12).default(5),
    model: z.string().optional(),
    topics: z.array(z.string()).default([]),
    sources: z.array(z.string()).default([]),
    news: z.boolean().default(true),
  }).optional(),
  /** How the cost ledger turns usage into money (`vp ledger`). Omitted = platform defaults (src/ledger/prices.ts, dated). */
  costs: z.object({
    /** USD per unit, per provider: {elevenlabs: {credit: 0.00008}, google: {char: 0.000016}, render: {minute: 0}}. */
    prices: z.record(z.string(), z.object({credit: z.number().min(0).optional(), char: z.number().min(0).optional(), minute: z.number().min(0).optional()})).default({}),
    /** Rupees per US dollar for reports and INR caps. Env VP_USD_INR wins. */
    usdInr: z.number().positive().optional(),
    usdInrAsOf: z.string().optional(),
  }).default({prices: {}}),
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
    /** Channel-wide performance data: history.csv (one row per video and language), written by `vp analytics`. */
    performance: z.string().default('performance'),
  }).default({videos: 'videos', out: 'out', ledger: 'ledger/voice-credits.jsonl', lessons: 'lessons', performance: 'performance'}),
  /** Visual standard overrides, merged over the platform default (docs/standard.md). A final render that breaks it fails (vp render --allow-below-standard to override). */
  standard: Standard.prefault({}),
  /** Sound ids used in storyboards (sfx, music bed) -> file under publicDir, optionally with a default gain in dB. */
  sounds: z.record(z.string().regex(/^[a-z0-9_-]+$/), z.union([z.string(), z.object({file: z.string(), gain: z.number().max(0).optional()})])).default({}),
  /** Transition names the channel's renderer supports. When set, `vp validate` rejects others. */
  transitions: z.array(z.string()).optional(),
  /**
   * Grounds the channel's kit draws (scene `ground`, e.g. paper, ink, accent, blueprint, deep, photo from
   * @studio/video-core grounds). vp validate rejects others. Unset = any name; light (and `dark`, the old name of ink) are always allowed.
   */
  grounds: z.array(z.string()).optional(),
  /** Rules for `vp check` (numbers need claims, pacing, banned words). Omitted keys use the platform defaults. */
  factcheck: FactCheck.prefault({}),
  /** Sections owned by platform modules (qa, shorts, youtube, assets...): src/<module>/config.ts, listed in the generated config.gen.ts. */
  ...MODULE_CONFIG,
  /** Free-form guidance the skills append to their prompts (tone, banned phrases, reference channels...). */
  content: z.record(z.string(), z.unknown()).default({}),
}).superRefine((c, ctx) => {
  if (!c.languages.includes(c.baseLanguage)) ctx.addIssue({code: 'custom', path: ['languages'], message: `include "${c.baseLanguage}" (baseLanguage)`});
});
export type Channel = z.infer<typeof Channel>;
