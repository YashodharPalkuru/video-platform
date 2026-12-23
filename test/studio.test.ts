// Studio app (chat-first): Claude's answer format, the step rail from files, shot lists, voice timing, the server.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {discover} from '../src/studio/workspace';
import {claudeArgs, claudeEnv, readStreamLine} from '../src/studio/claude';
import {directorPrompt, parseDirector, pickMessage, safeRel} from '../src/studio/director';
import {explainerFiles} from '../src/explainer/files';
import {auditLine, auditorBrief, median, panelScores, sampleEvery, scoresOf} from '../src/explainer/audit';
import {chatStepOf, downstreamOf, holdAt, jobStep, narrationKey, railLine, STEP_FROM, stepViews, withRunning} from '../src/explainer/progress';
import {notMadeYet} from '../src/explainer/check';
import {ShotList, shotProblems} from '../src/explainer/shots';
import {shotTimes} from '../src/explainer/timing';
import {safePath, videoTitle} from '../src/studio/channels';
import {explainerGate, isExplainer} from '../src/explainer/gate';

const repo = fileURLToPath(new URL('../', import.meta.url));
const scratch = () => {
  const ws = mkdtempSync(join(tmpdir(), 'studio-ws-'));
  cpSync(join(repo, 'examples/minimal'), join(ws, 'chan'), {recursive: true});
  writeFileSync(join(ws, 'chan/package.json'), '{"type":"module"}');
  return ws;
};

