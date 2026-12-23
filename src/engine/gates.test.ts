import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {auditionCheck, capCheck, capsFromEnv, creditRate, usedThisMonth, type LedgerEntry} from './gates';

test('credits per character: Flash and Turbo cost half', () => {
  assert.equal(creditRate('eleven_multilingual_v2'), 1);
  assert.equal(creditRate('eleven_turbo_v2_5'), 0.5);
});

test('per-run cap 8,000 and monthly cap 25,000 from the ledger', () => {
  const caps = capsFromEnv({});
  assert.deepEqual(caps, {perRun: 8000, perMonth: 25000, auditionChars: 200});
  assert.deepEqual(capCheck(5200, 0, caps), []);
  assert.match(capCheck(8001, 0, caps)[0], /per-run cap of 8000/);
  const now = new Date('2026-12-11T10:00:00Z');
  const e = (at: string, credits: number, provider = 'elevenlabs'): LedgerEntry => ({at, provider, slug: 'x', lang: 'en', scene: 's', voice: 'v', model: 'm', chars: credits, credits, kind: 'voice'});
  const ledger = [e('2026-12-01T00:00:00Z', 15000), e('2026-12-10T00:00:00Z', 5000), e('2026-11-30T23:00:00Z', 9000), e('2026-12-05T00:00:00Z', 999, 'sarvam')];
  assert.equal(usedThisMonth(ledger, 'elevenlabs', now), 20000);
  assert.deepEqual(capCheck(5000, 20000, caps), []);
  assert.match(capCheck(5001, 20000, caps)[0], /monthly cap of 25000/);
  assert.equal(capsFromEnv({ELEVENLABS_MAX_CREDITS_PER_RUN: '3000'}).perRun, 3000);
  assert.equal(capsFromEnv({VOICE_MAX_CREDITS_PER_RUN: '2000', ELEVENLABS_MAX_CREDITS_PER_RUN: '3000'}).perRun, 2000);
  assert.equal(capsFromEnv({VOICE_AUDITION_MAX_CHARS: '150'}).auditionChars, 150);
});

test('audition: 200 characters per voice', () => {
  assert.deepEqual(auditionCheck('x'.repeat(200)), []);
  assert.match(auditionCheck('x'.repeat(201))[0], /201 characters; the limit is 200/);
});

/* ---------- end to end through the CLI (no network: every case stops before a paid call) ---------- */
const VP = fileURLToPath(new URL('../../cli/vp.mjs', import.meta.url));
const FIX = fileURLToPath(new URL('../../test/fixtures/', import.meta.url));
/** A throwaway channel root: channel.yaml pointing at the test registry and voice library. */
const channelDir = (dir: string) => {
  writeFileSync(join(dir, 'channel.yaml'), `version: 1\nname: Test channel\nlanguages: [en, hi]\nvoices:\n  library: ${join(FIX, 'library.json')}\nremotion:\n  registry: ${join(FIX, 'registry.ts')}\n`);
  return dir;
};
const run = (cmd: string, args: string[], env: Record<string, string> = {}, cwd = channelDir(mkdtempSync(join(tmpdir(), 'ch-')))) =>
  spawnSync(process.execPath, [VP, cmd, ...args], {cwd, encoding: 'utf8', env: {...process.env, ELEVENLABS_API_KEY: 'test-not-a-key', ...env}});

test('CLI: audition refuses text over 200 characters', () => {
  const r = run('audition', ['--lang', 'en', '--voices', 'Todd', '--text', 'x'.repeat(201), '--confirm']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /201 characters; the limit is 200/);
});
