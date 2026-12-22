import assert from 'node:assert/strict';
import {test} from 'node:test';
import {jobNote, pickNote} from '../studio-ui/src/format';

test('a job report reads as one line, its log and the lead\'s instructions apart', () => {
  const done = jobNote('The studio finished: Research the facts.\nIgnoring 3 entries: this workspace has not been trusted\nfacts.md: 10 facts\nCarry on.');
  assert.equal(done?.title, 'Done: Research the facts');
  assert.match(done!.detail, /not been trusted[\s\S]*Carry on\.$/);
  assert.equal(jobNote('The studio\'s job failed: Full voice (exit 1).\nError: no voice')?.title, 'Failed: Full voice (exit 1)');
  assert.deepEqual(jobNote('You stopped: Build the video.'), {title: 'Stopped: Build the video', detail: ''});
});
test('a blocked command reads as one line', () => {
  assert.equal(jobNote('The studio went on: a command was blocked.\nNot allowed here: x')?.title, 'Went on: a command was blocked');
});
test('what the owner writes stays as written', () => {
  assert.equal(jobNote('Make the spoon bigger\nThe studio finished: x'), undefined);
});
test('a pick that starts a job shows the pick, not the note to the lead', () => {
  assert.deepEqual(pickNote('Picked: Free Mac draft voice (voice). The studio is making the free draft voice now (job j1); you will hear.'),
    {title: 'Picked: Free Mac draft voice (voice).', detail: 'The studio is making the free draft voice now (job j1); you will hear.'});
  assert.equal(pickNote('Picked: The puzzle (story).'), undefined);
});
