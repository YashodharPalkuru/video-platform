// vp create-channel: the template always yields a channel the platform accepts, pinned to this release.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {parse} from 'yaml';
import {Channel} from '../src/schema/channel';
import {validateStoryboard} from '../src/engine/validate';
import {ChannelAnswers, platformPins, renderChannel, suggestedDir, writeChannel} from '../src/scaffold/channel';
import {registry} from '../examples/minimal/remotion/registry';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('answers: defaults, base language = first language, validation', () => {
  const a = ChannelAnswers.parse({name: 'Kitchen Physics', languages: ['es', 'en']});
  assert.equal(a.baseLanguage, 'es'); assert.equal(a.country, 'US'); assert.equal(a.madeForKids, undefined);
  assert.equal(ChannelAnswers.safeParse({name: 'X', languages: ['en'], baseLanguage: 'hi'}).success, false);
  assert.equal(ChannelAnswers.safeParse({name: 'X', handle: 'nohandle'}).success, false);
  assert.equal(suggestedDir({name: 'Kitchen Physics!'}), 'kitchen-physics');
  assert.equal(suggestedDir({name: 'X', handle: '@my.chan'}), 'my.chan');
});

test('render: valid channel.yaml, package pinned to this platform version, sample storyboard validates', () => {
  const files = renderChannel({name: 'Kitchen "Physics"', handle: '@kitchenphysics', country: 'GB', languages: ['en', 'es'], owner: 'Asha', madeForKids: false});
  const ch = Channel.parse(parse(String(files.get('channel.yaml'))));
  assert.equal(ch.name, 'Kitchen "Physics"'); assert.equal(ch.handle, '@kitchenphysics'); assert.equal(ch.audience.country, 'GB');
  assert.deepEqual(ch.languages, ['en', 'es']); assert.equal(ch.youtube.defaults.madeForKids, false);
  assert.equal(ch.youtube.defaults.containsSyntheticMedia, undefined, 'undecided stays undecided');
  assert.match(String(files.get('channel.yaml')), /# containsSyntheticMedia: false .*decide before the first upload/);
  const p = JSON.parse(String(files.get('package.json')));
  assert.equal(p.type, 'module'); assert.equal(p.name, 'kitchenphysics');
  assert.equal(p.devDependencies['@studio/video-platform'], `npm:${platformPins().vp_package}@${pkg.version}`);
  assert.equal(p.dependencies.remotion, pkg.devDependencies.remotion);
  assert.match(String(files.get('.npmrc')), /^@\w[\w-]*:registry=https:\/\/npm\.pkg\.github\.com$/m);
  assert.doesNotMatch(String(files.get('.npmrc')), /ghp_|_authToken=[^$]/, 'no token in the repo');
  for (const f of ['.gitignore', '.env.example', 'CLAUDE.md', 'README.md', 'remotion/index.tsx', 'remotion/registry.tsx', 'playbook/publish.md', 'lessons/script.md', 'performance/history.csv', 'public/sounds/tick.wav', 'videos/hello/claims.json'])
    assert.ok(files.has(f), f);
  assert.ok(![...files.keys()].some((f) => f.endsWith('.tmpl') || f.includes('_gitignore')));
  assert.match(String(files.get('remotion/index.tsx')), /languages: \["en","es"\]/);
  assert.match(String(files.get('remotion/registry.tsx')), /from '@studio\/video-platform\/schema'/);
  const sb = validateStoryboard(JSON.parse(String(files.get('videos/hello/storyboard.json'))), registry as never, ch.languages, undefined, ch.baseLanguage);
  assert.equal(sb.ok, true, JSON.stringify(sb.issues));
  assert.equal(String(files.get('performance/history.csv')).trim().split(',').length, 18);
  for (const [f, c] of files) if (typeof c === 'string') assert.doesNotMatch(c, /\{\{\w+\}\}/, `unfilled placeholder in ${f}`);
});

test('write: refuses a folder that has files; the CLI creates a channel from flags', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-new-'));
  writeFileSync(join(dir, 'x'), '');
  assert.throws(() => writeChannel(dir, renderChannel({name: 'A'})), /not empty/);
  const target = join(dir, 'fresh');
  const r = spawnSync(process.execPath, ['cli/vp.mjs', 'create-channel', target, '--yes', '--name', 'Fresh Start', '--languages', 'hi,en', '--made-for-kids', 'no', '--ai-use', 'no'], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const ch = Channel.parse(parse(readFileSync(join(target, 'channel.yaml'), 'utf8')));
  assert.equal(ch.baseLanguage, 'hi'); assert.equal(ch.youtube.defaults.containsSyntheticMedia, false);
  assert.doesNotMatch(r.stdout, /before the first upload/);
  const bad = spawnSync(process.execPath, ['cli/vp.mjs', 'create-channel', join(dir, 'b'), '--yes'], {encoding: 'utf8'});
  assert.equal(bad.status, 2); assert.match(bad.stderr, /name/);
  assert.ok(!existsSync(join(dir, 'b')));
});
