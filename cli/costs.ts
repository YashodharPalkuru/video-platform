/**
 * Cost ledger report: what the channel spent, in ₹ and USD, and how much of each cap is used.
 *   vp ledger                          this month, per video and provider
 *   vp ledger --by month|slug|provider|kind|lang[,..] [--month 2026-12 | --all] [--video <slug>] [--json]
 *   vp ledger add --provider <p> --usd 0.12 [--video <slug>] [--kind api] [--note "..."]   record another paid API
 *   vp ledger add --provider <p> --credits 500 | --chars 1200 | --seconds 90 ...           (priced from the table)
 *   vp ledger prices                   prices, rate and their dates
 * Money is worked out from usage at report time (src/ledger/prices.ts; channel.yaml costs overrides).
 */
import {loadChannel} from './channel';
import {LEDGER, channelPricing, logLedger, readLedger} from './ledger';
import {capsFromEnv, usedThisMonth} from '../src/engine/gates';
import {PRICES_AS_OF, capUse, fmtMoney, summarize, type CostEntry, type GroupKey} from '../src/ledger';
import {fmtDuration} from '../src/ledger/duration';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const num = (k: string) => (opt(k) !== undefined ? Number(opt(k)) : undefined);
const pricing = channelPricing();
const ch = loadChannel();
const pct = (x?: number) => (x === undefined ? '-' : `${Math.round(x * 100)}%`);
const GROUPS: GroupKey[] = ['month', 'slug', 'provider', 'kind', 'lang'];

const table = (rows: string[][], right: number[] = []) => {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? '').length)));
  return rows.map((r) => r.map((c, i) => (right.includes(i) ? c.padStart(w[i]) : c.padEnd(w[i]))).join('  ').trimEnd()).join('\n');
};

const sub = args[0] && !args[0].startsWith('--') ? args[0] : 'report';
if (sub === 'add') {
  const provider = opt('provider');
  const inr = num('inr');
  const e: CostEntry = {at: new Date().toISOString(), provider: provider ?? '', kind: opt('kind') ?? 'api', slug: opt('video') ?? '-', credits: num('credits'), chars: num('chars'), seconds: num('seconds'), usd: num('usd') ?? (inr !== undefined ? inr / pricing.fx.usdInr : undefined), note: opt('note')};
  for (const k of Object.keys(e) as (keyof CostEntry)[]) if (e[k] === undefined) delete e[k];
  const amounts = [e.credits, e.chars, e.seconds, e.usd];
  if (!provider || amounts.every((x) => x === undefined) || amounts.some((x) => x !== undefined && !(Number.isFinite(x) && x >= 0))) {
    console.error('usage: vp ledger add --provider <name> (--usd n | --inr n | --credits n | --chars n | --seconds n) [--video slug] [--kind api] [--note text]');
    process.exit(2);
  }
  logLedger(e);
  console.log(`added to ${LEDGER}: ${JSON.stringify(e)}`);
} else if (sub === 'prices') {
  console.log(table([['provider', 'per credit', 'per char', 'per minute'], ...Object.entries(pricing.prices).map(([p, v]) => [p, v.credit !== undefined ? `$${v.credit}` : '-', v.char !== undefined ? `$${v.char}` : '-', v.minute !== undefined ? `$${v.minute}` : '-'])]));
  console.log(`\nprices: platform defaults as of ${PRICES_AS_OF.asOf} (${PRICES_AS_OF.source}); channel.yaml costs.prices overrides`);
  console.log(`rate: ${pricing.fx.usdInr} ₹/$ (${pricing.fx.asOf}, ${pricing.fx.source})`);
} else if (sub === 'report') {
  const entries = readLedger();
  const month = args.includes('--all') ? undefined : opt('month') ?? new Date().toISOString().slice(0, 7);
  const by = (opt('by')?.split(',') ?? ['slug', 'provider']) as GroupKey[];
  const badKey = by.find((k) => !GROUPS.includes(k));
  if (badKey) { console.error(`--by ${badKey}: use ${GROUPS.join(', ')}`); process.exit(2); }
  const r = summarize(entries, pricing, by, {month, slug: opt('video')});
  const spend = ch.budget.spend;
  const use = capUse(entries, opt('video'), spend, pricing);
  if (args.includes('--json')) {
    console.log(JSON.stringify({ledger: LEDGER, month: month ?? 'all', ...r, caps: {spend, use}}, null, 2));
    process.exit(0);
  }
  if (!r.rows.length) console.log(`nothing in ${LEDGER}${month ? ` for ${month}` : ''}`);
  else {
    console.log(`${LEDGER}${month ? `, ${month}` : ', all time'}${opt('video') ? `, ${opt('video')}` : ''}\n`);
    const n = by.length;
    const line = (label: string[], x: typeof r.total) => [...label, String(x.entries), x.credits ? String(x.credits) : '', x.renderSeconds ? fmtDuration(x.renderSeconds) : '', fmtMoney(x.inr, 'INR'), fmtMoney(x.usd, 'USD'), x.unpriced ? `${x.unpriced} unpriced` : ''];
    console.log(table([
      [...by, 'lines', 'credits', 'render', '₹', 'USD', ''],
      ...r.rows.map((x) => line(by.map((k) => x.key[k] ?? '-'), x)),
      line(by.map((_, i) => (i ? '' : 'total')), r.total),
    ], [n, n + 1, n + 2, n + 3, n + 4]));
    const c = r.total;
    if (c.claudeRuns) console.log(`\nClaude: ${c.claudeRuns} runs, ${c.claudeTokens.toLocaleString('en-IN')} tokens, ≈ ${fmtMoney(c.claudeInr, 'INR')} (${fmtMoney(c.claudeUsd, 'USD')}) API-equivalent (not money on a Pro/Max plan; not in the ₹ column or budget caps)`);
    console.log(`\nrate ${pricing.fx.usdInr} ₹/$ (${pricing.fx.asOf}); prices: vp ledger prices`);
  }
  const caps = capsFromEnv(process.env, ch.budget);
  for (const p of [...new Set(entries.filter((e) => e.credits).map((e) => e.provider))]) console.log(`${p} credits this month: ${usedThisMonth(entries, p)} of ${caps.perMonth} (budget.perMonth)`);
  if (spend?.perMonth) console.log(`spend this month: ${pct(use.perMonth)} of ${fmtMoney(spend.perMonth, spend.currency)} (budget.spend.perMonth)`);
  if (spend?.perVideo && opt('video')) console.log(`spend on ${opt('video')}: ${pct(use.perVideo)} of ${fmtMoney(spend.perVideo, spend.currency)} (budget.spend.perVideo)`);
  if (!spend) console.log('no money caps set (channel.yaml budget.spend: {currency: INR, perMonth: 2000, perVideo: 500})');
} else {
  console.error('usage: vp ledger [--by slug,provider] [--month YYYY-MM | --all] [--video slug] [--json] | vp ledger add ... | vp ledger prices');
  process.exit(2);
}
