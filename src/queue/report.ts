/** One summary of a queue for the CLI and the studio: progress, time, and what it spent (from the ledger). */
import type {CostEntry} from '../ledger/entry';
import {costOf, type Pricing} from '../ledger/prices';
import {countStates} from './runner';
import {timeLeft} from './estimate';
import {DEFAULT_LIMITS, type JobState, type QueueView} from './types';

export type JobRow = {id: string; slug: string; lang?: string; step: string; status: JobState['status']; attempts: number; seconds?: number; estimateS?: number; credits: number; usd: number; reason?: string};
export type QueueSummary = {
  id: string; title: string; createdAt: string; running: boolean;
  counts: Record<JobState['status'], number>; total: number;
  /** Machine time of finished jobs, seconds. */
  spentSeconds: number;
  /** Rough wall-clock seconds left (see estimate.ts timeLeft); unknown = jobs without an estimate. */
  leftSeconds: number; leftUnknown: number;
  /** Planned money for paid jobs not done yet (from their estimates). */
  plannedUsd: number;
  credits: number; usd: number; inr: number;
  jobs: JobRow[];
};

export const summarizeQueue = (q: QueueView, ledger: CostEntry[], pricing: Pricing, opts: {limits?: Record<string, number>; concurrency?: number; now?: Date} = {}): QueueSummary => {
  const mine = ledger.filter((e) => e.job?.startsWith(`${q.id}/`));
  const jobs: JobRow[] = q.jobs.map((j) => {
    const s = q.states[j.id] ?? {id: j.id, status: 'pending' as const, attempts: 0};
    const spend = mine.filter((e) => e.job === `${q.id}/${j.id}`);
    return {id: j.id, slug: j.slug, lang: j.lang, step: j.step, status: s.status, attempts: s.attempts, seconds: s.seconds, estimateS: j.estimate?.seconds,
      credits: spend.reduce((a, e) => a + (e.credits ?? 0), 0), usd: spend.reduce((a, e) => a + costOf(e, pricing.prices).usd, 0), reason: s.reason};
  });
  const usd = jobs.reduce((a, j) => a + j.usd, 0);
  const left = timeLeft(q, {...DEFAULT_LIMITS, ...opts.limits}, opts.concurrency ?? 2, opts.now);
  return {
    id: q.id, title: q.title, createdAt: q.createdAt, running: !!q.runner?.alive,
    counts: countStates(q), total: q.jobs.length,
    spentSeconds: jobs.reduce((a, j) => a + (j.seconds ?? 0), 0),
    leftSeconds: left.seconds, leftUnknown: left.unknown,
    plannedUsd: q.jobs.filter((j) => j.paid && q.states[j.id]?.status !== 'done').reduce((a, j) => a + (j.estimate?.usd ?? 0), 0),
    credits: jobs.reduce((a, j) => a + j.credits, 0), usd, inr: usd * pricing.fx.usdInr, jobs,
  };
};

/** "1 h 05 min", "4 min 10 s", "12 s" */
export const fmtDuration = (s: number) => {
  s = Math.round(s);
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
  if (s >= 60) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  return `${s} s`;
};
