import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Channel} from '../src/schema/channel';
import {costs} from '../src/studio/extensions/costs';
import {queue} from '../src/studio/extensions/queue';
import {QueueStore, planJobs} from '../src/queue';
import {appendCostEntry} from '../src/ledger';

test('studio panels: queue and costs render from files, empty and filled', async () => {
  const root = mkdtempSync(join(tmpdir(), 'panels-'));
  try {
    const channel = Channel.parse({version: 1, name: 'X', budget: {spend: {currency: 'INR', perMonth: 100}}});
    const ctx = {root, channel, channelId: 'x', platform: root};
    const empty = await queue.view('queue', ctx);
    assert.equal(empty.sections[0].kind, 'alert');
    const c0 = await costs.view('costs', ctx);
    assert.equal(c0.sections[0].kind, 'stats');

    const store = new QueueStore(join(root, channel.paths.out, 'queue'));
    store.create({version: 1, id: 'q1', createdAt: new Date().toISOString(), title: 'demo · voice', channelRoot: root, options: {steps: ['voice']}, jobs: planJobs({videos: [{slug: 'demo', langs: ['en', 'te']}], steps: ['voice']})});
    store.writeState('q1', {id: 'demo.te.voice', status: 'failed', attempts: 1, reason: 'line 1\nboom'});
    appendCostEntry(join(root, channel.paths.ledger), {at: new Date().toISOString(), provider: 'elevenlabs', kind: 'voice', slug: 'demo', credits: 12000, job: 'q1/demo.en.voice'});
    const v = await queue.view('queue', ctx);
    const kinds = v.sections.map((s) => s.kind);
    assert.deepEqual(kinds.slice(0, 3), ['stats', 'alert', 'actions']);
    const alert = v.sections[1] as {text: string; variant: string};
    assert.equal(alert.variant, 'error');
    assert.match(alert.text, /demo.te.voice: Failed. boom/);
    const vv = await queue.view('video-queue', {...ctx, slug: 'other'});
    assert.equal(vv.sections[0].kind, 'alert', 'a video with no queue');
    const c = await costs.view('costs', ctx);
    const stats = (c.sections[0] as {items: {label: string; value: string | number}[]}).items;
    assert.equal(stats.find((s) => s.label === 'Voice credits this month')?.value, 12000);
    assert.match(String(stats.find((s) => s.label === 'Monthly budget used')?.value), /\d+%/);
    assert.ok(c.sections.some((s) => s.kind === 'alert'), '12,000 credits is ~₹88 of a ₹100 cap: warns at 80%');
  } finally { rmSync(root, {recursive: true, force: true}); }
});
