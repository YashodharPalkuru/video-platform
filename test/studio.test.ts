// Studio app: review contract (approvals/comments), step state from files, workspace discovery, Claude command, server.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decisionState, fingerprint, readComments} from '../src/studio/review';
import {STEPS, fillPath} from '../src/studio/steps';
import {approvalBlock, expand, loadChannelAt, safePath, videoState} from '../src/studio/state';
import {discover} from '../src/studio/workspace';
import {claudeArgs, claudeEnv, claudePrompt, readStreamLine} from '../src/studio/claude';

const repo = fileURLToPath(new URL('../', import.meta.url));
const scratch = () => {
  const ws = mkdtempSync(join(tmpdir(), 'studio-ws-'));
  cpSync(join(repo, 'examples/minimal'), join(ws, 'chan'), {recursive: true});
  writeFileSync(join(ws, 'chan/package.json'), '{"type":"module"}');
  return ws;
};

test('decision goes stale when the thing changes', () => {
  assert.equal(decisionState(undefined, 'a'), 'none');
  assert.equal(decisionState({status: 'approved', at: '', by: 'o', fingerprint: 'a'}, 'a'), 'approved');
  assert.equal(decisionState({status: 'approved', at: '', by: 'o', fingerprint: 'a'}, 'b'), 'stale');
  assert.equal(decisionState({status: 'changes', at: '', by: 'o'}, 'b'), 'changes');
});

test('fingerprint follows file content', () => {
  const d = mkdtempSync(join(tmpdir(), 'fp-'));
  writeFileSync(join(d, 'a.md'), 'one');
  const one = fingerprint([join(d, 'a.md')]);
  writeFileSync(join(d, 'a.md'), 'two');
  assert.notEqual(fingerprint([join(d, 'a.md')]), one);
  rmSync(d, {recursive: true});
});

test('step paths: templates, globs, safe paths', () => {
  assert.equal(fillPath('{out}/{slug}/{lang}/x.png', {videos: 'v', out: 'o', public: 'p', slug: 's', lang: 'en'}), 'o/s/en/x.png');
  assert.throws(() => fillPath('{lang}', {videos: 'v', out: 'o', public: 'p', slug: 's'}));
  assert.deepEqual(STEPS.map((s) => s.id), ['topic', 'research', 'script', 'claims', 'media', 'voice', 'visuals', 'thumbnail', 'localize', 'stills', 'watch', 'render', 'check', 'publish']);
  for (const s of STEPS) assert.ok(s.runner === 'claude' ? s.skill && existsSync(join(repo, 'skills', s.skill, 'SKILL.md')) : s.vp?.length, `${s.id}: skill or vp command`);
  const ws = scratch();
  assert.deepEqual(expand(join(ws, 'chan'), 'videos/hello/*.json'), ['videos/hello/claims.json', 'videos/hello/storyboard.json']);
  assert.equal(safePath(ws, '../etc/passwd'), null);
  assert.equal(safePath(ws, 'chan/.env'), null);
  assert.ok(safePath(ws, 'chan/videos/hello/storyboard.json'));
  rmSync(ws, {recursive: true});
});

