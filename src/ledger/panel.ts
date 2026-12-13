/** Studio panel: what the channel (or one video) spent, in ₹ and USD, against its caps. Data from src/ledger. */
import {join} from 'node:path';
import {defineExtension, type PanelContext, type Section, type Stat} from '../studio/extension';
import {PRICES_AS_OF, capUse, fmtMoney, readCostLedger, resolvePricing, summarize, type GroupKey} from './index';
import {capsFromEnv, usedThisMonth} from '../engine/gates';
import {fmtDuration} from '../queue/report';
import {AGENT_PRICES_AS_OF} from '../agents/prices';

const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const pct = (x?: number) => (x === undefined ? undefined : `${Math.round(x * 100)}%`);

export const costsView = (ctx: PanelContext, slug?: string): Section[] => {
  const {channel, root} = ctx;
  const file = join(root, channel.paths.ledger);
  const entries = readCostLedger(file);
  const pricing = resolvePricing(channel.costs);
  const month = new Date().toISOString().slice(0, 7);
  const spend = channel.budget.spend;
  const use = capUse(entries, slug, spend, pricing);
  const thisMonth = summarize(entries, pricing, ['slug'], {month, slug});
  const allTime = slug ? summarize(entries, pricing, ['provider'], {slug}) : undefined;
  const t = (slug ? allTime! : thisMonth).total;
  const caps = capsFromEnv(process.env, channel.budget);
  const credits = Math.max(0, ...[...new Set(entries.filter((e) => e.credits).map((e) => e.provider))].map((p) => usedThisMonth(entries, p)));
  const stats: Stat[] = [
    {label: slug ? 'This video' : `Spent in ${month}`, value: fmtMoney(t.inr, 'INR'), hint: fmtMoney(t.usd, 'USD')},
    {label: 'Voice credits this month', value: credits, hint: `cap ${caps.perMonth}`},
    {label: 'Render time', value: fmtDuration(t.renderSeconds), hint: slug ? 'all renders' : 'this month'},
  ];
  // Claude runs: tokens and what they'd cost on the API. On a Pro/Max plan they use plan limits, not money.
  const claudeAll = summarize(entries, pricing, ['slug'], slug ? {slug, kind: 'agents'} : {month, kind: 'agents'}).total;
  if (claudeAll.claudeRuns) stats.push({label: 'AI agent tokens', value: fmtTokens(claudeAll.claudeTokens), hint: `${claudeAll.claudeRuns} runs · ≈ ${fmtMoney(claudeAll.claudeInr, 'INR')} (${fmtMoney(claudeAll.claudeUsd, 'USD')}) API-equivalent`});
  if (spend?.perMonth) stats.push({label: 'Monthly budget used', value: pct(use.perMonth)!, hint: `of ${fmtMoney(spend.perMonth, spend.currency)}`});
  if (slug && spend?.perVideo) stats.push({label: 'Video budget used', value: pct(use.perVideo)!, hint: `of ${fmtMoney(spend.perVideo, spend.currency)}`});
  const sections: Section[] = [{kind: 'stats', items: stats}];
  if ((use.perMonth ?? 0) >= 0.8 || (use.perVideo ?? 0) >= 0.8) sections.push({kind: 'alert', variant: 'error', text: `Budget nearly used: paid voice stops at the cap (channel.yaml budget.spend).`});
  if (t.unpriced) sections.push({kind: 'alert', variant: 'neutral', text: `${t.unpriced} ledger lines have no price (provider missing from channel.yaml costs.prices): they count as ₹0 here.`});
  const by: GroupKey[] = slug ? ['provider', 'kind'] : ['slug', 'provider'];
  const r = slug ? summarize(entries, pricing, by, {slug}) : summarize(entries, pricing, by, {month});
  sections.push({kind: 'table', title: slug ? 'By provider' : `By video, ${month}`, caption: 'Spend by group', empty: 'Nothing spent yet',
    columns: [...by.map((k) => ({key: k, label: k === 'slug' ? 'Video' : k[0].toUpperCase() + k.slice(1)})), {key: 'credits', label: 'Credits', numeric: true}, {key: 'render', label: 'Render', numeric: true}, {key: 'inr', label: '₹', numeric: true}, {key: 'usd', label: 'USD', numeric: true}],
    rows: r.rows.filter((x) => x.claudeRuns < x.entries).map((x) => ({...x.key, credits: x.credits || null, render: x.renderSeconds ? fmtDuration(x.renderSeconds) : null, inr: fmtMoney(x.inr, 'INR'), usd: fmtMoney(x.usd, 'USD')}))});
  // Per step (one video) or per video (channel): Claude tokens and API-equivalent cost.
  const cby: GroupKey[] = slug ? ['scene', 'provider'] : ['slug', 'provider'];
  const cr = summarize(entries, pricing, cby, slug ? {slug, kind: 'agents'} : {month, kind: 'agents'});
  if (cr.rows.length) sections.push({kind: 'table', title: slug ? 'AI agents by step' : `AI agents by video, ${month}`, caption: 'Agent tokens and API-equivalent cost',
    columns: [{key: 'what', label: slug ? 'Step' : 'Video'}, {key: 'agent', label: 'Agent'}, {key: 'runs', label: 'Runs', numeric: true}, {key: 'tokens', label: 'Tokens', numeric: true}, {key: 'inr', label: '₹ (API-equiv.)', numeric: true}, {key: 'usd', label: 'USD (API-equiv.)', numeric: true}],
    rows: [...cr.rows].sort((a, b) => b.claudeUsd - a.claudeUsd).map((x) => ({what: (slug ? x.key.scene : x.key.slug) ?? '-', agent: x.key.provider ?? '-', runs: x.claudeRuns, tokens: fmtTokens(x.claudeTokens), inr: fmtMoney(x.claudeInr, 'INR'), usd: fmtMoney(x.claudeUsd, 'USD')}))});
  if (!slug) {
    const months = summarize(entries, pricing, ['month']);
    if (months.rows.length > 1) sections.push({kind: 'table', title: 'By month', caption: 'Spend by month', columns: [{key: 'month', label: 'Month'}, {key: 'inr', label: '₹', numeric: true}, {key: 'usd', label: 'USD', numeric: true}],
      rows: months.rows.sort((a, b) => String(b.key.month).localeCompare(String(a.key.month))).map((x) => ({month: x.key.month!, inr: fmtMoney(x.inr, 'INR'), usd: fmtMoney(x.usd, 'USD')}))});
  }
  sections.push({kind: 'markdown', text: `Agent tokens come from each run's own report (input, output and cache). Claude Code prices its runs itself; Codex, Antigravity and Gemini CLI runs are priced from the platform's model price list (src/agents/prices.ts, as of ${AGENT_PRICES_AS_OF}; channel.yaml \`agents.prices\` adds or corrects models). All of it is **API-equivalent**, shown apart from spend and never counted against budget caps, because a Claude, ChatGPT or Google AI plan is not billed per token. Usage is priced when shown: ${pricing.fx.usdInr} ₹/$ (${pricing.fx.asOf}); provider prices as of ${PRICES_AS_OF.asOf}. Change them in \`channel.yaml\` \`costs\`; set money caps in \`budget.spend\`. Ledger: \`${channel.paths.ledger}\`.`});
  return sections;
};

export const costs = defineExtension({
  id: 'costs',
  description: 'Cost ledger: spend in ₹ and USD, credits and render time, against the budget caps',
  panels: [
    {id: 'costs', title: 'Costs', icon: 'credit-card', scope: 'channel', order: 70},
    {id: 'video-costs', title: 'Costs', icon: 'credit-card', scope: 'video', order: 80, at: 'activity'},
  ],
  view: (panel, ctx) => ({sections: costsView(ctx, panel === 'video-costs' ? ctx.slug : undefined)}),
});