test('Claude\'s answer: text plus pick, show and publish blocks; a malformed block stays as text', () => {
  const a = [
    'Three ways to tell it. I would open on the heat.',
    '```pick',
    JSON.stringify({step: 'story', question: 'Which story?', options: [
      {id: 'a', title: 'Hotter than the metal', body: 'Open on 1,700 °C', recommended: true},
      {title: 'The holes', image: 'images/a.png'},
      {title: 'Bad path', image: '/etc/passwd', voice: 'nPczCjzI2devNBz1zQrb'},
    ]}),
    '```',
    '```show',
    JSON.stringify({items: [{path: '../../out/x/sheet.png', caption: 'Sheet', kind: 'image'}, {path: '../../../../etc/hosts'}]}),
    '```',
    '```pick',
    '{not json',
    '```',
  ].join('\n');
  const r = parseDirector(a);
  assert.match(r.text, /^Three ways/);
  assert.match(r.text, /\{not json/, 'a broken block is shown as it was');
  assert.equal(r.blocks.length, 2);
  const p = r.blocks[0];
  assert.ok(p.kind === 'pick');
  assert.equal(p.step, 'story');
  assert.deepEqual(p.options.map((o) => o.id), ['a', 'b', 'c']);
  assert.equal(p.options[0].recommended, true);
  assert.equal(p.options[1].image, 'images/a.png');
  assert.equal(p.options[2].image, undefined, 'absolute paths are dropped');
  assert.equal(p.options[2].voice, 'nPczCjzI2devNBz1zQrb');
  const s = r.blocks[1];
  assert.ok(s.kind === 'show');
  assert.deepEqual(s.items.map((i) => i.path), ['../../out/x/sheet.png']);
  assert.equal(safeRel('../../../x'), undefined);
  assert.equal(pickMessage('story', p.options[0]), 'Picked: Hotter than the metal (story).');
  const pub = parseDirector('```publish\n{"title":"Why turbine blades don\'t melt","description":"d","tags":["engineering"],"thumbnails":["publish/t1.png","/x"],"schedule":"2026-12-20T17:00:00Z"}\n```').blocks[0];
  assert.ok(pub.kind === 'publish');
  assert.deepEqual(pub.thumbnails, ['publish/t1.png']);
  assert.equal(pub.schedule, '2026-12-20T17:00:00Z');
});

test('the first message carries the rules; later ones only the owner\'s words', () => {
  const base = {slug: 'turbine', videosDir: 'videos', outDir: 'out', platform: '/p', vp: 'vp', now: '2026-12-15 09:00', files: []};
  const first = directorPrompt({...base, text: 'Why do turbine blades not melt?', first: true});
  assert.match(first, /\/p\/skills\/video-explainer\/SKILL\.md/);
  assert.match(first, /never edit picks\.json/i);
  assert.match(first, /Why do turbine blades not melt\?/);
  const later = directorPrompt({...base, text: 'Slower at the reveal', first: false, about: '0:42', files: ['story.md']});
  assert.match(later, /^\[at 0:42\] Slower at the reveal/);
  assert.doesNotMatch(later, /SKILL/);
});

test('step rail: done from files, the first missing step is now, review only on the owner\'s approval', () => {
  const f = explainerFiles('videos', 'out', 'v', 'en');
  const files = new Set([f.brief, f.facts, f.story]);
  const read = (k: string) => (k === 'picks' ? JSON.stringify({story: {title: 'Hotter than the metal'}}) : k === 'facts' ? '1. a\n2. b\n' : undefined);
  const v = stepViews(f, (p) => files.has(p), read);
  assert.deepEqual(v.slice(0, 5).map((s) => s.state), ['done', 'done', 'done', 'done', 'now']);
  assert.equal(v[1].detail, '2 sourced');
  assert.equal(v[3].detail, 'Hotter than the metal');
  assert.ok(v.slice(5).every((s) => s.state === 'later'));
  const shots = JSON.stringify({shots: [{id: '1', line: 'a', image: 'images/a.png'}, {id: '2', line: 'b', image: 'images/a.png', reveal: {image: 'images/b.png'}}]});
  const all = new Set([f.brief, f.facts, f.story, f.shots, f.voice, f.times, f.look, f.music, `${f.dir}/images/a.png`, f.draft]);
  const v2 = stepViews(f, (p) => all.has(p), (k) => (k === 'shots' ? shots : undefined));
  assert.equal(v2.find((s) => s.id === 'images')!.detail, '1 of 2 images');
  assert.equal(v2.find((s) => s.id === 'images')!.state, 'now');
});

test('going back: a changed script makes the voice out of date, a story newer than the shots redoes the shots', () => {
  const f = explainerFiles('videos', 'out', 'v', 'en');
  const all = new Set([f.brief, f.facts, f.story, f.shots, f.voice, f.times, f.look, f.music]);
  const shots = (lines: string[]) => JSON.stringify({shots: lines.map((line, i) => ({id: String(i + 1), line}))});
  const made = (text: string) => JSON.stringify({voice: 'x', chars: text.length, script: narrationKey(text)});
  const rail = (sh: string, vj: string, age?: (p: string) => number) => stepViews(f, (p) => all.has(p), (k) => (k === 'shots' ? sh : k === 'voiceJson' ? vj : undefined), age);
  const ok = rail(shots(['A short line.', 'Another.']), made('A short line. Another.'));
  assert.equal(ok.find((s) => s.id === 'voice')!.state, 'done');
  assert.equal(ok.find((s) => s.id === 'images')!.state, 'now');
  const longer = rail(shots(['A short line.', 'Another.', 'Three more minutes of story.']), made('A short line. Another.'));
  const v = longer.find((s) => s.id === 'voice')!;
  assert.equal(v.state, 'now');
  assert.equal(v.stale, true);
  assert.match(v.detail!, /make the voice again/);
  // an old voice.json (no fingerprint): the length tells
  assert.equal(rail(shots(['Changed words here.']), JSON.stringify({voice: 'x', chars: 5})).find((s) => s.id === 'voice')!.state, 'now');
  // the story rewritten after the shots: shots (and so the voice) are the step again
  const back = rail(shots(['A short line.', 'Another.']), made('A short line. Another.'), (p) => (p === f.story ? 50_000 : 10_000));
  assert.equal(back.find((s) => s.id === 'shots')!.state, 'now');
  assert.equal(back.find((s) => s.id === 'voice')!.stale, true);
  // a build older than the voice is out of date; the rail line names what to do again
  all.add(f.draft);
  const built = rail(shots(['A short line.', 'Another.']), made('A short line. Another.'), (p) => (p === f.voice ? 90_000 : 10_000));
  assert.equal(built.find((s) => s.id === 'build')!.stale, true);
  assert.match(railLine(longer), /^Step now: Voice \(The script changed: make the voice again\)\. Out of date, do again in order: Voice\.$/);
});

test('shot list: schema, problems, and voice timing finds each line in order', () => {
  const list = ShotList.parse({shots: [{id: '1', line: 'Air at 1,700 degrees.', image: 'images/a.png'}, {id: '2', line: 'The metal melts at 1,300.', image: 'grid'}]});
  assert.deepEqual(shotProblems(list, () => false), ['shot 1: images/a.png does not exist yet']);
  assert.throws(() => ShotList.parse({shots: [{id: '1', line: 'x', tags: [{text: 'tiny', x: 0.5, y: 0.5, size: 20}]}]}), /size/);
  const text = 'Air at 1,700 degrees. The metal melts at 1,300.';
  const al = {characters: [...text], character_start_times_seconds: [...text].map((_c, i) => i * 0.05), character_end_times_seconds: [...text].map((_c, i) => i * 0.05 + 0.05)};
  const t = shotTimes(al, list.shots);
  assert.deepEqual(t[0], ['1', 0, 1.05]);
  assert.equal(t[1][0], '2');
  assert.ok(t[1][1] > t[0][2]);
  assert.throws(() => shotTimes(al, [{id: 'x', line: 'Not spoken'}]), /not in the spoken text/);
});

test('workspace discovery finds platform and channel side by side; files stay inside the channel', () => {
  const ws = scratch();
  symlinkSync(repo, join(ws, 'video-platform'));
  const w = discover(ws);
  assert.equal(w.platform, 'video-platform');
  assert.deepEqual(w.channels, ['chan']);
  const root = join(ws, 'chan');
  assert.equal(safePath(root, '../x'), null);
  assert.equal(safePath(root, '.env'), null);
  assert.ok(safePath(root, 'videos/hello/brief.md'));
  mkdirSync(join(root, 'videos/new-one'), {recursive: true});
  assert.equal(videoTitle(join(root, 'videos/new-one'), 'new-one'), 'New one');
  writeFileSync(join(root, 'videos/new-one/brief.md'), '# Why bridges sing\n');
  assert.equal(videoTitle(join(root, 'videos/new-one'), 'new-one'), 'Why bridges sing');
  rmSync(ws, {recursive: true});
});

test('Claude command: resumes the video\'s session; env drops API keys; stream lines parse', () => {
  const args = claudeArgs({prompt: 'p', addDirs: ['/a'], resume: 's1', promptsFlag: true});
  assert.ok(!args.includes('--bare'), 'bare mode would need an API key');
  assert.deepEqual(args.slice(args.indexOf('--resume'), args.indexOf('--resume') + 2), ['--resume', 's1']);
  const env = claudeEnv({ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', PATH: '/bin'});
  assert.deepEqual(Object.keys(env), ['PATH']);
  assert.equal(readStreamLine('{"type":"system","subtype":"init","session_id":"abc"}').session, 'abc');
});

test('server: a video\'s view, a pick recorded (picks.json + card), writes need the header, no Claude = a clear note', async () => {
  const ws = scratch();
  writeFileSync(join(ws, 'workspace.yaml'), 'version: 1\nchannels: [chan]\n');
  const root = join(ws, 'chan');
  mkdirSync(join(root, 'videos/turbine'), {recursive: true});
  writeFileSync(join(root, 'videos/turbine/brief.md'), '# Why turbine blades don\'t melt\n');
  const chatFile = join(root, 'out/studio/chat/turbine.json');
  mkdirSync(join(root, 'out/studio/chat'), {recursive: true});
  writeFileSync(chatFile, JSON.stringify({version: 2, slug: 'turbine', messages: [
    {id: 'm1', at: new Date().toISOString(), role: 'you', text: 'Why do turbine blades not melt?', status: 'done'},
    {id: 'm2', at: new Date().toISOString(), role: 'claude', text: 'Three stories.', status: 'done', blocks: [{kind: 'pick', step: 'story', options: [{id: 'a', title: 'Hotter than the metal', recommended: true}, {id: 'b', title: 'The holes'}]}]},
  ]}));
  const port = 4400 + Math.floor(Math.random() * 500);
  const srv = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), 'studio', '--workspace', ws, '--port', String(port)], {env: {...process.env, STUDIO_CLAUDE_BIN: '/nonexistent/claude'}, stdio: ['ignore', 'pipe', 'pipe']});
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('server did not start')), 20000);
      srv.stdout.on('data', (b) => { if (String(b).includes('vp studio:')) { clearTimeout(t); res(); } });
      srv.on('exit', (c) => { clearTimeout(t); rej(new Error(`server exited ${c}`)); });
    });
    const base = `http://127.0.0.1:${port}/api`;
    const w = await (await fetch(`${base}/workspace`)).json();
    const v0 = w.channels[0].videos.find((x: {slug: string}) => x.slug === 'turbine');
    assert.equal(v0.title, 'Why turbine blades don\'t melt');
    assert.equal(v0.waiting, true, 'a pick is waiting for the owner');
    const vurl = `${base}/channels/chan/videos/turbine`;
    const v = await (await fetch(vurl)).json();
    assert.equal(v.steps[0].state, 'done');
    assert.equal(v.chat.messages.length, 2);
    assert.equal((await fetch(`${vurl}/pick`, {method: 'POST', body: '{}'})).status, 403);
    const h = {'x-vp-studio': '1', 'content-type': 'application/json'};
    const r = await fetch(`${vurl}/pick`, {method: 'POST', headers: h, body: JSON.stringify({message: 'm2', block: 0, option: 'a'})});
    assert.equal(r.status, 409, 'recorded, but Claude is not installed');
    assert.equal(JSON.parse(readFileSync(join(root, 'videos/turbine/picks.json'), 'utf8')).story.title, 'Hotter than the metal');
    assert.equal(JSON.parse(readFileSync(chatFile, 'utf8')).messages[1].blocks[0].picked, 'a');
    assert.equal((await fetch(`${vurl}/pick`, {method: 'POST', headers: h, body: JSON.stringify({message: 'm2', block: 0, option: 'b'})})).status, 409, 'one pick per card');
    assert.equal((await fetch(`${base}/channels/chan/file?path=.env`)).status, 403);
    assert.equal((await fetch(`${base}/channels/chan/file?path=videos/turbine/brief.md`)).status, 200);
    assert.equal((await fetch(`${vurl}/tools/nope`, {method: 'POST', headers: h, body: '{}'})).status, 404);
    assert.ok(!existsSync(join(root, 'videos/turbine/publish/pack.md')));
  } finally { srv.kill(); rmSync(ws, {recursive: true, force: true}); }
});

