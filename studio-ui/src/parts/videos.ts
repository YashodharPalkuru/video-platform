/** Where a video stands, in words: the same everywhere a video is listed (Home, the side list). */
import type {VideoSummary} from '../../../src/studio/api-types';

const day = (at?: string) => (at ? new Date(at).toLocaleDateString(undefined, {day: 'numeric', month: 'short'}) : '');
export type VideoState = 'dropped' | 'busy' | 'done' | 'waiting' | 'open';
export const stateOf = (v: VideoSummary): VideoState => (v.dropped ? 'dropped' : v.busy ? 'busy' : v.done ? 'done' : v.waiting ? 'waiting' : 'open');
export const stateText = (v: VideoSummary): string => {
  switch (stateOf(v)) {
    case 'dropped': return v.dropped!.reason ? `Dropped: ${v.dropped!.reason}` : `Dropped ${day(v.dropped!.at)}`;
    case 'busy': return v.job ?? 'Working';
    case 'done': return v.done!.by === 'published' ? `Published ${day(v.done!.at)}`.trim() : `Done ${day(v.done!.at)}`;
    case 'waiting': return `Your turn${v.now ? `: ${v.now}` : ''}`;
    default: return v.now ? `Next: ${v.now}` : 'All steps done';
  }
};
/** Newest use first. */
export const byUse = (a: VideoSummary, b: VideoSummary) => b.updated - a.updated;
