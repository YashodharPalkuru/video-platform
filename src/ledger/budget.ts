/**
 * Money caps (channel.yaml budget.spend), on top of the credit caps in engine/gates.ts (budget.perRun/perMonth).
 * Credits cap one provider's plan; money caps all paid work together, per month and per video.
 */
import type {CostEntry} from './entry';
import {isAgentRun} from './claude';
import {costOf, fmtMoney, toCurrency, toUsd, type Currency, type Pricing} from './prices';

export type SpendCaps = {currency: Currency; perMonth?: number; perVideo?: number};

export type SpendUse = {monthUsd: number; videoUsd: number};
export const spendSoFar = (entries: CostEntry[], slug: string, pricing: Pricing, now = new Date()): SpendUse => {
  const month = now.toISOString().slice(0, 7);
  let monthUsd = 0, videoUsd = 0;
  for (const e of entries) {
    if (isAgentRun(e)) continue; // API-equivalent on a plan, not money
    const {usd} = costOf(e, pricing.prices);
    if (e.at.slice(0, 7) === month) monthUsd += usd;
    if (e.slug === slug) videoUsd += usd;
  }
  return {monthUsd, videoUsd};
};

/** Reasons a planned spend must not start. Empty = allowed (also when no money caps are set). */
export const spendCheck = (plannedUsd: number, slug: string, entries: CostEntry[], caps: SpendCaps | undefined, pricing: Pricing, now = new Date()): string[] => {
  if (!caps || plannedUsd <= 0) return [];
  const {monthUsd, videoUsd} = spendSoFar(entries, slug, pricing, now);
  const cur = caps.currency;
  const m = (usd: number) => fmtMoney(toCurrency(usd, cur, pricing.fx), cur);
  const why: string[] = [];
  if (caps.perMonth !== undefined && monthUsd + plannedUsd > toUsd(caps.perMonth, cur, pricing.fx) + 1e-9)
    why.push(`month so far ${m(monthUsd)} + this run ~${m(plannedUsd)} = ${m(monthUsd + plannedUsd)}, over the monthly spend cap of ${fmtMoney(caps.perMonth, cur)} (channel.yaml budget.spend.perMonth)`);
  if (caps.perVideo !== undefined && videoUsd + plannedUsd > toUsd(caps.perVideo, cur, pricing.fx) + 1e-9)
    why.push(`${slug} so far ${m(videoUsd)} + this run ~${m(plannedUsd)} = ${m(videoUsd + plannedUsd)}, over the per-video spend cap of ${fmtMoney(caps.perVideo, cur)} (channel.yaml budget.spend.perVideo)`);
  return why;
};

/** Share of each cap used, for dashboards: {perMonth: 0.42, perVideo: undefined}. */
export const capUse = (entries: CostEntry[], slug: string | undefined, caps: SpendCaps | undefined, pricing: Pricing, now = new Date()) => {
  if (!caps) return {};
  const {monthUsd, videoUsd} = spendSoFar(entries, slug ?? '\0', pricing, now);
  return {
    perMonth: caps.perMonth ? monthUsd / toUsd(caps.perMonth, caps.currency, pricing.fx) : undefined,
    perVideo: caps.perVideo && slug ? videoUsd / toUsd(caps.perVideo, caps.currency, pricing.fx) : undefined,
  };
};
