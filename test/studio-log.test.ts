import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PROMPT_END, withoutPrompt} from '../src/studio/log';

test('withoutPrompt cuts the prompt block at its end marker', () => {
  assert.deepEqual(withoutPrompt(['prompt:', 'Run the step', 'two', PROMPT_END, '→ Read a.md', '✓ done']), ['→ Read a.md', '✓ done']);
});
test('withoutPrompt on an old log (no marker) skips to the first progress line', () => {
  assert.deepEqual(withoutPrompt(['prompt:', 'Run the step', '→ Edit b.ts']), ['→ Edit b.ts']);
  assert.deepEqual(withoutPrompt(['prompt:', 'Run the step']), []);
});
test('withoutPrompt leaves other logs alone', () => {
  assert.deepEqual(withoutPrompt(['could not run: x']), ['could not run: x']);
});
