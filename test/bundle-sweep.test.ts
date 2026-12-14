import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, existsSync, utimesSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sweepBundles} from '../cli/remotion';

test('sweepBundles: removes Remotion bundles older than the limit, keeps new ones and other folders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-sweep-'));
  try {
    const old = join(dir, 'remotion-webpack-bundle-old'), fresh = join(dir, 'remotion-webpack-bundle-new'), other = join(dir, 'something-else');
    for (const p of [old, fresh, other]) mkdirSync(p);
    const t = (Date.now() - 7 * 3600e3) / 1000;
    utimesSync(old, t, t); utimesSync(other, t, t);
    assert.equal(sweepBundles(dir, Date.now(), 6), 1);
    assert.equal(existsSync(old), false);
    assert.equal(existsSync(fresh), true);
    assert.equal(existsSync(other), true);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
