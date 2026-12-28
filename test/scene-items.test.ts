// Tagged items a library scene reads (src/styles/scene-items.ts): chart-story/line-reveal's year axis and point notes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {itemProblems, SCENE_ITEMS} from '../src/styles/scene-items';
import {SCENE_CONTRACT} from '../src/styles/scene-contract';

const LR = 'chart-story/line-reveal', values = [1, 2, 3, 5, 8, 13];

test('item forms name only scenes the kit has, and only scenes that read items', () => {
  for (const k of Object.keys(SCENE_ITEMS)) assert.ok(SCENE_CONTRACT[k]?.reads && 'items' in SCENE_CONTRACT[k].reads!, k);
});

test('a line over years with no axis item is stopped; the axis item clears it', () => {
  const p = itemProblems(LR, {title: 'Rice yield', sub: '1966: new seeds', values, items: ['2|1966: new seeds']});
  assert.ok(p.some((x) => /axis\|<first year>\|<last year>/.test(x)), p.join('\n'));
  assert.deepEqual(itemProblems(LR, {title: 'Rice yield', sub: '1966: new seeds', values, items: ['2|1966: new seeds', 'axis|1960|1985']}), []);
});

test('no year in the words: no axis needed; no items: nothing to check here', () => {
  assert.deepEqual(itemProblems(LR, {title: 'Signups', values, items: ['3|launch']}), []);
  assert.deepEqual(itemProblems(LR, {title: 'Since 1990', values}), []);
});

test('a wrong axis or a note past the last point is named', () => {
  assert.ok(itemProblems(LR, {values, items: ['axis|1985|1960']}).some((x) => /two whole years/.test(x)));
  assert.ok(itemProblems(LR, {values, items: ['axis|1960|1985', '9|late note']}).some((x) => /points 0 to 5/.test(x)));
});

test('swiss-grid lists: rows past what the scene draws are named, and the cut row must be one of them', () => {
  const KD = 'swiss-grid/knife-delete', rows = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(itemProblems(KD, {items: rows, values: [2]}), []);
  assert.ok(itemProblems(KD, {items: rows, values: [5]}).some((x) => /not a row 0 to 4/.test(x)));
  assert.ok(itemProblems(KD, {items: [...rows, 'f', 'g'], values: [1]}).some((x) => /1 of 7 are dropped/.test(x)));
  assert.deepEqual(itemProblems('swiss-grid/programme', {items: ['x', 'y', 'z']}), []);
  assert.ok(itemProblems('swiss-grid/programme', {items: ['w', 'x', 'y', 'z']}).some((x) => /1 of 4 are dropped/.test(x)));
});

test('chart-story count scenes: items and values out of step, or a value the scene would clamp, are named', () => {
  assert.deepEqual(itemProblems('chart-story/one-mark', {items: ['2003', '2024'], values: [1, 60]}), []);
  assert.ok(itemProblems('chart-story/one-mark', {items: ['2003', '2024'], values: [80, 60]}).some((x) => /run off the chart/.test(x)));
  assert.deepEqual(itemProblems('chart-story/empty-cell', {items: ['a', 'b', 'c'], values: [1, 2]}), []);
  assert.ok(itemProblems('chart-story/empty-cell', {items: ['a', 'b'], values: [1, 2]}).some((x) => /one more than values \(3\)/.test(x)));
  assert.deepEqual(itemProblems('chart-story/break-frame', {items: ['a', 'b', 'c'], values: [1, 2, 9]}), []);
  assert.ok(itemProblems('chart-story/break-frame', {items: ['a', 'b', 'c'], values: [9, 2, 3]}).some((x) => /not above the rest/.test(x)));
  assert.deepEqual(itemProblems('chart-story/morph', {items: ['a', 'b'], values: [14, 9]}), []);
  assert.ok(itemProblems('chart-story/morph', {items: ['a', 'b'], values: [140, 9]}).some((x) => /140 would be clamped/.test(x)));
});

test('dark-report: range rings past 3, a ping count the scene would clamp, or dates not old-then-new are named', () => {
  assert.deepEqual(itemProblems('dark-report/radial-ping', {items: ['5 KM', '10 KM'], values: [2]}), []);
  assert.ok(itemProblems('dark-report/radial-ping', {items: ['a', 'b', 'c', 'd'], values: [5]}).some((x) => /1 of 4 are dropped/.test(x)));
  assert.ok(itemProblems('dark-report/radial-ping', {items: ['a'], values: [5]}).some((x) => /5 would be clamped/.test(x)));
  assert.deepEqual(itemProblems('dark-report/rewrite-time', {items: ['1995', '2024']}), []);
  assert.ok(itemProblems('dark-report/rewrite-time', {items: ['1995']}).some((x) => /two dates/.test(x)));
});

test('heat-vision: extra hidden parts, a panel past 12 breakers, spare labels or nothing over the limit are named', () => {
  assert.deepEqual(itemProblems('heat-vision/travelling-split', {items: ['HOT WATER PIPE'], values: [61]}), []);
  assert.ok(itemProblems('heat-vision/travelling-split', {items: ['a', 'b'], values: [61, 40]}).some((x) => /1 more are dropped/.test(x)));
  assert.deepEqual(itemProblems('heat-vision/isotherm-alarm', {values: [60, 34, 78]}), []);
  assert.deepEqual(itemProblems('heat-vision/isotherm-alarm', {}), []);
  assert.ok(itemProblems('heat-vision/isotherm-alarm', {values: [60, ...Array(14).fill(70)]}).some((x) => /2 of 14 temperatures are dropped/.test(x)));
  assert.ok(itemProblems('heat-vision/isotherm-alarm', {items: ['A', 'B', 'C'], values: [60, 70, 80]}).some((x) => /1 of 3 are unused/.test(x)));
  assert.ok(itemProblems('heat-vision/isotherm-alarm', {values: [60, 30, 40]}).some((x) => /nothing raises the alarm/.test(x)));
  assert.ok(itemProblems('heat-vision/isotherm-alarm', {values: [60]}).some((x) => /no temperatures/.test(x)));
});

test('orbit-view: years outside 2 to 5, areas not one per year, or an outline not in frame fractions are named', () => {
  assert.deepEqual(itemProblems('orbit-view/time-rings', {items: ['1990', '2024'], values: [620, 330]}), []);
  assert.ok(itemProblems('orbit-view/time-rings', {items: ['1990'], values: [620]}).some((x) => /2 to 5/.test(x)));
  assert.ok(itemProblems('orbit-view/time-rings', {items: ['a', 'b', 'c', 'd', 'e', 'f'], values: [1, 2, 3, 4, 5, 6]}).some((x) => /1 of 6 are dropped/.test(x)));
  assert.ok(itemProblems('orbit-view/time-rings', {items: ['1990', '2024'], values: [620]}).some((x) => /1 for 2 years/.test(x)));
  assert.deepEqual(itemProblems('orbit-view/colour-returns', {items: ['+1,240 HA'], values: [0.46, 0.55, 0.2, 0.22]}), []);
  assert.deepEqual(itemProblems('orbit-view/colour-returns', {}), []);
  assert.ok(itemProblems('orbit-view/colour-returns', {values: [460, 550, 200, 220]}).some((x) => /each 0 to 1/.test(x)));
  assert.ok(itemProblems('orbit-view/colour-returns', {values: [0.4, 0.5]}).some((x) => /4 numbers/.test(x)));
});
