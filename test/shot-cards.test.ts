import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadCards} from '../src/shots/library';
import {cardsFor} from '../src/shots/card';
import {shotCardProblems} from '../src/shots/check';
import {Shot} from '../src/explainer/shots';
import {INTENT_IDS} from '../src/styles/intents';
import {addKit, addLibrary, kitMissing, kitOutOfReach, libraryEntry, scenesState} from '../src/scaffold/scenes';

const root = join(import.meta.dirname, '..');
const {cards, problems} = loadCards(root);

test('the shot card library loads clean and covers every intent', () => {
  assert.deepEqual(problems, []);
  assert.ok(cards.length >= 20, `${cards.length} cards`);
  for (const i of INTENT_IDS) assert.ok(cardsFor(cards, {intent: i}).length > 0, `no card for intent ${i}`);
  for (const c of cards) if (c.example) Shot.partial().parse(c.example);
});

test('a shot is held to its card', () => {
  const shots = [
    {id: 'a', card: 'counter-climb', intent: 'count', scene: 'Counter'},
    {id: 'b', card: 'counter-climb', intent: 'compare', scene: 'Counter'},
    {id: 'c', card: 'graph-trace'},
    {id: 'd', card: 'nope'},
    {id: 'e', card: 'hold-breath'},
  ];
  const times = new Map([['a', [0, 4] as const], ['e', [10, 16] as const]]);
  const p = shotCardProblems(shots, cards, times);
  assert.ok(p.some((x) => x.startsWith('shot b:') && x.includes('not "compare"')));
  assert.ok(p.some((x) => x.startsWith('shot b:') && x.includes('twice in a row')));
  assert.ok(p.some((x) => x.startsWith('shot c:') && x.includes('set "scene"')));
  assert.ok(p.some((x) => x.startsWith('shot d:') && x.includes('no shot card')));
  assert.ok(p.some((x) => x.startsWith('shot e:') && x.includes('too long')));
  assert.ok(!p.some((x) => x.startsWith('shot a:')));
  const over = Array.from({length: 4}, (_, i) => ({id: `s${i}`, card: i % 2 ? 'hold-breath' : 'flow-through'}));
  assert.ok(shotCardProblems(over, cards).every((x) => !x.includes('used')));
  const five = Array.from({length: 8}, (_, i) => ({id: `s${i}`, card: i % 2 ? 'hold-breath' : 'flow-through'}));
  assert.ok(shotCardProblems(five, cards).some((x) => x.includes('card flow-through used 4 times')));
});

test('scenes setup --kit adds the kit, its exact peers and the registry line, once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({dependencies: {remotion: '4.0.549', three: '^0.169.0'}}));
  assert.equal(addKit(dir, 'acme'), true);
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.equal(p.dependencies['@studio/video-geo'], 'npm:@acme/video-geo@^0.22.35');
  assert.equal(p.dependencies.three, '0.187.0');
  assert.equal(p.dependencies['@remotion/three'], '4.0.549');
  assert.match(readFileSync(join(dir, '.npmrc'), 'utf8'), /@acme:registry=https:\/\/npm\.pkg\.github\.com/);
  assert.equal(addKit(dir, 'acme'), false);
  assert.equal(scenesState(dir).kit, true);
});

test('scenes setup --kit adds the style library composition and registers it once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lib-'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'episodes.ts'), "import type React from 'react';\n\nexport const ALL: Record<string, React.FC> = {};\n");
  assert.equal(addLibrary(dir), true);
  assert.match(readFileSync(join(dir, 'src', 'library.tsx'), 'utf8'), /@studio\/video-core\/styles/);
  assert.match(readFileSync(join(dir, 'src', 'episodes.ts'), 'utf8'), /Object\.assign\(ALL, LIBRARY\)/);
  assert.equal(addLibrary(dir), false);
});

test('library shots render from an entry of their own: the project\'s Root is never touched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lib-entry-'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'Root.tsx'), 'mine');
  assert.equal(libraryEntry(dir), undefined, 'no video kit installed');
  assert.equal(kitMissing(dir), false, 'nothing installed: another machine may render');
  mkdirSync(join(dir, 'node_modules'));
  assert.equal(kitMissing(dir), true);
  mkdirSync(join(dir, 'node_modules', '@studio', 'video-core'), {recursive: true});
  writeFileSync(join(dir, 'node_modules', '@studio', 'video-core', 'package.json'), '{}');
  assert.equal(kitMissing(dir), false);
  const rel = libraryEntry(dir)!;
  assert.match(readFileSync(join(dir, rel), 'utf8'), /registerRoot[\s\S]*id="StyleScene"/);
  assert.equal(readFileSync(join(dir, 'src', 'Root.tsx'), 'utf8'), 'mine');
});

test('a missing kit with no token does not stop the scenes setup; any other missing package still installs', () => {
  const kit = ['@studio/video-core', '@studio/video-geo', '@types/three', 'three', 'maplibre-gl'];
  assert.equal(kitOutOfReach(kit, {}), true);
  assert.equal(kitOutOfReach(kit, {GITHUB_PACKAGES_TOKEN: 'x'}), false);
  assert.equal(kitOutOfReach([...kit, 'remotion'], {}), false);
  assert.equal(kitOutOfReach(['three'], {}), false);
});

test('a shot can use a library scene, and needs a frames folder name with it', () => {
  const sh = Shot.parse({id: 's1', line: 'Here.', scene: 's1-zoom', library: {scene: 'orbit-view/zoom-to-site', props: {title: 'Hyderabad', values: [78.4, 17.4]}}});
  assert.equal(sh.library?.scene, 'orbit-view/zoom-to-site');
  assert.throws(() => Shot.parse({id: 's2', line: 'x', library: {scene: 'no-slash'}}));
  assert.throws(() => Shot.parse({id: 's3', line: 'x', library: {scene: 'a/b-c', props: {colour: 'red'}}}));
});
