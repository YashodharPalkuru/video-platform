/**
 * The one check before any paid call: the credit caps (channel.yaml budget.perRun/perMonth) and the money caps
 * (budget.spend). Every command that spends goes through it: the explainer's voice, samples and music here, the
 * storyboard's voice and auditions through cli/ledger.ts. Node-only (reads the ledger file).
 */
import {capCheck, capsFromEnv, creditRate, usedThisMonth} from '../engine/gates';
import type {Channel} from '../schema/channel';
import {spendCheck} from './budget';
import {costOf, resolvePricing} from './prices';
import {readCostLedger} from './store';

/**
 * Eleven Music by the minute: $0.15 (elevenlabs.io/pricing/api, 22 Dec 2026) at $0.00008 a credit. An estimate: a
 * subscription may count music differently, and the page gives no credit figure.
 */
export const MUSIC_CREDITS_PER_MINUTE = 1875;
export const musicCredits = (seconds: number) => Math.ceil((seconds / 60) * MUSIC_CREDITS_PER_MINUTE);
/** Credits for a text on a voice model (Flash and Turbo cost half). */
export const voiceCredits = (chars: number, model: string) => Math.ceil(chars * creditRate(model));

export type PlannedCall = {provider: string; credits: number; chars?: number; slug: string};
/** Why a paid call must not start: [] = within every cap. `ledger` is the channel's ledger file. */
export const paidProblems = (ch: Pick<Channel, 'budget' | 'costs'>, ledger: string, call: PlannedCall, env: Record<string, string | undefined> = process.env): string[] => {
  const entries = readCostLedger(ledger), pricing = resolvePricing(ch.costs, env);
  const {usd} = costOf(call, pricing.prices);
  return [...capCheck(call.credits, usedThisMonth(entries, call.provider), capsFromEnv(env, ch.budget)), ...spendCheck(usd, call.slug, entries, ch.budget.spend, pricing)];
};
