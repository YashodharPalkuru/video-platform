/**
 * A singing recording becomes a video: its sound is the voice, its notes are read from it, the shots are cut to its
 * phrases, and the singer (when the recording has a picture) is placed by what is sung. Nothing is typed in.
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {extname, join, resolve} from 'node:path';
import {lessonOf, SONG_STYLES, trim, type Lesson, type SongFile, type SongStyle} from '../notes/lesson';
import {LETTERS, type Letters} from '../notes/names';
import {hear as hearNotes} from '../notes/run';
import {readSong, type Heard} from '../notes/read';
import type {ExplainerFiles} from './files';
import {HOST_VOICE, hostFolder, keepTake, must, seatTake, streamsOf} from './host-take';
import {narrationKey} from './progress';
import {ShotList} from './shots';

export type Sung = {song: SongFile; lesson: Lesson; style: SongStyle; /** The recording shows the singer. */ seen: boolean};
export type SingOptions = {style?: SongStyle; letters?: Letters; /** Sa in Hz, when a person gave it. */ sa?: number};

const isSong = (scene?: string) => !!scene && scene.split('/')[0] in SONG_STYLES;
/** The recording a video was made from: its take, or the sound kept beside it. */
export const recordingOf = (f: ExplainerFiles) => { const dir = join(f.dir, 'host'), x = existsSync(dir) ? readdirSync(dir).find((n) => /^take\.\w+$/.test(n)) : undefined; return x ? join(dir, x) : undefined; };

/** Makes the voice, its notes, the shots and the singer's places. Throws, leaving the video as it was, when the recording cannot be used. */
export function sing(f: ExplainerFiles, file: string, o: SingOptions = {}, hear: (file: string) => Heard = (x) => hearNotes(x)): Sung {
  const src = resolve(file);
  if (!existsSync(src)) throw new Error(`no recording ${file}`);
  if (existsSync(f.shots)) {
    const was = ShotList.safeParse(JSON.parse(readFileSync(f.shots, 'utf8')));
    if (!was.success || !was.data.shots.every((x) => isSong(x.library?.scene))) throw new Error('this video already has a shot list that is not a song: make the song a new video');
  }
  const streams = streamsOf(src), seen = streams.some((x) => x.codec_type === 'video' && !x.disposition?.attached_pic);
  if (!streams.some((x) => x.codec_type === 'audio')) throw new Error(`${file} has no sound`);
  const before = existsSync(f.notes) ? JSON.parse(readFileSync(f.notes, 'utf8')) as SongFile : undefined;
  const style = o.style ?? (seen ? 'dusk-river' : 'muggu'), letters = o.letters ?? before?.letters ?? LETTERS[2];
  const heard = hear(src), {song, from} = trim({...readSong(heard, {sa: o.sa}), letters, duration: heard.duration});
  const lesson = lessonOf(song, style);

  mkdirSync(join(f.dir, 'voice'), {recursive: true});
  const mp3 = `${f.voice}.new.mp3`;
  must('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-t', String(song.duration), '-i', src, '-vn', '-ar', '44100', '-ac', '2', '-b:a', '256k', mp3], 'could not take the sound');
  const take = `host/take${extname(src).toLowerCase() || '.mp4'}`, dest = resolve(f.dir, take);
  hostFolder(f);
  if (dest !== src) { const old = recordingOf(f); if (old && resolve(old) !== dest) rmSync(old); keepTake(src, dest); }
  renameSync(mp3, f.voice);
  rmSync(join(f.dir, 'scenes'), {recursive: true, force: true}); // frames drawn from the notes it had before
  writeFileSync(f.notes, JSON.stringify(song) + '\n');
  writeFileSync(f.shots, JSON.stringify({version: 1, tail: 0, beatSnap: false, shots: lesson.shots}, null, 2) + '\n');
  writeFileSync(f.alignment, JSON.stringify(lesson.alignment));
  writeFileSync(f.times, JSON.stringify(lesson.times, null, 1) + '\n');
  if (!existsSync(f.brief)) writeFileSync(f.brief, `# A song, note by note\n\nMade from the owner's recording of someone singing. The notes on screen are the ones heard in it.\n`);
  const text = lesson.shots.map((x) => x.line).join(' ');
  writeFileSync(f.voiceJson, JSON.stringify({voice: HOST_VOICE, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
  if (seen) seatTake(f, take, from, {ease: true, layout: 'front', shots: Object.fromEntries(lesson.shots.map((x, i) => [x.id, lesson.places[i]]))});
  else rmSync(f.host, {force: true});
  return {song, lesson, style, seen};
}
