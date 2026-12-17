import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {addWorkspace, expandDir, readConfig, registerChannel, setKeepAwake, summarize} from '../src/studio/workspaces';
import {setupPage} from '../cli/studio-setup-page';

test('workspaces: a new folder is made and opened; switching back keeps both; a cloned channel is listed', () => {
  const t = mkdtempSync(join(tmpdir(), 'vp-ws-'));
  const cfg = join(t, 'studio.json');
  const a = addWorkspace(join(t, 'A Studio'), cfg);
  assert.match(readFileSync(join(a, 'workspace.yaml'), 'utf8'), /channels: \[\]/);
  const b = addWorkspace(join(t, 'B'), cfg);
  assert.equal(readConfig(cfg).current, b);
  addWorkspace(a, cfg);
  assert.deepEqual(readConfig(cfg), {current: a, workspaces: [b, a]});
  const ch = join(a, 'my-channel');
  mkdirSync(ch);
  writeFileSync(join(ch, 'channel.yaml'), 'version: 1\nname: "My Channel"\n');
  registerChannel(a, ch);
  registerChannel(a, ch);
  assert.deepEqual(summarize(a).channels, [{id: 'my-channel', name: 'My Channel'}]);
  assert.equal(summarize(join(t, 'gone')).exists, false);
  assert.equal(expandDir('~/x', '/home/me'), resolve('/home/me/x'));
});

test('the setup page: machine, workspace, programs in the workspace, other devices, then open the studio', () => {
  const p = setupPage();
  for (const s of ['This computer', 'A cloud machine', '1 · Studio workspace', '2 · Programs', 'Install everything', 'install-all', '3 · Other devices', 'Get Tailscale', 'Turn on', "/__launcher/state", 'Start studio']) assert.ok(p.includes(s), s);
  assert.ok(!p.includes('Channels in this workspace'), 'no channels on the setup page');
});

test('other Tailscale logins allowed in the studio config survive a rewrite', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'cfg-')), 'studio.json');
  writeFileSync(f, JSON.stringify({workspaces: [], allowUsers: ['friend@example.com', 42, 'not-an-email']}));
  assert.deepEqual(readConfig(f).allowUsers, ['friend@example.com']);
  setKeepAwake(false, f);
  assert.deepEqual(readConfig(f).allowUsers, ['friend@example.com']);
});
