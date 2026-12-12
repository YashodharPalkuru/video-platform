/** channel.yaml `qa:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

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

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = Qa.prefault({});
