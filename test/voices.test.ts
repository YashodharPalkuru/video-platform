// vp voices: free search and previews against a stand-in ElevenLabs (no credits, no network).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {existsSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const VP = resolve('cli/vp.mjs');
const run = (args: string[], env: Record<string, string>, cwd: string) => new Promise<{code: number | null; out: string}>((ok) => {
  const p = spawn(process.execPath, [VP, ...args], {cwd, env: {...process.env, ...env}});
  let out = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => ok({code, out}));
});

test('vp voices find: library search with the script words, previews kept once; preview --out copies it', async () => {
  const seen: string[] = [];
  const srv = createServer((req, res) => {
    seen.push(req.url!);
    if (req.url!.startsWith('/v1/') && req.headers['xi-api-key'] !== 'k') { res.writeHead(401).end('no key'); return; }
    if (req.url!.startsWith('/v1/shared-voices')) {
      res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({voices: [
        {name: 'Rishab', voice_id: 'MTqBov4zzTaS7e2ZO6wS', gender: 'male', age: 'young', accent: 'indian', use_case: 'narrative_story', descriptive: 'calm', description: 'Warm, unhurried', preview_url: `http://127.0.0.1:${(srv.address() as any).port}/p/r.mp3`}]}));
    } else if (req.url === '/p/r.mp3') res.writeHead(200).end(Buffer.alloc(4000, 1));
    else res.writeHead(404).end();
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const dir = mkdtempSync(join(tmpdir(), 'vp-voices-'));
  const env = {ELEVENLABS_API_KEY: 'k', ELEVENLABS_API_BASE: `http://127.0.0.1:${(srv.address() as any).port}`, VP_VOICE_PREVIEWS: join(dir, 'cache'), ELEVENLABS_PLAN: 'paid'};
  try {
    const a = await run(['voices', 'find', 'calm documentary narrator', '--lang', 'en', '--accent', 'indian', '--json'], env, dir);
    assert.equal(a.code, 0, a.out);
    const list = JSON.parse(a.out);
    assert.equal(list[0].voice_id, 'MTqBov4zzTaS7e2ZO6wS');
    assert.match(list[0].about, /indian · narrative story · calm/);
    assert.ok(existsSync(list[0].preview));
    const q = new URL(seen[0], 'http://x').searchParams;
    assert.equal(q.get('search'), 'calm documentary narrator');
    assert.equal(q.get('accent'), 'indian');
    const b = await run(['voices', 'preview', 'MTqBov4zzTaS7e2ZO6wS', '--out', 'voice/samples/rishab.mp3'], env, dir);
    assert.equal(b.code, 0, b.out);
    assert.equal(readFileSync(join(dir, 'voice/samples/rishab.mp3')).length, 4000);
    assert.equal(seen.filter((u) => u === '/p/r.mp3').length, 1, 'the preview is downloaded once');
  } finally { srv.close(); rmSync(dir, {recursive: true, force: true}); }
});

test('vp voices find on the free plan: premade voices only, ranked by the ask', async () => {
  const srv = createServer((req, res) => {
    if (req.url!.startsWith('/v2/voices?category=premade')) res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({voices: [
      {name: 'Laura', voice_id: 'FGY2WhTYpPnrIDTdsKH5', labels: {gender: 'female', accent: 'american', descriptive: 'sassy', use_case: 'social_media'}},
      {name: 'George', voice_id: 'JBFqnCBsd6RMkjVDRZzb', labels: {gender: 'male', accent: 'british', descriptive: 'mature', use_case: 'narrative_story'}}]}));
    else if (req.url!.startsWith('/v1/shared-voices')) res.writeHead(500).end('the library must not be searched on the free plan');
    else res.writeHead(404).end();
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const dir = mkdtempSync(join(tmpdir(), 'vp-voices-free-'));
  try {
    const a = await run(['voices', 'find', 'mature narrative storyteller', '--json'], {ELEVENLABS_API_KEY: 'k', ELEVENLABS_API_BASE: `http://127.0.0.1:${(srv.address() as any).port}`, VP_VOICE_PREVIEWS: join(dir, 'c'), ELEVENLABS_PLAN: 'free'}, dir);
    assert.equal(a.code, 0, a.out);
    const list = JSON.parse(a.out.trim());
    assert.deepEqual(list.map((v: any) => v.name), ['George', 'Laura']);
    assert.equal(list[0].from, 'premade');
  } finally { srv.close(); rmSync(dir, {recursive: true, force: true}); }
});
