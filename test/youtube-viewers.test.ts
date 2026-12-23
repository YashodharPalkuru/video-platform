import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {loadChannelAt} from '../src/studio/channels';
import {shotStarts} from '../src/explainer/moment';
import {ignoreChoices} from '../src/taste/choices';
import {scenesFromShots, signals, type VideoAnalytics} from '../src/youtube/analytics';
import {lookDue, viewerLine, viewerNotes, type Numbers} from '../src/youtube/viewers';

const repo = fileURLToPath(new URL('..', import.meta.url));
const scenes = scenesFromShots(shotStarts([['1', 0, 9], ['2', 10, 40], ['3', 41, 118]]), [{id: '1', line: 'Ice should sink like a stone'}, {id: '2', line: 'Water pulls its atoms apart'}, {id: '3', line: 'A lake freezes from the top'}]);
/** 100 points over 2 minutes: 40 of 100 leave from 0:10 to 0:20, 10 more around 1:00. */
const numbers = (views: number, title = 'How ice floats'): Numbers => {
  const watch = (t: number) => (t < 10 ? 1 : t < 20 ? 1 - (t - 10) * 0.04 : t < 60 ? 0.6 : 0.5);
  const a = {title, durationS: 120, day: 7, metrics: {views, averageViewPercentage: 41.6}, traffic: [], retention: Array.from({length: 100}, (_, i) => ({ratio: (i + 1) / 100, t: (i + 1) * 1.2, watch: watch((i + 1) * 1.2), relative: null}))} as unknown as VideoAnalytics;
  return {...a, signals: signals(a, scenes)};
};

test('viewers: the line names how many stayed, where they left and what was said there, with the views beside it', () => {
  const l = viewerLine(numbers(120))!;
  assert.match(l, /"How ice floats" \(120 views, few: a hint only\): 60% still watched at 0:30\. 42% of it was watched on average\./);
  assert.match(l, /In the opening: \d+ of 100 left between 0:\d\d and 0:\d\d, from the words "(Ice should sink|Water pulls its atoms)/);
  assert.match(l, /Later: 10 of 100 left .*"A lake freezes from the top"/);
  assert.doesNotMatch(viewerLine(numbers(900))!, /hint/);
  assert.equal(viewerLine(numbers(5)), undefined, 'a handful of people says nothing');
});

test('viewers: a video is looked at 3, 7, 28 and 90 days in, once each', () => {
  assert.deepEqual([lookDue(1), lookDue(3), lookDue(5, 3), lookDue(8, 5), lookDue(20, 8), lookDue(400, 95), lookDue(400)], [false, true, false, true, false, false, true]);
});

test('viewers: the channel\'s notes use the newest numbers, most viewed first, and leave out tests', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-view-')), 'chan');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  const ch = loadChannelAt(root);
  const put = (slug: string, day: number, n: Numbers) => { const d = join(root, ch.paths.videos, slug); mkdirSync(join(d, 'performance'), {recursive: true}); writeFileSync(join(d, 'brief.md'), `# ${slug}\n`); writeFileSync(join(d, 'performance', `d${day}-en.json`), JSON.stringify(n)); };
  put('a', 7, numbers(50, 'A early')); put('a', 28, numbers(100, 'A')); put('b', 7, numbers(300, 'B')); put('t', 7, numbers(900, 'Test'));
  ignoreChoices(join(root, ch.paths.videos, 't'), 'a test');
  assert.deepEqual(viewerNotes(root, ch).split('\n').map((l) => l.slice(0, 5)), ['- "B"', '- "A"']);
});
