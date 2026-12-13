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
  const shots = scenes.slice(0, 6).concat(['twist-01', 'close-01']).map((scene, i) => ({scene, need: 'x', kind: (i < 2 ? 'cutout' : 'photo') as 'cutout' | 'photo', candidates: [`media/p${i}.jpg`]}));
  shots.push({scene: 'twist-02', need: 'x', kind: 'photo', candidates: ['media/p0.jpg']});
  assert.deepEqual(checkShots({shots}, scenes, ok).fails, []);
  const bad = checkShots({shots}, scenes, (f) => (f === 'media/p3.jpg' ? {exists: false, status: 'ok'} : f === 'media/p4.jpg' ? {exists: true, status: 'unrecorded'} : ok()));
  assert.match(bad.fails.join('\n'), /p3\.jpg: file missing[\s\S]*p4\.jpg: unrecorded/);
  assert.deepEqual(checkShots({shots: []}, ['open', 'bars'], ok).fails, []);
});
