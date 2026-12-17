import {test} from 'node:test';
import assert from 'node:assert/strict';
import {launchdPlist, launcherScript, systemdUnit, studioArgs, type ServiceSpec} from '../src/studio/service';
import {launcherPage} from '../cli/studio-launcher';

const spec: ServiceSpec = {node: '/usr/local/bin/node', vp: '/x/cli/vp.mjs', workspace: '/w/My Studio', port: 4330, lan: true, path: '/usr/bin:/bin', log: '/w/.studio.log'};

test('the service runs the launcher on the studio address, which runs the studio with the same workspace, port and --lan', () => {
  assert.deepEqual(studioArgs(spec), ['/x/cli/vp.mjs', 'studio', 'launcher', '--workspace', '/w/My Studio', '--port', '4330', '--lan']);
  const p = launchdPlist(spec);
  assert.match(p, /<key>Label<\/key><string>com\.video-platform\.studio<\/string>/);
  assert.match(p, /<key>RunAtLoad<\/key><true\/>/);
  assert.match(p, /<key>KeepAlive<\/key><true\/>/);
  assert.match(p, /<string>\/w\/My Studio<\/string>/);
  assert.match(p, /VP_STUDIO_SERVICE/);
  const u = systemdUnit(spec);
  assert.match(u, /Restart=always/);
  assert.match(u, /"\/w\/My Studio"/);
  assert.match(launcherScript(spec, 'darwin'), /open "http:\/\/localhost:4330"/);
});

test('the launcher page: Start studio when stopped, a waiting state while it starts', () => {
  const stopped = launcherPage({running: false, starting: false, port: 4330, log: '/w/.studio.log', lastExit: 'today (exit 0)', here: true});
  assert.match(stopped, />Start studio</);
  assert.match(stopped, /Stopped/);
  assert.match(stopped, /Last stop: today/);
  const starting = launcherPage({running: true, starting: true, port: 4330, log: '/w/.studio.log', here: true});
  assert.match(starting, /Starting…/);
  assert.match(starting, /disabled/);
  const phone = launcherPage({running: false, starting: false, port: 4330, log: '/w/.studio.log', here: false});
  assert.doesNotMatch(phone, /id="go"/);
  assert.match(phone, /Start it on the studio computer/);
  assert.doesNotMatch(phone, /studio\.log/);
});
