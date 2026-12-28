// Lessons made from known pieces: the written notes are followed in saved pitch data of a computer voice, alone and over
// a tanpura, and named as the parts of a lesson.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ShotList} from '../src/explainer/shots';
import {hearLesson, sameSa} from '../src/notes/known';
import {LESSON_IDS, lessonKind, type LessonId} from '../src/notes/lessons';
import {lessonOf, SONG_STYLES, stylesFor, type SongStyle} from '../src/notes/lesson';
import {loadPieces} from '../src/notes/piece-library';
import {Piece, scaleIn, wordsOf, written} from '../src/notes/pieces';
import type {Heard} from '../src/notes/read';
import {readSinger, writeSinger} from '../src/notes/teacher';
import {withTurns} from '../src/notes/turns';
import {loadFormats} from '../src/styles/library';
import {sceneContract} from '../src/styles/scene-contract';

type Case = {sa: number; notes: [string, number, number][]; heard: Heard};
const repo = fileURLToPath(new URL('..', import.meta.url)), pieces = loadPieces(repo), piece = (id: string) => pieces.find((p) => p.id === id)!;
const load = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/notes/${name}.json`, import.meta.url), 'utf8')) as Case;
const twoLines = Piece.parse({...piece('sarali-1'), id: 'two-lines', lines: piece('sarali-1').lines.slice(0, 2)});
const hear = (c: Case, lesson: LessonId, p?: Piece, sa?: number) => hearLesson(c.heard, {lesson, piece: p, letters: 'both', sa});
const onTime = (c: Case, notes: {t: number}[], of = c.notes.length) => { assert.equal(notes.length, of); notes.forEach((n, i) => assert.ok(Math.abs(n.t - c.notes[i][1]) < 0.2, `note ${i + 1} at ${n.t}, sung at ${c.notes[i][1]}`)); };

test('a known exercise over a tanpura: her Sa, every note where it was sung, and a turn after each line', () => {
  const c = load('repeat-drone'), k = hear(c, 'repeat-after-me', twoLines);
  assert.ok(sameSa(k.song.sa, c.sa), `Sa ${k.song.sa}`); assert.ok(k.sure); onTime(c, k.song.notes);
  const {song, clips} = withTurns(k.song), parts = song.parts!;
  assert.deepEqual(parts.map((p) => p.kind), ['listen', 'sing', 'listen', 'sing']);
  assert.equal(parts[0].from, 0); assert.equal(parts.at(-1)!.to, song.duration);
  for (const [i, p] of parts.entries()) {
    if (i) assert.equal(p.from, parts[i - 1].to);
    if (p.kind === 'sing') { const last = song.notes[p.notes[1] - 1]; assert.ok(last.t + last.d + p.back! <= p.to, 'the learner has time for the whole line'); }
  }
  const joined = clips.reduce((a, x) => a + x.to - x.from + x.hold, 0);
  assert.ok(Math.abs(joined - song.duration) < 0.01, 'the joined recording is as long as the song');
  assert.ok(Math.abs(song.line.length - song.duration * song.rate) <= 1);
});

test('fix the mistake: the wrong note is found by how it was sung', () => {
  const c = load('mistake-drone'), {song} = hear(c, 'fix-the-mistake', piece('first-five'));
  onTime(c, song.notes);
  assert.deepEqual(song.parts!.map((p) => p.kind), ['wrong', 'right', 'whole']);
  assert.equal(song.parts![0].en, 'Ga is too low');
  assert.deepEqual(song.notes.flatMap((n, i) => (n.off === undefined ? [] : [`${i} ${n.n}`])), ['2 G']);
  assert.throws(() => hear(load('repeat-drone'), 'fix-the-mistake', piece('first-five')), /does not sound like|no wrong note/);
});

test('three speeds: the beat stays the same while the notes double', () => {
  const c = load('speeds'), {song} = hear(c, 'three-speeds', piece('sarali-1'));
  onTime(c, song.notes, 56); // the last Sa, sung twice in one breath, is read as one long note
  assert.deepEqual(song.parts!.map((p) => [p.rate, p.notes[1] - p.notes[0]]), [[1, 8], [2, 16], [4, 32]]);
  assert.equal(song.beats!.length, 24); assert.equal(song.beats![8].n, 0, 'each speed starts a round of the tala');
  const gaps = song.beats!.slice(1, 8).map((b, i) => b.t - song.beats![i].t);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 0.01);
});

test('the wrong piece, or one the lesson cannot use, is refused with what to do', () => {
  const c = load('clean');
  assert.throws(() => hear(c, 'meet-the-raga', piece('sarali-1')), /needs a raga/);
  assert.throws(() => hear(c, 'song-lines'), /--piece/);
  for (const [name, lesson, id] of [['speeds', 'song-lines', 'vara-veena'], ['repeat-drone', 'song-lines', 'vara-veena'], ['repeat-drone', 'music-lesson', 'raga-mohana']] as const)
    assert.throws(() => hear(load(name), lesson, piece(id)), /does not sound like/, `${name} as ${id}`);
  assert.match(hear(load('speeds'), 'music-lesson', piece('first-five')).doubts.join(), /Is it the right piece/, 'one that is partly in it is asked about');
});

test('pieces: every one in the library is complete, and a wrong note or word count is refused', () => {
  assert.ok(pieces.length >= 10);
  for (const p of pieces) for (const l of p.lines) { assert.ok(written(l.notes).length > 1, p.id); assert.equal(wordsOf(l).length, written(l.notes).length, p.id); }
  assert.deepEqual(scaleIn(piece('raga-mohana')), [0, 2, 4, 7, 9]);
  assert.deepEqual(written("S R1 G3:2 P, S'").map((n) => [n.semi, n.beats]), [[0, 1], [1, 1], [4, 2], [-5, 1], [12, 1]]);
  assert.throws(() => written('S R'), /"R" is not a note/);
  const bad = {...piece('vara-veena'), lines: [{notes: 'S P', words: {en: 'one', te: 'ఒకటి'}}]};
  assert.match(JSON.stringify(Piece.safeParse(bad).error!.issues), /1 words for 2 notes/);
  const root = mkdtempSync(join(tmpdir(), 'pieces-')); mkdirSync(join(root, 'pieces'));
  writeFileSync(join(root, 'pieces', 'first-five.json'), JSON.stringify({...piece('first-five'), title: {en: 'Mine', te: 'నాది'}}));
  assert.equal(loadPieces(repo, root).find((p) => p.id === 'first-five')!.title.en, 'Mine', 'the channel\'s own wins');
  rmSync(root, {recursive: true});
});

test('the singer\'s Sa is kept for the channel', () => {
  const root = mkdtempSync(join(tmpdir(), 'singer-'));
  assert.equal(readSinger(root), undefined);
  writeSinger(root, {sa: 219.834, from: 'first'}); assert.deepEqual(readSinger(root), {sa: 219.8, from: 'first'});
  assert.throws(() => writeSinger(root, {sa: 20, from: 'x'}));
  assert.ok(sameSa(220, 225) && !sameSa(220, 247));
  rmSync(root, {recursive: true});
});

test('every kind of lesson has its format and a style that can draw it, in scenes the kit has', () => {
  const formats = loadFormats(repo).map((f) => f.id);
  for (const id of LESSON_IDS) {
    assert.ok(formats.includes(id), `${id} has no format`);
    assert.ok(stylesFor(id).length, `no style draws ${lessonKind(id).draws}`);
  }
  for (const [id, s] of Object.entries(SONG_STYLES)) for (const scene of [s.phrase, s.held]) assert.equal(sceneContract(`${id}/${scene}`)?.song, true, `${id}/${scene}`);
});

test('a lesson\'s shots follow its parts, each with its label', () => {
  const {song} = withTurns(hear(load('repeat-drone'), 'repeat-after-me', twoLines).song), l = lessonOf(song, stylesFor('repeat-after-me')[0] as SongStyle);
  ShotList.parse({shots: l.shots});
  assert.equal(l.times.at(-1)![2], song.duration);
  for (const [, from] of l.times.slice(1)) assert.ok(song.parts!.some((p) => Math.abs(p.from - from) < 0.05), `a cut at ${from} is inside a part`);
});
