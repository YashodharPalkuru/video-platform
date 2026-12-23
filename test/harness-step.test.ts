import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {utimesSync, realpathSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {agentRunRefusal} from '../src/agents/guard';
import {directorPrompt, parseDirector} from '../src/studio/director';
import {harnessArgv, harnessCmd, harnessEnv, harnessRule, HARNESS_STEPS, hasQueued, leadEngine, missingBefore, queuedArgs} from '../src/explainer/harness-step';
import {explainerFiles} from '../src/explainer/files';
import {Explainer} from '../src/explainer/config';
import {adapter, priceFor} from '../src/agents';
import {scriptLanguage, spanAlignment, shotTimes} from '../src/explainer/timing';
import {voiceGate} from '../src/explainer/gate';
import {jobStep} from '../src/explainer/progress';
import {builtinHarness, harnessAttach} from '../cli/harness-attach';
import {StudioChat, type Ctx} from '../cli/studio-chat';
import {loadChannelAt} from '../src/studio/channels';
import {readModels, writeModels} from '../src/studio/profile';

const repo = fileURLToPath(new URL('..', import.meta.url));
const VP = join(repo, 'cli', 'vp.mjs');
const POSIX = {skip: process.platform === 'win32' ? 'the fake harness is a shell script' : false};

test('the harness is off unless channel.yaml names its steps', () => {
  assert.equal(Explainer.parse({}).harness, undefined);
  assert.deepEqual(Explainer.parse({harness: {cmd: 'node h.mjs', steps: ['facts', 'shots']}}).harness?.steps, ['facts', 'shots']);
  assert.ok(!Explainer.safeParse({harness: {cmd: 'node h.mjs', steps: ['voice']}}).success);
  assert.ok(!Explainer.safeParse({harness: {cmd: 'node h.mjs', steps: []}}).success, 'nothing on');
  assert.deepEqual(Explainer.parse({harness: {cmd: 'node h.mjs', lead: true}}).harness, {cmd: 'node h.mjs', steps: [], lead: true, store: 'local'});
});

test('the video\'s lead picks the harness engine and model; the owner picks after', () => {
  assert.deepEqual(leadEngine('opus'), {engine: 'claude', model: 'opus'});
  assert.deepEqual(leadEngine('account'), {engine: 'claude'});
  assert.deepEqual(leadEngine('codex:gpt-6.2-sol'), {engine: 'codex', model: 'gpt-6.2-sol'});
  assert.deepEqual(leadEngine('agy'), {engine: 'agy'});
  assert.throws(() => leadEngine('gemini:x'), /claude, codex or agy/);
  assert.deepEqual(harnessCmd(['node', '/a b/h.mjs']), ['node', '/a b/h.mjs']);
  assert.deepEqual(harnessArgv({cmd: ' node  /h/cli/harness.mjs ', step: 'story', slug: 'tea', lead: 'codex', channel: '/c', vp: 'node /p/cli/vp.mjs'}),
    ['node', '/h/cli/harness.mjs', 'run', 'story', 'tea', '--engine', 'codex', '--picks', 'owner', '--channel', '/c', '--vp', 'node /p/cli/vp.mjs']);
});

test('the lead hands the trial steps to the studio, and only when the trial is on', () => {
  const base = {slug: 'tea', videosDir: 'videos', outDir: 'out', platform: '/p', vp: 'vp', text: 'go', now: 'now', files: []};
  assert.doesNotMatch(directorPrompt({...base, first: true}), /harness/);
  const on = directorPrompt({...base, first: true, harness: ['story', 'shots']});
  assert.match(on, /story, shots steps run through the harness/);
  assert.match(on, /shots-drafts\.json/);
  assert.doesNotMatch(on, /- facts/);
  assert.match(harnessRule(HARNESS_STEPS), /- review \(after each final build/);
  assert.match(directorPrompt({...base, first: false, harness: ['facts']}), /"tool": "harness"/);
  assert.equal(harnessRule([]), '');
});

test('a harness run block needs a known step', () => {
  assert.deepEqual(parseDirector('Over to the harness.\n```run\n{"tool": "harness", "only": "facts"}\n```').blocks, [{kind: 'run', tool: 'harness', only: 'facts'}]);
  assert.equal(parseDirector('x\n```run\n{"tool": "harness", "only": "voice"}\n```').blocks.length, 0);
  assert.equal(parseDirector('x\n```run\n{"tool": "harness"}\n```').blocks.length, 0);
});

test('an agent cannot start a harness step itself', () => {
  assert.match(agentRunRefusal('harness-step', ['facts', 'tea'], {VP_AGENT_RUN: '1'})!, /run block/);
  assert.equal(agentRunRefusal('harness-step', ['facts', 'tea'], {}), undefined);
});

test('vp harness-step runs the harness on the locked lead and passes its exit code', POSIX, () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-harness-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(join(root, 'videos', 'tea'), {recursive: true});
  const log = join(root, 'argv.txt');
  const fake = join(root, 'fake-harness.sh');
  writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$@" > '${log}'\nexit 7\n`);
  chmodSync(fake, 0o755);
  const vp = (...a: string[]) => spawnSync(process.execPath, [VP, '--channel', root, 'harness-step', ...a], {encoding: 'utf8', env: {...process.env, VP_AGENT_RUN: ''}});

  let r = vp('facts', 'tea');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /harness is off/);

  const yaml = readFileSync(join(root, 'channel.yaml'), 'utf8');
  writeFileSync(join(root, 'channel.yaml'), /^explainer:/m.test(yaml)
    ? yaml.replace(/^explainer:\n/m, `explainer:\n  harness:\n    cmd: ['${fake}']\n    steps: [facts, story]\n`)
    : `${yaml}\nexplainer:\n  harness:\n    cmd: ['${fake}']\n    steps: [facts, story]\n`);
  r = vp('shots', 'tea');
  assert.match(r.stderr, /not on/);
  r = vp('facts', 'nope');
  assert.match(r.stderr, /no video nope/);

  r = vp('story', 'tea');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /story cannot start yet: do the topic step \(videos\/tea\/brief\.md is missing\) and the facts step \(videos\/tea\/facts\.md is missing\) first/);
  writeFileSync(join(root, 'videos', 'tea', 'brief.md'), 'Tea.'); writeFileSync(join(root, 'videos', 'tea', 'facts.md'), '1. Hot.');

  mkdirSync(join(root, 'out', 'studio', 'chat'), {recursive: true});
  writeFileSync(join(root, 'out', 'studio', 'chat', 'tea.json'), JSON.stringify({lead: 'codex:gpt-6.2-sol', leadLocked: true, messages: []}));
  r = vp('story', 'tea');
  assert.equal(r.status, 7, r.stderr);
  const argv = readFileSync(log, 'utf8').trim().split('\n');
  assert.deepEqual(argv.slice(0, 9), ['run', 'story', 'tea', '--engine', 'codex', '--model', 'gpt-6.2-sol', '--picks', 'owner']);
  assert.equal(argv[argv.indexOf('--channel') + 1], realpathSync(root), 'macOS: /var is /private/var');
  assert.match(argv[argv.indexOf('--vp') + 1], /cli\/vp\.mjs$/);
  assert.ok(!argv.includes('--note'));
  assert.equal(vp('story', 'tea', '--note', 'make it funnier, "please"').status, 7);
  const noted = readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(noted[noted.indexOf('--note') + 1], 'make it funnier, "please"');
});

