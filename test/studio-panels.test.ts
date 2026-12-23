import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Channel} from '../src/schema/channel';
import {costs} from '../src/ledger/panel';
import {appendCostEntry} from '../src/ledger';

test('studio panels: costs render from files, empty and filled', async () => {
  const root = mkdtempSync(join(tmpdir(), 'panels-'));
  try {
    const channel = Channel.parse({version: 1, name: 'X', budget: {spend: {currency: 'INR', perMonth: 100}}});
    const ctx = {root, channel, channelId: 'x', platform: root};
    const c0 = await costs.view('costs', ctx);
    assert.equal(c0.sections[0].kind, 'stats');

    appendCostEntry(join(root, channel.paths.ledger), {at: new Date().toISOString(), provider: 'elevenlabs', kind: 'voice', slug: 'demo', credits: 12000, job: 'q1/demo.en.voice'});
    const c = await costs.view('costs', ctx);
    const stats = (c.sections[0] as {items: {label: string; value: string | number}[]}).items;
    assert.equal(stats.find((s) => s.label === 'Voice credits this month')?.value, 12000);
    assert.match(String(stats.find((s) => s.label === 'Monthly budget used')?.value), /\d+%/);
    assert.ok(c.sections.some((s) => s.kind === 'alert'), '12,000 credits is ~₹88 of a ₹100 cap: warns at 80%');
  } finally { rmSync(root, {recursive: true, force: true}); }
});