test('explainer upload gate: sourced facts, a valid shot list, the owner\'s approved review', () => {
  const d = mkdtempSync(join(tmpdir(), 'gate-'));
  writeFileSync(join(d, 'shots.json'), JSON.stringify({shots: [{id: '1', line: 'a', image: 'grid'}]}));
  assert.ok(isExplainer(d));
  const g = explainerGate(d);
  assert.ok(g.some((x) => /facts\.md/.test(x)) && g.some((x) => /not approved/.test(x)));
  writeFileSync(join(d, 'facts.md'), '1. Hot. https://example.org/a\n');
  writeFileSync(join(d, 'picks.json'), JSON.stringify({review: {title: 'Approve as is'}}));
  assert.deepEqual(explainerGate(d), []);
  writeFileSync(join(d, 'storyboard.json'), '{}');
  assert.ok(!isExplainer(d), 'a storyboard video keeps the storyboard gates');
  rmSync(d, {recursive: true});
});

test('the rail stays on the step the chat is on: a card waiting for a pick, or Claude still answering one', () => {
  const card = (step: string, picked?: string) => ({role: 'claude', status: 'done', blocks: [{kind: 'pick', step, ...(picked ? {picked} : {})}]});
  assert.equal(chatStepOf([card('images')]), 'images');
  assert.equal(chatStepOf([card('images', 'a'), {role: 'you'}, {role: 'claude', status: 'thinking'}]), 'images');
  assert.equal(chatStepOf([card('images', 'a'), {role: 'you'}, {role: 'claude', status: 'done'}]), undefined, 'answered: the files decide');
  assert.equal(chatStepOf([card('images'), {role: 'studio', round: 2}]), undefined);
  const steps = ['images', 'build', 'review'].map((id, k) => ({id, name: id, kind: 'auto' as const, state: (['done', 'now', 'later'] as const)[k], from: []}));
  const held = holdAt(steps, 'images');
  assert.deepEqual(held.map((s) => s.state), ['now', 'later', 'later']);
  assert.equal(held[0].detail, 'In the chat now');
  assert.deepEqual(holdAt(steps, 'review').map((s) => s.state), ['done', 'now', 'later'], 'a later card never moves the rail forward');
});

