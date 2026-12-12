/** channel.yaml `shorts:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

/** Words the Shorts picker reads in narration, per language. Built-in lists exist for en; other languages use only punctuation, numbers and length. */
const ShortsLanguage = z.object({
  /** Words that make an opening line speak to the viewer ("you", "your"). */
  direct: z.array(z.string()).optional(),
  /** Opening words that mean the line continues an earlier one ("so", "and", "this"). A short must not start there. */
  dangling: z.array(z.string()).optional(),
  /** Phrases that point back to earlier parts of the long video ("as we saw"). */
  backRefs: z.array(z.string()).optional(),
});

/** `vp shorts`: how long videos are cut into vertical Shorts. Every key has a default. */
export const Shorts = z.object({
  /** How many shorts to cut per video. */
  count: z.number().int().min(1).max(10).default(3),
  /** Hard limit per short, every language, seconds. YouTube allows up to 180 s; over 60 s any copyright claim blocks the short. */
  maxSeconds: z.number().positive().max(180).default(60),
  minSeconds: z.number().positive().default(15),
  /** Length the picker prefers, seconds. */
  targetSeconds: z.tuple([z.number().positive(), z.number().positive()]).default([25, 50]),
  /** Frame size. 9:16 by default; YouTube also accepts square. */
  width: z.number().int().positive().default(1080),
  height: z.number().int().positive().default(1920),
  /** Burned-in caption style (passed to the channel's Caption component), or false for none. */
  captions: z.union([z.string().min(1), z.literal(false)]).default('karaoke'),
  /** Seconds of the opening scene's animation skipped so frame 0 already shows the hook. */
  preroll: z.number().min(0).max(5).default(1),
  /**
   * Closing card: a component from the channel registry, shown silent for `seconds`. In props, "$text.title" is the long
   * video's title and "$text.<key>" any key of `text`. null = no end card (better for looping).
   */
  endCard: z.object({
    component: z.string().min(1),
    props: z.record(z.string(), z.unknown()).default({}),
    text: z.record(z.string(), z.record(z.string(), z.string())).default({}),
    seconds: z.number().positive().max(10).default(2.5),
  }).nullable().default(null),
  /** Per component: what to use in vertical (`use` another component, `props` merged over), or `skip` scenes that cannot work vertical. */
  components: z.record(z.string(), z.object({use: z.string().optional(), props: z.record(z.string(), z.unknown()).optional(), skip: z.boolean().optional()})).default({}),
  /** Sections (scene.section) the picker prefers or never uses. */
  sections: z.object({prefer: z.array(z.string()).default([]), avoid: z.array(z.string()).default([])}).prefault({}),
  /** Word lists per language, merged over the built-in ones. */
  language: z.record(z.string(), ShortsLanguage).default({}),
});
export type ShortsConfig = z.infer<typeof Shorts>;

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = Shorts.prefault({});
