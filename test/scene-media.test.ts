// Pictures library scenes need (src/styles/scene-media.ts): lookup, how many are given, and the upload gate.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {SCENE_MEDIA, mediaGiven, mediaMet, sceneMedia} from '../src/styles/scene-media';
import {ShotList, shotProblems} from '../src/explainer/shots';

test('a scene finds its own entry, then its style wildcard', () => {
  assert.equal(sceneMedia('archive-table/photo-slide')?.what.startsWith('archive photographs'), true);
  assert.equal(sceneMedia('archive-table/two-records')?.min, 2);
  assert.equal(sceneMedia('orbit-view/range-line'), undefined);
});

test('hero scenes accept a hero or an image; images scenes count images', () => {
  const hero = SCENE_MEDIA['swiss-grid/big-number'], dive = SCENE_MEDIA['orbit-view/imagery-dive'];
  assert.equal(mediaGiven(hero, {hero: 'images/moon.png'}), 1);
  assert.equal(mediaMet(dive, {images: ['a.jpg', 'b.jpg']}), false);
  assert.equal(mediaMet(dive, {images: ['a.jpg', 'b.jpg', 'c.jpg']}), true);
});

test('the gate stops a required scene with no pictures, not a better one', () => {
  const list = (scene: string, props?: object) => ShotList.parse({shots: [{id: 's1', line: 'x', scene: 's1-x', library: {scene, props}}]});
  const p = (scene: string, props?: object) => shotProblems(list(scene, props)).filter((m) => m.includes('needs pictures'));
  assert.equal(p('dark-report/slow-push-quote').length, 1);
  assert.equal(p('dark-report/slow-push-quote', {images: ['images/q.jpg']}).length, 0);
  assert.equal(p('orbit-view/zoom-to-site').length, 0);
});

test('every entry names a style in the library', () => {
  const dir = 'templates/styles';
  const lib = new Set(readdirSync(dir).filter((d) => existsSync(`${dir}/${d}/style.json`)).map((d) => JSON.parse(readFileSync(`${dir}/${d}/style.json`, 'utf8')).library?.style).filter(Boolean));
  for (const k of Object.keys(SCENE_MEDIA)) assert.ok(lib.has(k.split('/')[0]), `${k}: no style uses library style ${k.split('/')[0]}`);
});

test('a title longer than the scene takes fails the gate, in its own script', async () => {
  const {fitLimit, fitProblems} = await import('../src/styles/scene-fit');
  // Read the limits from the generated data, so re-measuring after a scene fix does not break this test.
  const {SCENE_FIT} = await import('../src/styles/scene-fit-data');
  const [scene, lim] = Object.entries(SCENE_FIT).find(([, f]) => f.title?.latin)!;
  const n = lim.title!.latin!;
  assert.equal(fitLimit(scene, 'title', 'abc'), n);
  assert.equal(fitProblems(scene, {title: 'x'.repeat(n + 1)}).length, 1);
  assert.equal(fitProblems(scene, {title: 'x'.repeat(n)}).length, 0);
  assert.equal(fitProblems('orbit-view/range-line', {title: 'x'.repeat(60)}).length, 0);
  const list = ShotList.parse({shots: [{id: 's1', line: 'x', scene: 's1-x', library: {scene, props: {title: 'x'.repeat(n + 5)}}}]});
  assert.ok(shotProblems(list).some((m) => m.includes('runs off the frame')));
});