test('run block: a known long step becomes a run block; anything else stays as text', async () => {
  const {parseDirector} = await import('../src/studio/director');
  const a = parseDirector('Building.\n```run\n{"tool": "build"}\n```');
  assert.deepEqual(a.blocks, [{kind: 'run', tool: 'build'}]);
  assert.equal(a.text, 'Building.');
  assert.deepEqual(parseDirector('```run\n{"tool": "images", "only": "3,4"}\n```').blocks, [{kind: 'run', tool: 'images', only: '3,4'}]);
  const bad = parseDirector('```run\n{"tool": "voice"}\n```');
  assert.equal(bad.blocks.length, 0, 'paid voice is the owner\'s click, never a run block');
  assert.match(bad.text, /voice/);
});

test('soundtrack: its own step after the look; a soundtrack newer than the build makes the build out of date', () => {
  const f = explainerFiles('videos', 'out', 'v', 'en');
  const all = new Set([f.brief, f.facts, f.story, f.shots, f.voice, f.times, f.look]);
  const rail = (age?: (p: string) => number) => stepViews(f, (p) => all.has(p), (k) => (k === 'music' ? JSON.stringify({file: 'music/calm.mp3', title: 'Calm piano'}) : undefined), age);
  const a = rail();
  assert.deepEqual(a.map((s) => s.id).slice(6, 9), ['look', 'music', 'images']);
  assert.equal(a.find((s) => s.id === 'music')!.name, 'Soundtrack');
  assert.equal(a.find((s) => s.id === 'music')!.state, 'now');
  all.add(f.music); all.add(f.draft);
  const b = rail((p) => (p === f.music ? 50_000 : 10_000));
  assert.equal(b.find((s) => s.id === 'music')!.detail, 'Calm piano');
  assert.equal(b.find((s) => s.id === 'build')!.stale, true);
  assert.deepEqual(STEP_FROM.build, ['voice', 'images', 'music', 'scenes']);
});

