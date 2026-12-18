// cli/motion_bench.py gap runs on synthetic clips made with ffmpeg (skipped without ffmpeg or Python): a steady camera
// zoom is change, not a gap; a held frame and a small looping object still are gaps.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {motionBench, motionRuns} from '../cli/score';
import {pythonCmd} from '../src/host/os';

const ok = spawnSync('ffmpeg', ['-version']).status === 0 && !!pythonCmd();
const dir = mkdtempSync(join(tmpdir(), 'vp-bench-'));
const ff = (...a: string[]) => { const r = spawnSync('ffmpeg', ['-y', '-v', 'error', ...a], {encoding: 'utf8'}); if (r.status !== 0) throw new Error(r.stderr); };
const still = join(dir, 'still.png');
const clip = (name: string, vf: string, extra: string[] = []) => {
  const f = join(dir, name);
  ff('-loop', '1', '-framerate', '30', '-i', still, ...extra, '-t', '6', ...(extra.length ? ['-filter_complex', vf] : ['-vf', vf]), '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', f);
  return f;
};

test.after(() => rmSync(dir, {recursive: true, force: true}));

test('motion bench: a steady zoom counts as change; a held frame and a small loop are still gaps', {skip: !ok && 'ffmpeg or Python not installed'}, () => {
  ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=1:d=1', '-frames:v', '1', still);
  // 1.2x per second, even in log scale: no sample stands out, so beat detection alone found one 6 s gap.
  const zoom = clip('zoom.mp4', "scale=w='trunc(640*pow(1.2,t)/2)*2':h='trunc(360*pow(1.2,t)/2)*2':eval=frame,crop=640:360,format=yuv420p");
  const held = clip('held.mp4', 'format=yuv420p');
  const loop = clip('loop.mp4', "[0][1]overlay=x='60+30*cos(2*PI*t)':y='60+30*sin(2*PI*t)',format=yuv420p", ['-f', 'lavfi', '-i', 'color=c=red:s=40x40:r=30']);
  const creep = clip('creep.mp4', "scale=w='trunc(640*pow(1.03,t)/2)*2':h='trunc(360*pow(1.03,t)/2)*2':eval=frame,crop=640:360,format=yuv420p");

  const z = motionRuns(zoom, 1.5, 2.8);
  assert.deepEqual(z, {frozen: [], gaps: []});
  assert.ok(motionBench(zoom).camera_s >= 5, 'the zoom is measured as camera motion');

  const h = motionRuns(held, 1.5, 2.8);
  assert.equal(h.frozen.length, 1);
  assert.equal(h.gaps.length, 1);
  assert.ok(h.gaps[0][1] >= 5.5, `held gap ${h.gaps[0][1]}`);
  // A small object circling in one corner is motion, not a camera move: still frozen for the standard and a gap.
  assert.equal(motionRuns(loop, 1.5, 2.8).gaps.length, 1);
  // A barely visible creep (3% a second) keeps a hold alive but is no camera move. (Not a gap count: the clip's
  // 2-pixel scale steps make a stray "beat" or two late in the clip, and where they land depends on the encoder.)
  const c = motionRuns(creep, 1.5, 2.8);
  assert.deepEqual(c.frozen, [], 'the creep keeps the frame alive');
  assert.equal(motionBench(creep).camera_s, 0, 'a 3% creep is not camera motion');
  assert.ok(c.gaps.length <= 1, `creep gaps ${JSON.stringify(c.gaps)}`);
});
