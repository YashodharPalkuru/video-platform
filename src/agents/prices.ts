/**
 * API prices of non-Claude agent models, USD per 1M tokens, to show what a run would cost on the API
 * ("API-equivalent", like Claude runs; on a ChatGPT or Google AI plan it is not money). Claude Code reports its own.
 * Matched by model name (first pattern that matches). Unknown model: tokens are logged, cost left out.
 * Checked 13 Dec 2026:
 *   OpenAI   developers.openai.com/api/docs/pricing (gpt-6.2-astra, gpt-6.2-sol); gpt-6.3-astra and gpt-6-luna from
 *            benchlm.ai/openai/api-pricing (synced 11 Dec 2026), not yet on OpenAI's page when read
 *   Google   aistudio.google.com/docs/pricing (Standard tier). Gemini 3.8 Flash doubles on 1 Jan 2027.
 * A channel can override or add models: channel.yaml agents.prices.
 */
export type TokenPrice = {input: number; cachedInput: number; output: number};
export const AGENT_PRICES_AS_OF = '2026-12-13';

export const AGENT_PRICES: [RegExp, TokenPrice][] = [
  [/gpt-6\.3-astra/, {input: 8, cachedInput: 0.4, output: 40}],
  [/gpt-6\.2-astra/, {input: 8, cachedInput: 0.4, output: 40}],
  [/gpt-6(\.\d)?-sol/, {input: 2, cachedInput: 0.1, output: 10}],
  [/gpt-6(\.\d)?-luna/, {input: 0.1, cachedInput: 0.01, output: 0.5}],
  [/gemini-4-carbon/, {input: 4, cachedInput: 0.2, output: 20}],
  [/gemini-4-hydrogen/, {input: 1.5, cachedInput: 0.075, output: 7.5}],
  // Helium replaced Hydrogen at the same price (letsdatascience.com, cryptobriefing.com, 21 Dec 2026).
  [/gemini-(4-)?helium/, {input: 1.5, cachedInput: 0.075, output: 7.5}],
  [/gemini-3\.8-flash(?!-lite)/, {input: 0.75, cachedInput: 0.075, output: 3.75}],
  [/gemini-3\.5-flash-lite/, {input: 0.3, cachedInput: 0.03, output: 2.5}],
  [/gemini-3\.1-pro/, {input: 2, cachedInput: 0.2, output: 12}],
];

export const priceFor = (model: string | undefined, own: Record<string, TokenPrice> = {}): TokenPrice | undefined => {
  if (!model) return undefined;
  if (own[model]) return own[model];
  return AGENT_PRICES.find(([re]) => re.test(model))?.[1];
};

/** USD at API prices for these tokens, or undefined when the model has no price. */
export const tokensUsd = (t: {input: number; output: number; cacheRead: number; cacheWrite: number}, p: TokenPrice | undefined) =>
  p ? +((t.input + t.cacheWrite) * p.input / 1e6 + t.cacheRead * p.cachedInput / 1e6 + t.output * p.output / 1e6).toFixed(6) : undefined;