test('audit: scores from the report block, the panel median, frame spacing, the rail line; the step is optional and done when skipped or published', () => {
  const rep = (n: number) => `Verdict.\n\`\`\`scores\n{"legibility": ${n}, "overall": ${n}, "junk": "x"}\n\`\`\``;
  assert.deepEqual(scoresOf(rep(7)), {legibility: 7, overall: 7});
  assert.equal(scoresOf('no block'), undefined);
  assert.deepEqual(panelScores([rep(5), rep(8), 'none', rep(6)]), {legibility: 6, overall: 6});
  assert.equal(median([1, 2, 3, 10]), 2.5);
  assert.equal(sampleEvery(80), 1);
  assert.equal(sampleEvery(720), 6);
  assert.equal(auditLine(undefined, true), 'Skipped');
  assert.equal(auditLine({loops: 2, round: 2, phase: 'fixing', rounds: [{round: 1, overall: 6, scores: {}, reports: [], at: ''}, {round: 2, overall: 7.5, scores: {}, reports: [], at: ''}], at: ''}, false), 'Fixing, loop 2 of 2 · 6.0 → 7.5');
  const brief = {seconds: 720, every: 6, frames: 'f', count: 120, sheets: ['s1'], video: 'v.mp4', scratch: 'x', narration: 'n', round: 1};
  assert.match(auditorBrief(brief), /ffmpeg is available[\s\S]*one every 6 s[\s\S]*```scores|one every 6 s[\s\S]*ffmpeg is available[\s\S]*```scores/);
  assert.doesNotMatch(auditorBrief({...brief, noShell: true}), /ffmpeg/, 'an agent whose commands are limited is not sent to run one');
  const f = explainerFiles('videos', 'out', 'v', 'en');
  const all = new Set([f.brief, f.facts, f.story, f.shots, f.voice, f.times, f.look, f.music, f.video, `${f.dir}/images/a.png`]);
  const sh = JSON.stringify({shots: [{id: '1', line: 'a', image: 'images/a.png'}]});
  const rail = (picks: object) => stepViews(f, (p) => all.has(p), (k) => (k === 'picks' ? JSON.stringify(picks) : k === 'shots' ? sh : undefined));
  const ids = rail({}).map((s) => s.id);
  assert.deepEqual(ids.slice(ids.indexOf('review'), ids.indexOf('review') + 3), ['review', 'audit', 'publish']);
  assert.equal(rail({review: {title: 'ok'}}).find((s) => s.id === 'images')!.detail, '1 image: review them');
  assert.equal(rail({images: {title: 'ok'}, review: {title: 'ok'}}).find((s) => s.id === 'audit')!.state, 'now');
  const skipped = rail({images: {title: 'ok'}, review: {title: 'ok'}, audit: {title: 'Skip', skipped: true}}).find((s) => s.id === 'audit')!;
  assert.equal(skipped.state, 'done');
  assert.equal(skipped.detail, 'Skipped');
  all.add(f.record);
  assert.equal(rail({images: {title: 'ok'}, review: {title: 'ok'}}).find((s) => s.id === 'audit')!.state, 'done');
});

