// Reading a sung voice: from saved pitch data (a computer voice singing known notes, alone and over a tanpura) to the
// notes, and from the notes to a shot list. A real singer's recording is not in here: none may be in a public repo.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {explainerFiles} from '../src/explainer/files';
import {recordingOf, sing} from '../src/explainer/sing';
import {ShotList} from '../src/explainer/shots';
import {lessonOf, phrases, places, SONG_STYLES, trim} from '../src/notes/lesson';
import {lyricRows, placeLyrics} from '../src/notes/lyrics';
import {say} from '../src/notes/names';
import {readSong, type Heard, type Note, type Swara} from '../src/notes/read';
import {sceneContract} from '../src/styles/scene-contract';

type Case = {sa: number; /** What was sung: [S'  = the Sa above, start, length]. */ notes: [string, number, number][]; heard: Heard};
const load = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`fixtures/notes/${name}.json`, import.meta.url)), 'utf8')) as Case;
const written = (n: Note) => n.n + (n.oct > 0 ? "'" : ',').repeat(Math.abs(n.oct));
const cents = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b));

for (const [name, scale] of [['clean', 7], ['clean-drone', 7], ['mohanam', 5], ['gamaka', 7]] as const) test(`every note of a sung line is read: ${name}`, () => {
  const c = load(name), s = readSong(c.heard);
  assert.ok(cents(s.sa, c.sa) < 30, `Sa ${s.sa}, sung ${c.sa}`);
  assert.equal(s.scale.length, scale);
  assert.equal(s.drone, name.endsWith('drone'));
  assert.deepEqual(s.notes.map(written), c.notes.map((n) => n[0]));
  for (const [i, n] of s.notes.entries()) assert.ok(Math.abs(n.t - c.notes[i][1]) < 0.25, `${n.n} at ${n.t}, sung at ${c.notes[i][1]}`);
});

for (const name of ['mohanam-drone', 'gamaka-drone']) test(`over a tanpura, Sa and the scale are right and at most one note is off: ${name}`, () => {
  const c = load(name), s = readSong(c.heard);
  assert.ok(cents(s.sa, c.sa) < 30, `Sa ${s.sa}, sung ${c.sa}`);
  assert.ok(Math.abs(s.notes.length - c.notes.length) <= 1, s.notes.map(written).join(' '));
});

test('a voice full of shakes and slides still sings one raga: seven places in the octave, not eleven', () => {
  // S R2 G2 M1 P D2 N2, sung as a singer does: a hair flat, long shakes on Ni, Ga and Ma, a slide into most notes
  const step = 0.016, sa = 237, tune: [number, number, number][] = [[0, 0.7, 0], [2, 0.5, 0.2], [3, 0.7, 0.9], [5, 0.5, 0.8], [9, 0.4, 0.9], [7, 1.1, 0.2], [5, 0.5, 0.9], [3, 0.6, 0.2], [2, 0.4, 0.3], [-1.4, 0.9, 0.9], [2, 0.4, 0.2], [0, 1.2, 0.1], [7, 0.6, 0.3], [10, 0.6, 0.9], [9, 0.5, 0.3], [7, 0.8, 0.1], [3, 0.6, 0.3], [-1.4, 0.8, 0.8], [0, 1.5, 0]];
  const hz: number[] = [], line = [...tune, ...tune]; let last = 0;
  for (const [semi, d, shake] of line) { for (let t = 0; t < d; t += step) { last += (semi - 0.15 - last) * 0.22; hz.push(sa * 2 ** ((last + shake * Math.sin(2 * Math.PI * 5 * t)) / 12)); } }
  const s = readSong({duration: hz.length * step, step, start: 0, hz, sure: hz.map(() => 0.95), db: hz.map(() => -15)});
  assert.ok(cents(s.sa, sa) < 40, `Sa ${s.sa}`);
  assert.ok(s.scale.length <= 7, s.scale.join(' '));
  assert.equal(new Set(s.notes.map((n) => n.n)).size, s.scale.length, 'each swara has one place');
  for (const semi of [0, 2, 3, 5, 7, 9]) assert.ok(s.scale.includes(semi), `${semi} in ${s.scale.join(' ')}`);
});

