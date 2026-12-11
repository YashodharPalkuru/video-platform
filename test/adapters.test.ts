import {test} from 'node:test';
import assert from 'node:assert/strict';
import {framesToMs} from '../src/render/adapters';

test('msTimes: time props (any depth) go from frames to ms; other numbers stay', () => {
  assert.deepEqual(framesToMs({at: 30, value: 30, bars: [{value: 5, at: 15}], highlightAt: 60, label: 'x'}, 30),
    {at: 1000, value: 30, bars: [{value: 5, at: 500}], highlightAt: 2000, label: 'x'});
});