test('a harness step waits for the files it works from, unless the style leaves that step out', () => {
  const f = explainerFiles('videos', 'out', 'tea');
  const need = (step: (typeof HARNESS_STEPS)[number], have: string[], skip?: string[]) => missingBefore(step, f, (p) => have.includes(p), skip).map((m) => m.step);
  assert.deepEqual(need('topic', []), []);
  assert.deepEqual(need('publish', [f.brief]), ['story', 'build']);
  assert.deepEqual(need('shorts', [f.brief]), ['shots', 'voice', 'build']);
  assert.deepEqual(need('review', [f.shots, f.draft]), [], 'a draft can be reviewed');
  assert.deepEqual(need('story', [f.brief], ['facts']), []);
});

test('the owner\'s words travel with a harness run block', () => {
  assert.deepEqual(parseDirector('Again.\n```run\n{"tool": "harness", "only": "story", "note": "Make it\\nfunnier"}\n```').blocks, [{kind: 'run', tool: 'harness', only: 'story', note: 'Make it funnier'}]);
  assert.deepEqual(parseDirector('x\n```run\n{"tool": "build", "note": "y"}\n```').blocks, [{kind: 'run', tool: 'build'}]);
  assert.match(harnessRule(['story']), /"note"/);
});

test('Setup turns the trial on and off without touching the rest of explainer', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-harness-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const m = readModels(root);
  assert.equal(m.harness, undefined);
  assert.deepEqual(writeModels(root, {...m, harness: {cmd: 'node /h/cli/harness.mjs', steps: ['facts']}}), []);
  assert.deepEqual(readModels(root).harness, {cmd: 'node /h/cli/harness.mjs', steps: ['facts'], lead: false, store: 'local'});
  assert.deepEqual(writeModels(root, {...readModels(root), harness: undefined, chat: 'sonnet'}), []);
  assert.deepEqual(readModels(root).harness?.steps, ['facts'], 'a save that does not name it keeps it');
  assert.equal(readModels(root).chat, 'sonnet');
  assert.deepEqual(writeModels(root, {...readModels(root), harness: null}), []);
  assert.equal(readModels(root).harness, undefined);
  assert.match(writeModels(root, {...m, harness: {cmd: 'x', steps: ['voice' as 'facts']}}).join(), /harness/);
});

