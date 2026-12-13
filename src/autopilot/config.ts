/** channel.yaml `autopilot:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

/**
 * How far the studio's Autopilot may take a video on its own, per channel. The stops that no setting can skip
 * (paid voice, final render, upload, sign-offs) are in the platform (src/studio/flow.ts), not here.
 */
export const Autopilot = z.object({
  /** How far it goes. Only "draft" today: every free step up to the draft render. */
  target: z.enum(['draft']).default('draft'),
  /** Steps after which it always pauses for the owner, even when its own review passes (e.g. [script]). */
  pauseAfter: z.array(z.enum(['topic', 'research', 'script', 'visuals', 'claims', 'thumbnail', 'localize', 'voice', 'stills', 'watch'])).default([]),
  /** Start Autopilot when a video is created in the studio (it then carries the video to the draft on its own). */
  startOnNewVideo: z.boolean().default(true),
  /** Times it may send a step back with a gate's failures before it stops for the owner. */
  maxFixes: z.number().int().min(0).max(5).default(2),
  /**
   * Minutes one Claude step may run before Autopilot pauses and asks the owner. The run is not stopped: it finishes
   * in the background, and Continue carries on from its result (Stop ends it). 0 = never pause for time.
   */
  maxRunMinutes: z.number().int().min(0).max(600).default(45),
  /**
   * A video lead: one Claude session per video that briefs each Claude step and checks its result, remembering the
   * video's decisions (src/studio/lead.ts). Off: every step and check is a fresh Claude run that reads only the files.
   * A list of steps (e.g. [script, visuals]) turns it on for those only. A scoped fix never waits for a brief.
   */
  lead: z.union([z.boolean(), z.array(z.enum(['topic', 'research', 'script', 'visuals', 'thumbnail', 'localize']))]).default(true),
});
export type AutopilotConfig = z.infer<typeof Autopilot>;

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = Autopilot.prefault({});
