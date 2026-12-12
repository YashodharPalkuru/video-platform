/**
 * Cost ledger entries: one JSON line per thing that cost money or machine time (paid voice, auditions, renders,
 * other paid APIs). Entries record what was USED (credits, characters, seconds); money is worked out when a
 * report is made (prices.ts), so a price change re-prices history and an entry never stores a stale rate,
 * unless the provider billed an exact amount (`usd`).
 *
 * The voice entries written since 0.1 (gates.ts LedgerEntry) are valid CostEntry lines: old ledgers keep working.
 */

/** What a line is for. Free text is allowed so new modules can add kinds without a platform change. */
export type CostKind = 'voice' | 'audition' | 'render' | 'claude' | 'api' | 'other' | (string & {});

export type CostEntry = {
  /** ISO time the cost happened. */
  at: string;
  /** Who charged it: elevenlabs, google, render (local machine), openai... Prices are looked up by this name. */
  provider: string;
  kind: CostKind;
  /** Video slug, or a pseudo slug for work that belongs to no video (audition, panel-sample). */
  slug: string;
  lang?: string;
  /** Scene id for voice lines; render mode for renders. */
  scene?: string;
  voice?: string;
  model?: string;
  chars?: number;
  credits?: number;
  /** Machine time, seconds (renders). */
  seconds?: number;
  /** Length of the rendered video, seconds (renders): lets estimates learn render speed. */
  videoS?: number;
  /** Exact amount billed, when the provider says it (API responses with a cost). Wins over the price table. */
  usd?: number;
  note?: string;
  /** Queue job that caused it (set automatically from VP_QUEUE_JOB when a queue runs the command). */
  job?: string;
  /** Claude runs (kind claude): tokens of this run, and Claude Code's estimate at API prices. NOT money on a plan:
   *  reported apart from spend and never counted against budget caps (src/ledger/claude.ts). */
  tokens?: {input: number; output: number; cacheRead: number; cacheWrite: number};
  apiEquivalentUsd?: number;
  /** Claude session and its running totals (a resumed session reports the whole session; the next run subtracts). */
  session?: string;
  sessionUsd?: number;
  sessionTokens?: {input: number; output: number; cacheRead: number; cacheWrite: number};
};

export const isCostEntry = (x: unknown): x is CostEntry => {
  const e = x as CostEntry;
  return !!e && typeof e === 'object' && typeof e.at === 'string' && typeof e.provider === 'string' && typeof e.slug === 'string' && !Number.isNaN(Date.parse(e.at));
};

/** Parse a JSONL ledger. Bad lines are skipped and reported (a hand-edited ledger must not stop a run). */
export const parseCostLedger = (jsonl: string): {entries: CostEntry[]; bad: number[]} => {
  const entries: CostEntry[] = [];
  const bad: number[] = [];
  jsonl.split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const e = JSON.parse(line);
      if (isCostEntry(e)) entries.push(e.kind ? e : {...e, kind: 'voice'}); // the first voice lines had no kind
      else bad.push(i + 1);
    } catch { bad.push(i + 1); }
  });
  return {entries, bad};
};
