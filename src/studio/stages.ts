/**
 * Stages: the 12 workflow steps grouped into 4 stages, each ending at one owner checkpoint, and the plan that runs a
 * stage (or a whole video, Autopilot) as far as it can, starting every step whose inputs are ready, in parallel where
 * the inputs allow. Pure: the server (cli/studio-plans.ts) persists plans and starts the runs.
 *
 *   Plan     Topic → Research
 *   Write    Script → Claims check
 *   Picture  Visuals ∥ Thumbnail            (both need only the approved script)
 *   Produce  per language: voice → stills ∥ render, then Check; Publish pack once voice timings exist.
 *            Other languages start with Localize; the base language is voiced while Localize runs.
 */
import type {StepState, StepStatus} from './api-types';

export type StageDef = {id: string; name: string; steps: string[]; check: string};
export const STAGES: StageDef[] = [
  {id: 'plan', name: 'Plan', steps: ['topic', 'research'], check: 'The topic, the angle and the key facts'},
  {id: 'write', name: 'Write', steps: ['script', 'claims'], check: 'The script, read aloud; every number traced'},
  {id: 'picture', name: 'Picture', steps: ['visuals', 'thumbnail'], check: 'The storyboard and the thumbnail'},
  {id: 'produce', name: 'Produce', steps: ['localize', 'voice', 'stills', 'render', 'check', 'publish'], check: 'Watch every language end to end'},
];
export const stageOf = (step: string) => STAGES.find((s) => s.steps.includes(step));

/** What each step reads, by step. Languages add one rule: a non-base language's voice also needs Localize. */
export const NEEDS: Record<string, string[]> = {
  topic: [], research: ['topic'], script: ['research'], claims: ['script'],
  visuals: ['script'], thumbnail: ['script'],
  localize: ['visuals'], voice: ['visuals'], stills: ['voice'], render: ['voice'], check: ['render'], publish: ['voice'],
};
/** Steps run per language (one lane each); the others run once for the video. */
export const PER_LANG = new Set(['voice', 'stills', 'render']);

export type PlanItem = {id: string; step: string; lang?: string; state: 'waiting' | 'started' | 'done' | 'failed' | 'skipped'; run?: string; note?: string};
export type Plan = {
  version: 1; slug: string; mode: 'stage' | 'autopilot'; stage?: string; createdAt: string;
  status: 'running' | 'done' | 'failed' | 'stopped' | 'paused';
  /** Autopilot: how far to go. draft = free steps only; final adds the final render (paid voice still stops). */
  target?: 'draft' | 'final';
  items: PlanItem[];
  /** Autopilot: what it decided for you (approvals), newest last. */
  decided?: {at: string; step: string; why: string}[];
  /** Why the plan is waiting for you, if it is. */
  waitingFor?: string;
};

const settled = (s: StepStatus | undefined) => s === 'approved' || s === 'skip';
const itemId = (step: string, lang?: string) => (lang ? `${step}:${lang}` : step);

/** The items to run for these stages: every step not yet approved (approved ones count as done inputs). */
export const planItems = (stages: StageDef[], steps: StepState[], langs: string[], base: string): PlanItem[] => {
  const st = new Map(steps.map((s) => [s.id, s.status]));
  const items: PlanItem[] = [];
  for (const stage of stages) for (const step of stage.steps) {
    const status = st.get(step);
    if (status === undefined || settled(status)) continue;
    if (step === 'localize' && langs.length < 2) continue;
    if (PER_LANG.has(step)) {
      // Base language first, so it can run while Localize writes the others.
      for (const l of [base, ...langs.filter((x) => x !== base)]) items.push({id: itemId(step, l), step, lang: l, state: 'waiting'});
    } else items.push({id: itemId(step), step, state: 'waiting'});
  }
  return items;
};

/**
 * Is this item's input ready? Each needed step is either settled (approved or not part of the video) or, when the
 * plan runs it too, done in this plan (same language lane for per-language steps). Returns the blocker if not.
 */
export const blocker = (item: PlanItem, plan: Plan, steps: StepState[], base: string): string | null => {
  const st = new Map(steps.map((s) => [s.id, s]));
  const needs = [...NEEDS[item.step] ?? []];
  if (item.step === 'voice' && item.lang && item.lang !== base) needs.push('localize');
  for (const n of needs) {
    if (n === 'localize' && !st.has('localize')) continue;
    const inPlan = plan.items.filter((i) => i.step === n && (!i.lang || !item.lang || i.lang === item.lang || !PER_LANG.has(n)));
    if (inPlan.length) {
      if (inPlan.every((i) => i.state === 'done' || i.state === 'skipped')) continue;
      return `${st.get(n)?.name ?? n}${inPlan[0].lang ? ` (${inPlan[0].lang})` : ''} first`;
    }
    if (!settled(st.get(n)?.status)) return `approve ${st.get(n)?.name ?? n}`;
  }
  // Check reads every language's render.
  if (item.step === 'check') {
    const renders = plan.items.filter((i) => i.step === 'render');
    if (renders.some((i) => i.state !== 'done' && i.state !== 'skipped')) return 'every render first';
  }
  return null;
};

/** Items that can start now. One per step at a time: the studio runs one job per step per video. */
export const readyItems = (plan: Plan, steps: StepState[], base: string, busySteps: Set<string>) => {
  const out: PlanItem[] = [];
  const taken = new Set(busySteps);
  for (const i of plan.items) {
    if (i.state !== 'waiting' || taken.has(i.step)) continue;
    if (blocker(i, plan, steps, base)) continue;
    out.push(i);
    taken.add(i.step);
  }
  return out;
};

export const planStatus = (plan: Plan): Plan['status'] => {
  if (plan.status === 'stopped' || plan.status === 'paused') return plan.status;
  if (plan.items.some((i) => i.state === 'failed')) return 'failed';
  return plan.items.every((i) => i.state === 'done' || i.state === 'skipped') ? 'done' : 'running';
};

/** Stage summary for the UI: its status from its steps (any waiting on you, any running, all approved). */
export type StageStatus = 'todo' | 'running' | 'review' | 'changes' | 'approved' | 'skip';
export const stageStatus = (stage: StageDef, steps: StepState[], running: Set<string>): StageStatus => {
  const mine = steps.filter((s) => stage.steps.includes(s.id) && s.status !== 'skip');
  if (!mine.length) return 'skip';
  if (mine.some((s) => running.has(s.id))) return 'running';
  if (mine.some((s) => s.status === 'changes')) return 'changes';
  if (mine.some((s) => s.status === 'review' || s.status === 'stale')) return 'review';
  if (mine.every((s) => s.status === 'approved')) return 'approved';
  return 'todo';
};