test('a Sa given by a person is taken; silence is refused', () => {
  const c = load('clean');
  assert.equal(readSong(c.heard, {sa: c.sa * 2 ** (5 / 12)}).notes[0].n, 'P', 'Sa a fourth higher: the first Sa is now Pa');
  const n = 200;
  assert.throws(() => readSong({duration: n * 0.016, step: 0.016, start: 0, hz: Array(n).fill(0), sure: Array(n).fill(0), db: Array(n).fill(-90)}), /less than a second of singing/);
});

/** Notes one after another: [swara, semitones above Sa, seconds]. */
const line = (...v: [Swara, number, number][]): Note[] => { let t = 0.5; return v.map(([n, semi, d]) => { const x = {n, oct: Math.floor(semi / 12), semi, t, d}; t += d; return x; }); };
const up: [Swara, number, number][] = [['S', 0, 0.8], ['R', 2, 0.8], ['G', 4, 0.8], ['M', 5, 0.8], ['P', 7, 0.8], ['D', 9, 0.8], ['N', 11, 0.8], ['S', 12, 0.8]];

test('cuts: every note in one phrase, shots of 3 to 11 s, each cut just before a note', () => {
  const notes = line(...up, ...[...up].reverse(), ...up, ...[...up].reverse()), end = notes.at(-1)!.t + 1.2, ps = phrases(notes, end);
  assert.deepEqual(ps.flatMap((p) => p.notes), notes);
  assert.equal(ps[0].from, 0); assert.equal(ps.at(-1)!.to, end);
  for (const [i, p] of ps.entries()) {
    assert.ok(p.to - p.from >= 3 && p.to - p.from <= 11, `${p.to - p.from} s`);
    if (i) { assert.equal(p.from, ps[i - 1].to); assert.ok(p.notes[0].t - p.from < 0.2 && p.from < p.notes[0].t); }
  }
});

test('the singer moves with the tune: in front as it climbs, the corner as it falls, close on a held note', () => {
  const p = (...v: [Swara, number, number][]) => { const notes = line(...v); return {from: 0, to: notes.at(-1)!.t + notes.at(-1)!.d, notes}; };
  const down = [...up].reverse(), flat: typeof up = [['P', 7, 0.8], ['D', 9, 0.8], ['P', 7, 0.8], ['D', 9, 0.8], ['P', 7, 0.8]];
  assert.deepEqual(places([p(...down), p(...up), p(...down), p(...flat), p(['S', 12, 3.5]), p(...up), p(...down)]), ['front', 'front', 'corner', 'panel', 'close', 'front', 'close']);
});

