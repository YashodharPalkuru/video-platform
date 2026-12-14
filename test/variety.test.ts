import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel} from '../src/schema/channel';
import {Storyboard} from '../src/schema/storyboard';
import {checkVariety, varietyStats, describeVariety, sectionOf, groundOf} from '../src/standard/variety';
import {validateStoryboard} from '../src/engine/validate';
import {buildPlan} from '../src/engine/plan';
import {z} from 'zod';

// Each rule's own message is tested with every rule blocking (advisory: []); the advisory split has its own test.
const defaults = {...Channel.parse({version: 1, name: 'T'}).standard.variety, advisory: [] as string[]};
// The v1.2/1.3 rules alone; the v1.4/1.5 rules (sound, presenter, motion, media reuse, icons, hook, ending) have their own tests below.
const rules = {...defaults, minSfxShare: null, sfxAtTransitions: null, characterPerSection: null, maxMotionShare: null, minMotionTypes: null, maxCameraPerScene: null, maxMediaReuse: null, requireMusic: null, maxIconShare: null, hookMediaS: null, endingNew: null, endingCallback: null,
  // The v1.2 ground rules (off by default from v1.5) keep their tests.
  maxGroundRun: 3, minGrounds: 4, sectionChangesGround: true, maxGrounds: null, minHomeShare: null};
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
    for (let i = 0; i < 4; i++) scenes.push({id: `${sec}-0${i + 1}`, component: comps[(k * 4 + i) % comps.length], ground: i === 3 ? 'paper' : g, transition: i === 3 ? 'push' : undefined, src: i % 2 ? `media/${sec}-${i}.jpg` : undefined});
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

test('variety v1.5: one home ground with at most two fields; a carousel of grounds fails with the fix named', () => {
  const only = {...rules, maxGroundRun: null, minGrounds: 2, sectionChangesGround: null, transitionAtSections: null, maxComponentShare: null, maxComponentRun: null, minMediaShare: null, maxNoMediaRun: null, maxGrounds: 3, minHomeShare: 0.5};
  const ids = same.scenes.map((s) => s.id);
  const carousel = board(ids.map((id, i) => ({id, component: 'Title', ground: ['ink', 'paper', 'blueprint', 'deep', 'light'][i % 5]})));
  const r = checkVariety(carousel, only);
  assert.match(r.fails.join('\n'), /5 grounds .* max 3/); assert.match(r.fails.join('\n'), /home ground .* need 50%/);
  const home = board(ids.map((id, i) => ({id, component: 'Title', ground: i % 4 === 3 ? 'ink' : 'paper'})));
  assert.deepEqual(checkVariety(home, only).fails, []);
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
  const good = checkVariety(mk(ids.map((_, i) => [kinds[i % 9], kinds[(i + 4) % 9]]), undefined, (i) => `media/p${i}.jpg`), {...only, endingCallback: null});
  assert.deepEqual(good.fails, []);
});

// v1.5: icons, hook and ending. Every other rule off so each fail is about the rule under test.
const v15 = {...rules, maxIconShare: null, hookMediaS: null, endingNew: null, endingCallback: null, maxGroundRun: null, minGrounds: null, sectionChangesGround: null, transitionAtSections: null, maxComponentShare: null, maxComponentRun: null, minMediaShare: null, maxNoMediaRun: null};
type P = {id: string; component: string; props?: Record<string, unknown>};
const pboard = (scenes: P[]) => Storyboard.parse({version: 1, meta: {slug: 'v', title: {en: 'V'}}, scenes});
// The 13 Dec draft's shape: a padlock drawn by QLock and by a `lock: true` flag on other layouts, plus the padlock photo and its cutout.
const locks = pboard([
  {id: 'cold-01', component: 'QLock', props: {media: {src: 'media/qbe-padlock.jpg'}}},
  {id: 'cold-02', component: 'QShare', props: {value: 73}},
  {id: 'cold-03', component: 'QMachine', props: {lock: true}},
  {id: 'mech-01', component: 'QWire', props: {media: {src: 'media/qbe-fibre.jpg'}}},
  {id: 'mech-02', component: 'QLock', props: {state: 'old'}},
  {id: 'mech-03', component: 'QSplit', props: {b: {glyph: 'block'}}},
  {id: 'mech-04', component: 'QDoc', props: {lock: true}},
  {id: 'mech-05', component: 'QBars', props: {rows: []}},
  {id: 'mech-06', component: 'QLock', props: {media: {src: 'media/qbe-padlock-cut.png'}}},
  {id: 'twist-01', component: 'Character', props: {pose: 'think'}},
  {id: 'close-01', component: 'QCards', props: {media: {src: 'media/qbe-padlock-cut.png'}}},
  {id: 'close-02', component: 'QLock', props: {media: {src: 'media/qbe-padlock.jpg'}}},
]);