test('video state reads steps and scenes from the channel files', () => {
  const ws = scratch();
  const root = join(ws, 'chan');
  const v = videoState(root, loadChannelAt(root), 'hello');
  assert.equal(v.hasStoryboard, true);
  assert.deepEqual(v.langs, ['en', 'es']);
  assert.equal(v.steps.find((s) => s.id === 'visuals')!.status, 'review');
  assert.equal(v.steps.find((s) => s.id === 'topic')!.status, 'todo');
  assert.ok(v.scenes.length > 0);
  assert.ok(!Object.values(v.scenes[0].narration).some((t) => /\{#|\{q:/.test(t)), 'narration shown without markers or quantity tokens');
  rmSync(ws, {recursive: true});
});

test('workspace discovery finds platform and channel side by side', () => {
  const ws = scratch();
  symlinkSync(repo, join(ws, 'video-platform'));
  const w = discover(ws);
  assert.equal(w.platform, 'video-platform');
  assert.deepEqual(w.channels, ['chan']);
  rmSync(ws, {recursive: true});
});

test('Claude run: prompt carries open comments and the rules; env drops API keys; stream lines parse', () => {
  const p = claudePrompt({step: {id: 'script', name: 'Script', skill: 'video-script', gate: 'g'}, slug: 'hello', videosDir: 'videos', runId: 'r1', langs: ['en'],
    comments: [{id: 'c1', at: '', by: 'o', step: 'script', text: 'Shorter hook', status: 'open'}, {id: 'c2', at: '', by: 'o', step: 'voice', text: 'not mine', status: 'open'}]});
  assert.match(p, /video-script skill/);
  assert.match(p, /\[c1\]: Shorter hook/);
  assert.doesNotMatch(p, /not mine/);
  assert.match(p, /Never set "resolved"/);
  const args = claudeArgs({prompt: p, addDirs: ['/a'], pluginDir: '/a', resume: 's1', promptsFlag: true});
  assert.ok(!args.includes('--bare'), 'bare mode would need an API key');
  assert.deepEqual(args.slice(args.indexOf('--resume'), args.indexOf('--resume') + 2), ['--resume', 's1']);
  assert.ok(args.includes('--permission-prompts'));
  const env = claudeEnv({ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', PATH: '/bin'});
  assert.deepEqual(Object.keys(env), ['PATH']);
  assert.equal(claudeEnv({ANTHROPIC_API_KEY: 'k', STUDIO_CLAUDE_API_KEY: '1'}).ANTHROPIC_API_KEY, 'k');
  assert.equal(readStreamLine('{"type":"system","subtype":"init","session_id":"abc"}').session, 'abc');
  assert.deepEqual(readStreamLine('{"type":"result","result":"ok","total_cost_usd":0.1,"session_id":"abc","is_error":false}'), {result: 'ok', costUsd: 0.1, session: 'abc', error: false, log: undefined});
});

test('render and check steps carry the latest render\'s visual standard result; a failing one blocks approval', async () => {
  const ws = scratch();
  const root = join(ws, 'chan');
  const ch = loadChannelAt(root);
  const step = () => videoState(root, ch, 'hello').steps.find((s) => s.id === 'render')!;
  assert.equal(step().standard, undefined, 'no render yet: nothing to show');
  const dir = join(root, ch.paths.out, 'hello', 'en');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'render.json'), JSON.stringify({mode: 'final', standard: '1.1', ok: true, fails: []}));
  assert.equal(step().standard!.ok, true);
  assert.equal(approvalBlock(step()), null);
  await new Promise((r) => setTimeout(r, 20));
  writeFileSync(join(dir, 'render-draft.json'), JSON.stringify({mode: 'draft', standard: '1.1', ok: false, fails: ['narration 184 wpm > 160']}));
  const s = step();
  assert.equal(s.standard!.ok, false, 'the newer (draft) render counts');
  assert.deepEqual(s.standard!.results[0].fails, ['narration 184 wpm > 160']);
  assert.match(approvalBlock(s)!, /en: narration 184 wpm > 160/);
  assert.equal(videoState(root, ch, 'hello').steps.find((x) => x.id === 'check')!.standard!.ok, false);
  assert.equal(videoState(root, ch, 'hello').steps.find((x) => x.id === 'script')!.standard, undefined);
  rmSync(ws, {recursive: true});
});

test('server: reads a workspace, refuses writes without its header, records decisions and comments', async () => {
  const ws = scratch();
  writeFileSync(join(ws, 'workspace.yaml'), 'version: 1\nchannels: [chan]\n');
  const port = 4400 + Math.floor(Math.random() * 500);
  const srv = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), 'studio', '--workspace', ws, '--port', String(port)], {env: {...process.env, PATH: '/nonexistent'}, stdio: ['ignore', 'pipe', 'pipe']});
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('server did not start')), 20000);
      srv.stdout.on('data', (b) => { if (String(b).includes('vp studio:')) { clearTimeout(t); res(); } });
      srv.on('exit', (c) => { clearTimeout(t); rej(new Error(`server exited ${c}`)); });
    });
    const base = `http://127.0.0.1:${port}/api`;
    const w = await (await fetch(`${base}/workspace`)).json();
    assert.equal(w.channels[0].id, 'chan');
    assert.equal(w.channels[0].videos[0].slug, 'hello');
    const vurl = `${base}/channels/chan/videos/hello`;
    assert.equal((await fetch(`${vurl}/comments`, {method: 'POST', body: '{"text":"x"}'})).status, 403);
    const h = {'x-vp-studio': '1', 'content-type': 'application/json'};
    assert.equal((await fetch(`${vurl}/comments`, {method: 'POST', headers: h, body: JSON.stringify({text: 'Hook is slow', step: 'script'})})).status, 200);
    assert.equal(readComments(join(ws, 'chan/videos/hello/comments.json')).comments[0].text, 'Hook is slow');
    const r = await (await fetch(`${vurl}/decision`, {method: 'POST', headers: h, body: JSON.stringify({kind: 'scene', id: (await (await fetch(vurl)).json()).scenes[0].id, status: 'approved'})})).json();
    assert.equal(r.video.scenes[0].status, 'approved');
    assert.ok(JSON.parse(readFileSync(join(ws, 'chan/videos/hello/approvals.json'), 'utf8')).scenes);
    assert.equal((await fetch(`${base}/channels/chan/file?path=.env`)).status, 403);
    // DNS rebinding guard: another Host name is refused (fetch can't set Host, so use http.get).
    const {get} = await import('node:http');
    const code = await new Promise<number>((res) => get({host: '127.0.0.1', port, path: '/api/workspace', headers: {host: 'evil.example'}}, (r) => { r.resume(); res(r.statusCode!); }));
    assert.equal(code, 403);
    const run = await fetch(`${vurl}/runs`, {method: 'POST', headers: h, body: JSON.stringify({step: 'script'})});
    assert.equal(run.status, 409, 'no claude on PATH: refused with a reason');
    // A vp step runs through the platform job queue: a one-job queue under <out>/queue with origin studio.
    const claims = (await (await fetch(`${vurl}/runs`, {method: 'POST', headers: h, body: JSON.stringify({step: 'claims'})})).json()).run;
    let st = claims;
    for (let i = 0; i < 100 && (st.status === 'queued' || st.status === 'running'); i++) { await new Promise((r) => setTimeout(r, 200)); st = await (await fetch(`${base}/runs/${claims.id}`)).json(); }
    assert.ok(['done', 'failed'].includes(st.status), `run finished (${st.status})`);
    assert.equal(st.command, 'vp check hello --script --report');
    const q = JSON.parse(readFileSync(join(ws, 'chan/out/queue', claims.id, 'queue.json'), 'utf8'));
    assert.equal(q.origin.by, 'studio');
    assert.equal(q.jobs[0].slot, 'light');
    assert.equal(q.jobs[0].args[0], '@studio-vp', "the fact check runs with the studio's own vp, not the channel's pin");
    assert.ok(st.log.some((l: string) => /script fact check|no script/.test(l)), `script mode ran: ${st.log.slice(-3).join(' | ')}`);
    assert.ok(st.log.length > 0, 'log read from the queue job log');
    assert.equal((await (await fetch(vurl)).json()).runs[0].id, claims.id, 'run history comes from the queue folder');
    // A render below the visual standard can't be approved (the UI disables the button; the server refuses too).
    mkdirSync(join(ws, 'chan/out/hello/en'), {recursive: true});
    writeFileSync(join(ws, 'chan/out/hello/en/render-draft.json'), JSON.stringify({mode: 'draft', standard: '1.1', ok: false, fails: ['still 4.4s > 1.5s']}));
    const blocked = await fetch(`${vurl}/decision`, {method: 'POST', headers: h, body: JSON.stringify({kind: 'step', id: 'render', status: 'approved'})});
    assert.equal(blocked.status, 409);
    assert.match((await blocked.json()).error, /below the visual standard: en: still 4.4s > 1.5s/);
    assert.equal((await fetch(`${vurl}/decision`, {method: 'POST', headers: h, body: JSON.stringify({kind: 'step', id: 'render', status: 'changes', note: 'fix pace'})})).status, 200, 'asking for changes still works');
    const panels = (await (await fetch(vurl)).json()).panels;
    assert.ok(panels.some((p: any) => p.ext === 'files'));
    const view = await (await fetch(`${vurl}/panels/files/files`)).json();
    assert.equal(view.sections[0].kind, 'stats');
  } finally {
    srv.kill();
    rmSync(ws, {recursive: true});
  }
});

