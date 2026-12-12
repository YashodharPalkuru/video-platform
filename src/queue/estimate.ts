/**
 * Time estimates for queue jobs, learned from history: render speed from the ledger's render entries (seconds of
 * machine time per second of video, by mode), other steps from finished jobs of earlier queues (seconds per scene).
 * Defaults come from the 2026-12-11 render benchmark (74 s video, M-series Mac) and are replaced as history builds up.
 */
import type {CostEntry} from '../ledger/entry';
import type {JobSpec, JobState, QueueSpec} from './types';

export const DEFAULT_RATES = {
  /** Render seconds per video second. */
  render: {final: 0.55, draft: 0.4},
  /** Seconds per scene. */
  perScene: {validate: 0.2, voice: 1.5, voicePaid: 3, stills: 2.5} as Record<string, number>,
};
export type Rates = {render: {final: number; draft: number}; perScene: Record<string, number>};

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

/** Learn rates from history. Uses the last 20 samples of each kind; anything missing keeps the default. */
export type PastJob = {spec: JobSpec; state: JobState; scenes?: number; videoS?: number};
/**
 * Render speed prefers finished queue render jobs (wall time: bundling + render + standard check, which is what a
 * queue waits for); without those it uses the ledger's render entries (encode time only, so a little optimistic).
 */
export const learnRates = (ledger: CostEntry[], pastJobs: PastJob[] = []): Rates & {samples: Record<string, number>} => {
  const r: Rates = {render: {...DEFAULT_RATES.render}, perScene: {...DEFAULT_RATES.perScene}};
  const samples: Record<string, number> = {};
  for (const mode of ['final', 'draft'] as const) {
    const fromJobs = pastJobs.filter(({spec, state, videoS}) => spec.step === 'render' && state.status === 'done' && state.seconds && videoS && spec.args.includes('--draft') === (mode === 'draft'))
      .slice(-20).map(({state, videoS}) => state.seconds! / videoS!);
    const xs = fromJobs.length ? fromJobs : ledger.filter((e) => e.kind === 'render' && e.scene === mode && e.seconds && e.videoS).slice(-20).map((e) => e.seconds! / e.videoS!);
    if (xs.length) { r.render[mode] = median(xs); samples[`render.${mode}`] = xs.length; }
  }
  for (const key of ['validate', 'voice', 'voicePaid', 'stills']) {
    const xs = pastJobs.filter(({spec, state, scenes}) => state.status === 'done' && state.seconds && scenes && (spec.step === key || (key === 'voicePaid' && spec.step === 'voice' && spec.paid)) && !(key === 'voice' && spec.paid))
      .slice(-20).map(({state, scenes}) => state.seconds! / scenes!);
    if (xs.length) { r.perScene[key] = median(xs); samples[key] = xs.length; }
  }
  return {...r, samples};
};

/** Seconds for one job. videoS = the video's length in that language (voice manifest, or narration / wpm). */
export const estimateSeconds = (job: Pick<JobSpec, 'step' | 'paid' | 'args'>, size: {scenes: number; videoS: number}, rates: Rates): number | undefined => {
  switch (job.step) {
    case 'render': return size.videoS * (job.args.includes('--draft') ? rates.render.draft : rates.render.final);
    case 'voice': return size.scenes * (job.paid ? rates.perScene.voicePaid : rates.perScene.voice);
    case 'validate': case 'stills': return size.scenes * rates.perScene[job.step];
    default: return undefined;
  }
};

/**
 * Rough wall-clock time left, honest about being rough: jobs in one slot run one after another (up to its limit),
 * and the queue runs at most `concurrency` at once, so time left is at least the busiest slot's work and at
 * least all work divided by concurrency.
 */
export const timeLeft = (q: Pick<QueueSpec, 'jobs'> & {states: Record<string, JobState>}, limits: Record<string, number>, concurrency: number, now = new Date()) => {
  const bySlot: Record<string, number> = {};
  let total = 0, unknown = 0;
  for (const j of q.jobs) {
    const s = q.states[j.id];
    if (!s || !['pending', 'running', 'held'].includes(s.status)) continue;
    const est = j.estimate?.seconds;
    if (est === undefined) { unknown++; continue; }
    const left = s.status === 'running' && s.startedAt ? Math.max(est * 0.1, est - (now.getTime() - Date.parse(s.startedAt)) / 1000) : est;
    bySlot[j.slot] = (bySlot[j.slot] ?? 0) + left;
    total += left;
  }
  const slotBound = Math.max(0, ...Object.entries(bySlot).map(([slot, s]) => s / Math.max(1, limits[slot] ?? concurrency)));
  return {seconds: Math.round(Math.max(slotBound, total / Math.max(1, concurrency))), unknown};
};