test('a shot can be a Remotion scene: the id is checked, and an unrendered scene is a problem before the build', () => {
  const base = {shots: [{id: '1', line: 'a', scene: 'xor-cases'}]};
  const ok = ShotList.safeParse(base);
  assert.ok(ok.success);
  assert.equal(ShotList.safeParse({...base, shots: [{id: '1', line: 'a', scene: '../x'}]}).success, false);
  assert.deepEqual(shotProblems(ok.data!, () => false), ['shot 1: scene xor-cases is not rendered yet (vp explainer scenes)']);
  assert.deepEqual(shotProblems(ok.data!, (p) => p === 'scenes/xor-cases'), []);
  const unwritten = shotProblems(ok.data!, () => false, () => false);
  assert.match(unwritten[0], /no code in the scenes project names it: write it first/);
  assert.ok(notMadeYet(unwritten[0]), 'normal before the Scenes step: a pick or the opening does not stop for it');
});

test('3D step: hidden unless the channel has a Remotion project; done when every scene is rendered and the owner picked; a new voice makes it out of date', () => {
  const f = explainerFiles('videos', 'out', 'v', 'en');
  const all = new Set([f.brief, f.facts, f.story, f.shots, f.voice, f.times, f.look, f.music, `${f.dir}/images/a.png`]);
  const sh = JSON.stringify({shots: [{id: '1', line: 'a', image: 'images/a.png', scene: 'spin'}]});
  const rail = (picks: object, opts?: {scenes?: boolean}, age?: (p: string) => number) => stepViews(f, (p) => all.has(p), (k) => (k === 'picks' ? JSON.stringify(picks) : k === 'shots' ? sh : undefined), age, opts);
  assert.equal(rail({}).some((s) => s.id === 'scenes'), false);
  assert.ok(!downstreamOf('voice').includes('scenes'));
  assert.ok(downstreamOf('voice', {scenes: true}).includes('scenes'));
  const on = rail({images: {title: 'ok'}}, {scenes: true});
  assert.deepEqual(on.map((s) => s.id).slice(8, 11), ['images', 'scenes', 'build']);
  assert.equal(on.find((s) => s.id === 'scenes')!.state, 'now');
  assert.equal(on.find((s) => s.id === 'scenes')!.detail, '0 of 1 scene rendered');
  all.add(`${f.dir}/scenes/spin`);
  assert.equal(rail({images: {title: 'ok'}, scenes: {title: 'Keep'}}, {scenes: true}).find((s) => s.id === 'scenes')!.state, 'done');
  const old = rail({images: {title: 'ok'}, scenes: {title: 'Keep'}}, {scenes: true}, (p) => (p === f.times ? 50_000 : 10_000)).find((s) => s.id === 'scenes')!;
  assert.equal(old.stale, true);
  assert.equal(old.detail, 'The voice changed: render the scenes again');
});

