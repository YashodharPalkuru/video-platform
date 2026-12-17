import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, writeFileSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {blockedTitles, ideasConfig, isDue, lastSlot, mergeScout, nextSlot, overlap, parseScout, parseTalk, ranked, repeatOf, reword, seriesDue, type IdeasFile, Idea} from '../src/ideas/ideas';
import {readIdeas, writeIdeas} from '../src/ideas/store';

const at = (h: number, m = 0, day = 18) => new Date(2026, 11, day, h, m);
const T = ['08:00', '19:00'];
const empty = (): IdeasFile => ({version: 1, ideas: [], runs: []});

test('run times: last and next slot on the local clock', () => {
  assert.equal(lastSlot(at(9), T).getTime(), at(8).getTime());
  assert.equal(lastSlot(at(20), T).getTime(), at(19).getTime());
  assert.equal(lastSlot(at(7), T).getTime(), at(19, 0, 17).getTime(), 'before the first time: yesterday evening');
  assert.equal(nextSlot(at(9), T).getTime(), at(19).getTime());
  assert.equal(nextSlot(at(20), T).getTime(), at(8, 0, 19).getTime());
});

test('due once per missed time; a failed run also waits for the next time', () => {
  assert.equal(isDue(empty(), at(9), T), true, 'never ran');
  const ran = (d: Date, ok = true): IdeasFile => ({...empty(), runs: [{at: d.toISOString(), ok}]});
  assert.equal(isDue(ran(at(8, 5)), at(9), T), false);
  assert.equal(isDue(ran(at(8, 5), false), at(9), T), false);
  assert.equal(isDue(ran(at(8, 5)), at(19, 1), T), true);
  assert.equal(isDue(ran(at(8, 5, 15)), at(9), T), true, 'away for days: one run, not one per missed time');
});

test('config defaults', () => {
  assert.deepEqual(ideasConfig(undefined), {enabled: true, times: ['08:00'], count: 5, topics: [], sources: [], news: true});
  assert.equal(ideasConfig({times: ['07:30'], count: 3, model: 'sonnet'}).model, 'sonnet');
});

test('series due date = last release + cadence', () => {
  const s = {id: 'ai', title: 'AI', cadence: 7};
  const d = seriesDue(s, [{episode: 1, releasedAt: '2026-12-17T16:00:00Z'}], new Date('2026-12-18T00:00:00Z'));
  assert.equal(d.next, 2);
  assert.equal(d.dueAt, '2026-12-24T16:00:00.000Z');
  assert.equal(d.daysLeft, 7);
  assert.equal(seriesDue({id: 'ai', title: 'AI'}, [{episode: 1, releasedAt: '2026-12-17T16:00:00Z'}], new Date()).dueAt, undefined, 'no cadence: not dated');
  assert.equal(seriesDue(s, [{episode: 1}, {episode: 2}], new Date()).next, 3, 'unreleased episodes still count');
});

test('repeats by word overlap', () => {
  assert.ok(overlap('How do GPUs speed up AI?', 'Why GPUs sped up AI') > 0.3);
  assert.equal(repeatOf('Why undersea cables carry the internet', ['How undersea cables carry the internet']), 'How undersea cables carry the internet');
  assert.equal(repeatOf('How fog landing works', ['How undersea cables carry the internet']), undefined);
});

