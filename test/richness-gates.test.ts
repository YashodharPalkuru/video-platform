import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel} from '../src/schema/channel';
import {Storyboard} from '../src/schema/storyboard';
import {checkVariety} from '../src/standard/variety';
import {varietyGate, mediaGate} from '../src/standard/early';
import {LIBRARY, libraryCatalogue, libraryUsage, describeUsage} from '../src/standard/library';

const rules = Channel.parse({version: 1, name: 'T'}).standard.variety;
type S = {id: string; component: string; ground?: string; props?: Record<string, unknown>};
const board = (scenes: S[]) => Storyboard.parse({version: 1, meta: {slug: 'v', title: {en: 'V'}, ground: 'ink'}, scenes});
const same = board(Array.from({length: 16}, (_, i) => ({id: `${['cold', 'primer', 'mech', 'close'][Math.floor(i / 4)]}-0${i % 4 + 1}`, component: i % 2 ? 'Chips' : 'Browser'})));

test('variety gate: a same-looking storyboard blocks and goes back to Visuals with every fail and the catalogue', () => {
  const g = varietyGate(checkVariety(same, rules), libraryCatalogue());
  assert.equal(g.ok, false);
  assert.equal(g.estimated, false);
  assert.equal(g.at, 'visuals');
  assert.equal(g.fix?.step, 'visuals');
  for (const f of g.fails) assert.ok(g.fix?.instruction.includes(f));
  assert.match(g.fix!.instruction, /MediaSplit: image one side/);
  assert.match(g.fix!.instruction, /blueprint: navy grid/);
});

test('variety gate: skipped (short) storyboards pass with no fix', () => {
  const g = varietyGate({ok: true, skipped: true, fails: []});
  assert.deepEqual([g.ok, g.fix, g.fails], [true, null, []]);
});

test('media gate: missing/blocked files go back to Visuals; files that need a person pause with advice', () => {
  const bad = mediaGate({ok: false, needsPerson: false, items: [{path: 'media/a.jpg', status: 'missing', reasons: ['file not found']}]});
  assert.equal(bad.ok, false);
  assert.equal(bad.fix?.step, 'visuals');
  assert.match(bad.fix!.instruction, /vp media get/);
  const pause = mediaGate({ok: true, needsPerson: true, items: [{path: 'media/b.jpg', status: 'pause', reasons: ['shows a person']}]});
  assert.equal(pause.ok, false);
  assert.equal(pause.fix?.step, 'visuals', 'Visuals first tries a cleared swap');
  assert.match(pause.fix!.instruction, /media\/b\.jpg: shows a person[\s\S]*owner then clears it/);
  assert.match(pause.advice!, /vp media clear/);
  assert.equal(mediaGate({ok: true, needsPerson: false, items: [{path: 'media/c.jpg', status: 'ok', reasons: []}]}).ok, true);
});

test('library usage: used vs unused grounds, layouts and media; channel grounds narrow the catalogue', () => {
  const sb = board([
    {id: 'cold-01', component: 'FullBleed', ground: 'photo', props: {media: {src: 'media/moon.jpg'}}},
    {id: 'cold-02', component: 'Chips', ground: 'ink'},
    {id: 'mech-01', component: 'MediaSplit', ground: 'paper', props: {media: {src: 'media/loop.gif'}}},
    {id: 'mech-02', component: 'MediaSplit', ground: 'dark'},
  ]);
  const u = libraryUsage(sb);
  assert.deepEqual(u.grounds.used, {photo: 1, ink: 2, paper: 1});
  assert.deepEqual(u.layouts.used, {FullBleed: 1, MediaSplit: 2});
  assert.ok('Gif' in u.media.used && 'Photo' in u.media.used);
  assert.equal(u.media.scenesWithMedia, 2);
  assert.deepEqual(u.sectionsWithoutMedia, []);
  assert.ok(u.layouts.unused.includes('PinBoard'));
  assert.ok(u.coverage > 0 && u.coverage < 1);
  assert.match(describeUsage(u), /% of the kit used/);
  const narrow = libraryUsage(sb, {grounds: ['paper', 'ink']} as never);
  assert.deepEqual(narrow.grounds.unused, []);
  assert.doesNotMatch(libraryCatalogue({grounds: ['paper', 'ink']} as never), /blueprint/);
  assert.equal(new Set(LIBRARY.map((i) => i.name)).size, LIBRARY.length);
});
