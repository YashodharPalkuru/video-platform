import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, existsSync, lstatSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {linkSceneMedia} from '../src/scaffold/scenes';

test("the channel's media folder reaches the scenes project, so a shot's media/<file> draws", () => {
  const root = mkdtempSync(join(tmpdir(), 'vp-media-')), pub = join(root, 'public'), proj = join(root, 'scenes');
  mkdirSync(join(pub, 'media'), {recursive: true}); writeFileSync(join(pub, 'media', 'bridge.jpg'), 'x');
  mkdirSync(proj);
  assert.equal(linkSceneMedia(proj, pub), 'linked');
  assert.ok(lstatSync(join(proj, 'public', 'media')).isSymbolicLink());
  assert.equal(readFileSync(join(proj, 'public', 'media', 'bridge.jpg'), 'utf8'), 'x');
  assert.equal(linkSceneMedia(proj, pub), 'kept');
  // A real folder the project already had is kept and gets the channel's files.
  const proj2 = join(root, 'scenes2'); mkdirSync(join(proj2, 'public', 'media'), {recursive: true});
  assert.equal(linkSceneMedia(proj2, pub), 'copied');
  assert.ok(existsSync(join(proj2, 'public', 'media', 'bridge.jpg')));
  assert.equal(linkSceneMedia(proj, join(root, 'none')), 'none');
});