test('variety v1.5: one icon or one photo in more than a quarter of scenes fails, naming it and the scenes', () => {
  const r = checkVariety(locks, {...v15, maxIconShare: 0.25});
  const f = r.fails.join('\n');
  assert.match(f, /the lock icon in 6 of 12 scenes \(cold-01, cold-03, mech-02, mech-04, mech-06, close-02; max 3, 25%\)/);
  assert.match(f, /the media\/qbe-padlock photo \(and its cutouts\) in 4 of 12 scenes \(cold-01, mech-06, close-01, close-02/);
  assert.doesNotMatch(f, /fibre|block/);
  // A channel names what its components draw: QCards draws a padlock on every card.
  const named = checkVariety(locks, {...v15, maxIconShare: 0.25, iconComponents: {QCards: 'lock', 'QSplit.b': 'lock'}});
  assert.match(named.fails.join('\n'), /the lock icon in 8 of 12 scenes/);
  assert.equal(checkVariety(locks, {...v15, maxIconShare: 0.6}).ok, true);
});

test('variety v1.5: the hook needs real media or the presenter; with no timings the first 2 scenes are judged', () => {
  const f = checkVariety(locks, {...v15, hookMediaS: 10}).fails;
  assert.equal(f.length, 1);
  assert.match(f[0], /hook without real media: cold-02 \(no timings yet, so the first 2 scenes were checked\).*open on a real thing/);
  const timing = locks.scenes.map((s, i) => ({id: s.id, from: i * 4, to: i * 4 + 4}));
  assert.match(checkVariety(locks, {...v15, hookMediaS: 10}, timing).fails[0], /cold-02 \(from 4 s\), cold-03 \(from 8 s\) start in the first 10 s/);
  const presenter = pboard([{id: 'cold-01', component: 'Character'}, {id: 'cold-02', component: 'X', props: {media: {src: 'media/a.mp4'}}}, ...locks.scenes.slice(2) as P[]]);
  assert.equal(checkVariety(presenter, {...v15, hookMediaS: 10}).ok, true);
});

test('variety v1.5: an ending that only repeats earlier layouts and photos fails; a new one passes', () => {
  const f = checkVariety(locks, {...v15, endingNew: true}).fails;
  assert.match(f.join('\n'), /the ending \(close-02\) only repeats earlier pictures \(QLock, media\/qbe-padlock\.jpg all used before\): end on something new/);
  // With timings, the ending is every scene starting in the last 20 s: close-01 brings QCards (new), so it passes.
  const timing = locks.scenes.map((s, i) => ({id: s.id, from: i * 10, to: i * 10 + 10}));
  assert.equal(checkVariety(locks, {...v15, endingNew: true}, timing).ok, true);
  const fresh = pboard([...locks.scenes.slice(0, -1) as P[], {id: 'close-02', component: 'QLock', props: {media: {src: 'media/new-photo.jpg'}}}]);
  assert.equal(checkVariety(fresh, {...v15, endingNew: true}).ok, true);
});

test('variety v1.5: the running example (Stage) skips layout limits but has its own share and run limits', () => {
  const only = {...rules, maxGroundRun: null, minGrounds: null, sectionChangesGround: null, transitionAtSections: null, minMediaShare: null, maxNoMediaRun: null};
  const comp = (i: number) => (i % 4 === 3 ? ['Photo', 'Chart', 'Character', 'Quote'][Math.floor(i / 4)] : 'Stage');
  const ok = board(Array.from({length: 16}, (_, i) => ({id: `${['cold', 'primer', 'mech', 'close'][Math.floor(i / 4)]}-0${i % 4 + 1}`, component: i % 2 ? comp(i) : ['Photo', 'Chart', 'Character', 'Quote', 'Map', 'Card', 'Bars', 'List'][i / 2]})));
  assert.deepEqual(checkVariety(ok, only).fails, []);
  const all = board(Array.from({length: 10}, (_, i) => ({id: `mech-0${i}`, component: i === 9 ? 'Photo' : 'Stage'})));
  const f = checkVariety(all, only).fails.join('\n');
  assert.match(f, /running example \(Stage\) in 9 of 10 scenes \(max 50%\)/);
  assert.match(f, /running example 9 scenes in a row from mech-00 \(max 4\)/);
  assert.doesNotMatch(f, /Stage in 9 of 10|Stage 9 times in a row/);
});

test('variety: the ending must come back to the hook (endingCallback)', () => {
  const r = {...v15, minScenes: 1, endingCallback: true};
  const sc = (id: string, src?: string) => ({id, component: 'C' + id, ...(src ? {props: {media: {src}}} : {})});
  const away = {meta: {ground: 'paper'}, scenes: [sc('a', 'media/soup.jpg'), sc('b'), sc('c'), sc('d', 'media/other.jpg')]};
  assert.ok(checkVariety(away as any, r).fails.some((f) => /never comes back to the hook/.test(f)));
  const back = {meta: {ground: 'paper'}, scenes: [sc('a', 'media/soup.jpg'), sc('b'), sc('c'), sc('d', 'media/soup-cut.png')]};
  assert.ok(!checkVariety(back as any, r).fails.some((f) => /never comes back/.test(f)), JSON.stringify(checkVariety(back as any, r).fails));
});

test('variety: advisory rules (grounds count and the like) advise instead of blocking', () => {
  const soft = Channel.parse({version: 1, name: 'T'}).standard.variety;
  const sc = (i: number) => ({id: `s${i < 4 ? 'a' : 'b'}-0${i}`, component: 'Same', ground: ['paper', 'ink', 'blueprint', 'chalk'][i % 4]});
  const sb = {meta: {ground: 'paper'}, scenes: Array.from({length: 8}, (_, i) => sc(i))};
  const loose = {...soft, minScenes: 1, requireMusic: null, characterPerSection: null, minMediaShare: null, maxNoMediaRun: null, hookMediaS: null, endingNew: null, endingCallback: null, minSfxShare: null, sfxAtTransitions: null, transitionAtSections: null, minMotionTypes: null};
  const r = checkVariety(sb as any, loose as any);
  assert.ok(r.advice?.some((a) => /grounds/.test(a)), JSON.stringify(r));
  assert.ok(!r.fails.some((f) => /grounds/.test(f)), JSON.stringify(r.fails));
  const hard = checkVariety(sb as any, {...loose, advisory: []} as any);
  assert.ok(hard.fails.some((f) => /grounds/.test(f)));
});
