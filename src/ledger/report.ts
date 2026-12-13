/** Ledger reports: group entries, add up usage and money. Pure: the CLI and the studio panel both use it. */
import type {CostEntry} from './entry';
import {costOf, type Pricing} from './prices';
import {isAgentRun} from './claude';

export type GroupKey = 'month' | 'slug' | 'provider' | 'kind' | 'lang' | 'scene';
/** usd/inr = money. claudeTokens/claudeUsd/claudeInr = coding-agent runs (Claude, Codex, Gemini...) at API prices (API-equivalent, not money on a plan). */
export type Totals = {entries: number; credits: number; chars: number; renderSeconds: number; videoSeconds: number; usd: number; inr: number; unpriced: number; claudeRuns: number; claudeTokens: number; claudeUsd: number; claudeInr: number};
export type ReportRow = Totals & {key: Partial<Record<GroupKey, string>>};
export type Report = {rows: ReportRow[]; total: Totals; from?: string; to?: string; fx: Pricing['fx']};

const monthOf = (at: string) => at.slice(0, 7);
const keyValue = (e: CostEntry, k: GroupKey) => (k === 'month' ? monthOf(e.at) : String(e[k] ?? '-'));
const zero = (): Totals => ({entries: 0, credits: 0, chars: 0, renderSeconds: 0, videoSeconds: 0, usd: 0, inr: 0, unpriced: 0, claudeRuns: 0, claudeTokens: 0, claudeUsd: 0, claudeInr: 0});

export const addEntry = <T extends Totals>(t: T, e: CostEntry, pricing: Pricing): T => {
  t.entries++;
  if (isAgentRun(e)) {
    t.claudeRuns++;
    t.claudeTokens += e.tokens ? e.tokens.input + e.tokens.output + e.tokens.cacheRead + e.tokens.cacheWrite : 0;
    t.claudeUsd += e.apiEquivalentUsd ?? 0;
    t.claudeInr = t.claudeUsd * pricing.fx.usdInr;
    return t;
  }
  const c = costOf(e, pricing.prices);
  t.credits += e.credits ?? 0;
  t.chars += e.chars ?? 0;
  if (e.kind === 'render') { t.renderSeconds += e.seconds ?? 0; t.videoSeconds += e.videoS ?? 0; }
  t.usd += c.usd;
  t.inr = t.usd * pricing.fx.usdInr;
  if (!c.priced) t.unpriced++;
  return t;
};

/** kind 'agents' = every coding-agent run (kinds claude and agent). */
export type ReportFilter = {month?: string; slug?: string; provider?: string; kind?: string; since?: string; job?: string};
export const filterEntries = (entries: CostEntry[], f: ReportFilter = {}) =>
  entries.filter((e) => (!f.month || monthOf(e.at) === f.month) && (!f.slug || e.slug === f.slug) && (!f.provider || e.provider === f.provider)
    && (!f.kind || e.kind === f.kind || (f.kind === 'agents' && isAgentRun(e))) && (!f.since || e.at >= f.since) && (!f.job || e.job === f.job));

/** Group by the given keys (e.g. ['slug', 'provider']); rows sorted by money then usage, largest first. */
export const summarize = (entries: CostEntry[], pricing: Pricing, by: GroupKey[] = ['slug'], filter: ReportFilter = {}): Report => {
  const list = filterEntries(entries, filter);
  const rows = new Map<string, ReportRow>();
  const total = zero();
  for (const e of list) {
    const key = Object.fromEntries(by.map((k) => [k, keyValue(e, k)]));
    const id = JSON.stringify(key);
    const row = rows.get(id) ?? {key, ...zero()};
    rows.set(id, addEntry(row, e, pricing));
    addEntry(total, e, pricing);
  }
  const sorted = [...rows.values()].sort((a, b) => b.usd - a.usd || b.claudeUsd - a.claudeUsd || b.credits - a.credits || b.renderSeconds - a.renderSeconds);
  const ats = list.map((e) => e.at).sort();
  return {rows: sorted, total, from: ats[0], to: ats.at(-1), fx: pricing.fx};
};
