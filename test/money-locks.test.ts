/** Paid work in the explainer: caps hold for the voice, samples and music; every charge is in the ledger; an agent cannot spend, whatever way it asks. */
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createServer, type Server} from 'node:http';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fromAgent, markAgent} from '../src/agents/lineage';
import {musicCredits, paidProblems} from '../src/ledger/paid';
import {costOf, DEFAULT_PRICES} from '../src/ledger/prices';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {parseDirector} from '../src/studio/director';

const repo = fileURLToPath(new URL('../', import.meta.url)).replace(/[\\/]$/, '');
const VP = join(repo, 'cli', 'vp.mjs');
const VOICE = 'onwK4e9ZLuTAKqWW03F9';
const LINES = ['Why does a metal spoon get hot so fast?', 'Free electrons carry the heat up the handle.'];
const CHARS = LINES.join(' ').length;
const POSIX = {skip: process.platform === 'win32'};
const LSOF = {skip: process.platform === 'win32' || spawnSync('lsof', ['-v']).error ? 'no lsof here' : false};

/** Stands in for ElevenLabs. calls = what was paid; garble = timings that match no line. */
let api: Server, base = '', calls = 0, garble = false;
before(async () => {
  api = createServer(async (q, r) => {
    let s = ''; for await (const c of q) s += c;
    calls++;
    if (q.url!.startsWith('/v1/music')) return r.end('mp3');
    const ch = [...(garble ? 'zzz' : JSON.parse(s).text as string)];
    r.setHeader('content-type', 'application/json');
    r.end(JSON.stringify({audio_base64: 'ZmFrZQ==', alignment: {characters: ch, character_start_times_seconds: ch.map((_, i) => i * 0.05), character_end_times_seconds: ch.map((_, i) => i * 0.05 + 0.05)}}));
  });
  await new Promise<void>((ok) => api.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(api.address() as {port: number}).port}`;
});
after(() => { api.close(); });

const channel = (budget = '{perRun: 8000, perMonth: 25000}') => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-money-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const f = join(root, 'channel.yaml');
  writeFileSync(f, readFileSync(f, 'utf8').replace(/^budget:.*$/m, `budget: ${budget}`));
  mkdirSync(join(root, 'videos/spoon'), {recursive: true});
  writeFileSync(join(root, 'videos/spoon/shots.json'), JSON.stringify({shots: LINES.map((line, i) => ({id: 'ab'[i], line, image: 'grid'}))}));
  return root;
};
const env = (more: Record<string, string> = {}) => { const e: Record<string, string | undefined> = {...process.env, ELEVENLABS_API_KEY: 'k', ELEVENLABS_API_BASE: base, ...more}; for (const k of Object.keys(e)) if (/^VOICE_|_CREDITS_PER_|^VP_AGENT_RUN$/.test(k) && !(k in more)) delete e[k]; return e as Record<string, string>; };
// Async: the stand-in for ElevenLabs answers from this process.
const vp = (root: string, args: string[], more?: Record<string, string>) => new Promise<{code: number | null; out: string}>((ok) => {
  const c = spawn(process.execPath, [VP, '--channel', root, ...args], {env: env(more), stdio: ['ignore', 'pipe', 'pipe']});
  let out = ''; c.stdout.on('data', (b) => (out += b)); c.stderr.on('data', (b) => (out += b));
  c.on('close', (code) => ok({code, out}));
});
const ledger = (root: string) => { const f = join(root, 'ledger/voice-credits.jsonl'); return existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []; };
const voice = ['explainer', 'voice', 'spoon', '--voice', VOICE, '--confirm'];
const sample = ['explainer', 'sample', LINES[0], '--voice', VOICE, '--out', 'videos/spoon/voice/samples/a.mp3', '--voice', `${VOICE}x`, '--out', 'videos/spoon/voice/samples/b.mp3'];

test('over a cap, nothing is bought: credits per go, credits per month, money', async () => {
  const n = calls;
  const go = channel('{perRun: 10, perMonth: 25000}');
  for (const a of [voice, [...sample, '--confirm'], ['explainer', 'music', 'spoon', '--make', 'calm', '--confirm']]) {
    const r = await vp(go, a);
    assert.equal(r.code, 1); assert.match(r.out, /nothing was charged[\s\S]*per-run cap of 10/);
  }
  assert.match((await vp(channel('{perRun: 8000, perMonth: 20}'), voice)).out, /monthly cap of 20/);
  assert.match((await vp(channel('{perRun: 8000, perMonth: 25000, spend: {currency: USD, perVideo: 0.001}}'), voice)).out, /per-video spend cap/);
  assert.equal(calls, n);
});

test('a paid voice is in the ledger even when its timings cannot be used', async () => {
  const root = channel(), n = calls;
  garble = true;
  const r = await vp(root, voice);
  garble = false;
  assert.equal(r.code, 1); assert.match(r.out, /the voice is saved/);
  assert.equal(calls, n + 1);
  assert.deepEqual(ledger(root).map((e) => [e.kind, e.slug, e.credits]), [['voice', 'spoon', CHARS]]);
  // and it counts toward the next one
  assert.match((await vp(root, voice, {VOICE_MAX_CREDITS_PER_MONTH: String(CHARS + 5)})).out, new RegExp(`month so far ${CHARS} `));
  assert.equal((await vp(root, voice)).code, 0);
  assert.equal(ledger(root).length, 2);
});

test('samples need --confirm; music counts in credits and money', async () => {
  const root = channel(), n = calls;
  assert.match((await vp(root, sample)).out, /add --confirm/);
  assert.equal(calls, n);
  assert.equal((await vp(root, [...sample, '--confirm'])).code, 0);
  assert.equal(calls, n + 2);
  assert.deepEqual(ledger(root).map((e) => [e.kind, e.credits]), [['audition', LINES[0].length], ['audition', LINES[0].length]]);
  assert.equal(costOf({provider: 'elevenlabs', credits: musicCredits(60)}, DEFAULT_PRICES).usd.toFixed(4), '0.1500');
  assert.equal(costOf({provider: 'elevenlabs', seconds: 120}, DEFAULT_PRICES).usd, 0.3, 'older music lines have only seconds');
  assert.deepEqual(paidProblems({budget: {perRun: 8000, perMonth: 25000, auditionChars: 200}, costs: undefined} as never, join(root, 'none.jsonl'), {provider: 'elevenlabs', credits: 100, slug: 'x'}, {}), []);
});

test('an agent run may not buy a sample', async () => {
  const n = calls, r = await vp(channel(), [...sample, '--confirm'], {VP_AGENT_RUN: '1'});
  assert.equal(r.code, 3); assert.match(r.out, /refused in an agent run/);
  assert.equal(calls, n);
});

/** A process noted as an agent that runs `code` once told to (after it was noted). */
const asAgent = (code: string, mark = true) => new Promise<string>((ok) => {
  const c = spawn(process.execPath, ['--input-type=module', '-e', `import {spawnSync} from 'node:child_process'; process.stdin.once('data', async () => { ${code}; process.exit(0); });`], {env: env(), stdio: ['pipe', 'pipe', 'inherit']});
  const un = mark ? markAgent(c.pid) : () => {};
  let out = ''; c.stdout.on('data', (b) => (out += b)); c.on('close', () => { un(); ok(out); });
  c.stdin.write('go\n');
});

test('dropping the agent marker does not help: the command looks at who started it', POSIX, async () => {
  const root = channel(), n = calls;
  const code = `const e = {...process.env}; delete e.VP_AGENT_RUN; const r = spawnSync('/bin/sh', ['-c', '"$0" "$@"', process.execPath, ${[VP, '--channel', root, ...voice].map((x) => JSON.stringify(x)).join(', ')}], {env: e, encoding: 'utf8', timeout: 60000}); console.log(r.status + r.stderr)`;
  assert.match(await asAgent(code), /^3.*refused in an agent run/);
  assert.equal(calls, n);
  assert.equal(fromAgent(process.pid), false, 'the owner is not an agent');
});

test('the studio: an agent cannot press its buttons, the owner can; a cap is said before the pick is recorded', {...LSOF, timeout: 90_000}, async () => {
  const root = channel('{perRun: 10, perMonth: 25000}'), ws = dirname(root), n = calls;
  writeFileSync(join(ws, 'workspace.yaml'), 'version: 1\nchannels: [chan]\n');
  mkdirSync(join(root, 'out/studio/chat'), {recursive: true});
  const card = (id: string, options: object[]) => ({id, at: new Date().toISOString(), role: 'claude', text: '', status: 'done', blocks: [{kind: 'pick', step: 'voice', options}]});
  writeFileSync(join(root, 'out/studio/chat/spoon.json'), JSON.stringify({version: 2, slug: 'spoon', messages: [card('m1', [{id: 'a', title: 'Dan', voice: VOICE}, {id: 'b', title: 'Hear it', sample: {text: LINES[0], voices: [{id: VOICE, name: 'Dan'}]}}])]}));
  const port = 4900 + Math.floor(Math.random() * 100); // 4900-4999: clear of fetch's blocked ports (5060, 5061 are SIP)
  const srv = spawn(process.execPath, [VP, 'studio', '--workspace', ws, '--port', String(port)], {env: env({STUDIO_CLAUDE_BIN: '/nonexistent/claude'}), stdio: ['ignore', 'pipe', 'inherit']});
  try {
    await new Promise<void>((ok, no) => { srv.stdout.on('data', (b) => { if (String(b).includes('vp studio:')) ok(); }); srv.on('exit', () => no(new Error('the studio stopped'))); });
    const url = `http://127.0.0.1:${port}/api/channels/chan/videos/spoon/pick`;
    const press = (option: string) => `const r = await fetch('${url}', {method: 'POST', headers: {'x-vp-studio': '1', 'content-type': 'application/json'}, body: JSON.stringify({message: 'm1', block: 0, option: '${option}'})}); console.log(r.status + await r.text())`;
    assert.match(await asAgent(press('a')), /^403.*an agent may not/);
    for (const o of ['a', 'b']) assert.match(await asAgent(press(o), false), /^409.*nothing was charged.*per-run cap of 10/);
    assert.ok(!existsSync(join(root, 'videos/spoon/picks.json')), 'the card stays open');
    // the owner raises the limit: samples are made and no voice is chosen yet
    writeFileSync(join(root, 'channel.yaml'), readFileSync(join(root, 'channel.yaml'), 'utf8').replace('perRun: 10,', 'perRun: 8000,'));
    await asAgent(press('b'), false);
    for (let i = 0; i < 200 && !existsSync(join(root, 'videos/spoon/voice/samples/dan-script.mp3')); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(existsSync(join(root, 'videos/spoon/voice/samples/dan-script.mp3')));
    assert.equal(calls, n + 1);
    assert.equal(JSON.parse(readFileSync(join(root, 'videos/spoon/picks.json'), 'utf8')).voice, undefined);
  } finally { srv.kill(); await new Promise((r) => setTimeout(r, 300)); rmSync(ws, {recursive: true, force: true}); }
});

test('a pick option carries a sample only when it is short, safe and names real voice ids', () => {
  const o = (sample: object) => { const b = parseDirector(`\`\`\`pick\n${JSON.stringify({options: [{title: 'x', sample}]})}\n\`\`\``).blocks[0]; return b.kind === 'pick' ? b.options[0].sample : undefined; };
  const voices = [{id: VOICE, name: 'Dan'}];
  assert.deepEqual(o({text: 'Hello there', voices}), {text: 'Hello there', voices});
  for (const bad of [{text: 'x'.repeat(301), voices}, {text: '--confirm', voices}, {text: 'Hi', voices: [{id: '../x'}]}, {text: 'Hi', voices: []}]) assert.equal(o(bad), undefined);
});
