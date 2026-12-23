/** Channel profiles in the studio: profile read/write keeps channel.yaml intact, keys stay on the server, new channels from the UI. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {KEY_CATALOGUE, keyStatus, readModels, readProfile, setChannelKey, writeModels, writeProfile} from '../src/studio/profile';
import {renderChannel, writeChannel} from '../src/scaffold/channel';

const repo = fileURLToPath(new URL('../', import.meta.url));
const newChannel = () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'vp-prof-')), 'chan');
  writeChannel(dir, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en', 'es']}, repo));
  return dir;
};

test('key catalogue lists every key a voice provider reads', () => {
  const declared = readdirSync(join(repo, 'cli/voice')).filter((f) => f.endsWith('.ts'))
    .flatMap((f) => [...(/keys:\s*\[([^\]]*)\]/.exec(readFileSync(join(repo, 'cli/voice', f), 'utf8'))?.[1].matchAll(/'([A-Z0-9_]+)'/g) ?? [])].map((m) => m[1]));
  assert.deepEqual([...new Set(declared)].sort(), KEY_CATALOGUE.map((k) => k.name).sort());
});

test('profile: edits land in channel.yaml, comments and other keys stay, invalid edits are refused', () => {
  const dir = newChannel();
  const before = readFileSync(join(dir, 'channel.yaml'), 'utf8');
  const p = readProfile(dir);
  assert.equal(p.name, 'Kitchen Physics');
  assert.deepEqual(p.languages, ['en', 'es']);
  assert.deepEqual(writeProfile(dir, p), []);
  assert.equal(readFileSync(join(dir, 'channel.yaml'), 'utf8'), before, 'saving an unchanged profile changes nothing');
  assert.deepEqual(writeProfile(dir, {...p, audience: {...p.audience, niche: 'cooking science'}, voices: {en: {provider: 'elevenlabs', voice: 'abc123'}}, youtube: {...p.youtube, madeForKids: false}}), []);
  const after = readFileSync(join(dir, 'channel.yaml'), 'utf8');
  assert.match(after, /niche: "?cooking science"?/);
  assert.match(after, /^# Kitchen Physics: channel profile/m, 'header comment kept');
  assert.match(after, /registry: remotion\/registry.tsx/, 'fields outside the profile kept');
  assert.equal(readProfile(dir).voices.en.voice, 'abc123');
  assert.ok(writeProfile(dir, {...p, baseLanguage: 'fr'}).length, 'base language outside languages is refused');
  assert.match(readFileSync(join(dir, 'channel.yaml'), 'utf8'), /niche: "?cooking science"?/, 'refused write left the file alone');
});

test('keys: stored in the channel .env (600), reported as set or missing, never as values', () => {
  const dir = newChannel();
  const p = {...readProfile(dir), voices: {en: {provider: 'elevenlabs', voice: 'v'}}};
  assert.equal(keyStatus(dir, p, {}).find((k) => k.name === 'ELEVENLABS_API_KEY')!.needed, true);
  setChannelKey(dir, 'ELEVENLABS_API_KEY', 'sk_secret_1\n');
  assert.equal(readFileSync(join(dir, '.env'), 'utf8'), 'ELEVENLABS_API_KEY=sk_secret_1\n');
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, '.env')).mode & 0o777, 0o600); // Windows: no POSIX modes
  const st = keyStatus(dir, p, {});
  assert.equal(st.find((k) => k.name === 'ELEVENLABS_API_KEY')!.set, true);
  assert.ok(!JSON.stringify(st).includes('sk_secret_1'));
  setChannelKey(dir, 'ELEVENLABS_API_KEY', '');
  assert.equal(keyStatus(dir, p, {}).find((k) => k.name === 'ELEVENLABS_API_KEY')!.set, false);
  assert.throws(() => setChannelKey(dir, 'PATH', 'x'));
});

test('models: defaults when channel.yaml says nothing, saved to explainer:, bad values refused', () => {
  const dir = newChannel();
  const m = readModels(dir);
  assert.deepEqual([m.chat, m.research, m.story, m.critic, m.images], ['opus', 'sonnet', 'opus', 'sonnet', 'codex']);
  assert.deepEqual(writeModels(dir, {...m, research: 'haiku', images: 'agy', voice: {id: 'nPczCjzI2devNBz1zQrb', name: 'Brian'}}), []);
  const y = readFileSync(join(dir, 'channel.yaml'), 'utf8');
  assert.match(y, /explainer:/); assert.match(y, /research: haiku/); assert.match(y, /Brian/);
  assert.equal(readModels(dir).images, 'agy');
  assert.deepEqual(writeModels(dir, {...m, chat: 'codex:gpt-6', quick: 'agy'}), [], 'any job, the lead included, may use any agent');
  assert.deepEqual([readModels(dir).chat, readModels(dir).quick], ['codex:gpt-6', 'agy']);
  assert.deepEqual(writeModels(dir, {...readModels(dir), quick: undefined}), []);
  assert.equal(readModels(dir).quick, undefined, 'quick unset = the chat\'s model');
  assert.ok(writeModels(dir, {...m, chat: '--dangerous'}).length > 0, 'a value never reads as a flag');
});

test('server: empty folder → setup checks → new channel → settings, keys, instructions, models', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'vp-ws-'));
  const srv = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), 'studio', '--workspace', ws, '--port', '0'], {env: {...process.env, PATH: `${join(process.execPath, '..')}`, GITHUB_PACKAGES_TOKEN: '', STUDIO_CLAUDE_BIN: '/nonexistent/claude'}, stdio: ['ignore', 'pipe', 'pipe']});
  try {
    const origin = await new Promise<string>((res, rej) => {
      const t = setTimeout(() => rej(new Error('server did not start')), 20000);
      let out = '';
      srv.stdout.on('data', (b) => { out += b; const m = /http:\/\/(?:localhost|127\.0\.0\.1):\d+/.exec(out); if (m) { clearTimeout(t); res(m[0]); } });
      srv.on('exit', (c) => { clearTimeout(t); rej(new Error(`server exited ${c}`)); });
    });
    const base = `${origin}/api`;
    const h = {'x-vp-studio': '1', 'content-type': 'application/json'};
    assert.deepEqual((await (await fetch(`${base}/workspace`)).json()).channels, []);
    const setup = await (await fetch(`${base}/setup`)).json();
    const claude = setup.checks.find((c: {id: string}) => c.id === 'claude');
    assert.equal(claude.ok, false);
    assert.match(claude.fix, /Install Claude Code/);
    assert.ok(setup.checks.find((c: {id: string}) => c.id === 'claude-login').required);
    assert.equal((await fetch(`${base}/channels`, {method: 'POST', headers: h, body: JSON.stringify({name: ''})})).status, 400);
    const made = await (await fetch(`${base}/channels`, {method: 'POST', headers: h, body: JSON.stringify({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en', 'es']})})).json();
    assert.equal(made.id, 'kitchenphysics');
    assert.ok(existsSync(join(ws, 'kitchenphysics/channel.yaml')));
    assert.match(readFileSync(join(ws, 'workspace.yaml'), 'utf8'), /kitchenphysics/);
    assert.equal((await fetch(`${base}/channels`, {method: 'POST', headers: h, body: JSON.stringify({name: 'Kitchen Physics', handle: '@kitchenphysics'})})).status, 409);
    const w = await (await fetch(`${base}/workspace`)).json();
    assert.equal(w.channels[0].name, 'Kitchen Physics');
    const ch = `${base}/channels/kitchenphysics`;
    const s = await (await fetch(`${ch}/settings`)).json();
    assert.equal(s.profile.handle, '@kitchenphysics');
    assert.match(s.instructions, /Engineering|Kitchen Physics/);
    assert.equal(s.models.chat, 'opus');
    const k = await (await fetch(`${ch}/keys/ELEVENLABS_API_KEY`, {method: 'PUT', headers: h, body: JSON.stringify({value: 'sk_top_secret'})})).json();
    assert.ok(k.keys.find((x: {name: string}) => x.name === 'ELEVENLABS_API_KEY').set);
    assert.ok(!JSON.stringify(await (await fetch(`${ch}/settings`)).json()).includes('sk_top_secret'));
    assert.equal((await fetch(`${ch}/keys/PATH`, {method: 'PUT', headers: h, body: '{"value":"x"}'})).status, 400);
    assert.equal((await fetch(`${ch}/instructions`, {method: 'PUT', headers: h, body: JSON.stringify({text: '# Rules\n- Never say smash that'})})).status, 200);
    assert.match(readFileSync(join(ws, 'kitchenphysics/CLAUDE.md'), 'utf8'), /smash that/);
    const prof = {...s.profile, audience: {...s.profile.audience, niche: 'cooking science'}};
    assert.equal((await fetch(`${ch}/profile`, {method: 'PUT', headers: h, body: JSON.stringify(prof)})).status, 200);
    assert.equal((await fetch(`${ch}/profile`, {method: 'PUT', headers: h, body: JSON.stringify({...prof, baseLanguage: 'fr'})})).status, 400);
    assert.equal((await fetch(`${ch}/models`, {method: 'PUT', headers: h, body: JSON.stringify({...s.models, story: 'sonnet'})})).status, 200);
    assert.equal((await fetch(`${ch}/models`, {method: 'PUT', headers: h, body: JSON.stringify({...s.models, images: 'dall-e'})})).status, 400);
    // A new video starts from its first message; without Claude it is refused, and the folder still names the video.
    const nv = await fetch(`${ch}/videos`, {method: 'POST', headers: h, body: JSON.stringify({text: 'Why do bridges sing in the wind?'})});
    assert.match((await nv.json()).warning, /Claude/);
    assert.ok(existsSync(join(ws, 'kitchenphysics/videos/why-do-bridges-sing-in-the-wind/brief.md')));
    const v = await (await fetch(`${ch}/videos/why-do-bridges-sing-in-the-wind`)).json();
    assert.equal(v.title, 'Why do bridges sing in the wind?');
    assert.equal(v.steps[0].state, 'done');
    assert.equal(v.steps[1].state, 'now');
    const an = await (await fetch(`${ch}/analytics`)).json();
    assert.ok(an.videos.some((x: {slug: string}) => x.slug === 'why-do-bridges-sing-in-the-wind'));
    assert.equal(an.totals.spentThisMonthUsd, 0);
  } finally { srv.kill(); }
});
