import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {aiKeyStatus, applyAiKeys, keysFile, onKey, removeAiKey, setAiKey} from '../src/studio/aikeys';
import {claudeEnv} from '../src/studio/claude';

const KEY = 'sk-ant-api03-' + 'x'.repeat(40);

test('every AI starts on the plan; the studio strips inherited keys', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ws-'));
  assert.deepEqual(aiKeyStatus(ws).map((p) => p.mode), ['plan', 'plan', 'plan']);
  const env = applyAiKeys(ws, {ANTHROPIC_API_KEY: 'sk-ant-from-shell'});
  assert.equal(claudeEnv(env).ANTHROPIC_API_KEY, undefined);
});

test('API key mode: stored owner-only, never returned, and passed to the tool with its switch', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ws-'));
  assert.throws(() => setAiKey(ws, 'anthropic', 'key'), /paste a Claude API key/);
  assert.throws(() => setAiKey(ws, 'anthropic', 'key', 'sk-proj-' + 'y'.repeat(40)), /start with sk-ant-/);
  setAiKey(ws, 'anthropic', 'key', KEY);
  if (process.platform !== 'win32') assert.equal(statSync(keysFile(ws)).mode & 0o777, 0o600); // Windows has no Unix modes
  assert.ok(!JSON.stringify(aiKeyStatus(ws)).includes(KEY));
  assert.deepEqual(aiKeyStatus(ws)[0], {...aiKeyStatus(ws)[0], mode: 'key', keySet: true});
  const env = applyAiKeys(ws, {});
  assert.ok(onKey('anthropic', env));
  assert.equal(claudeEnv(env).ANTHROPIC_API_KEY, KEY);
  // Back to the plan: the key stays saved but the tool no longer gets it.
  setAiKey(ws, 'anthropic', 'plan');
  const env2 = applyAiKeys(ws, {...env});
  assert.ok(!onKey('anthropic', env2));
  assert.equal(claudeEnv(env2).ANTHROPIC_API_KEY, undefined);
  assert.equal(aiKeyStatus(ws)[0].keySet, true);
  removeAiKey(ws, 'anthropic');
  assert.ok(!readFileSync(keysFile(ws), 'utf8').includes(KEY));
});

test('ChatGPT keys go to Codex under both of its names', () => {
  const ws = mkdtempSync(join(tmpdir(), 'ws-'));
  setAiKey(ws, 'openai', 'key', 'sk-proj-' + 'z'.repeat(40));
  const env = applyAiKeys(ws, {});
  assert.equal(env.OPENAI_API_KEY, env.CODEX_API_KEY);
  assert.equal(env.STUDIO_CODEX_API_KEY, '1');
});
