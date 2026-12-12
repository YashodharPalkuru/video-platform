/** Status words + icons + colour (Primer Labels). Colour is never alone (always icon and words). Amber = needs you,
 * green = approved, blue = Claude or vp is on it, red = failed only. */
import {Badge, Icon} from './ui';
import type {DecisionState, StepStatus, VideoSummary} from '../../src/studio/api-types';

type Variant = 'neutral' | 'outline' | 'success' | 'warning' | 'info' | 'danger';
type Look = {label: string; icon: string; variant: Variant};
const LOOK: Record<StepStatus | DecisionState | 'running' | 'queued', Look> = {
  review: {label: 'Ready for review', icon: 'eye', variant: 'warning'},
  approved: {label: 'Approved', icon: 'circle-check', variant: 'success'},
  changes: {label: 'Changes asked', icon: 'pencil', variant: 'info'},
  stale: {label: 'Changed since approval', icon: 'triangle-alert', variant: 'warning'},
  todo: {label: 'Not started', icon: 'clock', variant: 'outline'},
  skip: {label: 'Not needed', icon: 'minus', variant: 'outline'},
  none: {label: 'Not reviewed', icon: 'eye', variant: 'outline'},
  running: {label: 'Running', icon: 'refresh-cw', variant: 'info'},
  queued: {label: 'Queued', icon: 'clock', variant: 'neutral'},
};
export const statusLabel = (s: keyof typeof LOOK) => LOOK[s].label;
export function Status({value, compact}: {value: keyof typeof LOOK; compact?: boolean}) {
  const l = LOOK[value];
  return (
    <Badge variant={l.variant} className="st-status" title={compact ? l.label : undefined}>
      <Icon name={l.icon as any} size="sm" />
      {compact ? <span className="st-sr">{l.label}</span> : l.label}
    </Badge>
  );
}
/** Small status glyph for dense lists (with a text alternative). */
export function StatusIcon({value}: {value: keyof typeof LOOK}) {
  const l = LOOK[value];
  return <span className={`st-glyph st-glyph-${value}`} title={l.label}><Icon name={l.icon as any} size="sm" label={l.label} /></span>;
}

/** Run states are not review states: a failed run is not "changed since approval". */
const RUN: Record<'running' | 'queued' | 'done' | 'failed' | 'stopped', Look> = {
  running: LOOK.running, queued: LOOK.queued,
  done: {label: 'Finished', icon: 'circle-check', variant: 'success'},
  failed: {label: 'Failed', icon: 'circle-x', variant: 'danger'},
  stopped: {label: 'Stopped', icon: 'minus', variant: 'outline'},
};
export function RunStatus({value}: {value: keyof typeof RUN}) {
  const l = RUN[value];
  return <Badge variant={l.variant} className="st-status"><Icon name={l.icon as any} size="sm" />{l.label}</Badge>;
}

/**
 * One dot per step: green = approved, then the current step (amber when it waits for you, blue when changes are asked),
 * hollow = still to do. Approvals mostly go in order, so this reads as a progress line; the words say the exact count.
 */
export function ProgressDots({video}: {video: Pick<VideoSummary, 'progress' | 'current'>}) {
  const {done, total} = video.progress;
  const cur = video.current;
  const curTone = !cur ? '' : cur.status === 'review' || cur.status === 'stale' ? 'is-review' : cur.status === 'changes' ? 'is-changes' : '';
  const words = `${done} of ${total} steps approved${cur ? `, next: ${cur.name} (${statusLabel(cur.status).toLowerCase()})` : ''}`;
  return (
    <span className="st-dots" role="img" aria-label={words} title={words}>
      {Array.from({length: total}, (_, i) => <span key={i} className={`st-dot${i < done ? ' is-done' : i === done && curTone ? ` ${curTone}` : ''}`} />)}
    </span>
  );
}

/** Work going on in a video now (Home, video list): a spinning mark and what runs. Words always go with the motion. */
export function LiveMark({live, compact}: {live?: VideoSummary['live']; compact?: boolean}) {
  if (!live) return null;
  return (
    <span className={`st-livemark${live.autopilot ? ' is-auto' : ''}`} title={live.label}>
      <span className="st-livemark-spin" aria-hidden="true"><Icon name={live.autopilot ? 'rocket' : 'refresh-cw'} size="sm" /></span>
      <span className={compact ? 'st-sr' : 'st-livemark-text'}>{live.label}</span>
    </span>
  );
}