test('studio approvals become claims sign-offs; hand-written sign-offs are kept', async () => {
  const {syncSignoffs, STUDIO_SIGNOFF_NOTE} = await import('../src/studio/review');
  const hand = {research: {by: 'Ana', date: '2026-12-01'}};
  const a = syncSignoffs(hand, [{step: 'topic', by: 'owner', at: '2026-12-12T01:00:00Z'}, {step: 'research', by: 'owner', at: '2026-12-12T01:00:00Z'}, {step: 'localize', by: 'owner', at: '2026-12-12T01:00:00Z'}, {step: 'visuals', by: 'owner', at: '2026-12-12T01:00:00Z'}], ['en', 'es'], 'en');
  assert.deepEqual(Object.keys(a).sort(), ['research', 'storyboard', 'topic', 'translation-es']);
  assert.equal(a.research.by, 'Ana', 'a sign-off written by hand is not replaced');
  assert.deepEqual(a.topic, {by: 'owner', date: '2026-12-12', note: STUDIO_SIGNOFF_NOTE});
  const b = syncSignoffs(a, [{step: 'visuals', by: 'owner', at: '2026-12-12T02:00:00Z'}], ['en', 'es'], 'en');
  assert.deepEqual(Object.keys(b).sort(), ['research', 'storyboard'], 'un-approved steps lose only the studio sign-off');
});

