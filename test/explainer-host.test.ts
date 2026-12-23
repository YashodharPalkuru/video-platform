/** The host: a person's recording as narration and picture. Without host.json nothing about a video changes. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {explainerFiles} from '../src/explainer/files';
import {cornerBox, heardWords, Host, hostProblems, LAYOUT_IDS, matchTake, type Heard} from '../src/explainer/host';
import {hostVoiceProblem, readHost, useTake} from '../src/explainer/host-take';
import {ShotList} from '../src/explainer/shots';
import {shotTimes} from '../src/explainer/timing';

const DIR = fileURLToPath(new URL('../cli/explainer/', import.meta.url));
const python = process.env.VP_PYTHON ?? 'python3';
const engine = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync(python, ['-c', 'import PIL']).status === 0;
/** Words said one after another, half a second each, from `at`. */
const say = (text: string, at = 0): Heard[] => text.split(' ').map((w, i) => ({text: w, from: at + i * 0.5, to: at + i * 0.5 + 0.4}));
const lines = [{id: 'a', line: 'The gas is 1,700 degrees.'}, {id: 'b', line: 'Hotter than the metal itself.'}];

test('the script is timed by what was heard, also where whisper wrote a word differently', () => {
  const m = matchTake(lines, [...say('the gas is seventeen hundred degrees', 1), ...say('hotter than the metal itself', 6)]);
  assert.deepEqual(m.missing, []); assert.deepEqual(m.extra, []);
  assert.equal(m.alignment.characters.join(''), lines.map((l) => l.line).join(' '));
  assert.deepEqual(shotTimes(m.alignment, lines), [['a', 1, 3.9], ['b', 6, 8.4]]);
});

test('a line said twice uses the later take, and the first one is named; a line never said is named too', () => {
  const twice = matchTake(lines, [...say('the gas is seventeen hundred degrees', 0), ...say('the gas is seventeen hundred degrees', 5), ...say('hotter than the metal itself', 9)]);
  assert.equal(shotTimes(twice.alignment, lines)[0][1], 5);
  assert.equal(twice.extra.length, 1); assert.equal(twice.extra[0].from, 0);
  assert.deepEqual(matchTake(lines, say('the gas is 1,700 degrees')).missing.map((x) => x.id), ['b']);
});

test('Telugu words match by their own letters', () => {
  const te = [{id: 'a', line: 'గాలి చాలా వేడిగా ఉంది.'}];
  assert.deepEqual(matchTake(te, say('గాలి చాలా వేడిగా ఉంది', 2)).missing, []);
});

test('whisper\'s one-word segments, without its sound tags', () => {
  assert.deepEqual(heardWords({transcription: [{text: ' The', offsets: {from: 100, to: 250}}, {text: ' [BLANK_AUDIO]', offsets: {from: 250, to: 900}}, {text: '', offsets: {from: 0, to: 0}}]}), [{text: 'The', from: 0.1, to: 0.25}]);
});

