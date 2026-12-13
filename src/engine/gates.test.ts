import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {approve, auditionCheck, capCheck, capsFromEnv, creditRate, estimate, isPaid, narrationHash, paidGate, usedThisMonth, verifyLeft, LedgerEntry} from './gates';

const sb = (en = 'Up {#a}{q:alt}.') => ({
  scenes: [{id: 's1', narration: {en, hi: 'ऊपर {#a}{q:alt}।'}, text: {t: {en: 'Height'}}}],
  quantities: {alt: {value: 20200, unit: 'km'}},
});

test('free vs paid providers', () => {
  assert.equal(isPaid('draft'), false);
  assert.equal(isPaid('espeak'), false);
  for (const p of ['elevenlabs', 'google', 'azure', 'sarvam']) assert.equal(isPaid(p), true);
});

test('narration fingerprint changes with narration or quantities, not with visuals', () => {
  const a = sb();
  assert.equal(narrationHash(a), narrationHash(sb()));
  assert.notEqual(narrationHash(a), narrationHash(sb('Up {#a}{q:alt}!')));
  assert.notEqual(narrationHash(a), narrationHash({...a, quantities: {alt: {value: 20000, unit: 'km'}}}));
  assert.equal(narrationHash(a), narrationHash({...a, scenes: [{...a.scenes[0], text: {t: {en: 'Altitude'}}}]}));
});

test('gate (a): paid voice blocked until script AND draft approved for this narration', () => {
  const s: any = sb();
  assert.equal(paidGate(s).length, 2);
  assert.match(paidGate(s)[0], /script not approved/);
  const d1 = approve(s, 'draft');
  assert.ok('error' in d1 && /approve the script first/.test(d1.error));
  const r1 = approve(s, 'script');
  assert.ok('approved' in r1);
  s.approved = r1.approved;
  assert.deepEqual(paidGate(s).map((x) => x.split(':')[0]), ['draft not approved']);
  const r2 = approve(s, 'draft');
  assert.ok('approved' in r2);
  s.approved = r2.approved;
  assert.deepEqual(paidGate(s), []);
  // Any narration edit voids both approvals.
  s.scenes[0].narration.en = 'Up {#a}{q:alt}, far up.';
  assert.equal(paidGate(s).length, 2);
  assert.match(paidGate(s).join(' '), /changed since the script/);
});

test('gate (b): [VERIFY] blocks approval and paid voice', () => {
  const s: any = sb('Up {#a}{q:alt}. [VERIFY: altitude source]');
  assert.deepEqual(verifyLeft(s), ['s1 narration.en']);
  const r = approve(s, 'script');
  assert.ok('error' in r && /\[VERIFY\]/.test(r.error));
  s.scenes[0].text.t.hi = 'ऊँचाई [verify]';
  assert.equal(verifyLeft(s).length, 2);
  assert.ok(paidGate(s).some((x) => /\[VERIFY\] left/.test(x)));
});

test('gate (c): estimate counts only lines that are not cached, at the model rate', () => {
  const lines = [
    {lang: 'en', id: 'a', chars: 100, cached: true},
    {lang: 'en', id: 'b', chars: 120, cached: false},
    {lang: 'te', id: 'a', chars: 150, cached: false},
  ];
  const e = estimate(lines, (l) => (l === 'te' ? 'eleven_v3' : 'eleven_flash_v2_5'));
  assert.equal(e.byLang.en.newLines, 1);
  assert.equal(e.byLang.en.credits, 60);
  assert.equal(e.byLang.te.credits, 150);
  assert.equal(e.credits, 210);
  assert.equal(creditRate('eleven_multilingual_v2'), 1);
  assert.equal(creditRate('eleven_turbo_v2_5'), 0.5);
});

