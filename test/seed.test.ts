import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBeats, seedStoryboard} from '../src/engine/seed';

const md = `# Beat sheet

| Scene id | Narration | Picture |
|---|---|---|
| cold-01 | Every {#site}website you load. | Address bar |
| cold-02 | Right now, it is {#swap}swapped. | Two locks |
| mech-01 | Step one. | Line |
| mech-02 | (owner writes this line; about 8 s) | Slot |
`;

test('voice first: the beat sheet seeds the storyboard with Draft scenes and base narration', () => {
  const rows = parseBeats(md);
  assert.deepEqual(rows.map((r) => r.id), ['cold-01', 'cold-02', 'mech-01', 'mech-02']);
  const r = seedStoryboard(rows, null, {slug: 'q', title: 'q', base: 'en', langs: ['en']});
  assert.equal(r.sb.scenes.length, 4);
  assert.equal(r.sb.scenes[3].narration, undefined, 'an owner slot is not voiced');
  assert.deepEqual(r.sb.scenes[0], {id: 'cold-01', section: 'cold', component: 'Draft', narration: {en: 'Every {#site}website you load.'}, props: {}});
  assert.deepEqual(r.added, ['cold-01', 'cold-02', 'mech-01', 'mech-02']);
});

test('voice first: a re-sync keeps Visuals work, takes changed lines, drops removed scenes', () => {
  const prev = {version: 1, meta: {base: 'en'}, scenes: [
    {id: 'cold-01', component: 'Title', narration: {en: 'Every {#site}website you load.', hi: 'x'}, props: {a: 1}},
    {id: 'cold-02', component: 'Lock', narration: {en: 'old line', hi: 'y'}, props: {b: 2}},
    {id: 'gone-01', component: 'X', narration: {en: 'z'}},
  ]};
  const r = seedStoryboard(parseBeats(md), prev as Parameters<typeof seedStoryboard>[1], {slug: 'q', title: 'q', base: 'en', langs: ['en']});
  assert.deepEqual(r.sb.scenes[0], prev.scenes[0], 'unchanged scene kept whole');
  assert.deepEqual(r.sb.scenes[1], {id: 'cold-02', component: 'Lock', narration: {en: 'Right now, it is {#swap}swapped.'}, props: {b: 2}}, 'changed line: picture kept, translation dropped');
  assert.deepEqual([r.added, r.changed, r.removed], [['mech-01', 'mech-02'], ['cold-02'], ['gone-01']]);
});

test('seed: scenes Visuals split from a beat survive a re-sync while their line is unchanged', () => {
  const rows = [{id: 'a-01', narration: 'One line. {#x}Then the next.'}, {id: 'a-02', narration: 'Second beat.'}];
  const prev = {version: 1, meta: {}, scenes: [
    {id: 'a-01a', component: 'Photo', narration: {en: 'One line.'}, props: {k: 1}},
    {id: 'a-01b', component: 'Chart', narration: {en: '{#x}Then the next.'}, props: {k: 2}},
    {id: 'a-02', component: 'Card', narration: {en: 'Second beat.'}, props: {}},
  ]};
  const r = seedStoryboard(rows, prev as any, {slug: 's', title: 's', base: 'en', langs: ['en']});
  assert.deepEqual(r.sb.scenes.map((s) => s.id), ['a-01a', 'a-01b', 'a-02']);
  assert.deepEqual([r.added, r.removed, r.changed], [[], [], []]);
  // The script changed the beat: the splits no longer speak it, so the beat goes back to Visuals as one Draft.
  const r2 = seedStoryboard([{id: 'a-01', narration: 'A new line.'}, rows[1]], prev as any, {slug: 's', title: 's', base: 'en', langs: ['en']});
  assert.deepEqual(r2.sb.scenes.map((s) => s.id), ['a-01', 'a-02']);
  assert.deepEqual(r2.removed, ['a-01a', 'a-01b']);
});

test('shots: a shot for a split scene (mech-03b) counts for its beat (mech-03)', async () => {
  const {checkShots} = await import('../src/media/shots');
  const list = {shots: [{scene: 'mech-03b', need: 'x', kind: 'photo' as const, candidates: ['media/a.jpg'], pick: 'media/a.jpg'}]};
  const r = checkShots(list as any, ['mech-03'], () => ({exists: true, status: 'cleared'}));
  assert.ok(!r.fails.some((f) => /does not have/.test(f)), JSON.stringify(r.fails));
});
