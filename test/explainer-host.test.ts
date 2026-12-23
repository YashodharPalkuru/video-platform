/** The host: a person's recording as narration and picture. Without host.json nothing about a video changes. */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import {explainerFiles} from '../src/explainer/files';
import {cornerBox, heardWords, Host, hostFrom, hostProblems, KIND_IDS, KINDS, LAYOUT_IDS, layoutOf, matchTake, type Heard} from '../src/explainer/host';
import {hostVoiceProblem, readHost, useTake} from '../src/explainer/host-take';
import {loadHosts, loadPlans, useHost, usePlan} from '../src/explainer/host-library';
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
  const k = spawnSync(python, ['-c', 'import host; print(",".join(host.SOURCES))'], {cwd: DIR, encoding: 'utf8'});
  assert.equal(k.stdout.trim(), KIND_IDS.filter((x) => KINDS[x].drawn).join(','), k.stderr);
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

test('a cut-out host stands in front of the picture, never twice in one frame; without the cut-out the build stops', {skip: !engine && 'no python/ffmpeg'}, () => {
  const {root, f, list} = video(), take = join(root, 'me.mp4');
  // a red person in a blue room; the matte (made by --cut-out) is white where the person is
  ff('-f', 'lavfi', '-i', 'color=blue:s=640x360:r=20:d=5', '-f', 'lavfi', '-i', 'sine=d=5', '-vf', 'drawbox=220:100:200:260:red:fill', take);
  useTake(f, list, take, 'en', () => say('one two three four five six', 0));
  writeFileSync(f.host, JSON.stringify({...readHost(f)!, ease: true, layout: 'front', shots: {s1: 'panel', s2: 'close'}}));
  const out = join(root, 'v.mp4'), stops = spawnSync(python, [join(DIR, 'build.py'), 'build', '--dir', f.dir, '--out', out], {encoding: 'utf8'});
  assert.notEqual(stops.status, 0); assert.match(stops.stderr, /--cut-out/);
  ff('-f', 'lavfi', '-i', 'color=black:s=320x180:r=20:d=5', '-vf', 'drawbox=110:50:100:130:white:fill', join(f.dir, 'host', 'matte.mp4'));
  writeFileSync(f.host, JSON.stringify({...readHost(f)!, matte: 'host/matte.mp4', person: [220 / 640, 100 / 360, 420 / 640, 1]}));
  build(f.dir, out);
  const times = JSON.parse(readFileSync(f.times, 'utf8')) as [string, number, number][], mid = (i: number) => (times[i][1] + times[i][2]) / 2 + 0.3;
  assert.ok(red(colour(out, mid(0), '20:40:250:120')), 'front: the person, on the right');
  assert.ok(!blue(colour(out, mid(0), '20:20:290:5')), 'front: none of their room');
  assert.ok(!blue(colour(out, mid(0), '40:40:20:20')) && !red(colour(out, mid(0), '40:40:20:20')), 'and the picture beside them');
  assert.ok(blue(colour(out, mid(1), '6:20:312:2')), 'panel: their own room, over the right of the picture');
  assert.ok(red(colour(out, mid(2), '20:60:245:60')), 'close: nearer');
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

const PLATFORM = fileURLToPath(new URL('..', import.meta.url));
test('the platform\'s hosts are complete, and hold no voice or recording', () => {
  const all = loadHosts(PLATFORM);
  assert.ok(all.some((h) => h.entry.kind === 'voice') && all.some((h) => h.entry.kind === 'character'));
  assert.deepEqual(all.flatMap((h) => h.problems.map((p) => `${h.name}: ${p}`)), []);
});

test('a layout: the shot\'s own, else its intent\'s, else the video\'s', () => {
  const h = Host.parse({kind: 'character', layout: 'side', intents: {punchline: 'full'}, shots: {a: 'hidden'}});
  assert.deepEqual([{id: 'a', intent: 'punchline'}, {id: 'b', intent: 'punchline'}, {id: 'c', intent: 'cause'}, {id: 'd'}].map((s, _, all) => layoutOf(h, s, all)), ['hidden', 'full', 'side', 'side']);
});

test('a plan seats any host, in the check and the engine alike, and stays when the host changes', {skip: !engine && 'no python/ffmpeg'}, () => {
  const {root, f, list} = video(), dir = join(root, 'templates', 'host-plans');
  mkdirSync(dir, {recursive: true});
  const plan = {id: 'ends', title: 'Start and end', summary: 'x', layouts: {default: 'hidden', first: 'full', last: 'side', intents: {punchline: 'corner'}}};
  writeFileSync(join(dir, 'ends.json'), JSON.stringify(plan));
  const [p] = loadPlans(root), hosts = loadHosts(PLATFORM), pick = (n: string) => hosts.find((h) => h.name === n)!;
  assert.throws(() => usePlan(f, p), /voice only/);
  // The first shot is also a punchline: the plan's first wins over the intent.
  const shots = [...list.shots, {...list.shots[1], id: 's3'}].map((s, i) => ({...s, intent: i < 2 ? 'punchline' : 'cause'}));
  writeFileSync(f.shots, JSON.stringify({...list, shots}));
  const want = ['full', 'corner', 'hidden', 'side'];
  useHost(f, pick('drawn-presenter')); usePlan(f, p);
  const h = readHost(f)!;
  assert.deepEqual(shots.map((s) => layoutOf(h, s, shots)), want);
  ff('-f', 'lavfi', '-i', 'sine=d=1', f.voice);
  const r = spawnSync(python, ['-c', `import json, sys, host
h = host.load(sys.argv[1], 320, 180, 20)
print(','.join(h.layout(s) for s in json.load(open(sys.argv[1] + 'shots.json'))['shots']))`, `${f.dir}/`], {cwd: DIR, encoding: 'utf8'});
  assert.equal(r.stdout.trim(), want.join(','), r.stderr);
  useHost(f, pick('you'));
  assert.deepEqual([readHost(f)!.plan, readHost(f)!.first, readHost(f)!.layout], ['ends', 'full', 'hidden']);
  writeFileSync(join(dir, 'other.json'), JSON.stringify(plan));
  assert.throws(() => loadPlans(root), /not its file name/);
});

test('a channel host brings its voice and its own layouts over the platform entry', () => {
  const {f, root} = video(), ch = join(root, 'channel');
  mkdirSync(join(ch, 'hosts', 'asha'), {recursive: true});
  writeFileSync(join(ch, 'hosts', 'asha', 'host.json'), JSON.stringify({title: 'Asha', from: 'drawn-presenter', voice: 'voice-123', layouts: {intents: {punchline: 'side'}}}));
  const hosts = loadHosts(PLATFORM, ch), asha = hosts.find((h) => h.name === 'asha')!;
  const r = useHost(f, asha);
  assert.equal(r.host!.voice, 'voice-123'); assert.equal(r.host!.intents.punchline, 'side'); assert.equal(r.host!.intents.section, 'full');
  assert.equal(hostVoiceProblem(f), undefined, 'a character speaks with any voice');
  assert.deepEqual(hostFrom('asha', asha.entry, asha.own), readHost(f));
  writeFileSync(join(ch, 'hosts', 'asha', 'host.json'), JSON.stringify({title: 'Me', from: 'you', layouts: {intents: {punchline: 'side'}}}));
  assert.equal(useHost(f, loadHosts(PLATFORM, ch).find((h) => h.name === 'asha')!).host!.layout, 'hidden', 'changing one intent leaves the entry\'s default');
  // You, before recording: says what it needs, and nothing is built with it yet.
  assert.equal(useHost(f, hosts.find((h) => h.name === 'you')!).needs.length, 1);
  assert.match(hostVoiceProblem(f)!, /no recording/);
  assert.equal(useHost(f, hosts.find((h) => h.name === 'voice-only')!).host, undefined); assert.ok(!existsSync(f.host));
});

test('a character\'s mouth follows the voice, and it is drawn over the shots by their intent', {skip: !engine && 'no python/ffmpeg'}, () => {
  const {root, f, list} = video();
  writeFileSync(f.shots, JSON.stringify({...list, shots: list.shots.map((s, i) => ({...s, ...(i === 1 ? {intent: 'punchline'} : {})}))}));
  writeFileSync(f.times, '[["s0",0,1],["s1",1,2],["s2",2,3]]');
  // Loud for the first 1.5 s, then silence.
  ff('-f', 'lavfi', '-i', 'sine=300:d=1.5', '-af', 'apad=whole_dur=3', f.voice);
  useHost(f, loadHosts(PLATFORM).find((h) => h.name === 'drawn-presenter')!);
  const r = spawnSync(python, ['-c', `import json, sys, host
h = host.load(sys.argv[1], 320, 180, 20)
print(h.source.mouth(0.8), h.source.mouth(2.5), [h.layout(s) for s in json.load(open(sys.argv[1] + 'shots.json'))['shots']])`, `${f.dir}/`], {cwd: DIR, encoding: 'utf8'});
  assert.equal(r.stdout.trim(), "open closed ['corner', 'full', 'corner']", r.stderr);
  const out = join(root, 'v.mp4'); build(f.dir, out);
  const ground = (t: number) => colour(out, t, '40:40:10:10').every((c) => c > 200);
  assert.ok(ground(1.5), 'full: the host\'s own ground'); assert.ok(!ground(0.5), 'corner: the picture');
});
