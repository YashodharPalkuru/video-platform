import type {Plan} from '../engine/plan';
import type {QaFinding, Severity} from './types';

/** Scene playing at `t` seconds (last scene for t past the end). */
export const sceneAt = (plan: Plan | undefined, t: number): string | undefined => {
  if (!plan) return undefined;
  const f = Math.floor(t * plan.fps + 1e-6);
  return (plan.scenes.find((s) => f >= s.from && f < s.from + s.durationInFrames) ?? plan.scenes[plan.scenes.length - 1])?.id;
};

/** 83.4 -> "1:23.4" */
export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Build a finding; the id is check:kind:scene:subject so it survives re-runs. */
export const finding = (check: string, kind: string, severity: Severity, f: Omit<QaFinding, 'id' | 'check' | 'severity'> & {subject?: string}, plan?: Plan): QaFinding => {
  const {subject, ...rest} = f;
  const scene = rest.scene ?? (rest.time != null ? sceneAt(plan, rest.time) : undefined);
  const slug = (subject ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40);
  return {
    id: [check, kind, scene ?? 'video', slug].filter(Boolean).join(':'),
    check, severity, ...rest, ...(scene ? {scene} : {}),
    ...(rest.time != null ? {time: r2(rest.time)} : {}), ...(rest.end != null ? {end: r2(rest.end)} : {}),
  };
};

/** Runs where pred holds for consecutive samples: [start, end] using each sample's time and the sample step. */
export const runsWhere = <T extends {t: number}>(xs: T[], pred: (x: T) => boolean, step: number): [number, number][] => {
  const out: [number, number][] = [];
  let start: number | null = null;
  xs.forEach((x, i) => {
    if (pred(x)) { if (start == null) start = x.t; }
    else if (start != null) { out.push([start, xs[i - 1].t + step]); start = null; }
  });
  if (start != null && xs.length) out.push([start, xs[xs.length - 1].t + step]);
  return out;
};

/** Seconds of scene `id` in the video. */
export const sceneSpan = (plan: Plan, id: string): [number, number] => {
  const s = plan.scenes.find((x) => x.id === id)!;
  return [s.from / plan.fps, (s.from + s.durationInFrames) / plan.fps];
};
