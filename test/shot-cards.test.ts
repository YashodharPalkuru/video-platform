import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadCards} from '../src/shots/library';
import {cardsFor} from '../src/shots/card';
import {shotCardProblems} from '../src/shots/check';
import {Shot} from '../src/explainer/shots';
import {INTENT_IDS} from '../src/styles/intents';
import {addKit, scenesState} from '../src/scaffold/scenes';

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
  assert.equal(p.dependencies['@studio/video-geo'], 'npm:@acme/video-geo@^0.10.0');
  assert.equal(p.dependencies.three, '0.187.0');
  assert.equal(p.dependencies['@remotion/three'], '4.0.549');
  assert.match(readFileSync(join(dir, '.npmrc'), 'utf8'), /@acme:registry=https:\/\/npm\.pkg\.github\.com/);
  assert.equal(addKit(dir, 'acme'), false);
  assert.equal(scenesState(dir).kit, true);
});
