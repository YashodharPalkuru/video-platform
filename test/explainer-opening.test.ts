/** The opening preview: which shots it takes, and that nothing after them has to exist. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openingShots} from '../src/explainer/opening';
import {jobStep} from '../src/explainer/progress';

const VP = fileURLToPath(new URL('../cli/vp.mjs', import.meta.url)), repo = fileURLToPath(new URL('..', import.meta.url));
const python = ['python3', 'python'].find((p) => spawnSync(p, ['-c', 'import PIL']).status === 0);
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

test('the opening is every shot that starts in the first 30 s; a short video has none', () => {
  assert.deepEqual(openingShots([['a', 0, 12], ['b', 12, 29], ['c', 29, 41], ['d', 41, 90]]), {ids: ['a', 'b', 'c'], last: 'c'});
  assert.deepEqual(openingShots([['a', 0, 70], ['b', 70, 90]])?.ids, ['a']);
  assert.equal(openingShots([['a', 0, 30], ['b', 30, 60]]), undefined);
  assert.equal(jobStep('Preview the opening'), 'images');
});

test('vp explainer opening draws only the first shots: a later picture may still be missing', {skip: !(python && ffmpeg) && 'needs Pillow and ffmpeg'}, async () => {
  const {renderChannel, writeChannel} = await import('../src/scaffold/channel');
  const root = join(mkdtempSync(join(tmpdir(), 'vp-opening-')), 'chan'), dir = join(root, 'videos', 'oven');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(join(dir, 'voice'), {recursive: true});
  writeFileSync(join(dir, 'shots.json'), JSON.stringify({shots: [{id: 'a', line: 'Why is the middle frozen?', image: 'grid'}, {id: 'b', line: 'Look inside.', image: '#203040'}, {id: 'c', line: 'The rest.', image: 'images/later.png', picture: 'an oven'}]}));
  writeFileSync(join(dir, 'voice', 'shot-times.json'), JSON.stringify([['a', 0, 2], ['b', 2, 31], ['c', 31, 70]]));
  assert.equal(spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=f=440:d=70', join(dir, 'voice', 'voice.mp3')]).status, 0);
  const r = spawnSync(process.execPath, [VP, '--channel', root, 'explainer', 'opening', 'oven'], {encoding: 'utf8', env: {...process.env, VP_PYTHON: python}});
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = join(root, 'out', 'oven', 'en', 'oven-en-opening.mp4');
  assert.match(r.stdout, /the first 2 of 3 shots/); assert.ok(existsSync(out));
  const s = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], {encoding: 'utf8'}).stdout);
  assert.ok(Math.abs(s - 31) < 0.3, `${s} s`);
  assert.ok(!existsSync(join(dir, 'images', 'later.png')) && !existsSync(join(root, 'out', 'oven', 'en', 'oven-en-draft.mp4')));
});
