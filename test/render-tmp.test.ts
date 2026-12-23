import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sweepRenders} from '../cli/render-tmp';

const HOUR = 3600e3;
const folder = (ages: Record<string, number>) => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-sweep-'));
  for (const [f, h] of Object.entries(ages)) { mkdirSync(join(dir, f)); const t = (Date.now() - h * HOUR) / 1000; utimesSync(join(dir, f), t, t); }
  return dir;
};

test('leftovers of dead renders go; a folder in use, a fresh one and other folders stay', () => {
  const dir = folder({'vpr-101': 1, 'vpr-102': 30, 'vpr-103': 1, 'vpr-104': 0.05, 'vpr-1010': 1, 'other': 90, 'remotion-webpack-bundle-old': 30, 'remotion-webpack-bundle-new': 5});
  try {
    // 102 still runs; the vp of 103 is gone but its browser is not; 104 was left a moment ago
    const n = sweepRenders(dir, {alive: (p) => p === 102, commands: () => 'node x\n/a/browser --user-data-dir=/t/vpr-103/profile\n'});
    assert.deepEqual(readdirSync(dir).sort(), ['other', 'remotion-webpack-bundle-new', 'vpr-102', 'vpr-103', 'vpr-104']);
    assert.equal(n, 3);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('copies made without vp stay while anything renders, or when the system cannot say', () => {
  const dir = folder({'remotion-webpack-bundle-old': 30, 'vpr-101': 2, 'vpr-102': 30});
  try {
    assert.equal(sweepRenders(dir, {alive: () => true, commands: () => 'node /x/node_modules/.bin/remotion render src/index.ts a out\n'}), 0);
    assert.equal(sweepRenders(dir, {alive: () => false, commands: () => undefined}), 1);
    assert.deepEqual(readdirSync(dir).sort(), ['remotion-webpack-bundle-old', 'vpr-101'], 'no list of commands: only day-old vp folders');
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('a process that renders gets its own temp folder, passes it on, and removes it even when it fails', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-own-')), mod = fileURLToPath(new URL('../cli/render-tmp.ts', import.meta.url));
  try {
    const f = join(dir, 'run.mts');
    writeFileSync(f, `import {spawnSync} from 'node:child_process';\nimport {ownRenderTmp} from ${JSON.stringify(new URL(`file://${mod}`).href)};\nownRenderTmp(); ownRenderTmp();\nconst r = spawnSync(process.execPath, ['-e', "const d = require('os').tmpdir(); require('fs').writeFileSync(d + '/left', 'x'); console.log(d)"], {encoding: 'utf8'});\nconsole.log(r.stdout.trim()); process.exit(3);`);
    const r = spawnSync(process.execPath, ['--import', 'tsx', f], {encoding: 'utf8', cwd: fileURLToPath(new URL('../', import.meta.url)), env: {...process.env, TMPDIR: dir, TMP: dir, TEMP: dir}});
    assert.equal(r.status, 3, r.stderr); assert.match(r.stdout, /vpr-\d+/);
    assert.equal(existsSync(r.stdout.trim()), false);
    assert.deepEqual(readdirSync(dir).filter((x) => x.startsWith('vpr-')), []);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
