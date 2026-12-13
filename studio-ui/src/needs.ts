/**
 * One rule for "needs you", used by the top bar count, Home's inbox and the board tags, so the three never disagree.
 * A video needs the owner when Autopilot stopped for a call or finished the draft, or, when nobody drives it,
 * its current step is ready for review or changed since the approval. Running or paused Autopilot never needs you.
 */
import type {ChannelInfo, VideoSummary} from '../../src/studio/api-types';

export type Need = {video: VideoSummary; why: string; action: string; step?: string};

export const needOf = (v: VideoSummary): Need | null => {
  if (v.pilot === 'blocked') return {video: v, why: v.pilotNote || `Autopilot stopped at ${v.current?.name ?? 'a step'}`, action: 'Make the call', step: v.current?.id};
  if (v.pilot === 'done') return {video: v, why: v.pilotNote || 'Draft ready: watch it', action: 'Watch the draft'};
  if (v.pilot === 'running' || v.pilot === 'paused') return null;
  const c = v.current;
  if (!c) return null;
  if (c.status === 'review') return {video: v, why: `${c.name} is ready for your review`, action: `Review ${c.name.toLowerCase()}`, step: c.id};
  if (c.status === 'stale') return {video: v, why: `${c.name} changed after you approved it`, action: `Look at ${c.name.toLowerCase()}`, step: c.id};
  return null;
};

/** Oldest first: the one waiting longest is the one to do now. */
export const needsOf = (channel?: ChannelInfo) => (channel?.videos ?? []).map(needOf).filter((n): n is Need => !!n).sort((a, b) => a.video.updated - b.video.updated);

/** Who has the video now, for the board tag: Autopilot, Needs you, Manual, Not started or Done. */
export type Holder = 'auto' | 'need' | 'manual' | 'idle' | 'done';
export const holderOf = (v: VideoSummary): Holder =>
  needOf(v) ? 'need' : v.pilot === 'running' || v.pilot === 'paused' ? 'auto' : v.stage === 'done' ? 'done' : v.progress.done === 0 && !v.live ? 'idle' : 'manual';
export const HOLDER_WORD: Record<Holder, string> = {auto: 'Autopilot', need: 'Needs you', manual: 'Manual', idle: 'Not started', done: 'Done'};
