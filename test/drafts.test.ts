// Render history (src/engine/drafts.ts): vp render moves the render it replaces into drafts/ and keeps the newest N.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {archiveRender, listDrafts} from '../src/engine/drafts';

test('drafts: each render keeps the one before it, newest first, pruned to keep', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
  const video = join(dir, 'v-en-draft.mp4'), scores = join(dir, 'render-draft.json');
  for (let i = 0; i < 4; i++) {
    writeFileSync(video, `render ${i}`); writeFileSync(scores, `{"n":${i}}`);
    const t = new Date(Date.UTC(2026, 11, 13, 10, i)); utimesSync(video, t, t);
    archiveRender(dir, video, scores, 'draft', 3);
    assert.ok(!existsSync(video), 'moved out of the way for the new render');
  }
  const list = listDrafts(dir);
  assert.equal(list.length, 3, 'only the newest 3 are kept');
  assert.equal(readFileSync(list[0].path, 'utf8'), 'render 3');
  assert.match(list[0].path, /drafts[\\/]20261213T100300Z-draft\.mp4$/);
  assert.equal(readFileSync(list[0].scores!, 'utf8'), '{"n":3}');
  assert.equal(list[0].mode, 'draft');
});

test('drafts: a failed render puts the previous one back; nothing to archive is a no-op', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drafts-'));
  const video = join(dir, 'v-en.mp4');
  archiveRender(dir, video, join(dir, 'render.json'), 'final')();
  assert.deepEqual(listDrafts(dir), []);
  writeFileSync(video, 'good');
  const restore = archiveRender(dir, video, join(dir, 'render.json'), 'final');
  restore();
  assert.equal(readFileSync(video, 'utf8'), 'good');
});