test('merge: replaces waiting ideas, keeps saved/dropped, skips repeats, series first, at most count', () => {
  const now = '2026-12-18T02:30:00.000Z';
  const old = (title: string, status: Idea['status'], extra: Partial<Idea> = {}): Idea => Idea.parse({id: title.toLowerCase().replace(/\W+/g, '-'), title, status, at: now, ...extra});
  const file: IdeasFile = {...empty(), ideas: [old('Old waiting idea', 'new'), old('Saved fog landing idea', 'saved'), old('Dropped chip fabs', 'dropped', {dropped: {at: now, reason: 'too hard'}})]};
  const blocked = blockedTitles(file, [{title: 'What sped up AI?'}], new Date(now));
  assert.ok(blocked.includes('Dropped chip fabs') && blocked.includes('What sped up AI?') && !blocked.includes('Old waiting idea'));
  const fresh = [
    {title: 'Undersea cables', score: 6},
    {title: 'Dropped chip fabs again', score: 9},
    {title: 'GPU memory: the next AI wall', kind: 'series' as const, series: {id: 'ai', episode: 2}, score: 5},
    {title: 'How a 3 nm chip is made', score: 8},
    {title: 'Fog landing: saved idea', score: 7},
  ];
  const r = mergeScout(file, fresh, blocked, 2, now);
  assert.equal(r.kept, 2);
  assert.deepEqual(r.file.ideas.filter((i) => i.status === 'new').map((i) => i.title), ['GPU memory: the next AI wall', 'How a 3 nm chip is made']);
  assert.ok(r.repeats.some((x) => x.startsWith('Dropped chip fabs again')));
  assert.ok(!r.file.ideas.some((i) => i.title === 'Old waiting idea'));
  assert.equal(r.file.ideas.filter((i) => i.status !== 'new').length, 2);
  assert.equal(ranked(r.file.ideas)[0].kind, 'series');
});

test('drops older than 60 days stop blocking', () => {
  const f: IdeasFile = {...empty(), ideas: [Idea.parse({id: 'old-drop', title: 'Old drop', status: 'dropped', at: '2026-01-01', dropped: {at: '2026-01-01T00:00:00Z'}})]};
  assert.deepEqual(blockedTitles(f, [{title: 'Dropped video', dropped: {at: '2026-01-01T00:00:00Z'}}], new Date('2026-12-18')), []);
});

test('parse the scout answer: unknown series becomes a single video, bad urls dropped, score clamped', () => {
  const answer = 'Here:\n```json\n' + JSON.stringify({ideas: [
    {title: 'A', kind: 'series', series: {id: 'ai', episode: 2}, score: 14, sources: [{label: 'Reuters', url: 'https://x.test/a', date: '2026-12-16'}, {label: 'bad', url: 'javascript:1'}]},
    {title: 'B', kind: 'series', series: {id: 'nope'}},
    {nope: 1},
  ]}) + '\n```';
  const [a, b, ...rest] = parseScout(answer, ['ai']);
  assert.equal(rest.length, 0);
  assert.deepEqual(a.series, {id: 'ai', episode: 2});
  assert.equal(a.score, 10);
  assert.equal(a.sources!.length, 2); assert.equal(a.sources![1].url, undefined);
  assert.equal(b.kind, 'evergreen'); assert.equal(b.series, undefined);
  assert.throws(() => parseScout('no json here', []));
});

test('talk it through: rewrite keeps the old wording', () => {
  const idea = Idea.parse({id: 'fog-landing', title: 'Fog landing', pitch: 'p', at: 'x'});
  const t = parseTalk(JSON.stringify({reply: 'Made it about Delhi.', idea: {title: 'Fog landing at Delhi', pitch: 'p2'}}), []);
  assert.equal(t.reply, 'Made it about Delhi.');
  const n = reword(idea, t.idea!, 'y');
  assert.equal(n.title, 'Fog landing at Delhi');
  assert.equal(n.versions[0].title, 'Fog landing');
  assert.equal(parseTalk('{"reply":"Only an answer"}', []).idea, undefined);
});

test('read/write ideas.json; a broken file is kept aside', () => {
  const d = mkdtempSync(join(tmpdir(), 'ideas-'));
  assert.deepEqual(readIdeas(d).ideas, []);
  writeIdeas(d, {...empty(), runs: Array.from({length: 40}, (_, i) => ({at: String(i), ok: true}))});
  assert.equal(readIdeas(d).runs.length, 30);
  mkdirSync(join(d, 'ideas'), {recursive: true});
  writeFileSync(join(d, 'ideas/ideas.json'), '{broken');
  assert.deepEqual(readIdeas(d).ideas, []);
  assert.ok(existsSync(join(d, 'ideas/ideas.json.bad')));
});
