import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {message, uploadsDir, withAttached} from '../cli/studio/message';
import {type Ctx, MAX_TEXT} from '../cli/studio-chat';
import {fileTarget} from '../src/store/sync';
import {withFiles} from '../src/studio/director';
import {attach, detach, forget, kindOfFile, MAX_FILES, receive, safeName} from '../src/studio/uploads';
import {jobProgress} from '../studio-ui/src/format';

const folder = () => mkdtempSync(join(tmpdir(), 'vp-up-'));
const send = (dir: string, name: string, text = 'la la', size = Buffer.byteLength(text)) => receive(dir, name, Readable.from([Buffer.from(text)]), size);
const waiting = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

test('names are safe as a file and in a command, and keep the owner\'s letters', () => {
  assert.equal(safeName('../../etc/my song (1).MP4'), 'my-song-1.mp4');
  assert.equal(safeName('C:\\Users\\me\\a b.mov'), 'a-b.mov');
  assert.equal(safeName('నా పాట.mp4'), 'నా-పాట.mp4');
  assert.equal(safeName('--upload $(rm x).txt'), 'upload-rm-x.txt');
  assert.equal(safeName('???.png'), 'file.png');
});

test('only files the lead can use, and none that could run as a page', () => {
  assert.deepEqual(['a.MOV', 'a.m4a', 'a.jpg', 'a.pdf'].map(kindOfFile), ['video', 'audio', 'image', 'document']);
  for (const n of ['a.html', 'a.svg', 'a.exe', 'a.js', 'mp4']) assert.equal(kindOfFile(n), undefined, n);
});

test('a refused, cut or empty upload leaves nothing behind', async () => {
  const dir = join(folder(), 'uploads');
  await assert.rejects(send(dir, 'a.html'), {code: 400});
  await assert.rejects(send(dir, 'a.txt', 'half', 9), /did not arrive whole/);
  await assert.rejects(send(dir, 'a.txt', ''), /empty/);
  await assert.rejects(receive(dir, 'a.mp4', Readable.from([]), 5e9), {code: 413});
  assert.deepEqual(waiting(dir), []);
});

test('files wait until the message goes, then sit in the video, out of git and the store', async () => {
  const dir = join(folder(), 'uploads'), vdir = join(folder(), 'videos/song');
  const a = await send(dir, 'words.txt'), b = await send(dir, 'words.txt', 'second');
  const got = attach(dir, [a.id, b.id], vdir);
  assert.deepEqual(got.map((f) => f.path), ['uploads/words.txt', 'uploads/words-2.txt']);
  assert.equal(readFileSync(join(vdir, got[1].path), 'utf8'), 'second');
  assert.equal(readFileSync(join(vdir, 'uploads/.gitignore'), 'utf8'), '*\n');
  assert.equal(fileTarget('chan', 'videos/song/uploads/words.txt').sync, false);
  assert.deepEqual(waiting(dir), []);
  detach(vdir, got);
  assert.deepEqual(readdirSync(join(vdir, 'uploads')), ['.gitignore']);
});

test('a missing file stops the message before any file moves; an id is never a path', async () => {
  const dir = join(folder(), 'uploads'), vdir = folder(), a = await send(dir, 'a.txt');
  for (const bad of ['0123456789abcdef', '../..']) assert.throws(() => attach(dir, [a.id, bad], vdir), /attach it again/);
  assert.throws(() => attach(dir, Array(MAX_FILES + 1).fill(a.id), vdir), /at most/);
  forget(dir, '../uploads');
  assert.deepEqual(waiting(dir), [a.id]);
});

test('files never sent are cleared after two days', async () => {
  const dir = join(folder(), 'uploads'), old = await send(dir, 'old.txt'), then = new Date(Date.now() - 3 * 24 * 3600_000);
  utimesSync(join(dir, old.id), then, then);
  const now = await send(dir, 'new.txt');
  assert.deepEqual(waiting(dir), [now.id]);
});

test('a message that cannot go gives its files back; one that is too long says so', async () => {
  const root = folder(), c = {root, slug: 'song', ch: {paths: {out: 'out', videos: 'videos'}}} as unknown as Ctx, dir = uploadsDir(root, c.ch);
  mkdirSync(join(root, 'videos/song'), {recursive: true});
  const a = await send(dir, 'a.txt');
  assert.throws(() => withAttached(c, [a.id], () => { throw new Error('busy'); }), /busy/);
  assert.equal(withAttached(c, [a.id], (f) => f[0].path), 'uploads/a.txt');
  assert.equal(message(' hi '), 'hi');
  assert.throws(() => message('x'.repeat(MAX_TEXT + 1)), /attach the long part/);
});

test('the lead is told where the files are and what they hold', () => {
  const t = withFiles('Make a lesson', [{name: 'sing.mp4', path: 'uploads/sing.mp4', kind: 'video', bytes: 2.5e6, seconds: 12, width: 1080, height: 1920, sound: true}], 'videos/song');
  assert.match(t, /^Make a lesson\n\nThe owner attached:\n- videos\/song\/uploads\/sing\.mp4 \(video, .*1080x1920/);
  assert.match(t, /Never edit, move, commit or upload them/);
  assert.equal(withFiles('Just words', undefined, 'videos/song'), 'Just words');
});

test('a job\'s progress is read from its log, and not from dates or rates', () => {
  assert.deepEqual(jobProgress(['start', 'shot 4 of 9']), {text: '4 of 9', part: 4 / 9});
  assert.equal(jobProgress(['Rendered 12/40'])?.text, '12 of 40');
  assert.equal(jobProgress(['63.4% done'])?.text, '63%');
  assert.equal(jobProgress(['on 23/12/2026', 'at 30/1']), undefined);
});
