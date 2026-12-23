/**
 * Prices and the exchange rate used to turn ledger usage into money. Defaults are dated and sourced; a channel
 * overrides any of them in channel.yaml `costs` (and VP_USD_INR overrides the rate). Reports print the rate and
 * its date, so a stale default is visible, not silent.
 */

/** USD per unit. A provider is priced by the first unit the entry has: credit, then char, then minute. */
export type Price = {credit?: number; char?: number; minute?: number};
export type Prices = Record<string, Price>;
export type Fx = {usdInr: number; asOf: string; source: string};

/**
 * ElevenLabs API: Multilingual v2 $0.08 per 1K characters at 1 credit per character, Flash/Turbo $0.04 per 1K at
 * 0.5 credit per character, so one credit = $0.00008 on every model (elevenlabs.io/pricing/api, 11 Dec 2026).
 * Eleven Music is $0.15 a minute (same page, 22 Dec 2026).
 * Subscription credits are prepaid: this is what the usage is worth at API rates, not an extra bill.
 * Local renders cost machine time only (priced 0; set `render: {minute: x}` for a cloud renderer).
 * Free providers (draft, espeak) need no entry. Google, Azure, Sarvam: not priced by default (prices change by
 * voice tier): add them in channel.yaml or their usage shows as "unpriced".
 */
export const DEFAULT_PRICES: Prices = {
  elevenlabs: {credit: 0.00008, minute: 0.15}, // minute: music (voice entries have credits, which win)
  render: {minute: 0},
  draft: {credit: 0, char: 0},
  espeak: {credit: 0, char: 0},
};
export const PRICES_AS_OF = {asOf: '2026-12-11', source: 'https://elevenlabs.io/pricing/api'};

/** Mid-market USD/INR, Wise, 11 Dec 2026. */
export const DEFAULT_FX: Fx = {usdInr: 92.24, asOf: '2026-12-11', source: 'wise.com mid-market'};

export type Pricing = {prices: Prices; fx: Fx};

/** Defaults, then channel.yaml `costs`, then VP_USD_INR. */
export const resolvePricing = (costs: {prices?: Prices; usdInr?: number; usdInrAsOf?: string} = {}, env: Record<string, string | undefined> = process.env): Pricing => {
  const prices: Prices = {...DEFAULT_PRICES};
  for (const [p, v] of Object.entries(costs.prices ?? {})) prices[p] = {...prices[p], ...v};
  const envRate = Number(env.VP_USD_INR);
  const fx: Fx = envRate > 0
    ? {usdInr: envRate, asOf: 'VP_USD_INR', source: 'environment'}
    : costs.usdInr ? {usdInr: costs.usdInr, asOf: costs.usdInrAsOf ?? 'channel.yaml', source: 'channel.yaml costs.usdInr'} : DEFAULT_FX;
  return {prices, fx};
};

/** USD for one entry. `priced: false` = usage with no price for its provider (shown, not silently counted as 0). */
export const costOf = (e: {provider: string; usd?: number; credits?: number; chars?: number; seconds?: number}, prices: Prices): {usd: number; priced: boolean} => {
  if (typeof e.usd === 'number') return {usd: e.usd, priced: true};
  const p = prices[e.provider];
  if (p) {
    if (p.credit !== undefined && e.credits !== undefined) return {usd: e.credits * p.credit, priced: true};
    if (p.char !== undefined && e.chars !== undefined) return {usd: e.chars * p.char, priced: true};
    if (p.minute !== undefined && e.seconds !== undefined) return {usd: (e.seconds / 60) * p.minute, priced: true};
  }
  const used = (e.credits ?? 0) + (e.chars ?? 0) + (e.seconds ?? 0);
  return {usd: 0, priced: used === 0};
};

export type Currency = 'USD' | 'INR';
export const toCurrency = (usd: number, cur: Currency, fx: Fx) => (cur === 'INR' ? usd * fx.usdInr : usd);
export const toUsd = (amount: number, cur: Currency, fx: Fx) => (cur === 'INR' ? amount / fx.usdInr : amount);

/** ₹ with Indian grouping (1,23,456.78), $ with US grouping. Small amounts keep enough digits to be non-zero. */
export const fmtMoney = (amount: number, cur: Currency) => {
  const digits = amount !== 0 && Math.abs(amount) < 0.1 ? 4 : 2;
  const n = amount.toLocaleString(cur === 'INR' ? 'en-IN' : 'en-US', {minimumFractionDigits: 2, maximumFractionDigits: digits});
  return `${cur === 'INR' ? '₹' : '$'}${n}`;
};
/** "₹123.45 ($1.34)" */
export const fmtBoth = (usd: number, fx: Fx) => `${fmtMoney(usd * fx.usdInr, 'INR')} (${fmtMoney(usd, 'USD')})`;