test('gate (d): per-run cap 8,000 and monthly cap 25,000 from the ledger', () => {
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
const sbFile = (dir: string, extra: object = {}) => {
  const f = join(dir, 'sb.json');
  writeFileSync(f, JSON.stringify({version: 1, meta: {slug: 'gate-test', title: {en: 'T'}, ground: 'ink', langs: ['en']}, voice: {provider: {en: 'elevenlabs'}, voice: {en: 'g14YnDYCsy3k7XLlcKlO'}},
    scenes: [{id: 's1', component: 'Title', narration: {en: 'Hello there.'}, props: {title: 'Hi'}}], ...extra}));
  return f;
};
const VP = fileURLToPath(new URL('../../cli/vp.mjs', import.meta.url));
const FIX = fileURLToPath(new URL('../../test/fixtures/', import.meta.url));
/** A throwaway channel root: channel.yaml pointing at the test registry and voice library. */
const channelDir = (dir: string) => {
  writeFileSync(join(dir, 'channel.yaml'), `version: 1\nname: Test channel\nlanguages: [en, hi]\nvoices:\n  library: ${join(FIX, 'library.json')}\nremotion:\n  registry: ${join(FIX, 'registry.ts')}\n`);
  return dir;
};
const run = (cmd: string, args: string[], env: Record<string, string> = {}, cwd = channelDir(mkdtempSync(join(tmpdir(), 'ch-')))) =>
  spawnSync(process.execPath, [VP, cmd, ...args], {cwd, encoding: 'utf8', env: {...process.env, ELEVENLABS_API_KEY: 'test-not-a-key', ...env}});

test('CLI: --final with ElevenLabs refuses an unapproved storyboard, before any network call', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'));
  try {
    const r = run('voice', [sbFile(dir), '--final', '--confirm'], {}, channelDir(dir));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /elevenlabs is a paid voice; not running/);
    assert.match(r.stderr, /script not approved/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('CLI: approved storyboard prints the estimate and stops without --confirm; caps refuse', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'));
  const ledger = join(dir, 'ledger.jsonl');
  try {
    const f = sbFile(dir);
    const s = JSON.parse(readFileSync(f, 'utf8'));
    const a1 = approve(s, 'script'); assert.ok('approved' in a1); s.approved = a1.approved;
    const a2 = approve(s, 'draft'); assert.ok('approved' in a2); s.approved = a2.approved;
    writeFileSync(f, JSON.stringify(s));
    const dry = run('voice', [f, '--final'], {VOICE_LEDGER: ledger}, channelDir(dir));
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /elevenlabs cost estimate/);
    assert.match(dry.stdout, /en: 1 lines, 12 chars; 0 cached, 1 to generate = 12 chars ~ 12 credits/);
    assert.match(dry.stdout, /Dry run: nothing generated/);
    assert.equal(existsSync(ledger), false);
    const capped = run('voice', [f, '--final', '--confirm'], {VOICE_LEDGER: ledger, ELEVENLABS_MAX_CREDITS_PER_RUN: '5'}, dir);
    assert.equal(capped.status, 1);
    assert.match(capped.stderr, /over the per-run cap of 5/);
    writeFileSync(ledger, JSON.stringify({at: new Date().toISOString(), provider: 'elevenlabs', slug: 'x', lang: 'en', scene: 's', voice: 'v', model: 'm', chars: 24995, credits: 24995, kind: 'voice'}) + '\n');
    const month = run('voice', [f, '--final', '--confirm'], {VOICE_LEDGER: ledger}, dir);
    assert.equal(month.status, 1);
    assert.match(month.stderr, /over the monthly cap of 25000/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('CLI: audition refuses text over 200 characters', () => {
  const r = run('audition', ['--lang', 'en', '--voices', 'Todd', '--text', 'x'.repeat(201), '--confirm']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /201 characters; the limit is 200/);
});

test('draft provider is the default and free (macOS say)', {skip: process.platform !== 'darwin'}, () => {
  const out = execFileSync('say', ['-v', '?'], {encoding: 'utf8'});
  for (const v of ['Samantha', 'Lekha', 'Geeta']) assert.match(out, new RegExp(`^${v}\\s`, 'm'));
});