test('the shot list says what is sung, in scenes the kit has', () => {
  for (const style of ['dusk-river', 'muggu'] as const) {
    const notes = line(...up, ['P', 7, 0.6], ['S', 0, 4]), l = lessonOf({notes, duration: 12}, style);
    ShotList.parse({shots: l.shots});
    assert.equal(l.shots.map((s) => s.line).join(' '), notes.map((n) => say(n)).join(' '));
    assert.match(l.shots.map((s) => s.line).join(' '), /^Sa Ri Ga Ma Pa Da Ni Sa'/);
    assert.equal(l.alignment.characters.join(''), l.shots.map((s) => s.line).join(' '), 'the captions\' timing is of the same words');
    for (const s of l.shots) assert.equal(sceneContract(s.library.scene)?.song, true, s.library.scene);
    assert.ok(l.shots.at(-1)!.library.scene.endsWith(SONG_STYLES[style].held), 'a note held for 4 s fills its shot');
  }
});

test('the wait before the first note and after the last one is cut off, and the picture\'s line with it', () => {
  const notes = line(...up).map((n) => ({...n, t: n.t + 7.5})), end = notes.at(-1)!.t + 0.8, rate = 30, count = Math.ceil((end + 9) * rate);
  const at = Array.from({length: count}, (_, i) => i / rate), r = trim({sa: 200, saClear: 1, scale: [0], drone: false, rate, notes, line: at, loud: at.map(() => 1), letters: 'both', duration: end + 9});
  assert.equal(r.from, 7); assert.equal(r.song.notes[0].t, 1); assert.ok(Math.abs(r.song.duration - (end + 1 - 7)) < 1e-6);
  assert.equal(r.song.line[0], 7); assert.ok(r.song.line.length >= r.song.duration * rate);
  const tight = trim({...r.song}); assert.equal(tight.from, 0); assert.equal(tight.song.duration, r.song.duration, 'nothing more to cut');
});

test('lyrics: a row for each phrase, and a count that does not fit says when the phrases start', () => {
  const rows = lyricRows('# the words\nఒకటి | okati\n\n-\nరెండు\n');
  assert.deepEqual(placeLyrics(rows, [[0, 4], [4, 7.5], [7.5, 9]]), [{from: 0, to: 4, te: 'ఒకటి', en: 'okati'}, {from: 7.5, to: 9, te: 'రెండు', en: ''}]);
  assert.throws(() => placeLyrics(rows, [[0, 4], [4, 7.5]]), /3 lines and 2 phrases.*0\.0, 4\.0 s/);
  assert.throws(() => lyricRows('| okati'), /write the Telugu/);
});

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('a recording becomes a video\'s voice, notes, shots and singer; only a sound has nobody on screen', {skip: !ffmpeg && 'no ffmpeg'}, () => {
  const root = mkdtempSync(join(tmpdir(), 'sing-')), c = load('clean'), T = c.heard.duration;
  const make = (file: string, ...a: string[]) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a, join(root, file)], {encoding: 'utf8'}); assert.equal(r.status, 0, r.stderr); return join(root, file); };
  const tone = ['-f', 'lavfi', '-i', `sine=220:duration=${T}`];
  const mp4 = make('me.mp4', '-f', 'lavfi', '-i', `color=red:size=64x36:rate=10:duration=${T}`, ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-shortest'), wav = make('me.wav', ...tone);
  const f = explainerFiles(root, join(root, 'out'), 'v'), hear = () => c.heard, json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

  const r = sing(f, mp4, {}, hear);
  assert.equal(r.style, 'dusk-river'); assert.ok(r.seen && existsSync(f.voice));
  assert.equal(json(f.notes).notes.length, c.notes.length);
  const list = ShotList.parse(json(f.shots)), host = json(f.host);
  assert.deepEqual(list.shots.map((s) => host.shots[s.id]), r.lesson.places);
  assert.equal(host.ease, true);
  assert.equal(json(f.times).at(-1)[2], r.song.duration); assert.ok(r.song.duration <= T);
  assert.equal(recordingOf(f), join(f.dir, 'host', 'take.mp4'));

  // its words, a row for each phrase; kept for the next reading, and refused in a look without room for them
  const rows = r.lesson.shots.map((_, i) => `పదం ${i} | word ${i}`).join('\n');
  assert.throws(() => sing(f, mp4, {lyrics: 'ఒకటి\n'.repeat(99)}, hear), /99 lines/);
  assert.equal(sing(f, mp4, {lyrics: rows}, hear).song.lyrics!.length, r.lesson.shots.length);
  assert.equal(sing(f, mp4, {}, hear).song.lyrics![0].en, 'word 0');
  assert.throws(() => sing(f, mp4, {style: 'muggu', lyrics: rows}, hear), /no room for lyrics: use dusk-river/);

  // the same video from only the sound: the old picture and the frames drawn for it are gone
  mkdirSync(join(f.dir, 'scenes', 'old'), {recursive: true});
  const v = sing(f, wav, {letters: 'te'}, hear);
  assert.equal(v.style, 'muggu'); assert.ok(!v.seen && !existsSync(f.host) && !existsSync(join(f.dir, 'scenes')));
  assert.equal(recordingOf(f), join(f.dir, 'host', 'take.wav'));
  // read again from the recording it has: the letters stay
  assert.equal(sing(f, recordingOf(f)!, {}, hear).song.letters, 'te');

  // a video with its own script is never overwritten
  const other = explainerFiles(root, join(root, 'out'), 'other');
  mkdirSync(other.dir, {recursive: true});
  writeFileSync(other.shots, JSON.stringify({shots: [{id: 'a', line: 'hello there', image: 'grid'}]}));
  assert.throws(() => sing(other, wav, {}, hear), /not a song/);
  assert.ok(!existsSync(other.voice));
});
