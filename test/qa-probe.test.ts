// End to end: render the example channel's "broken on purpose" video and run vp qa's text check in a real browser.
// Needs Chrome: runs when REMOTION_BROWSER is set (CI skips it; run it locally before changing qa-probe.tsx).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const channel = `${root}examples/minimal`;

test('qa probe: an overlong title and subtitle are found off-frame, with a still and a box', {skip: !process.env.REMOTION_BROWSER && 'set REMOTION_BROWSER to run', timeout: 300000}, () => {
  const r = spawnSync(process.execPath, [`${root}cli/vp.mjs`, '--channel', channel, 'qa', 'qa-broken', '--lang', 'en', '--only', 'text', '--json'], {encoding: 'utf8'});
  assert.equal(r.status, 1, r.stderr.slice(-2000));
  const rep = JSON.parse(readFileSync(`${channel}/out/qa-broken/en/qa.json`, 'utf8'));
  const off = rep.findings.filter((f: {id: string}) => f.id.startsWith('text:off-frame:long-word'));
  assert.equal(off.length, 2, JSON.stringify(rep.findings, null, 1));
  for (const f of off) {
    assert.match(f.frame, /^frames\/long-word-\d+\.jpg$/);
    assert.ok(f.box[0] < 0, `box starts left of the frame: ${f.box}`);
  }
  assert.equal(rep.findings.filter((f: {scene: string}) => f.scene === 'late-title').length, 0);
});