test('labels and captions under the round window are named, only where the window is', () => {
  const s = ShotList.parse({shots: [
    {id: 'a', line: 'x', image: 'grid', tags: [{text: 'Hot', x: 0.88, y: 0.8}]},
    {id: 'b', line: 'y', image: 'grid', tags: [{text: 'Hot', x: 0.3, y: 0.3}], caption: 'Short'}]});
  const h = Host.parse({take: 'host/take.mp4'});
  assert.match(hostProblems(h, s).join('\n'), /^shot a: the host's window covers the label "Hot"[^\n]*$/);
  assert.deepEqual(hostProblems(Host.parse({take: 'host/take.mp4', shots: {a: 'hidden'}}), s), []);
  assert.match(hostProblems(Host.parse({take: 'host/take.mp4', corner: 'bottom-left'}), s).join(), /shot b: .*caption/);
  assert.match(hostProblems(Host.parse({take: 'host/take.mp4', shots: {zz: 'full', a: 'full'}}), s).join(), /no shot zz/);
  assert.throws(() => Host.parse({take: '../secret.mp4'}));
});

test('every layout is drawn by the engine', {skip: !engine && 'no python/ffmpeg'}, () => {
  const r = spawnSync(python, ['-c', 'import host; print(",".join(host.LAYOUTS), host.MARGIN)'], {cwd: DIR, encoding: 'utf8'});
  assert.equal(r.stdout.trim(), `${LAYOUT_IDS.join(',')} 0.025`, r.stderr);
});

/** A small video: 3 grid shots, 1 s each, over a tone. */
const video = () => {
  const root = mkdtempSync(join(tmpdir(), 'host-')), f = explainerFiles(root, join(root, 'out'), 'v');
  mkdirSync(join(f.dir, 'voice'), {recursive: true});
  const list = ShotList.parse({size: [320, 180], fps: 20, tail: 0, shots: ['one two', 'three four', 'five six'].map((line, i) => ({id: 's' + i, line, image: 'grid'}))});
  writeFileSync(f.shots, JSON.stringify(list));
  return {root, f, list};
};
const ff = (...a: string[]) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], {encoding: 'utf8', maxBuffer: 1 << 26}); assert.equal(r.status, 0, r.stderr); };
const build = (dir: string, out: string) => { const r = spawnSync(python, [join(DIR, 'build.py'), 'build', '--dir', dir, '--out', out], {encoding: 'utf8'}); assert.equal(r.status, 0, r.stderr + r.stdout); };
/** Average colour of a box of the frame at t. */
const colour = (file: string, t: number, box: string) => [...spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-ss', String(t), '-frames:v', '1', '-vf', `crop=${box},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout] as number[];
const red = (c: number[]) => c[0] > 150 && c[1] < 90, blue = (c: number[]) => c[2] > 150 && c[0] < 90;

test('a take becomes the narration and is laid over the shots in step with it; --off and another voice are caught', {skip: !engine && 'no python/ffmpeg'}, () => {
  const {root, f, list} = video();
  // The take: 1 s of red before the first word, blue from the moment the second shot's line starts (2 s into the take).
  const take = join(root, 'me.mp4');
  ff('-f', 'lavfi', '-i', 'color=red:s=640x360:r=25:d=2', '-f', 'lavfi', '-i', 'color=blue:s=640x360:r=25:d=3', '-f', 'lavfi', '-i', 'sine=d=5', '-filter_complex', '[0][1]concat=n=2[v]', '-map', '[v]', '-map', '2:a', take);
  const r = useTake(f, list, take, 'en', () => say('one two three four five six', 1));
  assert.equal(r.offset, 0.75); assert.equal(r.shots, 3);
  assert.deepEqual(readHost(f)!.take, 'host/take.mp4');
  assert.equal(readFileSync(join(f.dir, 'host', '.gitignore'), 'utf8'), '*\n');
  assert.equal(hostVoiceProblem(f), undefined);
  const h = readHost(f)!; writeFileSync(f.host, JSON.stringify({...h, shots: {s1: 'full', s2: 'hidden'}}));
  const out = join(root, 'v.mp4'); build(f.dir, out);
  const [x0, y0, x1, y1] = cornerBox(h), mid = `16:16:${Math.round(((x0 + x1) / 2) * 320 - 8)}:${Math.round(((y0 + y1) / 2) * 180 - 8)}`;
  assert.ok(red(colour(out, 0.5, mid)), 'corner shot: the host in the window');
  assert.ok(!red(colour(out, 0.5, '60:60:20:20')), 'and the picture beside it');
  // Shot s1 starts at 1.25 s of the narration = 2 s of the take: the first full frames are already blue.
  assert.ok(blue(colour(out, 1.4, '300:160:10:10')), 'in step with the voice');
  assert.ok(!blue(colour(out, 2.6, mid)), 'hidden shot: only the picture');
  // A bought or draft voice made later would leave the lips on other words.
  writeFileSync(f.voiceJson, '{"voice":"draft:Samantha"}');
  assert.match(hostVoiceProblem(f)!, /lips/);
});

test('without a host.json the frames are the ones drawn before hosts existed', {skip: !engine && 'no python/ffmpeg'}, () => {
  const {root, f} = video();
  writeFileSync(f.times, '[["s0",0,1],["s1",1,2],["s2",2,3]]');
  const code = `import sys; sys.argv=['build.py','none','--dir',sys.argv[1]]
src=open('build.py').read().rsplit("{'build': build",1)[0]
g={'__name__':'engine','__file__':'build.py'}; exec(compile(src,'build.py','exec'),g)
assert g['HOST'] is None
g['host_layer'].Host.over = None
print(all(g['frame_at'](t/10)[0].tobytes()==g['frame_at'](t/10,host=False)[0].tobytes() for t in range(30)))`;
  const r = spawnSync(python, ['-c', code, f.dir], {cwd: DIR, encoding: 'utf8'});
  assert.equal(r.stdout.trim(), 'True', r.stderr);
  rmSync(root, {recursive: true}); assert.ok(!existsSync(root));
});

test('a recording that is not this script is refused, and the video keeps its voice', {skip: !engine && 'no python/ffmpeg'}, () => {
  const {root, f, list} = video(), take = join(root, 'me.mp4');
  ff('-f', 'lavfi', '-i', 'color=red:s=64x36:d=1', '-f', 'lavfi', '-i', 'sine=d=1', take);
  writeFileSync(f.voice, 'the bought voice');
  assert.throws(() => useTake(f, list, take, 'en', () => say('something else entirely')), /does not follow the script/);
  assert.equal(readFileSync(f.voice, 'utf8'), 'the bought voice'); assert.ok(!existsSync(f.host));
});
