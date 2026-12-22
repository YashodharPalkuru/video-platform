/** What the hand test of 22 Dec found at the end of a video: loudness, skipped steps, steps shown as to redo. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {explainerFiles} from '../src/explainer/files';
import {masterInPlace} from '../src/explainer/master';
import {redoAfter, stepViews, type StepView} from '../src/explainer/progress';

const VP = fileURLToPath(new URL('../cli/vp.mjs', import.meta.url));
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

test('a final build is levelled in place; without sound it stays as built', {skip: !ffmpeg && 'no ffmpeg'}, () => {
  const d = mkdtempSync(join(tmpdir(), 'level-')), f = join(d, 'v-en.mp4');
  const make = (sound: string[]) => assert.equal(spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=4', ...sound, '-shortest', f]).status, 0);
  make(['-f', 'lavfi', '-i', 'sine=f=440:d=4', '-af', 'volume=-12dB', '-c:a', 'aac']);
  writeFileSync(join(d, 'v-en.master.mp4'), 'from the build before');
  assert.match(masterInPlace(f, VP), /^loudness: -1[345]\.\d+ LUFS/);
  assert.equal(spawnSync(process.execPath, [VP, 'master', '--check', f]).status, 0);
  assert.ok(!existsSync(join(d, 'v-en.master.mp4')), 'the old master is gone'); assert.ok(!existsSync(join(d, 'v-en.levelling.mp4')));
  make([]);
  assert.match(masterInPlace(f, VP), /^loudness not levelled/); assert.ok(existsSync(f));
});

test('the rail: a skipped step is marked so, comic scenes are not "3D", only steps that depend on the open one are to redo', () => {
  const f = explainerFiles('videos', 'out', 'spoon', 'en');
  const text: Record<string, string> = {style: JSON.stringify({title: 'Comic book', skip: ['look', 'images'], scenes: true}), shots: JSON.stringify({shots: [{id: 's1', line: 'a', scene: 'x'}]}), picks: '{}', music: JSON.stringify({title: 'No music'})};
  const have = new Set([f.brief, f.facts, f.story, f.shots, f.music]);
  const steps = stepViews(f, (p) => have.has(p), (k) => text[k]);
  const of = (id: string) => steps.find((s) => s.id === id)!;
  assert.equal(of('voice').state, 'now'); assert.equal(of('look').skip, true); assert.equal(of('images').skip, true); assert.equal(of('scenes').name, 'Scenes');
  const v = (id: string, state: StepView['state']): StepView => ({id, name: id, kind: 'you', state, from: []});
  const rail = [v('story', 'done'), v('voice', 'now'), v('music', 'done'), v('build', 'done')];
  assert.equal(redoAfter(rail, 2), undefined, 'music comes from the story, not the voice'); assert.equal(redoAfter(rail, 3)?.id, 'voice');
});
