import test from 'node:test';
import assert from 'node:assert/strict';
import {localToday} from '../src/factcheck/check';

test('fact check: today is the local calendar date, not UTC', () => {
  const d = new Date(2026, 11, 14, 1, 30); // 01:30 local on 14 Dec
  assert.equal(localToday(d), '2026-12-14');
});
