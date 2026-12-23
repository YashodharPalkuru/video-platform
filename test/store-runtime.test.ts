import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ensureRuntime, entrySource, linkModules, platformModules, RUNTIME_MARK} from '../src/store/runtime';
import {mapPath} from '../src/store/model';
import {openLocalStore} from '../src/store/local';
import {push, syncStatus} from '../src/store/sync';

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
    assert.deepEqual(r.wrote, ['node_modules/', 'package.json', 'remotion/registry.tsx', 'remotion/sample.json', 'remotion/index.tsx', 'scenes/node_modules/']);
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

test('runtime: a channel.yaml without a remotion section gets .tsx code behind the default .ts paths', () => {
  const d = tmp();
  try {
    writeFileSync(join(d, 'channel.yaml'), 'name: x\nlanguages: [en]\n');
    const r = ensureRuntime(d);
    for (const f of ['remotion/index.tsx', 'remotion/index.ts', 'remotion/registry.tsx', 'remotion/registry.ts']) assert.ok(r.wrote.includes(f), f);
    assert.equal(readFileSync(join(d, 'remotion', 'index.ts'), 'utf8'), "export * from './index.tsx';\n");
    assert.equal(readFileSync(join(d, 'remotion', 'registry.ts'), 'utf8'), "export * from './registry.tsx';\n");
    assert.doesNotMatch(readFileSync(join(d, 'remotion', 'index.ts'), 'utf8'), /</);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('runtime: a channel repo that is not installed yet (git, or its own package.json) is left alone', () => {
  for (const mark of ['.git', 'package.json']) {
    const d = tmp();
    try {
      writeFileSync(join(d, 'channel.yaml'), 'name: x\nremotion:\n  entry: remotion/index.tsx\n  registry: remotion/registry.tsx\n');
      mkdirSync(join(d, 'remotion'));
      writeFileSync(join(d, 'remotion', 'index.tsx'), '// my own entry\n');
      if (mark === '.git') mkdirSync(join(d, '.git')); else writeFileSync(join(d, 'package.json'), '{"name": "my-channel"}');
      assert.deepEqual(ensureRuntime(d), {mode: 'repo', wrote: []}, mark);
      assert.equal(readFileSync(join(d, 'remotion', 'index.tsx'), 'utf8'), '// my own entry\n');
      assert.equal(existsSync(join(d, 'node_modules')), false);
    } finally { rmSync(d, {recursive: true, force: true}); }
  }
});

test('runtime: the template registry it writes is not pushed as the channel\'s, until someone edits it', async () => {
  const d = tmp();
  try {
    const dir = join(d, 'cache', 'c');
    mkdirSync(dir, {recursive: true});
    writeFileSync(join(dir, 'channel.yaml'), 'name: x\nremotion:\n  entry: remotion/index.tsx\n  registry: remotion/registry.tsx\n');
    ensureRuntime(dir);
    const o = {cache: join(d, 'cache'), ch: 'c', holder: 'me'};
    assert.deepEqual(syncStatus(o).changes.map((c) => c.rel), ['channel.yaml']);
    writeFileSync(join(dir, 'remotion', 'registry.tsx'), readFileSync(join(dir, 'remotion', 'registry.tsx'), 'utf8') + '// mine\n');
    assert.deepEqual(syncStatus(o).changes.map((c) => c.rel).sort(), ['channel.yaml', 'remotion/registry.tsx']);
    await push(openLocalStore(join(d, 'data')), o);
    assert.equal(ensureRuntime(dir).wrote.includes('remotion/registry.tsx'), false, 'an edited registry is the channel\'s own now');
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('runtime: vp explainer loads Remotion\'s bundler only for a scene render', () => {
  const dir = join(repo, 'cli', 'explainer'), read = (p: string) => readFileSync(p, 'utf8');
  const sources = [join(repo, 'cli', 'explainer.ts'), ...readdirSync(dir, {recursive: true, encoding: 'utf8'}).filter((x) => x.endsWith('.ts')).map((x) => join(dir, x))];
  for (const p of sources) assert.doesNotMatch(read(p), /^import .*scene-runtime/m, p);
  assert.match(read(join(dir, 'commands', 'scenes.ts')), /await import\('\.\.\/\.\.\/scene-runtime'\)/);
});

test('runtime: the entry is the same text vp create-channel writes', () => {
  const tpl = readFileSync(join(repo, 'templates', 'channel', 'remotion', 'index.tsx.tmpl'), 'utf8');
  assert.equal(entrySource(['en'], './sample.json'), tpl.replace('{{languages_json}}', '["en"]'));
});

test('runtime: generated and installed files stay out of the store; the registry is stored', () => {
  assert.equal(mapPath('remotion/index.tsx')?.rule.item, 'generated');
  assert.equal(mapPath('remotion/sample.json')?.rule.item, 'generated');
  assert.equal(mapPath('remotion/registry.tsx')?.rule.kind, 'registry-code');
  assert.equal(mapPath('node_modules/.vp-runtime')?.rule.item, 'local');
  assert.equal(mapPath('scenes/node_modules/three/index.js')?.rule.item, 'local');
});

test('runtime: vp channel works in a channel folder with no install of its own', () => {
  const d = tmp();
  try {
    cpSync(join(repo, 'examples', 'minimal'), d, {recursive: true});
    rmSync(join(d, 'remotion'), {recursive: true}); // the example's own files import the repo by relative path: use the template's
    const vp = (...a: string[]) => spawnSync(process.execPath, [VP, ...a], {cwd: d, encoding: 'utf8'});
    assert.notEqual(vp('channel').status, 0, 'without the runtime the registry cannot load');
    assert.equal(ensureRuntime(d).mode, 'platform');
    const r = vp('channel');
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally { rmSync(d, {recursive: true, force: true}); }
});

test('runtime: Remotion\'s browser is one shared copy in the platform, kept when the links are rebuilt', () => {
  const t = mkdtempSync(join(tmpdir(), 'vp-rt-browser-'));
  try {
    const src = join(t, 'platform', 'node_modules'); mkdirSync(join(src, 'remotion'), {recursive: true});
    writeFileSync(join(src, 'remotion', 'package.json'), '{}');
    const nm = join(t, 'chan', 'node_modules');
    // A channel that downloaded its own browser before: it becomes the shared one.
    mkdirSync(join(nm, '.remotion', 'chrome-headless-shell', 'v1'), {recursive: true}); writeFileSync(join(nm, RUNTIME_MARK), '{}');
    linkModules(nm, undefined, src);
    assert.ok(existsSync(join(src, '.remotion', 'chrome-headless-shell', 'v1')), 'moved to the platform');
    assert.equal(realpathSync(join(nm, '.remotion')), realpathSync(join(src, '.remotion')), 'linked back');
    // Rebuilding the links (every studio start) keeps it; a second channel shares it.
    linkModules(nm, undefined, src);
    const nm2 = join(t, 'chan2', 'node_modules'); linkModules(nm2, undefined, src);
    assert.ok(existsSync(join(src, '.remotion', 'chrome-headless-shell', 'v1')));
    assert.ok(existsSync(join(nm2, '.remotion', 'chrome-headless-shell', 'v1')));
    assert.ok(existsSync(join(nm2, 'remotion', 'package.json')));
  } finally { rmSync(t, {recursive: true, force: true}); }
});

test('runtime: the video kit a channel installed is kept when the links are rebuilt (every studio start)', () => {
  const t = mkdtempSync(join(tmpdir(), 'vp-rt-kit-'));
  try {
    const src = join(t, 'platform', 'node_modules'), nm = join(t, 'chan', 'scenes', 'node_modules');
    const pkg = (root: string, name: string, version: string) => { mkdirSync(join(root, name), {recursive: true}); writeFileSync(join(root, name, 'package.json'), JSON.stringify({name, version})); };
    for (const [n, v] of [['remotion', '4.0.549'], ['three', '0.169.0'], ['@react-three/fiber', '8.18.0'], ['@types/three', '0.169.0'], ['gone', '1.0.0']]) pkg(src, n, v);
    mkdirSync(join(src, '.bin')); symlinkSync('../remotion/package.json', join(src, '.bin', 'remotion'));
    linkModules(nm, undefined, src);
    // npm in the channel writes its commands into the channel's own .bin, never the platform's.
    assert.ok(!lstatSync(join(nm, '.bin')).isSymbolicLink());
    assert.equal(realpathSync(join(nm, '.bin', 'remotion')), realpathSync(join(src, 'remotion', 'package.json')));
    writeFileSync(join(nm, '.bin', 'mine'), 'x');
    assert.deepEqual(readdirSync(join(src, '.bin')), ['remotion']);
    // What npm install of the kit leaves: real folders in place of links.
    for (const n of ['three', 'remotion', '@types/three']) rmSync(join(nm, n), {recursive: true, force: true});
    pkg(nm, 'three', '0.187.0'); pkg(nm, '@types/three', '0.187.1'); pkg(nm, 'remotion', '4.0.500'); pkg(nm, '@studio/video-core', '0.22.30'); pkg(nm, 'maplibre-gl', '6.22.0');
    rmSync(join(src, 'gone'), {recursive: true, force: true});
    linkModules(nm, undefined, src); linkModules(nm, undefined, src);
    const v = (n: string) => JSON.parse(readFileSync(join(nm, n, 'package.json'), 'utf8')).version;
    assert.deepEqual([v('@studio/video-core'), v('maplibre-gl'), v('three'), v('@types/three')], ['0.22.30', '6.22.0', '0.187.0', '0.187.1'], 'the kit and its own three.js stay');
    assert.equal(realpathSync(join(nm, 'remotion')), realpathSync(join(src, 'remotion')), 'everything else is the platform\'s');
    assert.equal(realpathSync(join(nm, '@react-three', 'fiber')), realpathSync(join(src, '@react-three', 'fiber')));
    assert.ok(!existsSync(join(nm, 'gone')), 'a link to a package the platform dropped goes');
    assert.equal(JSON.parse(readFileSync(join(src, 'three', 'package.json'), 'utf8')).version, '0.169.0', 'the platform is not touched');
  } finally { rmSync(t, {recursive: true, force: true}); }
});
