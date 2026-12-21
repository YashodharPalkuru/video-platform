import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {satisfies, scenesState} from '../src/scaffold/scenes';

test('a range check that covers the pins the scenes project uses', () => {
  assert.ok(satisfies('0.22.12', 'npm:@acme/video-core@^0.22.12'));
  assert.ok(!satisfies('0.22.10', 'npm:@acme/video-core@^0.22.12'));
  assert.ok(!satisfies('0.23.0', '^0.22.12'));
  assert.ok(satisfies('1.4.0', '^1.2.3') && !satisfies('2.0.0', '^1.2.3'));
  assert.ok(satisfies('4.0.549', '4.0.549') && !satisfies('4.0.548', '4.0.549'));
  assert.ok(satisfies('0.187.3', '~0.187.0') && !satisfies('0.188.0', '~0.187.0'));
  assert.ok(satisfies('9.9.9', 'latest'));
});

test('a kit installed below the pin counts as not installed, so setup installs it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-scenes-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({dependencies: {remotion: '4.0.549', '@studio/video-core': 'npm:@acme/video-core@^0.22.12'}}));
  const put = (n: string, v: string) => { mkdirSync(join(dir, 'node_modules', n), {recursive: true}); writeFileSync(join(dir, 'node_modules', n, 'package.json'), JSON.stringify({version: v})); };
  put('remotion', '4.0.549'); put('@studio/video-core', '0.22.10');
  assert.deepEqual(scenesState(dir).missing, ['@studio/video-core']);
  assert.equal(scenesState(dir).installed, false);
  put('@studio/video-core', '0.22.12');
  assert.equal(scenesState(dir).installed, true);
});
