import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel} from '../src/schema/channel';
import {Storyboard} from '../src/schema/storyboard';
import {checkVariety, varietyStats, describeVariety, sectionOf, groundOf} from '../src/standard/variety';
import {validateStoryboard} from '../src/engine/validate';
import {buildPlan} from '../src/engine/plan';
import {z} from 'zod';

const defaults = Channel.parse({version: 1, name: 'T'}).standard.variety;
// The v1.2/1.3 rules alone; the v1.4 rules (sound, presenter, motion, media reuse) have their own tests below.
const rules = {...defaults, minSfxShare: null, sfxAtTransitions: null, characterPerSection: null, maxMotionShare: null, minMotionTypes: null, maxCameraPerScene: null, maxMediaReuse: null, requireMusic: null};
type S = {id: string; component: string; ground?: string; transition?: string; src?: string};
const board = (scenes: S[], ground = 'ink') => Storyboard.parse({
  version: 1, meta: {slug: 'v', title: {en: 'V'}, ground},
  scenes: scenes.map((s) => ({id: s.id, component: s.component, ...(s.ground ? {ground: s.ground} : {}), ...(s.transition ? {motion: {transition: s.transition}} : {}), ...(s.src ? {props: {media: {src: s.src}}} : {})})),
});
// Today's drafts: one ground, no transitions, a few components over and over (quantum EN: 45 scenes, ChipsXL 9, Browser 8).
const same = board(Array.from({length: 16}, (_, i) => ({id: `${['cold', 'primer', 'mech', 'close'][Math.floor(i / 4)]}-0${i % 4 + 1}`, component: i % 2 ? 'Chips' : 'Browser'})));

test('variety: one ground, no section transitions and repeated layouts fail with named fixes', () => {
  const r = checkVariety(same, rules);
  assert.equal(r.ok, false);
  assert.match(r.fails.join('\n'), /16 scenes in a row on "ink" from cold-01/);
  assert.match(r.fails.join('\n'), /1 ground \(ink\), need 4\+/);
  assert.match(r.fails.join('\n'), /section opens on the same ground .*: primer-01, mech-01, close-01/);
  assert.match(r.fails.join('\n'), /no transition into section start: primer-01, mech-01, close-01/);
  assert.match(r.fails.join('\n'), /Chips in 8 of 16 scenes \(max 3, 20%\)/);
  assert.match(describeVariety(r), /FAIL/);
});

test('variety: grounds per section, transitions at section changes and mixed layouts pass', () => {
  const plan: [string, string][] = [['cold', 'ink'], ['primer', 'paper'], ['mech', 'blueprint'], ['close', 'accent']];
  const comps = ['Title', 'Chips', 'Browser', 'Number', 'Timeline', 'Diagram', 'Map', 'Photo'];
  const scenes: S[] = [];
  plan.forEach(([sec, g], k) => {
    for (let i = 0; i < 4; i++) scenes.push({id: `${sec}-0${i + 1}`, component: comps[(k * 4 + i) % comps.length], ground: i === 3 ? 'paper' : g, transition: i === 3 ? 'dotWipe' : undefined, src: i % 2 ? `media/${sec}-${i}.jpg` : undefined});
  });
  // Section ends on paper; the next section must open on something else.
  scenes[4].ground = 'ink'; scenes[8].ground = 'blueprint';
  const r = checkVariety(board(scenes), rules);
  assert.deepEqual(r.fails, []);
  assert.equal(r.ok, true);
  assert.equal(varietyStats(board(scenes)).sectionChanges.length, 3);
});

test('variety: short storyboards (Shorts, demos) are skipped; null switches a rule off', () => {
  const short = board(same.scenes.slice(0, 6).map((s) => ({id: s.id, component: s.component})));
  assert.equal(checkVariety(short, rules).skipped, true);
  const loose = {...rules, maxGroundRun: null, minGrounds: null, sectionChangesGround: null, transitionAtSections: null, maxComponentShare: null, maxComponentRun: null, minMediaShare: null, maxNoMediaRun: null};
  assert.equal(checkVariety(same, loose).ok, true);
  assert.equal(sectionOf({id: 'mech-03'}), 'mech');
  assert.equal(sectionOf({id: 'x-1', section: 'mechanism'}), 'mechanism');
});

test('variety v1.5: a storyboard with no music bed fails with the fix named; a bed passes', () => {
  const b = board(same.scenes.map((s) => ({id: s.id, component: s.component})));
  const only = {...rules, maxGroundRun: null, minGrounds: null, sectionChangesGround: null, transitionAtSections: null, maxComponentShare: null, maxComponentRun: null, minMediaShare: null, maxNoMediaRun: null, requireMusic: true};
  assert.match(checkVariety(b, only).fails.join('\n'), /no music bed/);
  assert.equal(checkVariety({...b, music: {bed: 'focus'}}, only).ok, true);
});

