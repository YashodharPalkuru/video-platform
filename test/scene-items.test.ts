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
