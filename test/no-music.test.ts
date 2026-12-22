import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {explainerFiles} from '../src/explainer/files';
import {stepViews} from '../src/explainer/progress';

const repo = fileURLToPath(new URL('..', import.meta.url));

test('no music is a pick of its own: written to music.json, and the Soundtrack step is done', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-nomusic-')), 'c');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(join(root, 'videos', 'tea'), {recursive: true});
  const r = spawnSync(process.execPath, [join(repo, 'cli', 'vp.mjs'), 'explainer', 'music', 'tea', '--none'], {cwd: root, encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  const f = explainerFiles('videos', 'out', 'tea', 'en'), text = readFileSync(join(root, f.music), 'utf8');
  assert.equal(JSON.parse(text).file, null);
  const has = (p: string) => [f.brief, f.facts, f.story, f.shots, f.voice, f.times, f.look, f.music].includes(p);
  const step = stepViews(f, has, (k) => (k === 'music' ? text : undefined)).find((s) => s.id === 'music')!;
  assert.deepEqual([step.state, step.detail], ['done', 'No music']);
});