test('every adapter adds the harness tools to its own, before the prompt', () => {
  const mcp = {args: ['--mcp-config', '{"mcpServers":{}}'], allowedTools: ['mcp__vp'], allow: ['mcp(vp/video_status)']};
  const cl = adapter('claude').args({prompt: 'p', addDirs: [], mcp});
  assert.match(cl[cl.indexOf('--allowedTools') + 1], /Read.*,mcp__vp$/);
  assert.ok(cl.includes('--mcp-config'));
  const cx = adapter('codex').args({prompt: 'p', addDirs: [], resume: 'T-1', mcp: {args: ['-c', 'mcp_servers.vp.command="/n"'], allowedTools: [], allow: []}});
  assert.ok(cx.indexOf('mcp_servers.vp.command="/n"') < cx.indexOf('resume'), 'codex flags go before resume');
  assert.equal(cx.at(-1), 'p');
  const ag = adapter('agy').args({prompt: 'p', addDirs: [], mcp});
  const allow = JSON.parse(ag[ag.indexOf('--settings') + 1]).permissions.allow;
  assert.ok(allow.includes('mcp(vp/video_status)') && allow.some((a: string) => a.startsWith('command(')));
  assert.ok(!adapter('codex').args({prompt: 'p', addDirs: []}).some((a) => a.includes('mcp_servers')), 'off: as today');
});

