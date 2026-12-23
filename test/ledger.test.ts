import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  DEFAULT_FX, appendCostEntry, capUse, costOf, fmtMoney, parseCostLedger, readCostLedger, resolvePricing, spendCheck, summarize, type CostEntry,
} from '../src/ledger';
import {fmtDuration} from '../src/ledger/duration';
import {Channel} from '../src/schema/channel';
import {usedThisMonth} from '../src/engine/gates';

const pricing = resolvePricing({}, {});
const voice = (at: string, credits: number, slug = 'a', provider = 'elevenlabs'): CostEntry => ({at, provider, kind: 'voice', slug, lang: 'en', scene: 's', voice: 'v', model: 'm', chars: credits, credits});

test('old voice-only ledger lines still parse; bad lines are skipped, not fatal', () => {
  const old = JSON.stringify({at: '2026-12-01T00:00:00Z', provider: 'elevenlabs', slug: 'demo', lang: 'en', scene: 's1', voice: 'v', model: 'm', chars: 10, credits: 10});
  const {entries, bad} = parseCostLedger(`${old}\nnot json\n{"at":"x"}\n\n`);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].kind, 'voice');
  assert.deepEqual(bad, [2, 3]);
  assert.equal(parseCostLedger(old).entries.length, 1);
  // render lines have no credits: the monthly credit count ignores them
  assert.equal(usedThisMonth([voice('2026-12-02T00:00:00Z', 5), {at: '2026-12-02T00:00:00Z', provider: 'elevenlabs', kind: 'render', slug: 'a', seconds: 30}], 'elevenlabs', new Date('2026-12-10')), 5);
});

test('prices: credits, chars, minutes, exact usd; unknown provider is unpriced, not silently free', () => {
  assert.ok(Math.abs(costOf({provider: 'elevenlabs', credits: 10000}, pricing.prices).usd - 0.8) < 1e-9);
  assert.deepEqual(costOf({provider: 'openai', usd: 0.12}, pricing.prices), {usd: 0.12, priced: true});
  assert.deepEqual(costOf({provider: 'google', chars: 1000}, pricing.prices), {usd: 0, priced: false});
  assert.deepEqual(costOf({provider: 'render', seconds: 120}, pricing.prices), {usd: 0, priced: true});
  const p = resolvePricing({prices: {google: {char: 0.000016}, render: {minute: 0.05}}, usdInr: 90}, {});
  assert.ok(Math.abs(costOf({provider: 'google', chars: 1000}, p.prices).usd - 0.016) < 1e-9);
  assert.ok(Math.abs(costOf({provider: 'render', seconds: 120}, p.prices).usd - 0.1) < 1e-9);
  assert.equal(p.fx.usdInr, 90);
  assert.equal(resolvePricing({usdInr: 90}, {VP_USD_INR: '85'}).fx.usdInr, 85);
  assert.equal(resolvePricing({}, {}).fx, DEFAULT_FX);
});

test('money format: Indian grouping for ₹, small amounts keep digits', () => {
  assert.equal(fmtMoney(123456.789, 'INR'), '₹1,23,456.79');
  assert.equal(fmtMoney(1234.5, 'USD'), '$1,234.50');
  assert.equal(fmtMoney(0.0123, 'USD'), '$0.0123');
  assert.equal(fmtMoney(0, 'INR'), '₹0.00');
});

