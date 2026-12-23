/** A build draws only the shots that changed, and gives the same video as drawing them all. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {shotAt, shotStarts} from '../src/explainer/moment';

const ENGINE = fileURLToPath(new URL('../cli/explainer/build.py', import.meta.url));
const python = process.env.VP_PYTHON ?? 'python3';
const engine = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync(python, ['-c', 'import PIL']).status === 0;
const run = (bin: string, a: string[]) => { const r = spawnSync(bin, a, {encoding: 'utf8', maxBuffer: 1 << 26}); assert.equal(r.status, 0, r.stderr + r.stdout); return r.stdout; };

test('only what changed is drawn again, and every frame is the one a full build draws', {skip: !engine && 'no python/ffmpeg'}, () => {
  const d = mkdtempSync(join(tmpdir(), 'drawn-')), out = join(d, 'v.mp4'), keep = join(d, 'keep');
  mkdirSync(join(d, 'voice')); mkdirSync(join(d, 'images')); mkdirSync(join(d, 'host'));
  const paint = (name: string, c: string) => run(python, ['-c', 'import sys; from PIL import Image; Image.new("RGB", (64, 36), sys.argv[2]).save(sys.argv[1])', join(d, 'images', name), c]);
  paint('a.png', 'red'); paint('b.png', 'navy');
  run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=4.4', join(d, 'voice', 'voice.mp3')]);
  // Starts that fall between two frames, a join, a picture two shots share, a drawn overlay.
  const shots: Record<string, unknown>[] = [
    {id: 'one', line: 'x', image: 'images/a.png', tags: [{text: 'A', x: 0.5, y: 0.5}]},
    {id: 'two', line: 'x', image: 'images/b.png', join: 'dissolve'},
    {id: 'three', line: 'x', image: 'images/a.png', overlay: 'bar'},
    {id: 'four', line: 'x', image: 'grid', caption: 'End'}];
  writeFileSync(join(d, 'overlays.py'), 'def bar(d, t, c): d.rectangle([0, 0, 40 * t, 9], fill=(255, 255, 0, 255))\n');
  const times = (last = 4.4) => writeFileSync(join(d, 'voice', 'shot-times.json'), JSON.stringify([['one', 0.2, 1.03], ['two', 1.13, 2.2], ['three', 2.31, 3.3], ['four', 3.37, last]]));
  times();
  let spec: Record<string, unknown> = {size: [320, 180], fps: 20, tail: 0.2};
  const build = (to = out, dir?: string, ...more: string[]) => {
    writeFileSync(join(d, 'shots.json'), JSON.stringify({...spec, shots}));
    const log = run(python, [ENGINE, 'build', '--dir', d, '--out', to, '--end-card', '1', ...(dir ? ['--keep', dir] : []), ...more]);
    return /drawing (.*)/.exec(log)?.[1] ?? 'all';
  };
  const frames = (f: string) => run('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-f', 'framemd5', '-']);
  const same = (why: string) => { build(join(d, 'full.mp4')); assert.equal(frames(out), frames(join(d, 'full.mp4')), why); };

  assert.equal(build(out, keep), 'all'); same('first build');
  assert.equal(build(out, keep), 'nothing');
  (shots[0].tags as {text: string}[])[0].text = 'B';
  assert.equal(build(out, keep), 'one'); same('a label');
  shots[2].tags = [{text: 'C', x: 0.2, y: 0.8}];
  assert.equal(build(out, keep), 'three', 'the shot joining into it shows only its background');
  shots[2].line = 'other words'; shots[1].whoosh = true;
  assert.equal(build(out, keep), 'nothing', 'words and sound are not in the picture');
  paint('a.png', 'green');
  assert.equal(build(out, keep), 'one, two, three', 'a shared picture, and the join into it'); same('a picture');
  writeFileSync(join(d, 'overlays.py'), 'def bar(d, t, c): d.rectangle([0, 0, 90 * t, 9], fill=(255, 255, 0, 255))\n');
  assert.equal(build(out, keep), 'three');
  shots[3].motion = {zoom: [1.4, 1]};
  assert.equal(build(out, keep), 'four, the end card', 'the end card is the last picture, blurred');
  assert.equal(build(join(d, 'opening.mp4'), keep, '--until', 'one'), 'the end card');
  assert.equal(build(out, keep), 'nothing', 'the opening keeps the rest');
  times(4.8);
  assert.equal(build(out, keep), 'four, the end card'); same('a longer last line');
  assert.equal(readdirSync(keep).length, 5, 'shots that are gone are not kept');
  // A host: moving it in one shot draws that shot only.
  for (const p of ['closed', 'half', 'open', 'blink']) run(python, ['-c', 'import sys; from PIL import Image; Image.new("RGBA", (60, 90), "white").save(sys.argv[1])', join(d, 'host', `${p}.png`)]);
  const host = (x: object) => writeFileSync(join(d, 'host.json'), JSON.stringify({version: 1, kind: 'character', layout: 'hidden', ...x}));
  host({}); assert.equal(build(out, keep), 'nothing', 'a hidden host is not in the picture');
  host({shots: {two: 'corner'}}); assert.equal(build(out, keep), 'two');
  host({shots: {two: 'corner', three: 'side'}}); assert.equal(build(out, keep), 'three'); same('a host');
  spec = {...spec, finish: {grain: 0}};
  assert.equal(build(out, keep), 'all');
});

test('a moment names the shot on screen, after the cuts moved onto the beat', () => {
  const s = shotStarts([['s1', 0.2, 4], ['s2', 4.1, 8], ['s3', 8.2, 12]], {s2: 4.2}, 1);
  assert.deepEqual([0, 4.15, 4.2, 12.9, 13].map((t) => shotAt(s, t)), ['shot s1', 'shot s1', 'shot s2', 'shot s3', 'the end card']);
  assert.equal(shotAt(shotStarts([]), 3), undefined); assert.equal(shotAt(undefined, 3), undefined);
});

test('a tall video draws the words being said, three at a time, and draws a shot again when its words move', {skip: !engine && 'no python/ffmpeg'}, () => {
  const d = mkdtempSync(join(tmpdir(), 'tall-')), keep = join(d, 'keep'), out = join(d, 'o.mp4');
  mkdirSync(join(d, 'voice'));
  const words = ['one', 'two', 'three', 'four'], text = words.join(' ');
  const say = (step: number) => { const at = [...text].map((_, i) => i * step); writeFileSync(join(d, 'voice', 'alignment.json'), JSON.stringify({characters: [...text], character_start_times_seconds: at, character_end_times_seconds: at.map((x) => x + step)})); };
  say(0.05);
  writeFileSync(join(d, 'voice', 'shot-times.json'), JSON.stringify([['a', 0, 1]]));
  run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=1', join(d, 'voice', 'voice.mp3')]);
  const build = (more: object = {}) => { writeFileSync(join(d, 'shots.json'), JSON.stringify({size: [180, 320], fps: 10, tail: 0.1, shots: [{id: 'a', line: text, image: '#ffffff'}], ...more})); return /drawing (.*)/.exec(run(python, [ENGINE, 'build', '--dir', d, '--out', out, '--end-card', '0', '--keep', keep]))?.[1] ?? 'all'; };
  // The darkest pixel of the band where the words go: the plate behind them.
  const dark = () => Math.min(...spawnSync('ffmpeg', ['-v', 'error', '-ss', '0.3', '-i', out, '-frames:v', '1', '-vf', 'crop=180:30:0:235,format=gray', '-f', 'rawvideo', '-']).stdout);
  build(); assert.ok(dark() < 90, 'words are on the picture');
  assert.equal(build(), 'nothing');
  say(0.04); assert.equal(build(), 'all', 'its only shot is drawn again');
  build({captions: false}); assert.ok(dark() > 150, 'captions: false leaves them out');
});
