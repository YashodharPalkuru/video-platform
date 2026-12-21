import {test} from 'node:test';
import assert from 'node:assert/strict';
import {estimateTimes} from '../src/explainer/timing';

test('estimated timings: back to back, words at 2.6 per second, never under 4 s', () => {
  const t = estimateTimes([{id: 'a', line: 'Short line.'}, {id: 'b', line: Array(26).fill('word').join(' ')}, {id: 'c', line: 'మూడు మాటలు చాలు'}]);
  assert.deepEqual(t, [['a', 0, 4], ['b', 4, 14], ['c', 14, 18]]);
});
