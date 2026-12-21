import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {agentRunRefusal} from '../src/agents/guard';
import {directorPrompt, parseDirector} from '../src/studio/director';
import {harnessArgv, harnessCmd, harnessRule, leadEngine} from '../src/explainer/harness-step';
import {Explainer} from '../src/explainer/config';
import {readModels, writeModels} from '../src/studio/profile';

const repo = fileURLToPath(new URL('..', import.meta.url));
const VP = join(repo, 'cli', 'vp.mjs');
const POSIX = {skip: process.platform === 'win32' ? 'the fake harness is a shell script' : false};

test('the trial is off unless channel.yaml names its steps', () => {
  assert.equal(Explainer.parse({}).harness, undefined);
  assert.deepEqual(Explainer.parse({harness: {cmd: 'node h.mjs', steps: ['facts', 'shots']}}).harness?.steps, ['facts', 'shots']);
  assert.ok(!Explainer.safeParse({harness: {cmd: 'node h.mjs', steps: ['voice']}}).success);
  assert.ok(!Explainer.safeParse({harness: {cmd: 'node h.mjs', steps: []}}).success);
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
  assert.doesNotMatch(on, /facts: facts\.md/);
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
  assert.match(r.stderr, /trial is off/);

  const yaml = readFileSync(join(root, 'channel.yaml'), 'utf8');
  writeFileSync(join(root, 'channel.yaml'), /^explainer:/m.test(yaml)
    ? yaml.replace(/^explainer:\n/m, `explainer:\n  harness:\n    cmd: ['${fake}']\n    steps: [facts, story]\n`)
    : `${yaml}\nexplainer:\n  harness:\n    cmd: ['${fake}']\n    steps: [facts, story]\n`);
  r = vp('shots', 'tea');
  assert.match(r.stderr, /not on/);
  r = vp('facts', 'nope');
  assert.match(r.stderr, /no video nope/);

  mkdirSync(join(root, 'out', 'studio', 'chat'), {recursive: true});
  writeFileSync(join(root, 'out', 'studio', 'chat', 'tea.json'), JSON.stringify({lead: 'codex:gpt-6.2-sol', leadLocked: true, messages: []}));
  r = vp('story', 'tea');
  assert.equal(r.status, 7, r.stderr);
  const argv = readFileSync(log, 'utf8').trim().split('\n');
  assert.deepEqual(argv.slice(0, 9), ['run', 'story', 'tea', '--engine', 'codex', '--model', 'gpt-6.2-sol', '--picks', 'owner']);
  assert.equal(argv[argv.indexOf('--channel') + 1], root);
  assert.match(argv[argv.indexOf('--vp') + 1], /cli\/vp\.mjs$/);
});

test('Setup turns the trial on and off without touching the rest of explainer', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-harness-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const m = readModels(root);
  assert.equal(m.harness, undefined);
  assert.deepEqual(writeModels(root, {...m, harness: {cmd: 'node /h/cli/harness.mjs', steps: ['facts']}}), []);
  assert.deepEqual(readModels(root).harness, {cmd: 'node /h/cli/harness.mjs', steps: ['facts']});
  assert.deepEqual(writeModels(root, {...readModels(root), harness: undefined, chat: 'sonnet'}), []);
  assert.deepEqual(readModels(root).harness?.steps, ['facts'], 'a save that does not name it keeps it');
  assert.equal(readModels(root).chat, 'sonnet');
  assert.deepEqual(writeModels(root, {...readModels(root), harness: null}), []);
  assert.equal(readModels(root).harness, undefined);
  assert.match(writeModels(root, {...m, harness: {cmd: 'x', steps: ['voice' as 'facts']}}).join(), /harness/);
});
