/**
 * The channel's cost ledger (channel.yaml paths.ledger; VOICE_LEDGER overrides): one JSON line per paid call or render.
 * Format and reports: src/ledger. Command: `vp ledger` (cli/costs.ts).
 */
import {loadChannel} from './channel';
import {appendCostEntry, costOf, fmtBoth, readCostLedger, resolvePricing, spendCheck, type CostEntry} from '../src/ledger';
import type {LedgerEntry} from '../src/engine/gates';

export const LEDGER = process.env.VOICE_LEDGER ?? loadChannel().paths.ledger;
export const readLedger = (): CostEntry[] => readCostLedger(LEDGER);
export const logLedger = (e: CostEntry | LedgerEntry) => appendCostEntry(LEDGER, e);

/** Prices + rate for this channel (defaults, channel.yaml costs, VP_USD_INR). */
export const channelPricing = () => resolvePricing(loadChannel().costs);

/**
 * Money gate for a planned paid call: the channel's budget.spend caps (month, per video), over every priced entry.
 * Returns reasons to refuse (empty = go) and a one-line price of the run for the estimate printout.
 */
export const moneyGate = (provider: string, credits: number, slug: string, chars?: number) => {
  const pricing = channelPricing();
  const {usd, priced} = costOf({provider, credits, chars}, pricing.prices);
  const why = spendCheck(usd, slug, readLedger(), loadChannel().budget.spend, pricing);
  return {why, usd, line: priced ? `  money ~ ${fmtBoth(usd, pricing.fx)} at ${pricing.fx.usdInr} ₹/$ (${pricing.fx.asOf})` : `  money: ${provider} has no price (channel.yaml costs.prices)`};
};
