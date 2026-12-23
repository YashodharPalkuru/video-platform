import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {loadChannelAt} from '../src/studio/channels';
import {addChoice, backfill, channelChoices, choiceOf, choicesInChat, ignoreChoices, readChoices, tasteByStep, tasteNotes} from '../src/taste/choices';

const repo = fileURLToPath(new URL('..', import.meta.url));
const card = {step: 'story', question: 'Which story?', options: [{id: 'a', title: 'The puzzle', body: 'It melts', recommended: true}, {id: 'b', title: 'The person', note: 'slower'}, {id: 'c', title: 'The number', image: 'look/x.png'}]};
const at = (n: number) => `2026-12-23T0${n}:00:00.000Z`;

test('a choice keeps what was turned down; the count compares the recommendation with luck', () => {
  const a = choiceOf(card, 'a', at(1)), b = choiceOf(card, 'b', at(2));
  assert.deepEqual(a.options.map((o) => o.title), ['The puzzle', 'The person', 'The number']);
  const [s] = tasteByStep([a, b, choiceOf({step: 'story', options: [{id: 'x', title: 'Go on', recommended: true}]}, 'x', at(3))]);
  assert.deepEqual([s.picks, s.recommended, s.taken, Math.round(s.luck * 100)], [3, 2, 1, 33], 'a card with one option says nothing about taste');
});

test('earlier picks come from the chats, once; a test video does not count; vp taste shows them', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-taste-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const ch = loadChannelAt(root), v = (s: string) => join(root, 'videos', s);
  for (const s of ['tea', 'rice', 'try']) mkdirSync(v(s), {recursive: true});
  mkdirSync(join(root, 'out', 'studio', 'chat'), {recursive: true});
  const chat = (slug: string, picked?: string) => writeFileSync(join(root, 'out', 'studio', 'chat', `${slug}.json`), JSON.stringify({messages: [{id: '1', role: 'claude', at: at(1), text: '', blocks: [{kind: 'pick', ...card, ...(picked ? {picked} : {})}]}, {id: '2', role: 'you', at: at(2), text: 'Picked'}]}));
  chat('tea', 'b'); chat('rice'); chat('try', 'c');
  writeFileSync(join(root, 'out', 'studio', 'chat', 'rice.json'), JSON.stringify({messages: [{id: '1', role: 'claude', at: at(1), text: '', blocks: [{kind: 'pick', ...card}]}]}));
  assert.equal(backfill(root, ch), 2, 'an open card is no pick');
  assert.equal(backfill(root, ch), 0, 'nothing twice');
  addChoice(v('rice'), choiceOf(card, 'a', at(3)));
  chat('rice', 'a');
  assert.equal(backfill(root, ch), 0, 'a pick recorded at the click is not added again from the chat');
  ignoreChoices(v('try'), 'a test video');
  assert.equal(readChoices(v('try')).choices.length, 1, 'kept, not counted');
  assert.deepEqual(channelChoices(root, ch).map((c) => [c.slug, c.picked]), [['tea', 'b'], ['rice', 'a']]);
  const r = spawnSync(process.execPath, [join(repo, 'cli', 'vp.mjs'), '--channel', root, 'taste', '--step', 'story'], {encoding: 'utf8'});
  assert.match(r.stdout, /story\s+2 picks {2}recommended taken 1 of 2 \(50%, luck 33%\)/, r.stderr);
  assert.match(r.stdout, /○ The puzzle \(recommended\)\n {2}● The person/);
});

test('words typed instead of a pick are kept with the card they answer', () => {
  const m = (role: 'you' | 'claude', text: string, picked?: string, card_ = role === 'claude') => ({id: text, role, at: at(1), text, ...(card_ ? {blocks: [{kind: 'pick' as const, ...card, ...(picked ? {picked} : {})}]} : {})});
  const got = (...messages: ReturnType<typeof m>[]) => choicesInChat({messages}).map((c) => [c.picked, c.said]);
  assert.deepEqual(got(m('claude', 'x'), m('you', 'can we mix A and C?')), [[undefined, 'can we mix A and C?']]);
  assert.deepEqual(got(m('claude', 'x'), m('claude', 'y', 'a'), m('you', 'more like this')), [['a', undefined]], 'a replaced card was not answered, and a picked one keeps its pick');
  const [s] = tasteByStep([choiceOf(card, undefined, at(1), 'mix them')]);
  assert.deepEqual([s.picks, s.typed, s.recommended], [0, 1, 0]);
});

test('taste notes: only what taught something, newest first', () => {
  const card = {step: 'hook', options: [{id: 'a', title: 'The number', recommended: true as const}, {id: 'b', title: 'The question'}]};
  const t = tasteNotes([{...choiceOf(card, 'a', '2026-01-01'), slug: 'one'}, {...choiceOf(card, 'b', '2026-01-02'), slug: 'two'}, {...choiceOf(card, undefined, '2026-01-03', 'too\ndramatic'), slug: 'three'}]);
  assert.deepEqual(t.split('\n').map((l) => l.split(':')[0]), ['- hook (three)', '- hook (two)']);
  assert.match(t, /said "too dramatic"[\s\S]*picked "The question" over the recommended "The number"/);
});

test('a message the studio wrote itself is not the owner\'s answer', () => {
  const card = {kind: 'pick' as const, step: 'build', options: [{id: 'a', title: 'Go on', recommended: true}, {id: 'b', title: 'Stop'}]};
  const m = (role: 'you' | 'claude', text: string, blocks?: unknown) => ({id: text, role, at: '2026-01-01', text, blocks}) as never;
  assert.deepEqual(choicesInChat({messages: [m('claude', 'q', [card]), m('you', 'The studio finished: Build a draft.\ndone')]}), []);
  assert.deepEqual(choicesInChat({messages: [m('claude', 'q', [card]), m('you', 'The studio finished: Build a draft.\ndone'), m('you', 'slower please')]}).map((c) => c.said), ['slower please']);
});
