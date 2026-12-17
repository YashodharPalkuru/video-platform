import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readDropped, setDropped} from '../src/series/series';

test('drop an idea and restore it, keeping the rest of video.json', () => {
  const d = mkdtempSync(join(tmpdir(), 'drop-'));
  writeFileSync(join(d, 'video.json'), JSON.stringify({series: 'ai', episode: 2, voice: {model: 'eleven_v4'}}));
  assert.equal(readDropped(d), undefined);
  setDropped(d, {at: '2026-12-17T20:00:00Z', reason: 'too close to episode 1'});
  assert.deepEqual(readDropped(d), {at: '2026-12-17T20:00:00Z', reason: 'too close to episode 1'});
  const j = JSON.parse(readFileSync(join(d, 'video.json'), 'utf8'));
  assert.equal(j.series, 'ai'); assert.equal(j.voice.model, 'eleven_v4');
  setDropped(d, null);
  assert.equal(readDropped(d), undefined);
  assert.equal(JSON.parse(readFileSync(join(d, 'video.json'), 'utf8')).episode, 2);
});
test('no video.json: not dropped; dropping makes one', () => {
  const d = mkdtempSync(join(tmpdir(), 'drop-'));
  assert.equal(readDropped(d), undefined);
  setDropped(d, {at: 'x'});
  assert.deepEqual(readDropped(d), {at: 'x'});
});
