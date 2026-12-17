import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {estimate, FPS} from '../src/studio/disk';

test('render estimates: frames × measured frame size, only the shots asked for', () => {
  const v = mkdtempSync(join(tmpdir(), 'disk-'));
  mkdirSync(join(v, 'voice'));
  writeFileSync(join(v, 'voice', 'shot-times.json'), JSON.stringify([['s01', 0, 10], ['s02', 10, 30]]));
  mkdirSync(join(v, 'scenes', 'comic-s01'), {recursive: true});
  writeFileSync(join(v, 'scenes', 'comic-s01', '0001.png'), Buffer.alloc(500_000));
  assert.equal(estimate(v, ['explainer', 'scenes', 'x'])!.bytes, 30 * FPS * 500_000);
  assert.equal(estimate(v, ['explainer', 'scenes', 'x', '--only', 's02'])!.bytes, 20 * FPS * 500_000);
  assert.ok(estimate(v, ['explainer', 'build', 'x', '--draft'])!.bytes < estimate(v, ['explainer', 'build', 'x'])!.bytes);
  assert.equal(estimate(v, ['explainer', 'sheet', 'x']), null);
});
