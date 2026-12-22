import {test} from 'node:test';
import assert from 'node:assert/strict';
import {endCardSeconds} from '../src/explainer/config';

test('the end card is short on a video under a minute, and the channel\'s own length otherwise', () => {
  assert.equal(endCardSeconds(undefined, 25), 5);
  assert.equal(endCardSeconds(undefined, 60), 12);
  assert.equal(endCardSeconds(20, 300), 20);
  assert.equal(endCardSeconds(0, 25), 0, 'none stays none');
  assert.equal(endCardSeconds(undefined, 0), 12, 'length not known yet');
});
