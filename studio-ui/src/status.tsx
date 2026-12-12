/** Status words + icons + colour. Colour is never alone (always icon and words). Amber = needs you, green = approved,
 * blue = Claude or vp is on it, red = failed only. Red is never an action colour here. */
import {Badge, Icon} from '@studio/monodot-react';
import type {DecisionState, StepStatus} from '../../src/studio/api-types';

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
    <Badge variant="outline" className={`st-status st-sig-${l.variant}`} title={compact ? l.label : undefined}>
      <span className="st-sig-dot" aria-hidden />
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
  return <Badge variant="outline" className={`st-status st-sig-${l.variant}`}><span className="st-sig-dot" aria-hidden />{l.label}</Badge>;
}