test('ground: planned per scene (default = meta.ground, else light), unknown grounds rejected by validate', () => {
  const sb = board([{id: 'a-01', component: 'Title', ground: 'paper'}, {id: 'a-02', component: 'Title'}]);
  const p = buildPlan(sb, 'en', null);
  assert.deepEqual(p.scenes.map((s) => s.ground), ['paper', 'ink']);
  const noDefault = Storyboard.parse({version: 1, meta: {slug: 'v', title: {en: 'V'}}, scenes: [{id: 'a-01', component: 'Title'}]});
  assert.deepEqual(buildPlan(noDefault, 'en', null).scenes.map((s) => s.ground), ['light']);
  const reg = {Title: {props: z.object({}).passthrough()}};
  const raw = {version: 1, meta: {slug: 'v', title: {en: 'V'}}, scenes: [{id: 'a-01', component: 'Title', ground: 'neon'}, {id: 'a-02', component: 'Title', ground: 'paper'}]};
  const r = validateStoryboard(raw, reg as never, undefined, undefined, undefined, ['paper', 'ink']);
  assert.deepEqual(r.issues.filter((i) => i.level === 'error').map((i) => i.msg), ['ground "neon" is not one of the channel\'s: light, paper, ink']);
  assert.equal(validateStoryboard(raw, reg as never).ok, true, 'no channel list = any name');
});

test('variety: dark and ink are one ground (alias), so switching between them is not a change', () => {
  assert.equal(groundOf({ground: 'dark'}, {meta: {ground: 'light'}}), 'ink');
  assert.equal(groundOf({}, {meta: {ground: 'paper'}}), 'paper');
  assert.equal(groundOf({}, {meta: {}}), 'light');
});

test('old storyboards: deprecated meta.theme reads as the default ground (dark -> ink) and warns', () => {
  assert.equal(groundOf({}, {meta: {theme: 'dark'}}), 'ink');
  assert.equal(groundOf({}, {meta: {theme: 'light'}}), 'light');
  assert.equal(groundOf({ground: 'paper'}, {meta: {theme: 'dark'}}), 'paper');
  const reg = {Title: {props: z.object({}).passthrough()}};
  const r = validateStoryboard({version: 1, meta: {slug: 'v', title: {en: 'V'}, theme: 'dark'}, scenes: [{id: 'a-01', component: 'Title', ground: 'dark'}]}, reg as never);
  assert.equal(r.ok, true);
  assert.deepEqual(r.issues.map((i) => i.where), ['scene a-01', 'meta.theme']);
  assert.match(r.issues[1].msg, /"ground": "ink"/);
});

test('variety: drafts with no real media fail with the fix named', () => {
  const r = checkVariety(same, rules);
  assert.match(r.fails.join('\n'), /real media in 0 of 16 scenes \(0%, need 30%\+\)/);
  assert.match(r.fails.join('\n'), /16 scenes in a row without real media from cold-01 \(max 6\)/);
  assert.equal(varietyStats(same).mediaScenes, 0);
});

test('variety v1.4: one motion everywhere, a reused photo and no presenter fail with the fix named', () => {
  const ids = ['cold-01', 'cold-02', 'cold-03', 'mech-01', 'mech-02', 'mech-03', 'twist-01', 'twist-02', 'twist-03', 'close-01', 'close-02', 'close-03'];
  const mk = (types: string[][], comp = (i: number) => (i % 3 === 0 ? 'Character' : `C${i}`), src = (i: number) => `media/p${i % 2 ? 1 : i}.jpg`) => Storyboard.parse({
    version: 1, meta: {slug: 'v', title: {en: 'V'}},
    scenes: ids.map((id, i) => ({id, component: comp(i), props: {media: {src: src(i)}}, motion: {beats: types[i].map((type) => ({type}))}})),
  });
  const only = {...defaults, maxGroundRun: null, minGrounds: null, sectionChangesGround: null, transitionAtSections: null, maxComponentShare: null, maxComponentRun: null, minSfxShare: null, sfxAtTransitions: null, maxNoMediaRun: null, requireMusic: null};
  const bad = checkVariety(mk(ids.map(() => ['camera', 'camera']), () => 'Diagram'), only);
  const f = bad.fails.join('\n');
  assert.match(f, /media\/p1\.jpg in 6 scenes/);
  assert.match(f, /no presenter scene in sections cold, mech, twist, close/);
  assert.match(f, /motion "camera" in 24 of 24 beats/);
  assert.match(f, /1 motion types/);
  assert.match(f, /more than 1 camera beat in cold-01/);
  const kinds = ['draw', 'reveal', 'enter', 'travel', 'count', 'transform', 'highlight', 'camera', 'swap'];
  const good = checkVariety(mk(ids.map((_, i) => [kinds[i % 9], kinds[(i + 4) % 9]]), undefined, (i) => `media/p${i}.jpg`), only);
  assert.deepEqual(good.fails, []);
});
