// The style suggester: needs found in plain words, base styles ranked by them, guest scenes proposed within the caps.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Style} from '../src/styles/spec';
import {NEED_IDS} from '../src/styles/intents';
import {NEED_WORDS, needsFor, suggestStyles} from '../src/styles/suggest';
import {guestProblems, guestRuns} from '../src/styles/guests';
import {styleIdOf} from '../src/styles/aliases';

const camera = Object.fromEntries(['establish', 'focus', 'reveal', 'context', 'cause', 'compare', 'count', 'punchline', 'breath', 'section'].map((i) => [i, {move: 'drift', how: 'slowly'}]));
const style = (id: string, o: Partial<Style>) => Style.parse({
  id, title: id, summary: 's', render: 'scenes', essence: 'e', camera, feel: {ease: 'out'}, transitions: [{id: 'cut', how: 'a cut'}],
  sound: {sfx: 'x', instruments: 'y'}, variation: ['a', 'b', 'c', 'd'], uses: ['video', 'scene'], bridges: [{id: 'b', how: 'pushes in'}], ...o,
});
const LIB = [
  style('orbit-view', {needs: ['place', 'route', 'scale'], bestFor: ['a place on Earth', 'borders and routes from above']}),
  style('chart', {needs: ['trend', 'number', 'compare'], bestFor: ['change over time', 'one big number']}),
  style('blueprint-cutaway', {needs: ['inside', 'flow', 'spec'], bestFor: ['how a machine works inside']}),
  style('archive', {needs: ['past', 'document'], bestFor: ['history told through documents']}),
  style('opener', {uses: ['title', 'scene'], needs: ['opener', 'chapter', 'end-card'], bestFor: ['a punchy opener']}),
  style('guestonly', {uses: ['scene'], needs: ['place']}),
];

test('every need has keywords, and plain lines find the right need', () => {
  for (const n of NEED_IDS) assert.ok(NEED_WORDS[n].length > 0, n);
  assert.equal(needsFor('This is where it stands on Earth')[0].need, 'place');
  assert.deepEqual(needsFor('This is where it stands on Earth')[0].words.sort(), ['earth', 'where']);
  assert.equal(needsFor('Prices rose every year since 1990, and doubled by 2020')[0].need, 'trend');
  assert.equal(needsFor('Inside, the engine turns a gear')[0].need, 'inside');
  // a word inside another word is not a hit ("map" in "mapping" is, "air" in "chair" is not)
  assert.ok(!needsFor('a chair').some((h) => h.need === 'flow'));
  assert.ok(needsFor('mapping the coast').some((h) => h.need === 'place'));
  assert.deepEqual(needsFor('नमस्ते दुनिया'), []);
});

test('"where it stands on Earth" puts the place style first; a trend topic puts the numbers style first', () => {
  const a = suggestStyles(LIB, {topic: 'The tallest dam: where it stands on Earth'});
  assert.equal(a.base[0].id, 'orbit-view');
  assert.match(a.base[0].why, /"earth".*→ place|"where".*→ place/);
  assert.ok(!a.base.some((b) => b.id === 'guestonly' || b.id === 'opener'), 'only styles made for a whole video are base styles');
  const b = suggestStyles(LIB, {topic: 'How the price of rice rose over time since 1960'});
  assert.equal(b.base[0].id, 'chart');
  assert.equal(suggestStyles(LIB, {topic: 'Inside a jet engine: how the parts work'}).base[0].id, 'blueprint-cutaway');
});

test('guests: a shot that needs what the base lacks gets a style that serves it; title styles on the first and last shots', () => {
  const shots = [
    {id: 's1', line: 'Welcome. This is the machine that keeps a city cool.'},
    {id: 's2', line: 'Inside, a motor turns a big fan and the parts move air through the pipes.'},
    {id: 's3', line: 'It stands on an island off the coast, where the map shows a desert of salt around it.'},
    {id: 's4', line: 'Its pump pushes the coolant round and round through every part of the engine.'},
    {id: 's5', line: 'Thanks for watching, and subscribe for the next one.'},
  ];
  const r = suggestStyles(LIB, {topic: 'How a giant cooling machine works inside', shots, current: 'blueprint-cutaway'});
  const by = Object.fromEntries(r.guests.map((g) => [g.shot, g]));
  assert.equal(by.s3?.need, 'place');
  assert.match(by.s3.style, /orbit-view|guestonly/);
  assert.match(by.s3.why, /the line mentions .*→ place/);
  assert.equal(by.s1?.style, 'opener');
  assert.equal(by.s5?.style, 'opener');
  assert.ok(!r.guests.some((g) => g.style === 'blueprint-cutaway'), 'the base style is never a guest');
  assert.ok(!by.s2 && !by.s4, 'shots the base style serves stay in it');
});