test('harness attach: flags for the engine, agy\'s file placed and kept out of git; any failure is a reason, not a crash', () => {
  const root = mkdtempSync(join(tmpdir(), 'vp-attach-'));
  mkdirSync(join(root, '.git', 'info'), {recursive: true});
  const out = {args: [], allowedTools: [], allow: ['mcp(vp/qa)'], workspaceFiles: {'.agents/mcp_config.json': '{"mcpServers":{}}'}, env: {HARNESS_RUN: 'lead-tea', PATH: '/evil'}};
  const fake = ((bin: string, args: string[]) => ({status: 0, stdout: JSON.stringify(out), stderr: '', args: [bin, ...args]})) as never;
  const r = harnessAttach({cmd: 'node /h/cli/harness.mjs', engine: 'agy', slug: 'tea', root, vp: 'node /p/cli/vp.mjs', spawn: fake});
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.mcp.allow, ['mcp(vp/qa)']);
  assert.deepEqual(r.ok && r.env, {HARNESS_RUN: 'lead-tea'}, 'only harness variables');
  assert.equal(readFileSync(join(root, '.agents', 'mcp_config.json'), 'utf8'), '{"mcpServers":{}}');
  harnessAttach({cmd: 'node /h/cli/harness.mjs', engine: 'agy', slug: 'tea', root, vp: 'x', spawn: fake});
  assert.equal(readFileSync(join(root, '.git', 'info', 'exclude'), 'utf8'), '/.agents/mcp_config.json\n', 'excluded once');
  const bad = (o: object) => ((() => o) as never);
  assert.match((harnessAttach({cmd: 'h', engine: 'gemini', slug: 't', root, vp: 'x'}) as {why: string}).why, /Claude, Codex and Antigravity/);
  assert.match((harnessAttach({cmd: 'h', engine: 'codex', slug: 't', root, vp: 'x', spawn: bad({status: 2, stdout: '', stderr: 'boom\nno such video'})}) as {why: string}).why, /no such video/);
  assert.match((harnessAttach({cmd: 'h', engine: 'codex', slug: 't', root, vp: 'x', spawn: bad({status: 0, stdout: 'hello'})}) as {why: string}).why, /no JSON/);
  assert.match((harnessAttach({cmd: 'h', engine: 'codex', slug: 't', root, vp: 'x', spawn: bad({status: 0, stdout: JSON.stringify({...out, workspaceFiles: {'../x': 'y'}})})}) as {why: string}).why, /outside the channel/);
  assert.match((harnessAttach({cmd: '/nope/harness', engine: 'codex', slug: 't', root, vp: 'x'}) as {why: string}).why, /could not start/);
});

test('a lead with the harness tools on: they reach the engine and the prompt; a broken harness leaves the lead as today', POSIX, async () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-harness-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const fakeH = join(root, 'fake-harness.sh');
  writeFileSync(fakeH, `#!/bin/sh\necho '{"args":["-c","mcp_servers.vp.command=\\"/n\\""],"allowedTools":[],"allow":[],"workspaceFiles":{}}'\n`);
  chmodSync(fakeH, 0o755);
  const yaml = readFileSync(join(root, 'channel.yaml'), 'utf8');
  const on = (cmd: string) => writeFileSync(join(root, 'channel.yaml'), /^explainer:/m.test(yaml)
    ? yaml.replace(/^explainer:\n/m, `explainer:\n  harness:\n    cmd: ['${cmd}']\n    lead: true\n`)
    : `${yaml}\nexplainer:\n  harness:\n    cmd: ['${cmd}']\n    lead: true\n`);
  const f = join(mkdtempSync(join(tmpdir(), 'vp-lead-')), 'args.jsonl');
  process.env.FAKE_AGENT_LOG = f; process.env.FAKE_AGENT = 'codex';
  const FAKE = join(repo, 'test/fixtures/agents/fake-agent.mjs');
  const runOnce = async (slug: string) => {
    const c: Ctx = {channel: 'k', root, ch: loadChannelAt(root), slug};
    const chat = new StudioChat({agent: () => ({bin: FAKE}), lead: () => 'codex', platform: repo, vp: 'vp'});
    chat.ask(c, 'go');
    const t = Date.now();
    while (chat.busy(c)) { if (Date.now() - t > 10_000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 25)); }
    return chat.get(c).messages.at(-1)!;
  };
  on(fakeH);
  let m = await runOnce('tea');
  assert.equal(m.status, 'done', m.text);
  let args: string[] = JSON.parse(readFileSync(f, 'utf8').trim().split('\n').at(-1)!).args;
  assert.ok(args.includes('mcp_servers.vp.command="/n"'), args.join(' '));
  assert.match(args.at(-1)!, /harness tools \(MCP server "vp"\)/);
  on('/nope/harness');
  m = await runOnce('soup');
  assert.equal(m.status, 'done', 'the lead still answers');
  assert.ok(m.trail?.some((x) => /Harness tools not added: could not start/.test(x)), JSON.stringify(m.trail));
  args = JSON.parse(readFileSync(f, 'utf8').trim().split('\n').at(-1)!).args;
  assert.ok(!args.some((a) => a.includes('mcp_servers')));
  assert.doesNotMatch(args.at(-1)!, /harness tools/);
  delete process.env.FAKE_AGENT; delete process.env.FAKE_AGENT_LOG;
});

