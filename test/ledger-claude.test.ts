import {test} from 'node:test';
import assert from 'node:assert/strict';
import {claudeEntry, resolvePricing, resultTokens, spendSoFar, summarize, type CostEntry} from '../src/ledger';
import {readStreamLine} from '../src/studio/claude';

const result = (usd: number, inT: number, outT: number) => JSON.stringify({type: 'result', subtype: 'success', session_id: 's1', total_cost_usd: usd, result: 'ok',
  usage: {input_tokens: 1, output_tokens: 1}, modelUsage: {'claude-opus-5-5': {inputTokens: inT, outputTokens: outT, cacheReadInputTokens: 1000, cacheCreationInputTokens: 200, costUSD: usd}}});

test('stream-json result: tokens from modelUsage (subagents included), cost estimate', () => {
  const e = readStreamLine(result(0.5, 100, 50));
  assert.equal(e.costUsd, 0.5);
  assert.deepEqual(e.tokens, {input: 100, output: 50, cacheRead: 1000, cacheWrite: 200});
  assert.deepEqual(e.models, ['claude-opus-5-5']);
  assert.deepEqual(resultTokens({usage: {input_tokens: 3, output_tokens: 4}})!.tokens, {input: 3, output: 4, cacheRead: 0, cacheWrite: 0});
});

test('a resumed session logs only its own share; older totals reset to zero count whole', () => {
  const t = (i: number) => ({input: i, output: i, cacheRead: i, cacheWrite: i});
  const first = claudeEntry({at: '2026-12-12T10:00:00Z', slug: 'v', step: 'lead:visuals', session: 's1', totalUsd: 0.4, total: t(100)}, []);
  assert.equal(first.apiEquivalentUsd, 0.4);
  const second = claudeEntry({at: '2026-12-12T10:05:00Z', slug: 'v', step: 'review:visuals', session: 's1', totalUsd: 0.7, total: t(160)}, [first]);
  assert.equal(second.apiEquivalentUsd, 0.3);
  assert.deepEqual(second.tokens, t(60));
  const reset = claudeEntry({at: '2026-12-12T10:09:00Z', slug: 'v', step: 'visuals', session: 's1', totalUsd: 0.1, total: t(20)}, [first, second]);
  assert.equal(reset.apiEquivalentUsd, 0.1);
});

test('Claude runs are reported apart from money and never count against spend caps', () => {
  const pricing = resolvePricing({}, {});
  const entries: CostEntry[] = [
    {at: '2026-12-12T10:00:00Z', provider: 'elevenlabs', kind: 'voice', slug: 'v', credits: 1000},
    claudeEntry({at: '2026-12-12T10:00:00Z', slug: 'v', step: 'script', totalUsd: 2, total: {input: 10, output: 20, cacheRead: 30, cacheWrite: 40}}, []),
  ];
  const r = summarize(entries, pricing, ['slug']);
  assert.ok(Math.abs(r.total.usd - 0.08) < 1e-9);
  assert.equal(r.total.claudeUsd, 2);
  assert.equal(r.total.claudeTokens, 100);
  assert.ok(Math.abs(spendSoFar(entries, 'v', pricing, new Date('2026-12-20')).videoUsd - 0.08) < 1e-9);
  assert.equal(summarize(entries, pricing, ['scene'], {kind: 'claude'}).rows[0].key.scene, 'script');
});

// The fake claude here is a #!/bin/sh script, which Windows can't start; the logic under test is the same there.
test('executor: a Claude run writes its tokens and API-equivalent cost to the ledger; a resumed run logs only its share', {skip: process.platform === 'win32'}, async () => {
  const {mkdtempSync, writeFileSync, chmodSync, readFileSync} = await import('node:fs');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {createExecutor} = await import('../cli/queue-exec');
  const dir = mkdtempSync(join(tmpdir(), 'cl-'));
  const bin = join(dir, 'claude');
  writeFileSync(join(dir, 'n'), '0');
  writeFileSync(join(dir, 'r1.jsonl'), result(0.5, 100, 50) + '\n');
  writeFileSync(join(dir, 'r2.jsonl'), result(0.8, 160, 80) + '\n');
  // First call prints r1, the next r2 (a resumed session reports the whole session's totals).
  writeFileSync(bin, `#!/bin/sh\nif [ -f '${join(dir, 'once')}' ]; then cat '${join(dir, 'r2.jsonl')}'; else touch '${join(dir, 'once')}'; cat '${join(dir, 'r1.jsonl')}'; fi\n`);
  chmodSync(bin, 0o755);
  const ledger = join(dir, 'ledger.jsonl');
  const exec = createExecutor({claudeBin: bin, ledgerFile: () => ledger});
  const job = {id: 'v.script', slug: 'v', step: 'script', kind: 'claude' as const, args: ['-p', 'x'], after: [], slot: 'claude'};
  const r1 = await exec(job, {root: dir, log: join(dir, 'l1'), env: {}, confirmPaid: false} as never).done;
  const r2 = await exec(job, {root: dir, log: join(dir, 'l2'), env: {}, confirmPaid: false} as never).done;
  assert.equal(r1.meta?.costUsd, 0.5);
  assert.ok(Math.abs((r2.meta?.costUsd ?? 0) - 0.3) < 1e-9);
  assert.deepEqual(r2.meta?.tokens, {input: 60, output: 30, cacheRead: 0, cacheWrite: 0});
  const lines = readFileSync(ledger, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.provider, l.kind, l.slug, l.scene, l.job]), [['claude', 'claude', 'v', 'script', 'v.script'], ['claude', 'claude', 'v', 'script', 'v.script']]);
});