test('a pick card written with label/detail (or name/description) is still a card, not raw text', () => {
  const r = parseDirector('Which?\n```pick\n{"step":"scenes","question":"Q?","options":[{"label":"Yes, postcards","detail":"Hero and 13 acts."},{"name":"Flat","description":"Keep photos."}]}\n```');
  assert.equal(r.blocks.length, 1);
  const b = r.blocks[0] as {options: {title: string; body?: string}[]};
  assert.deepEqual(b.options.map((o) => [o.title, o.body]), [['Yes, postcards', 'Hero and 13 acts.'], ['Flat', 'Keep photos.']]);
  assert.doesNotMatch(r.text, /```/);
});

test('a video where every shot is a 3D or comic scene needs no painted images: the Images step is done', () => {
  const f = explainerFiles('videos', 'out', 'v', 'en');
  const all = new Set([f.brief, f.facts, f.story, f.shots, f.voice, f.times, f.look, f.music]);
  const sh = (scene?: string) => JSON.stringify({shots: [{id: '1', line: 'a', image: 'images/a.png', ...(scene ? {scene} : {})}]});
  const im = (x: string) => stepViews(f, (p) => all.has(p), (k) => (k === 'shots' ? x : undefined)).find((s) => s.id === 'images')!;
  assert.equal(im(sh('spin')).state, 'done');
  assert.equal(im(sh('spin')).detail, 'Not needed: every shot is a scene');
  assert.equal(im(sh()).state, 'now');
});

test('a video format that skips Look and Images ticks them only at their turn, and shows the 3D step', () => {
  const f = explainerFiles('videos', 'out', 'v', 'en');
  const all = new Set([f.brief, f.facts, f.story, f.shots, f.voice, f.times]);
  const shots = JSON.stringify({shots: [{id: '1', line: 'a', image: 'images/a.png'}]});
  const fmt = JSON.stringify({id: 'comic', title: 'Comic book', skip: ['look', 'images'], scenes: true});
  const rail = stepViews(f, (p) => all.has(p), (k) => (k === 'shots' ? shots : k === 'format' ? fmt : undefined));
  const by = (id: string) => rail.find((s) => s.id === id);
  assert.equal(by('look')!.state, 'done');
  assert.equal(by('look')!.detail, 'Not needed: Comic book format');
  assert.equal(by('images')!.state, 'later', 'no tick before the steps in front of it are done');
  assert.match(by('images')!.detail!, /^Not needed/);
  const later = stepViews(f, (p) => all.has(p) || p === f.music, (k) => (k === 'shots' ? shots : k === 'format' ? fmt : undefined));
  assert.equal(later.find((s) => s.id === 'images')!.state, 'done');
  assert.ok(by('scenes'), 'a scene format shows the 3D step even before the channel has a Remotion project');
  assert.equal(rail.find((s) => s.state === 'now')!.id, 'music');
  // a painted guest shot in a comic video is painted, so it is reviewed too
  const comic = JSON.stringify({id: 'comic', title: 'Comic book', skip: ['look', 'images']});
  const mixed = JSON.stringify({shots: [{id: '1', line: 'a', scene: 's1'}, {id: '2', line: 'b', image: 'images/b.png', style: 'painted'}]});
  const guest = stepViews(f, (p) => all.has(p) || p === f.music, (k) => (k === 'shots' ? mixed : k === 'style' ? comic : undefined)).find((s) => s.id === 'images')!;
  assert.deepEqual([guest.state, guest.detail], ['now', '0 of 1 images']);
  const plain = stepViews(f, (p) => all.has(p), (k) => (k === 'shots' ? shots : undefined));
  assert.equal(plain.find((s) => s.id === 'look')!.state, 'now');
  assert.equal(plain.find((s) => s.id === 'scenes'), undefined);
});

test('a pick option can carry a format id; anything else is dropped', () => {
  const r = parseDirector('```pick\n{"step":"format","options":[{"title":"Comic","format":"comic"},{"title":"Bad","format":"../x"}]}\n```');
  const o = (r.blocks[0] as {options: {format?: string}[]}).options;
  assert.equal(o[0].format, 'comic');
  assert.equal(o[1].format, undefined);
});

test('the comic style kit exports every name its style.md lists', () => {
  const dir = join(repo, 'templates', 'styles');
  const kit = readFileSync(join(dir, 'comic', 'kit', 'kit.tsx'), 'utf8') + readFileSync(join(dir, 'comic', 'kit', 'time.tsx'), 'utf8');
  const rules = readFileSync(join(dir, 'comic', 'style.md'), 'utf8');
  const listed = rules.match(/`\.\/styles\/comic\/kit` \(([\s\S]*?)\) and `\.\/styles\/comic\/time` \(([\s\S]*?)\)/)!;
  for (const name of `${listed[1]}, ${listed[2]}`.replace(/and the page frame/g, ',').split(/[\s,]+/).filter((x) => /^[A-Za-z]\w*$/.test(x))) {
    assert.match(kit, new RegExp(`export (const|type) [^;]*\\b${name}\\b`), `${name} is listed in style.md but not exported`);
  }
  assert.doesNotMatch(kit, /from '\.\/lib'|three/, 'the kit stands alone');
});

test('a running job shows on its step: the build, a 3D render, a repaint', () => {
  assert.equal(jobStep('Build the video'), 'build');
  assert.equal(jobStep('Render scenes a,b'), 'scenes');
  assert.equal(jobStep('Render 3D scenes'), 'scenes');
  assert.equal(jobStep('Repaint images/a.png'), 'images');
  assert.equal(jobStep('Set up the comic format'), 'topic');
  const steps = [{id: 'scenes', name: '3D', kind: 'you' as const, state: 'done' as const, from: []}, {id: 'build', name: 'Build', kind: 'auto' as const, state: 'now' as const, stale: true, from: []}];
  const r = withRunning(steps, [{label: 'Build the video', status: 'running'}, {label: 'Render scenes x', status: 'done'}]);
  assert.equal(r[1].running, 'Build the video');
  assert.equal(r[0].running, undefined);
  assert.equal(withRunning(steps, [{label: 'Render 3D scenes', status: 'queued'}])[0].running, 'Render 3D scenes (queued)');
});