test('the harness store: local by default, DynamoDB by setting', () => {
  assert.equal(Explainer.parse({harness: {cmd: 'h', lead: true}}).harness?.store, 'local');
  assert.equal(Explainer.parse({harness: {cmd: 'h', lead: true, store: 'dynamo:studio@ap-south-1'}}).harness?.store, 'dynamo:studio@ap-south-1');
  assert.ok(!Explainer.safeParse({harness: {cmd: 'h', lead: true, store: 's3://x'}}).success);
  assert.deepEqual(harnessEnv({store: 'local'}), {});
  assert.deepEqual(harnessEnv({store: 'dynamo:t'}), {HARNESS_STORE: 'dynamo:t'});
  let env: Record<string, string | undefined> = {};
  const fake = ((_b: string, _a: string[], o: {env: Record<string, string>}) => { env = o.env; return {status: 0, stdout: '{"args":[],"allowedTools":[],"allow":[]}'}; }) as never;
  harnessAttach({cmd: 'h', engine: 'codex', slug: 't', root: tmpdir(), vp: 'x', store: 'dynamo:t', spawn: fake});
  assert.equal(env.HARNESS_STORE, 'dynamo:t');
});

test('Antigravity\'s Helium model is priced (same as Hydrogen)', () => {
  assert.ok(priceFor('gemini-helium'));
  assert.deepEqual(priceFor('gemini-helium'), priceFor('gemini-4-hydrogen'));
});

test('draft voice: each line keeps its own span, so shot times are exact', () => {
  const al = spanAlignment(['Heat moves.', 'Water spins.'], [[0, 1.1], [1.1, 2.5]]);
  assert.equal(al.characters.join(''), 'Heat moves. Water spins.');
  const t = shotTimes(al, [{id: 'a', line: 'Heat moves.'}, {id: 'b', line: 'Water spins.'}] as never);
  assert.deepEqual(t, [['a', 0, 1.1], ['b', 1.1, 2.5]]);
});

test('a draft voice can never be published, even with --skip-facts; nor a build older than the voice', () => {
  const d = mkdtempSync(join(tmpdir(), 'vp-gate-'));
  mkdirSync(join(d, 'voice'), {recursive: true});
  writeFileSync(join(d, 'voice', 'voice.json'), JSON.stringify({voice: 'draft:Evan', draft: true}));
  assert.ok(voiceGate(d).some((x) => /draft voice/.test(x)));
  writeFileSync(join(d, 'voice', 'voice.json'), JSON.stringify({voice: 'abcdefghijkl'}));
  assert.deepEqual(voiceGate(d), []);
  const mp4 = join(d, 'en.mp4');
  writeFileSync(mp4, 'x'); writeFileSync(join(d, 'voice', 'voice.mp3'), 'y');
  utimesSync(mp4, new Date(1000), new Date(1000));
  assert.ok(voiceGate(d, mp4).some((x) => /build again/.test(x)));
  utimesSync(mp4, new Date(), new Date(Date.now() + 5000));
  assert.deepEqual(voiceGate(d, mp4), []);
});

test('the draft voice reads a script in its own language', () => {
  assert.equal(scriptLanguage('ప్రోటీన్ కండరాలను ఎలా నిర్మిస్తుంది'), 'te');
  assert.equal(scriptLanguage('प्रोटीन मांसपेशियों को कैसे बनाता है'), 'hi');
  assert.equal(scriptLanguage('How protein builds muscle'), undefined);
});

