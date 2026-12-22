import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {loadChannelAt} from '../src/studio/channels';
import {agentOnce} from '../src/studio/onboard';
import {chargesSince, recordRun} from '../src/studio/run-trace';
import {Tools} from '../cli/studio-tools';

const repo = fileURLToPath(new URL('..', import.meta.url));
const VP = join(repo, 'cli', 'vp.mjs');
const FAKE = join(repo, 'test/fixtures/agents/fake-agent.mjs');
const channel = (harness: boolean) => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-trace-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  if (harness) appendFileSync(join(root, 'channel.yaml'), '\nexplainer:\n  harness: {lead: true}\n');
  mkdirSync(join(root, 'videos', 'tea'), {recursive: true});
  return root;
};
type Row = {engine: string; step: string; slug: string; ok: boolean; model?: string; note?: string; runMs: number; tokens: {input: number; cached: number}};
/** Read back by the harness itself: the file format is the contract between the two. */
const runs = (root: string): Row[] => JSON.parse(spawnSync(process.execPath, [VP, 'harness', 'runs', '--json'], {cwd: root, encoding: 'utf8'}).stdout);

test('a run the studio records is listed by vp harness runs, only for a channel with the harness on', () => {
  const root = channel(true), startedAt = '2026-12-22T10:00:00.000Z';
  recordRun(root, {engine: 'studio', step: 'Build the video', slug: 'tea', startedAt, endedAt: '2026-12-22T10:01:30.000Z', ok: true});
  recordRun(root, {engine: 'claude', step: 'video name', startedAt: '2026-12-22T10:02:00.000Z', ok: false, note: 'no answer',
    usage: {model: 'haiku', tokens: {input: 10, output: 5, cacheRead: 100, cacheWrite: 20}, usd: 0.01}});
  const [a, b] = runs(root);
  assert.deepEqual([a.engine, a.step, a.slug, a.ok, a.runMs], ['studio', 'Build the video', 'tea', true, 90_000]);
  assert.deepEqual([b.model, b.note], ['haiku', 'no answer']);
  assert.deepEqual([b.ok, b.tokens.input, b.tokens.cached], [false, 130, 100], 'input counts the cached part, as the harness counts it');
  const off = channel(false);
  assert.equal(recordRun(off, {engine: 'studio', step: 'x', startedAt, ok: true}), undefined);
  assert.ok(!existsSync(join(off, '.harness')));
});

test('a studio job lands in the list with its result; a harness step does not twice', async () => {
  const root = channel(true), ch = loadChannelAt(root);
  const ended = (args: string[], label: string) => new Promise<void>((ok) => { new Tools({platform: repo, onDone: () => ok()}).start({channel: 'k', root, ch, slug: 'tea', label, args}); });
  await ended(['explainer', 'status', 'tea'], 'Status');
  await ended(['explainer', 'check', 'tea'], 'Check');
  await ended(['harness-step', 'facts', 'tea'], 'Facts via the harness');
  assert.deepEqual(runs(root).map((r) => [r.step, r.ok]).sort(), [['Check', false], ['Status', true]]);
});

test('a one-off AI call is recorded, answered or not', {skip: process.platform === 'win32' ? 'the fake agent is a script spawned as a binary' : false}, async () => {
  const root = channel(true);
  await agentOnce({bin: FAKE, model: 'codex', binFor: () => FAKE, step: 'video name', slug: 'tea'}, 'name it', root).catch(() => undefined);
  // As the auditors run: in the video's audit folder, listed under the channel.
  await agentOnce({bin: '/nope', model: 'opus', step: 'idea talk', root}, 'x', join(root, 'videos', 'tea')).catch(() => undefined);
  const rows = runs(root);
  assert.deepEqual(rows.map((r) => [r.engine, r.step]).sort(), [['claude', 'idea talk'], ['codex', 'video name']]);
  assert.equal(rows.find((r) => r.step === 'idea talk')!.ok, false);
  assert.equal(readdirSync(join(root, '.harness', 'runs')).length, 2);
});

test('what a paid provider charged during a job, in words', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'vp-ledger-')), 'l.jsonl');
  const line = (o: object) => `${JSON.stringify({at: '2026-12-22T10:00:05.000Z', slug: 'tea', ...o})}\n`;
  writeFileSync(f, line({provider: 'elevenlabs', kind: 'voice', credits: 900}) + line({provider: 'render', kind: 'render'}) + line({provider: 'chatgpt-plan', kind: 'image'}) + line({provider: 'codex', kind: 'agent', usd: 0.2}) + line({provider: 'elevenlabs', kind: 'voice', slug: 'other'})
    + line({provider: 'elevenlabs', kind: 'music', at: '2026-12-22T09:00:00.000Z'}));
  assert.deepEqual(chargesSince('/', f, '2026-12-22T10:00:00.000Z', 'tea'), ['elevenlabs voice 900 credits']);
  assert.deepEqual(chargesSince('/', `${f}.none`, '2026-12-22T10:00:00.000Z', 'tea'), []);
});
