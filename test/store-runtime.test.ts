import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ensureRuntime, entrySource, platformModules, RUNTIME_MARK} from '../src/store/runtime';
import {mapPath} from '../src/store/model';

const repo = fileURLToPath(new URL('../', import.meta.url));
const VP = join(repo, 'cli', 'vp.mjs');
const tmp = () => mkdtempSync(join(tmpdir(), 'vp-runtime-'));

test('runtime: a store folder gets the platform packages, the template entry and registry; a repo is left alone', () => {
  const d = tmp();
  try {
    writeFileSync(join(d, 'channel.yaml'), 'name: x\nlanguages: [te, en]\nremotion:\n  entry: remotion/index.tsx\n  registry: remotion/registry.tsx\n');
    mkdirSync(join(d, 'scenes'));
    writeFileSync(join(d, 'scenes', 'package.json'), '{"dependencies": {"remotion": "4.0.549", "three": "0.169.0"}}');
    const r = ensureRuntime(d);
    assert.equal(r.mode, 'platform');
    assert.deepEqual(r.wrote, ['node_modules/', 'package.json', 'remotion/registry.tsx', 'remotion/index.tsx', 'scenes/node_modules/']);
    for (const nm of ['node_modules', 'scenes/node_modules']) {
      assert.ok(existsSync(join(d, nm, RUNTIME_MARK)));
      for (const p of ['remotion', 'react', 'three', '@react-three/fiber', '@remotion/three'])
        assert.equal(realpathSync(join(d, nm, p)), realpathSync(join(platformModules(), p)), `${nm}/${p}`);
    }
    assert.equal(readFileSync(join(d, 'remotion', 'index.tsx'), 'utf8'), entrySource(['te', 'en'], './sample.json'));
    assert.match(readFileSync(join(d, 'remotion', 'index.tsx'), 'utf8'), /languages: \["te","en"\]/);
    assert.ok(existsSync(join(d, 'remotion', 'sample.json')));
    assert.deepEqual(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).dependencies, undefined);
    assert.deepEqual(ensureRuntime(d).wrote, ['node_modules/', 'scenes/node_modules/'], 'second run: entry unchanged, registry kept');
    // A channel repo with its own install is not touched.
    rmSync(join(d, 'node_modules'), {recursive: true});
    mkdirSync(join(d, 'node_modules', 'remotion'), {recursive: true});
    assert.deepEqual(ensureRuntime(d), {mode: 'repo', wrote: []});
    assert.equal(existsSync(join(d, 'node_modules', RUNTIME_MARK)), false);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('runtime: the entry is the same text vp create-channel writes', () => {
  const tpl = readFileSync(join(repo, 'templates', 'channel', 'remotion', 'index.tsx.tmpl'), 'utf8');
  assert.equal(entrySource(['en'], '../videos/hello/storyboard.json'), tpl.replace('{{languages_json}}', '["en"]'));
});

test('runtime: generated and installed files stay out of the store; the registry is stored', () => {
  assert.equal(mapPath('remotion/index.tsx')?.rule.item, 'generated');
  assert.equal(mapPath('remotion/sample.json')?.rule.item, 'generated');
  assert.equal(mapPath('remotion/registry.tsx')?.rule.kind, 'registry-code');
  assert.equal(mapPath('node_modules/.vp-runtime')?.rule.item, 'local');
  assert.equal(mapPath('scenes/node_modules/three/index.js')?.rule.item, 'local');
});

test('runtime: vp validate works in a channel folder with no install of its own', () => {
  const d = tmp();
  try {
    cpSync(join(repo, 'examples', 'minimal'), d, {recursive: true});
    rmSync(join(d, 'remotion'), {recursive: true}); // the example's own files import the repo by relative path: use the template's
    const vp = (...a: string[]) => spawnSync(process.execPath, [VP, ...a], {cwd: d, encoding: 'utf8'});
    assert.notEqual(vp('validate', 'hello').status, 0, 'without the runtime the registry cannot load');
    assert.equal(ensureRuntime(d).mode, 'platform');
    const r = vp('validate', 'hello');
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally { rmSync(d, {recursive: true, force: true}); }
});