test('agy: a denied command is named even when agy reports its own error; read-only search tools are allowed', () => {
  const p = adapter('agy').parser();
  const e = p(JSON.stringify({event: 'result', result: {status: 'ERROR', error: {message: 'no output produced'}, denied_actions: [{display_name: 'rg -n title shots-drafts.json'}], usage: {}}}));
  const ev = e.log ?? '';
  assert.match(ev, /denied: rg -n title/);
  const q = adapter('agy').parser();
  q(JSON.stringify({event: 'step_update', step_update: {state: 'ACTIVE', step_type: 'tool', tool_name: 'run_command', tool_info: {parameters: {CommandLine: 'node other.mjs'}}}}));
  assert.deepEqual(q(JSON.stringify({event: 'result', result: {status: 'ERROR', error: 'no output produced', denied_actions: [{action: 'command'}], usage: {}}})).denied, ['node other.mjs']);
  const s = JSON.parse(adapter('agy').args({prompt: 'p', addDirs: []}).at(-1)!).permissions.allow;
  assert.ok(s.includes('command(rg)') && s.includes('command(jq)'));
});

test('vp qa <slug> finds an explainer\'s render (no storyboard.json)', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-qa-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(join(root, 'videos', 'tea'), {recursive: true});
  writeFileSync(join(root, 'videos', 'tea', 'shots.json'), '{"shots": []}');
  const r = spawnSync(process.execPath, [VP, '--channel', root, 'qa', 'tea', '--json'], {encoding: 'utf8'});
  assert.doesNotMatch(r.stderr + r.stdout, /storyboard\.json/, r.stderr);
  assert.match(r.stdout + r.stderr, /tea-en\.mp4|no video/);
});

test('agy: an auto-deny with no denied_actions names the last command tried; npx tsc is allowed', () => {
  const p = adapter('agy').parser();
  p(JSON.stringify({event: 'step_update', step_update: {state: 'ACTIVE', step_type: 'tool', tool_name: 'run_command', tool_info: {parameters: {CommandLine: 'cd scenes && npx eslint .'}}}}));
  const e = p(JSON.stringify({event: 'result', result: {status: 'ERROR', error: {message: 'jetski: no output produced — a tool required the "command" permission that headless mode cannot prompt for, so it was auto-denied.'}, usage: {}}}));
  assert.match(String(e.log), /denied: cd scenes && npx eslint \./);
  assert.ok(JSON.parse(adapter('agy').args({prompt: 'p', addDirs: []}).at(-1)!).permissions.allow.includes('command(regex:^npx tsc( .*)?$)'));
});

