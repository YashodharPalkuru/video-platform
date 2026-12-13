import test from 'node:test';
import assert from 'node:assert/strict';
import {musicVolumeAt} from '../src/render/createVideo';

test('music bed volume: fractional and out-of-range frames give a number, never NaN', () => {
  const v = [0.1, 0.2, 0.3];
  assert.equal(musicVolumeAt(v, 1.4), 0.2);
  assert.equal(musicVolumeAt(v, 1.6), 0.3);
  assert.equal(musicVolumeAt(v, 59.57), 0.3);
  assert.equal(musicVolumeAt(v, -2), 0.1);
  assert.equal(musicVolumeAt([], 3), 0);
});