test('fingerprint ignores review keys (storyboard approved, claims signoff), so approving does not make a step stale', async () => {
  const {fingerprint} = await import('../src/studio/review');
  const {mkdtempSync, writeFileSync} = await import('node:fs');
  const {join} = await import('node:path');
  const {tmpdir} = await import('node:os');
  const d = mkdtempSync(join(tmpdir(), 'fp-')); const f = join(d, 'claims.json');
  writeFileSync(f, JSON.stringify({story: 'x', claims: []}));
  const before = fingerprint([f]);
  writeFileSync(f, JSON.stringify({story: 'x', claims: [], signoff: {topic: {by: 'a', date: '2026-12-12'}}}));
  assert.equal(fingerprint([f]), before);
  writeFileSync(f, JSON.stringify({story: 'x', claims: [{id: 'C1'}]}));
  assert.notEqual(fingerprint([f]), before);
});

test('claims scene links (written by Visuals) do not change the fingerprint', () => {
  const d = mkdtempSync(join(tmpdir(), 'fp-claims-'));
  const f = join(d, 'claims.json');
  writeFileSync(f, JSON.stringify({claims: [{id: 'c1', text: 'x', status: 'verified'}]}));
  const before = fingerprint([f]);
  writeFileSync(f, JSON.stringify({claims: [{id: 'c1', text: 'x', status: 'verified', scenes: ['s1', 's2']}], signoff: {research: {by: 'o', date: 'd'}}}));
  assert.equal(fingerprint([f]), before);
  writeFileSync(f, JSON.stringify({claims: [{id: 'c1', text: 'y', status: 'verified'}]}));
  assert.notEqual(fingerprint([f]), before);
  rmSync(d, {recursive: true});
});