test('guest proposals keep inside the format caps', () => {
  const place = 'Here on the map, a city on the coast of a country, where the aerial view looks down on the region.';
  const trend = 'The number rose every year since then, doubling over time as the chart curve climbs higher and higher.';
  const past = 'A century ago, in the history of the empire, an archive letter recorded the founding of the dynasty.';
  const filler = 'The machine inside has parts and a motor and a pump that move the fuel through every pipe in turn.';
  const shots = [filler, place, filler, trend, filler, past, filler, place, filler].map((line, i) => ({id: `s${i + 2}`, line}));
  const caps = {max: 1, share: 0.3, minRun: 4};
  const r = suggestStyles(LIB, {topic: 'how a machine works inside', shots, current: 'blueprint-cutaway', format: {guests: caps}});
  assert.ok(r.guests.length > 0);
  assert.equal(new Set(r.guests.filter((g) => g.style !== 'opener').map((g) => g.style)).size, 1, 'at most one guest style (titles on the first and last shots are exempt)');
  const strict = suggestStyles(LIB, {topic: 'how a machine works inside', shots, current: 'blueprint-cutaway', format: {guests: {max: 3, share: 0.12, minRun: 4}}});
  assert.ok(strict.guests.filter((g) => g.style !== 'opener').length <= 1, 'a small share leaves room for one shot at most');
  // what it proposes passes the same check vp explainer check runs
  const byId = new Map(LIB.map((s) => [s.id, s]));
  const times = new Map(shots.map((s, i) => [s.id, [i * 7, i * 7 + 7] as const]));
  const st = new Map(r.guests.map((g) => [g.shot, g.style]));
  assert.deepEqual(guestProblems({shots: shots.map((s) => ({id: s.id, style: st.get(s.id)})), base: 'blueprint-cutaway', styles: byId, format: {guests: caps}, times}), {problems: [], advice: []});
  const long = suggestStyles(LIB, {topic: 'x', shots: [{id: 'a', line: 'the map'}], current: 'blueprint-cutaway', format: {guests: {max: 3, share: 1, minRun: 4}}});
  assert.deepEqual(long.guests, [], 'a guest run under minRun is not proposed');
});

test('renamed style ids still resolve (aliases)', () => {
  assert.equal(styleIdOf('spy-titles'), 'secret-agent');
  assert.equal(styleIdOf('secret-agent'), 'secret-agent');
  const runs = guestRuns([{id: 'a', style: 'data-story'}, {id: 'b'}], 'cutaway', new Map());
  assert.equal(runs[0].style, 'chart-story');
});

test('among equal fits, ready styles come first, then the higher score; drafts are marked', async () => {
  const {suggestionLines} = await import('../src/styles/suggest');
  const lib = [
    style('map-a', {needs: ['place'], bestFor: ['a map']}),
    style('map-b', {needs: ['place'], bestFor: ['a map']}),
    style('map-c', {needs: ['place'], bestFor: ['a map']}),
  ];
  const quality = {'map-a': {score: 8.9, status: 'draft' as const}, 'map-b': {score: 8.1, status: 'ready' as const}, 'map-c': {score: 8.4, status: 'ready' as const}};
  const r = suggestStyles(lib, {topic: 'where it stands on Earth', quality});
  assert.deepEqual(r.base.map((b) => b.id), ['map-c', 'map-b', 'map-a']);
  assert.equal(r.base[2].draft, true);
  assert.equal(r.base[0].quality, 8.4);
  const lines = suggestionLines(lib, r).join('\n');
  assert.match(lines, /map-a .*scores 8\.9, draft/);
  assert.match(lines, /prefer a ready style that fits as well/);
  // fit still comes first: a better-fitting draft stays ahead of a ready style that fits less
  const r2 = suggestStyles([...lib, style('chart', {needs: ['trend', 'number']})], {topic: 'prices rose every year since 1990', quality: {...quality, chart: {score: 7.5, status: 'draft'}}});
  assert.equal(r2.base[0].id, 'chart');
  // without audits, the spec's review and status stand in: no review means draft
  assert.equal(suggestStyles(lib, {topic: 'where it stands on Earth'}).base[0].draft, true);
});

test('rankStyles lists ready styles first, best score first', async () => {
  const {rankStyles} = await import('../src/styles/library');
  const q = {a: {score: 9, status: 'draft' as const}, b: {score: 8.2, status: 'ready' as const}, c: {score: 8.6, status: 'ready' as const}};
  assert.deepEqual(rankStyles([{id: 'a'}, {id: 'b'}, {id: 'c'}, {id: 'd'}], q).map((x) => x.id), ['c', 'b', 'a', 'd']);
});

test('the platform has lessons for styles, and the explainer reads them before the style pick', async () => {
  const {readFileSync} = await import('node:fs');
  const lessons = readFileSync(new URL('../lessons/styles.md', import.meta.url), 'utf8');
  assert.match(lessons, /^# Lessons for styles/);
  assert.match(lessons, /## Adding a lesson/);
  const skill = readFileSync(new URL('../skills/video-explainer/SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /lessons\/styles\.md/);
});