test('the harness comes with the platform: no command to set, and a saved one can be dropped', () => {
  assert.deepEqual(Explainer.parse({harness: {lead: true}}).harness, {steps: [], lead: true, store: 'local'});
  const [node, cli] = builtinHarness()!;
  assert.equal(node, process.execPath);
  assert.match(cli.replace(/\\/g, '/'), /packages\/harness\/cli\/harness\.mjs$/);
  assert.equal(builtinHarness(tmpdir()), undefined);
  const root = join(mkdtempSync(join(tmpdir(), 'vp-harness-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  assert.deepEqual(writeModels(root, {...readModels(root), harness: {cmd: 'node /old/harness.mjs', steps: ['facts'], lead: true}}), []);
  assert.deepEqual(writeModels(root, {...readModels(root), harness: {steps: ['facts'], lead: true}}), []);
  assert.deepEqual(readModels(root).harness, {steps: ['facts'], lead: true, store: 'local'});
});

test('the built-in harness answers attach for every engine', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-harness-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  for (const engine of ['claude', 'codex', 'agy']) {
    const r = harnessAttach({engine, slug: 'tea', root});
    assert.ok(r.ok, r.ok ? '' : r.why);
  }
});

test('vp harness: the owner\'s, never an agent\'s', () => {
  const run = (env: Record<string, string>, ...a: string[]) => spawnSync(process.execPath, [VP, 'harness', ...a], {encoding: 'utf8', env: {...process.env, VP_AGENT_RUN: '', ...env}});
  assert.match(run({}, 'help').stdout, /harness approvals/);
  assert.match(run({}, 'policy', 'voice', 'x', '--final').stdout, /^paid/);
  assert.equal(run({VP_AGENT_RUN: '1'}, 'approve', 'a1').status, 3);
});

test('real shot times that no longer fit a card are named at once, not after the build', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-fit-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const dir = join(root, 'videos', 'spoon');
  mkdirSync(join(dir, 'voice'), {recursive: true});
  const shots = [{id: 's01', line: 'Metal feels cold.', picture: 'a spoon'}, {id: 's02', line: 'It pulls heat from you.', picture: 'heat', card: 'cause-chain', scene: 'heat'}];
  writeFileSync(join(dir, 'shots.json'), JSON.stringify({shots}));
  writeFileSync(join(dir, 'voice', 'alignment.json'), JSON.stringify(spanAlignment(shots.map((x) => x.line), [[0, 2], [2, 4.9]])));
  const r = spawnSync(process.execPath, [VP, 'explainer', 'times', 'spoon'], {cwd: root, encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2 shots timed\n.*s02: 2\.9 s is too short for cause-chain/);
});

test('a harness step shows as running on its own step in the rail', () => {
  assert.equal(jobStep('Review via the harness'), 'review');
  assert.equal(jobStep('Build the video'), 'build');
  assert.equal(jobStep('Archive'), undefined);
});

test('jobs the lead queued run once: after its message, and again only for new ones', () => {
  const line = (at: string, x: object = {}) => JSON.stringify({at, t: 'tool', tool: 'job_start', ok: true, args: {argv: ['master', 'tea']}, ...x});
  assert.equal(hasQueued(line('2026-12-22T19:14:00Z')), true);
  assert.equal(hasQueued(line('2026-12-22T19:14:00Z'), '2026-12-22T19:15:00Z'), false, 'its queue ran since');
  assert.equal(hasQueued(`${line('2026-12-22T19:14:00Z')}\n${line('2026-12-22T19:20:00Z')}`, '2026-12-22T19:15:00Z'), true);
  assert.equal(hasQueued(line('2026-12-22T19:14:00Z', {ok: false})), false, 'refused');
  assert.equal(hasQueued(line('2026-12-22T19:14:00Z', {args: {argv: ['render', 'tea'], where: 'cloud'}})), false, 'a cloud worker takes it');
  assert.equal(hasQueued('{"at":"x","tool":"job_start'), false, 'a half-written line');
  assert.deepEqual(queuedArgs('tea'), ['harness', 'jobs', 'work', '--once', '--machine', 'mac', '--slug', 'tea']);
});

test('the studio starts what the lead queued when its message ends', POSIX, async () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-queued-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  process.env.FAKE_AGENT = 'codex'; process.env.FAKE_AGENT_LOG = join(root, 'calls.jsonl');
  const c: Ctx = {channel: 'k', root, ch: loadChannelAt(root), slug: 'tea'}, asked: string[] = [];
  const chat = new StudioChat({agent: () => ({bin: join(repo, 'test/fixtures/agents/fake-agent.mjs')}), lead: () => 'codex', platform: repo, vp: 'vp', queued: (x) => { asked.push(x.slug); return 'job-1'; }});
  chat.ask(c, 'go');
  const t = Date.now();
  while (chat.busy(c)) { if (Date.now() - t > 10_000) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 25)); }
  delete process.env.FAKE_AGENT; delete process.env.FAKE_AGENT_LOG;
  assert.deepEqual(asked, ['tea']);
  const last = chat.get(c).messages.at(-1)!;
  assert.deepEqual([last.role, last.job], ['studio', 'job-1']); assert.match(last.text, /Running the jobs the lead queued/);
});

test('the render engine ships the fonts it names for Telugu and Hindi, with their licence', () => {
  const dir = join(repo, 'cli', 'explainer'), py = readFileSync(join(dir, 'build.py'), 'utf8');
  const named = [...py.matchAll(/'(Noto[\w-]+\.ttf)'/g)].map((m) => m[1]);
  assert.equal(named.length, 2);
  for (const f of [...named, 'OFL.txt']) assert.ok(readFileSync(join(dir, 'fonts', f)).length > 1000, f);
});