test('a step changes when its content changes, not when a later step touches its file (no Research -> Script cascade)', () => {
  const ws = scratch();
  const root = join(ws, 'chan');
  const ch = loadChannelAt(root);
  const slug = 'hello';
  const vdir = join(root, ch.paths.videos, slug);
  writeFileSync(join(vdir, 'research.md'), '# notes');
  writeFileSync(join(vdir, 'claims.json'), JSON.stringify({story: slug, claims: [{id: 'c1', text: 'x', scenes: []}]}));
  const t0 = videoState(root, ch, slug).steps.find((s) => s.id === 'research')!.updated!;
  // Visuals adds scene links a little later: same content as far as Research goes.
  const later = new Date(Date.now() + 5000);
  writeFileSync(join(vdir, 'claims.json'), JSON.stringify({story: slug, claims: [{id: 'c1', text: 'x', scenes: ['s1']}]}));
  utimesSync(join(vdir, 'claims.json'), later, later);
  assert.equal(videoState(root, ch, slug).steps.find((s) => s.id === 'research')!.updated, t0);
  // A real edit moves it.
  writeFileSync(join(vdir, 'claims.json'), JSON.stringify({story: slug, claims: [{id: 'c1', text: 'changed', scenes: ['s1']}]}));
  utimesSync(join(vdir, 'claims.json'), later, later);
  assert.ok(videoState(root, ch, slug).steps.find((s) => s.id === 'research')!.updated! > t0);
  rmSync(ws, {recursive: true});
});

test('Localize gate: a language missing from storyboard.json fails and sends Localize back (Voice would read English)', () => {
  const ws = scratch();
  const root = join(ws, 'chan');
  const ch = loadChannelAt(root);
  const gate = () => videoState(root, ch, 'hello').steps.find((s) => s.id === 'localize')!.checks?.[0];
  assert.equal(gate()?.ok, true, JSON.stringify(gate()));
  const p = join(root, 'videos/hello/storyboard.json');
  const sb = JSON.parse(readFileSync(p, 'utf8'));
  delete sb.scenes[0].narration.es;
  writeFileSync(p, JSON.stringify(sb));
  const g = gate()!;
  assert.equal(g.ok, false);
  assert.match(g.fails[0], /^es: no narration in storyboard\.json for 1 of/);
  assert.equal(g.fix?.step, 'localize');
  rmSync(ws, {recursive: true});
});

test('fingerprint of storyboard.json ignores other languages (Localize writing hi/te must not make Visuals look changed)', () => {
  const d = mkdtempSync(join(tmpdir(), 'fp-'));
  const f = join(d, 'storyboard.json');
  const sb = {meta: {slug: 'x', base: 'en', langs: ['en'], title: {en: 'T'}}, scenes: [{id: 'a', narration: {en: 'Hi'}, text: {k: {en: 'K'}}}]};
  writeFileSync(f, JSON.stringify(sb));
  const one = fingerprint([f]);
  writeFileSync(f, JSON.stringify({meta: {...sb.meta, langs: ['en', 'hi'], title: {en: 'T', hi: 'टी'}}, scenes: [{id: 'a', narration: {en: 'Hi', hi: 'नमस्ते'}, text: {k: {en: 'K', hi: 'के'}}}]}));
  assert.equal(fingerprint([f]), one);
  writeFileSync(f, JSON.stringify({...sb, scenes: [{id: 'a', narration: {en: 'Hello'}, text: {k: {en: 'K'}}}]}));
  assert.notEqual(fingerprint([f]), one);
  rmSync(d, {recursive: true});
});

test('fingerprint of claims.json ignores exempt (Visuals marks worked examples; Research did not change)', () => {
  const d = mkdtempSync(join(tmpdir(), 'fp-'));
  const f = join(d, 'claims.json');
  writeFileSync(f, JSON.stringify({claims: [{id: 'C1', value: 31}]}));
  const one = fingerprint([f]);
  writeFileSync(f, JSON.stringify({claims: [{id: 'C1', value: 31}], exempt: [{scene: 'mech-07', value: 7, reason: 'worked example'}]}));
  assert.equal(fingerprint([f]), one);
  rmSync(d, {recursive: true});
});
