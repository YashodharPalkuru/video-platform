// Media step gate (standard v1.4 §12): coverage, every section, distinct picks, cutouts, files with ok licences.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkShots} from '../src/media/shots';

const scenes = ['cold-01', 'cold-02', 'cold-03', 'mech-01', 'mech-02', 'mech-03', 'mech-04', 'twist-01', 'twist-02', 'twist-03', 'close-01', 'close-02'];
const ok = () => ({exists: true, status: 'ok'});

test('shots: thin coverage, a missing section, a reused pick and no cutouts fail with the fix named', () => {
  const r = checkShots({shots: [
    {scene: 'cold-01', need: 'padlock', kind: 'photo', candidates: ['media/lock.jpg']},
    {scene: 'mech-01', need: 'padlock', kind: 'photo', candidates: ['media/lock.jpg']},
    {scene: 'twist-01', need: 'padlock', kind: 'photo', candidates: ['media/lock.jpg']},
  ]}, scenes, ok);
  const f = r.fails.join('\n');
  assert.match(f, /real media found for 3 of 12 scenes/);
  assert.match(f, /no real media in section close/);
  assert.match(f, /media\/lock\.jpg picked for 3 scenes/);
  assert.match(f, /0 cutouts/);
});

test('shots: a full list passes; a missing or unlicensed file fails; short videos only check their files', () => {
  const ok8 = (f: string) => [{file: f, score: 8}];
  const shots = scenes.slice(0, 6).concat(['twist-01', 'close-01']).map((scene, i) => ({scene, need: 'x', kind: (i < 2 ? 'cutout' : 'photo') as 'cutout' | 'photo', candidates: [`media/p${i}.jpg`, `media/q${i}.jpg`], checks: ok8(`media/p${i}.jpg`)}));
  shots.push({scene: 'twist-02', need: 'x', kind: 'photo', candidates: ['media/p0.jpg', 'media/q0.jpg'], checks: ok8('media/p0.jpg')});
  assert.deepEqual(checkShots({shots}, scenes, ok).fails, []);
  const bad = checkShots({shots}, scenes, (f) => (f === 'media/p3.jpg' ? {exists: false, status: 'ok'} : f === 'media/p4.jpg' ? {exists: true, status: 'unrecorded'} : ok()));
  assert.match(bad.fails.join('\n'), /p3\.jpg: file missing[\s\S]*p4\.jpg: unrecorded/);
  assert.deepEqual(checkShots({shots: []}, ['open', 'bars'], ok).fails, []);
});

test('shots: every pick is looked at, shows its line plainly, and most scenes had options', () => {
  const shots = scenes.map((scene, i) => ({scene, need: 'x', kind: (i < 2 ? 'cutout' : 'photo') as 'cutout' | 'photo', candidates: [`media/p${i}.jpg`],
    ...(i === 3 ? {} : {checks: [{file: `media/p${i}.jpg`, score: i === 4 ? 3 : 8}]})}));
  const f = checkShots({shots}, scenes, ok).fails.join('\n');
  assert.match(f, /picks nobody looked at: mech-01/);
  assert.match(f, /score under 6\): mech-02/);
  assert.match(f, /only one candidate for 12 of 12 shots/);
});

test('fit pass: every image the storyboard shows was checked for its own scene and scores 6+', async () => {
  const {checkFit} = await import('../src/media/shots');
  const list = {shots: [
    {scene: 'cold-01', need: 'x', kind: 'photo' as const, candidates: ['media/lock.jpg'], checks: [{file: 'media/lock.jpg', score: 9}]},
    {scene: 'mech-01', need: 'x', kind: 'photo' as const, candidates: ['media/rack.jpg'], checks: [{file: 'media/rack.jpg', score: 4}]},
  ]};
  const r = checkFit(list, [{scene: 'cold-01', path: 'media/lock.jpg'}, {scene: 'mech-01', path: 'media/rack.jpg'}, {scene: 'twist-01', path: 'media/lock.jpg'}, {scene: 'close-01', path: 'assets/icons/x.png'}]);
  assert.equal(r.ok, false);
  assert.match(r.fails.join('\n'), /not checked for its scene: twist-01 \(media\/lock\.jpg\)/);
  assert.match(r.fails.join('\n'), /mech-01 \(media\/rack\.jpg, 4\/10\)/);
  assert.deepEqual(r.scenes.sort(), ['mech-01', 'twist-01']);
  assert.equal(checkFit(list, [{scene: 'cold-01', path: 'media/lock.jpg'}]).ok, true);
});

test('swap: a scene takes another candidate in shots.json and in its own storyboard props only', async () => {
  const {swapPick} = await import('../src/media/shots');
  const list = {shots: [{scene: 'a-01', need: 'x', kind: 'photo' as const, candidates: ['media/p.jpg', 'media/q.jpg']}]};
  const sb = {scenes: [{id: 'a-01', props: {media: {src: 'media/p.jpg'}, items: [{img: 'media/p.jpg'}]}}, {id: 'a-02', props: {media: {src: 'media/p.jpg'}}}]};
  const r = swapPick(list, sb, 'a-01', 'media/q.jpg');
  assert.ok(!('error' in r));
  if ('error' in r) return;
  assert.equal(r.list.shots[0].pick, 'media/q.jpg');
  assert.equal(r.replaced, 2);
  assert.deepEqual(r.sb!.scenes[0].props, {media: {src: 'media/q.jpg'}, items: [{img: 'media/q.jpg'}]});
  assert.deepEqual(r.sb!.scenes[1].props, {media: {src: 'media/p.jpg'}});
  assert.ok('error' in swapPick(list, sb, 'a-01', 'media/zzz.jpg'));
});
