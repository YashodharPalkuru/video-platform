/**
 * A singing recording becomes a video: its sound is the voice, its notes are read from it, the shots are cut to its
 * phrases, and the singer (when the recording has a picture) is placed by what is sung. Nothing is typed in.
 */
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {extname, join, resolve} from 'node:path';
import {hearLesson, type LessonAsk} from '../notes/known';
import {lessonOf, songStyle, SONG_STYLES, stylesFor, trim, type Lesson, type SongFile, type SongStyle} from '../notes/lesson';
import {LETTERS, type Letters} from '../notes/names';
import {hear as hearNotes} from '../notes/run';
import type {LessonId} from '../notes/lessons';
import {lyricRows, placeLyrics} from '../notes/lyrics';
import {lessonKind} from '../notes/lessons';
import type {Piece} from '../notes/pieces';
import type {Heard} from '../notes/read';
import {withTurns} from '../notes/turns';
import type {ExplainerFiles} from './files';
import {HOST_VOICE, hostFolder, keepTake, must, seatTake, streamsOf} from './host-take';
import {narrationKey} from './progress';
import {ShotList} from './shots';
import {joinClips} from './sing-edit';

export type Sung = {song: SongFile; lesson: Lesson; style: SongStyle; /** The recording shows the singer. */ seen: boolean; /** The Sa is sure enough to keep. */ sure: boolean; doubts: string[]};
export type SingOptions = {style?: SongStyle; letters?: Letters; /** Sa in Hz, when it is known. */ sa?: number; /** What kind of lesson; left out: the song, sung through. */ lesson?: LessonId; /** The exercise, raga or song that is sung. */ piece?: Piece; /** The words, a row for each phrase (notes/lyrics.ts). Left out: the ones the video has. */ lyrics?: string};

const isSong = (scene?: string) => !!scene && scene.split('/')[0] in SONG_STYLES;
/** The recording a video was made from, as it was given: the one kept before a learner's turns went in, else its take. */
export const recordingOf = (f: ExplainerFiles) => { const dir = join(f.dir, 'host'), all = existsSync(dir) ? readdirSync(dir) : []; const x = all.find((n) => /^sung\.\w+$/.test(n)) ?? all.find((n) => /^take\.\w+$/.test(n)); return x ? join(dir, x) : undefined; };
/** Keeps `src` as host/<name>.<its ending>, the only one of that name. */
const keepAs = (f: ExplainerFiles, name: 'take' | 'sung', src: string) => {
  const dir = hostFolder(f), file = `${name}${extname(src).toLowerCase() || '.mp4'}`, dest = resolve(dir, file);
  if (dest !== src) keepTake(src, dest);
  for (const x of readdirSync(dir)) if (x.startsWith(`${name}.`) && x !== file) rmSync(join(dir, x));
  return `host/${file}`;
};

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
  const ask: LessonAsk = {lesson: o.lesson ?? 'music-lesson', piece: o.piece, letters: o.letters ?? before?.letters ?? LETTERS[2], sa: o.sa}, can = stylesFor(ask.lesson);
  const style = o.style ?? (o.lesson && o.lesson !== 'music-lesson' ? can[0] : seen ? 'dusk-river' : 'muggu');
  if (!can.includes(style)) throw new Error(`the style ${style} cannot show "${lessonKind(ask.lesson).title}": use ${can.join(' or ')}`);
  const known = hearLesson(hear(src), ask), whole = trim(known.song), turns = lessonKind(ask.lesson).turns ? withTurns(whole.song) : undefined, heard = turns?.song ?? whole.song;
  const lesson = lessonOf(heard, style), look = songStyle(style), kept = join(f.dir, 'lyrics.txt');
  const words = o.lyrics ?? (existsSync(kept) ? readFileSync(kept, 'utf8') : undefined);
  if (o.lyrics && !look.lyrics) throw new Error(`the style ${style} has no room for lyrics: use ${Object.keys(SONG_STYLES).filter((x) => songStyle(x as SongStyle).lyrics).join(' or ')}`);
  const song: SongFile = words && look.lyrics ? {...heard, lyrics: placeLyrics(lyricRows(words), lesson.times.map(([, a, b]) => [a, b]))} : heard;

  mkdirSync(join(f.dir, 'voice'), {recursive: true});
  const mp3 = `${f.voice}.new.mp3`, dir = hostFolder(f), edited = join(dir, 'edited.mp4');
  if (turns) joinClips(src, turns.clips, {offset: whole.from, sa: song.sa, seen, out: edited});
  must('ffmpeg', ['-v', 'error', '-y', ...(turns ? [] : ['-ss', String(whole.from), '-t', String(song.duration)]), '-i', turns ? edited : src, '-vn', '-ar', '44100', '-ac', '2', '-b:a', '256k', mp3], 'could not take the sound');
  const from = turns ? 0 : whole.from;
  // with turns the take is the edited one, and the recording as given stays beside it for the next --again
  if (turns) keepAs(f, 'sung', src);
  const take = keepAs(f, 'take', turns ? edited : src);
  if (turns) rmSync(edited);
  else for (const x of readdirSync(dir)) if (x.startsWith('sung.')) rmSync(join(dir, x));
  renameSync(mp3, f.voice);
  rmSync(join(f.dir, 'scenes'), {recursive: true, force: true}); // frames drawn from the notes it had before
  writeFileSync(f.notes, JSON.stringify(song) + '\n');
  if (o.lyrics) writeFileSync(kept, o.lyrics.trimEnd() + '\n');
  writeFileSync(f.shots, JSON.stringify({version: 1, tail: 0, beatSnap: false, shots: lesson.shots}, null, 2) + '\n');
  writeFileSync(f.alignment, JSON.stringify(lesson.alignment));
  writeFileSync(f.times, JSON.stringify(lesson.times, null, 1) + '\n');
  if (!existsSync(f.brief)) writeFileSync(f.brief, `# A song, note by note\n\nMade from the owner's recording of someone singing. The notes on screen are the ones heard in it.\n`);
  const text = lesson.shots.map((x) => x.line).join(' ');
  writeFileSync(f.voiceJson, JSON.stringify({voice: HOST_VOICE, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
  if (seen) seatTake(f, take, from, {ease: true, layout: look.seat ?? 'front', ...(look.window ? {window: look.window} : {}), shots: Object.fromEntries(lesson.shots.map((x, i) => [x.id, lesson.places[i]]))});
  else rmSync(f.host, {force: true});
  return {song, lesson, style, seen, sure: known.sure, doubts: known.doubts};
}
