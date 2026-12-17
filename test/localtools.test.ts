import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {delimiter, join} from 'node:path';
import {binDir, installSteps, linkTools, localState, toolsEnv, uvAsset} from '../src/studio/localtools';

test('portable Python: a uv build for each supported computer', () => {
  assert.equal(uvAsset('darwin', 'arm64'), 'uv-aarch64-apple-darwin');
  assert.equal(uvAsset('linux', 'x64'), 'uv-x86_64-unknown-linux-gnu');
  assert.equal(uvAsset('win32', 'x64'), null);
});

// Windows has no in-workspace install yet (the start command is macOS and Linux): its Setup keeps the old checks.
const unix = {skip: process.platform === 'win32' ? 'macOS and Linux only' : false};

test('everything installs inside the workspace: no system paths, no sudo', unix, () => {
  const ws = mkdtempSync(join(tmpdir(), 'ws-'));
  const steps = installSteps(ws, '/opt/node/bin/node', join(ws, '.studio', 'platform'));
  for (const s of steps) {
    const all = [s.cmd, ...s.args, s.cwd ?? ''].join(' ');
    assert.doesNotMatch(all, /sudo|brew |apt-get|\/usr\/local|\/opt\/homebrew/, s.label);
    if (s.cwd) assert.ok(s.cwd.startsWith(ws), s.label);
    for (const v of Object.values(s.env ?? {})) if (typeof v === 'string' && v.startsWith('/')) assert.ok(v.startsWith(ws), `${s.label}: ${v}`);
  }
  assert.ok(steps.some((s) => s.label === 'Studio updates (git)'));
  assert.ok(existsSync(join(ws, '.studio', 'tools', 'package.json')));
});

test('the studio uses the workspace programs first', unix, () => {
  const ws = mkdtempSync(join(tmpdir(), 'ws-'));
  assert.equal(toolsEnv(ws, {PATH: '/usr/bin'}).PATH, '/usr/bin');
  const t = join(ws, '.studio', 'tools', 'node_modules');
  mkdirSync(join(t, 'ffmpeg-static'), {recursive: true}); writeFileSync(join(t, 'ffmpeg-static', 'ffmpeg'), '');
  mkdirSync(join(t, 'dugite', 'git', 'bin'), {recursive: true});
  mkdirSync(join(ws, '.studio', 'py', 'bin'), {recursive: true}); writeFileSync(join(ws, '.studio', 'py', 'bin', 'python'), '');
  linkTools(ws, '/opt/node/bin/node');
  assert.match(readFileSync(join(binDir(ws), 'ffmpeg'), 'utf8'), /exec ".*ffmpeg-static\/ffmpeg"/);
  assert.match(readFileSync(join(binDir(ws), 'git'), 'utf8'), /GIT_EXEC_PATH=/);
  const env = toolsEnv(ws, {PATH: '/usr/bin'});
  assert.equal(env.PATH!.split(delimiter)[0], binDir(ws));
  assert.equal(env.VP_EXPLAINER_VENV, join(ws, '.studio', 'py'));
  const st = localState(ws);
  assert.deepEqual([st.git, st.ffmpeg, st.python, st.claude], [true, true, true, false]);
});
