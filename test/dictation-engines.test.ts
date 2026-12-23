import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {chmodSync, mkdtempSync, writeFileSync} from 'node:fs';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

// Set before the modules read them: a config, models and a whisper of our own, and stand-ins for the two services.
const dir = mkdtempSync(join(tmpdir(), 'vp-ears-')), bin = join(dir, 'whisper.sh');
Object.assign(process.env, {VP_STUDIO_CONFIG: join(dir, 'studio.json'), VP_WHISPER_DIR: dir, STUDIO_WHISPER_BIN: bin});
delete process.env.STUDIO_WHISPER_MODEL;
writeFileSync(bin, '#!/bin/sh\necho "here: $2"\n'); chmodSync(bin, 0o755);
for (const f of ['ggml-large-v3-turbo-q5_0.bin', 'ggml-base-q5_1.bin']) writeFileSync(join(dir, f), 'x');
const {choose, DEFAULT_ENGINE, engineViews, hear} = await import('../src/studio/dictation-engines');
const POSIX = {skip: process.platform === 'win32' ? 'the fake whisper is a shell script' : false};

let server: Server;
const asked: {url?: string; key?: string; body: string}[] = [];
before(async () => {
  server = createServer((q, r) => {
    let body = ''; q.setEncoding('latin1'); q.on('data', (b) => { body += b; });
    q.on('end', () => {
      const key = String(q.headers['xi-api-key'] ?? q.headers.authorization), bad = key === 'bad';
      asked.push({url: q.url, key, body});
      r.writeHead(bad ? 401 : 200, {'content-type': 'application/json'}).end(JSON.stringify(bad ? {detail: {message: 'Invalid API key'}} : {text: 'online words'}));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  process.env.ELEVENLABS_API_BASE = process.env.OPENAI_API_BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); });
const wav = () => { const f = join(dir, 'a.wav'); spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=0.3', f]); return import('node:fs').then((fs) => fs.readFileSync(f)); };

test('Whisper here is the default; a model that is not here or a missing key cannot be chosen', () => {
  const v = engineViews({});
  assert.deepEqual(v.filter((e) => e.chosen).map((e) => e.id), [DEFAULT_ENGINE]);
  assert.deepEqual(v.filter((e) => e.ready).map((e) => e.id), [DEFAULT_ENGINE]);
  assert.throws(() => choose('whisper-large', {}), /not ready/);
  assert.throws(() => choose('elevenlabs', {}), /key/);
  assert.throws(() => choose('nope', {}), /no such/);
  // An OpenAI key alone is not a yes to paying by key.
  assert.throws(() => choose('openai', {OPENAI_API_KEY: 'k'}), /not ready/);
});

test('a chosen service gets the recording and the language; the live words stay here', POSIX, async () => {
  const a = await wav();
  choose('elevenlabs', {ELEVENLABS_API_KEY: 'good'});
  const h = await hear(a, {type: 'audio/webm;codecs=opus', lang: 'te-IN', keys: {ELEVENLABS_API_KEY: 'good'}});
  assert.deepEqual([h.text, h.online?.company, asked.length, asked[0].url, asked[0].key], ['online words', 'ElevenLabs', 1, '/v1/speech-to-text', 'good']);
  assert.match(asked[0].body, /name="language_code"\r\n\r\nte\r\n/);
  assert.match(asked[0].body, /filename="speech\.webm"/);
  const live = await hear(a, {live: true, keys: {ELEVENLABS_API_KEY: 'good'}});
  assert.match(live.text, /ggml-base/);
  assert.equal(asked.length, 1, 'talking is paid for once');
});

test('a refused key or a spending cap: Whisper here writes the words, says why, and nothing is billed', POSIX, async () => {
  const a = await wav(), bad = await hear(a, {keys: {ELEVENLABS_API_KEY: 'bad'}});
  assert.match(bad.text, /^here: .*turbo/); assert.match(bad.instead!, /Invalid API key/); assert.equal(bad.online, undefined);
  const n = asked.length, capped = await hear(a, {keys: {ELEVENLABS_API_KEY: 'good'}, barred: () => 'over the cap'});
  assert.match(capped.instead!, /over the cap/); assert.equal(asked.length, n);
  choose('openai', {OPENAI_API_KEY: 'k', STUDIO_CODEX_API_KEY: '1'});
  assert.equal((await hear(a, {keys: {OPENAI_API_KEY: 'k', STUDIO_CODEX_API_KEY: '1'}})).text, 'online words');
  assert.equal(asked.at(-1)!.key, 'Bearer k');
  choose(DEFAULT_ENGINE, {});
  assert.equal((await hear(a, {keys: {}})).engine.id, DEFAULT_ENGINE);
});
