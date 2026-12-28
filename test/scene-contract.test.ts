import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contractProblems, lengthProblems, paceFor, SCENE_CONTRACT} from '../src/styles/scene-contract';
import {SCENE_FIT} from '../src/styles/scene-fit-data';
import {SCENE_MEDIA, sceneMedia} from '../src/styles/scene-media';

test('the contract covers the library: every scene has a length, intents and what it fits', () => {
  const all = Object.entries(SCENE_CONTRACT);
  assert.ok(all.length >= 140);
  for (const [k, c] of all) { assert.match(k, /^[a-z0-9-]+\/[a-z0-9-]+$/); assert.ok(c.seconds >= 2 && c.seconds <= 12, k); assert.ok(c.intents.length, k); assert.ok(c.fits, k); }
  // Fit limits and picture needs name only scenes the kit has.
  const styles = new Set(Object.keys(SCENE_CONTRACT).map((k) => k.split('/')[0]));
  for (const k of [...Object.keys(SCENE_FIT), ...Object.keys(SCENE_MEDIA)]) assert.ok(k.endsWith('/*') ? styles.has(k.split('/')[0]) : SCENE_CONTRACT[k], `${k} is not in the library`);
});

test('every scene says what it reads, also one registered through a wrapper such as withArt', () => {
  // A scene with no reads would let a shot's words through unchecked: the contract script lost the wrapped scenes once.
  const blind = Object.entries(SCENE_CONTRACT).filter(([, c]) => !c.reads).map(([k]) => k);
  assert.deepEqual(blind, [], `scripts/scene-contract.mjs found no props for: ${blind.join(', ')}`);
  // Demo text is the scene's real words (a shot that repeats them is stopped), so a JS escape such as \\u03c0 is decoded.
  const escaped = Object.entries(SCENE_CONTRACT).filter(([, c]) => Object.values(c.reads ?? {}).some((v) => typeof v === 'string' && /\\u[0-9a-f]{4}/i.test(v))).map(([k]) => k);
  assert.deepEqual(escaped, [], `demo text left escaped in: ${escaped.join(', ')}`);
});

test('every scene that reads a picture has a picture need, so the Media step fetches it', () => {
  const missing = Object.entries(SCENE_CONTRACT).filter(([k, c]) => c.reads && ('hero' in c.reads || 'images' in c.reads) && !sceneMedia(k)).map(([k]) => k);
  assert.deepEqual(missing, [], `add to src/styles/scene-media.ts: ${missing.join(', ')}`);
});

test('a shot that leaves out a text field is stopped: the scene would show its demo words', () => {
  const p = contractProblems('holo-spec/hud-scan', {sub: 'Delivery robot'});
  assert.ok(p.some((x) => /demo title "AERO 4"/.test(x)), p.join('\n'));
  assert.ok(p.some((x) => /demo items/.test(x)));
  assert.deepEqual(contractProblems('holo-spec/hud-scan', {title: 'MK 2', sub: 'Delivery robot', items: ['Speed|12 km/h']}), []);
});

test('an unknown scene names the style\'s real scenes; a prop the scene ignores is flagged', () => {
  assert.match(contractProblems('comic/no-such', {})[0], /comic has reading-row, big-word/);
  assert.ok(contractProblems('comic/big-word', {title: 'WOW', sub: 'x', label: 'chip', values: [3]}).some((x) => /does not read props.values/.test(x)));
});

test('a shot with its own words but no values is stopped: the scene would count its demo numbers', () => {
  const p = contractProblems('swiss-grid/big-number', {title: 'Length of the bridge', sub: 'over the sea', label: 'km', items: ['a', 'b']});
  assert.ok(p.some((x) => /demo numbers/.test(x)), p.join('\n'));
  assert.ok(!contractProblems('swiss-grid/big-number', {title: 'Length of the bridge', sub: 'over the sea', label: 'km', items: ['a', 'b'], values: [21.8]}).some((x) => /demo numbers/.test(x)));
});

test('pace fills the line within half to 1.5x speed; lines the scene cannot fill are flagged', () => {
  const s = SCENE_CONTRACT['comic/big-word'].seconds; // 4.5 s
  assert.equal(paceFor('comic/big-word', s), 1);
  assert.equal(paceFor('comic/big-word', s * 1.5), 0.667);
  assert.equal(paceFor('comic/big-word', 30), 0.5);
  assert.deepEqual(lengthProblems('comic/big-word', 8), []);
  assert.match(lengthProblems('comic/big-word', 12)[0], /split the line/);
  assert.match(lengthProblems('comic/big-word', 2)[0], /last moves would be cut/);
  assert.match(lengthProblems('comic/big-word', 12, 0.5)[0], /holds a still frame/);
  // Steps set on the spoken words: the scene keeps its own speed, and every step must fall inside the line.
  assert.equal(paceFor('night-glow/tiny-steps', 12, [2, 5]), 1);
  assert.deepEqual(lengthProblems('night-glow/tiny-steps', 12, undefined, [2, 5, 8, 10]), []);
  assert.match(lengthProblems('night-glow/tiny-steps', 9, undefined, [2, 10])[0], /step at 10 s/);
});
