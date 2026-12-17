/**
 * Claude runs in the ledger: tokens and Claude Code's own cost estimate at API prices (`total_cost_usd`).
 * On a Pro/Max plan this is NOT money: it is what the same work would cost on the API ("API-equivalent"), so it is
 * kept apart from real spend and never counts against budget.spend caps.
 *
 * Claude Code facts (code.claude.com/docs/en/agent-sdk/cost-tracking, checked 12 Dec 2026): the result message
 * carries `total_cost_usd` and `modelUsage` (per model: inputTokens, outputTokens, cacheReadInputTokens,
 * cacheCreationInputTokens, costUSD), subagents included; both are client-side estimates. A call that RESUMES a
 * session reports the session's whole total, so a run's own share = this total minus the last one seen for the
 * session (older Claude Code started resumed totals at zero: then the total is the run's own).
 */
import type {CostEntry} from './entry';

export type Tokens = {input: number; output: number; cacheRead: number; cacheWrite: number};
export const zeroTokens = (): Tokens => ({input: 0, output: 0, cacheRead: 0, cacheWrite: 0});
export const tokenSum = (t: Tokens) => t.input + t.output + t.cacheRead + t.cacheWrite;

/** Tokens + models from a stream-json `result` message: modelUsage when present (counts subagents), else usage. */
export const resultTokens = (m: any): {tokens: Tokens; models: string[]} | undefined => {
  const mu = m?.modelUsage ?? m?.model_usage;
  if (mu && typeof mu === 'object' && Object.keys(mu).length) {
    const t = zeroTokens();
    for (const u of Object.values<any>(mu)) {
      t.input += u.inputTokens ?? u.input_tokens ?? 0; t.output += u.outputTokens ?? u.output_tokens ?? 0;
      t.cacheRead += u.cacheReadInputTokens ?? u.cache_read_input_tokens ?? 0; t.cacheWrite += u.cacheCreationInputTokens ?? u.cache_creation_input_tokens ?? 0;
    }
    return {tokens: t, models: Object.keys(mu)};
  }
  const u = m?.usage;
  if (!u) return undefined;
  return {tokens: {input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0}, models: []};
};

/** This run's own share of a (possibly resumed) session's totals, given the ledger so far. */
export const runShare = (entries: CostEntry[], session: string | undefined, totalUsd: number, total: Tokens): {usd: number; tokens: Tokens} => {
  const prev = session ? [...entries].reverse().find((e) => e.kind === 'claude' && e.session === session && e.sessionUsd !== undefined) : undefined;
  if (!prev || totalUsd < (prev.sessionUsd ?? 0)) return {usd: totalUsd, tokens: total};
  const p = prev.sessionTokens ?? zeroTokens();
  const d = (a: number, b: number) => Math.max(0, a - b);
  return {usd: Math.max(0, totalUsd - (prev.sessionUsd ?? 0)), tokens: {input: d(total.input, p.input), output: d(total.output, p.output), cacheRead: d(total.cacheRead, p.cacheRead), cacheWrite: d(total.cacheWrite, p.cacheWrite)}};
};

/**
 * Studio chat lines written before 17 Dec 2026 (provider 'anthropic', no sessionUsd) hold the session's RUNNING total
 * in apiEquivalentUsd and tokens, so adding them up counted every earlier answer again (one 26-answer chat showed $230
 * for $14). This turns each such line into its own share and keeps the total as sessionUsd/sessionTokens, like
 * claudeEntry writes today. Lines that already carry sessionUsd pass through. readCostLedger applies it on read.
 */
export const perRunClaude = (entries: CostEntry[]): CostEntry[] => {
  const last = new Map<string, {usd: number; tokens: Tokens}>();
  const d = (a: number, b: number) => Math.max(0, a - b);
  return entries.map((e) => {
    if (e.kind !== 'claude' || !e.session) return e;
    if (e.sessionUsd !== undefined) { last.set(e.session, {usd: e.sessionUsd, tokens: e.sessionTokens ?? zeroTokens()}); return e; }
    if (e.provider !== 'anthropic' || e.apiEquivalentUsd === undefined) return e;
    const usd = e.apiEquivalentUsd, tk = e.tokens ?? zeroTokens(), p = last.get(e.session);
    last.set(e.session, {usd, tokens: tk});
    const own = !p || usd < p.usd ? {usd, tokens: tk}
      : {usd: usd - p.usd, tokens: {input: d(tk.input, p.tokens.input), output: d(tk.output, p.tokens.output), cacheRead: d(tk.cacheRead, p.tokens.cacheRead), cacheWrite: d(tk.cacheWrite, p.tokens.cacheWrite)}};
    return {...e, apiEquivalentUsd: +own.usd.toFixed(6), ...(e.tokens ? {tokens: own.tokens} : {}), sessionUsd: usd, ...(e.tokens ? {sessionTokens: tk} : {})};
  });
};

/** The ledger line for one Claude run. */
export const claudeEntry = (o: {at: string; slug: string; step: string; lang?: string; session?: string; models?: string[]; totalUsd: number; total: Tokens; job?: string}, entries: CostEntry[]): CostEntry => {
  const own = runShare(entries, o.session, o.totalUsd, o.total);
  return {at: o.at, provider: 'claude', kind: 'claude', slug: o.slug, scene: o.step, ...(o.lang ? {lang: o.lang} : {}), ...(o.models?.length ? {model: o.models.join(',')} : {}),
    apiEquivalentUsd: +own.usd.toFixed(6), tokens: own.tokens, ...(o.session ? {session: o.session, sessionUsd: o.totalUsd, sessionTokens: o.total} : {}), ...(o.job ? {job: o.job} : {})};
};

/**
 * The ledger line for a run of another coding agent (Codex, Antigravity, Gemini CLI): kind `agent`, provider = the
 * agent id. These CLIs report tokens per run (not a session total), so no subtraction; the API-equivalent price comes
 * from src/agents/prices.ts (undefined model price: tokens only). Like Claude runs, never counted as money.
 */
export const agentEntry = (o: {at: string; agent: string; slug: string; step: string; lang?: string; session?: string; model?: string; tokens: Tokens; usd?: number; job?: string}): CostEntry => ({
  at: o.at, provider: o.agent, kind: 'agent', slug: o.slug, scene: o.step, ...(o.lang ? {lang: o.lang} : {}), ...(o.model ? {model: o.model} : {}),
  tokens: o.tokens, ...(o.usd !== undefined ? {apiEquivalentUsd: o.usd} : {}), ...(o.session ? {session: o.session} : {}), ...(o.job ? {job: o.job} : {}),
});

/** Runs of coding agents (Claude or another): API-equivalent, shown apart from spend, never against budget caps. */
export const isAgentRun = (e: {kind?: string}) => e.kind === 'claude' || e.kind === 'agent';