test('summarize groups and totals; filter by month and video', () => {
  const e = [voice('2026-12-01T00:00:00Z', 10000, 'a'), voice('2026-12-03T00:00:00Z', 5000, 'b'), voice('2026-11-20T00:00:00Z', 1000, 'a'),
    {at: '2026-12-04T00:00:00Z', provider: 'render', kind: 'render', slug: 'a', seconds: 40, videoS: 74}, {at: '2026-12-05T00:00:00Z', provider: 'mystery', kind: 'api', slug: 'a', chars: 3}];
  const r = summarize(e, pricing, ['slug'], {month: '2026-12'});
  assert.deepEqual(r.rows.map((x) => x.key.slug), ['a', 'b']);
  assert.equal(r.total.credits, 15000);
  assert.ok(Math.abs(r.total.usd - 1.2) < 1e-9);
  assert.ok(Math.abs(r.total.inr - 1.2 * DEFAULT_FX.usdInr) < 1e-6);
  assert.equal(r.total.renderSeconds, 40);
  assert.equal(r.total.unpriced, 1);
  assert.equal(summarize(e, pricing, ['month']).rows.length, 2);
  assert.equal(summarize(e, pricing, ['provider'], {slug: 'b'}).total.credits, 5000);
});

test('money caps: per month over all videos, per video over all time; INR caps convert at the rate', () => {
  const now = new Date('2026-12-15T00:00:00Z');
  const e = [voice('2026-12-01T00:00:00Z', 100000, 'a'), voice('2026-11-01T00:00:00Z', 100000, 'b')]; // $8 each
  const usd = (inr: number) => inr / DEFAULT_FX.usdInr;
  assert.deepEqual(spendCheck(1, 'c', e, undefined, pricing, now), []);
  assert.deepEqual(spendCheck(1, 'c', e, {currency: 'USD', perMonth: 10}, pricing, now), []);
  assert.match(spendCheck(2.5, 'c', e, {currency: 'USD', perMonth: 10}, pricing, now)[0], /over the monthly spend cap of \$10\.00/);
  assert.match(spendCheck(1, 'b', e, {currency: 'USD', perVideo: 8.5}, pricing, now)[0], /b so far \$8\.00 .* per-video spend cap/);
  const inr = spendCheck(usd(200), 'c', e, {currency: 'INR', perMonth: 900}, pricing, now);
  assert.match(inr[0], /₹/);
  assert.deepEqual(spendCheck(usd(100), 'c', e, {currency: 'INR', perMonth: 900}, pricing, now), []);
  assert.ok(Math.abs((capUse(e, 'a', {currency: 'USD', perMonth: 16, perVideo: 32}, pricing, now).perMonth ?? 0) - 0.5) < 1e-9);
});

test('durations read as people say them', () => {
  assert.deepEqual([12, 250, 3900].map(fmtDuration), ['12 s', '4 min 10 s', '1 h 05 min']);
});

test('append: one line per entry, the job id of an old line is kept', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ledger-'));
  try {
    const f = join(dir, 'sub', 'ledger.jsonl');
    appendCostEntry(f, {...voice('2026-12-01T00:00:00Z', 1), job: 'q1/a.en.voice'});
    appendCostEntry(f, voice('2026-12-01T00:00:00Z', 2));
    const lines = readFileSync(f, 'utf8').trim().split('\n');
    assert.equal(lines.length, 2);
    assert.equal(readCostLedger(f)[0].job, 'q1/a.en.voice');
    assert.equal(readCostLedger(f)[1].job, undefined);
    writeFileSync(f, readFileSync(f, 'utf8') + 'garbage\n');
    assert.equal(readCostLedger(f).length, 2);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('channel.yaml: budget.spend and costs are optional and validated', () => {
  const base = {version: 1, name: 'X'};
  const c = Channel.parse(base);
  assert.equal(c.budget.spend, undefined);
  assert.deepEqual(c.costs.prices, {});
  const d = Channel.parse({...base, budget: {spend: {currency: 'INR', perMonth: 2000}}, costs: {usdInr: 92, prices: {google: {char: 0.000016}}}});
  assert.equal(d.budget.perRun, 8000);
  assert.equal(d.budget.spend?.currency, 'INR');
  assert.equal(d.costs.prices.google.char, 0.000016);
  assert.equal(Channel.safeParse({...base, budget: {spend: {currency: 'EUR'}}}).success, false);
  assert.equal(Channel.safeParse({...base, costs: {prices: {x: {credit: -1}}}}).success, false);
});
