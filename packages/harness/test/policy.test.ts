import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {classify, POLICY} from '../src/policy';

const r = (s: string) => classify(s.split(' ')).risk;

test('reads, writes and long commands', () => {
  assert.equal(r('explainer status x'), 'read');
  assert.equal(r('explainer style x'), 'write');
  assert.equal(r('explainer build x'), 'long');
  assert.equal(r('explainer opening x'), 'long');
  assert.equal(r('shots list --intent reveal'), 'read');
  assert.equal(r('styles'), 'read');
  assert.equal(r('styles new foo'), 'write');
  assert.equal(r('scenes'), 'read');
  assert.equal(r('scenes setup --3d'), 'owner');
  assert.equal(r('series'), 'read');
  assert.equal(r('media get abc'), 'write');
});
test('flags raise the risk, never lower it', () => {
  assert.equal(r('explainer voice x --confirm'), 'paid');
  assert.equal(r('publish x'), 'outward');
  assert.equal(r('publish x --upload'), 'outward');
  assert.equal(r('film x'), 'read');
  assert.equal(r('film x --write'), 'write');
  assert.equal(r('explainer sample x --confirm=1'), 'paid');
});
test('owner-only and unknown commands are refused', () => {
  for (const c of [[], ['--help'], ['help']]) assert.equal(classify(c).risk, 'read', 'the list of commands is only a list');
  assert.equal(classify(['--help', 'publish', '--upload']).risk, 'owner');
  for (const c of ['studio', 'approve x draft', 'youtube login', 'push ch', 'ledger add', 'nope', 'queue run']) assert.ok(['owner', 'outward'].includes(r(c)), c);
});
test('every vp command in the help has a rule', () => {
  // Asked from vp itself (an unknown command lists them all): a new vp command fails this test until the policy names it.
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../../../cli/vp.mjs', import.meta.url)), 'no-such-command'], {encoding: 'utf8'});
  const cmds = /Commands: ([^.]+)\./.exec(r.stderr)?.[1].split(', ') ?? [];
  assert.ok(cmds.length > 30, r.stderr);
  const missing = cmds.filter((c) => !POLICY.some((p) => p.cmd === c));
  assert.deepEqual(missing, []);
});
test('an agent may read where viewers left, never fetch from YouTube', () => {
  assert.equal(classify(['notes', 'pieces']).risk, 'read'); assert.equal(classify(['analytics', 'notes']).risk, 'read'); assert.equal(classify(['analytics', '--all']).risk, 'outward');
});
