/** A singing recording in, a music video's voice, notes, shots and singer out. */
import {existsSync, readFileSync} from 'node:fs';
import {CUT_OUT} from '../../../src/explainer/host';
import {cutOutIfNeeded, NobodySeen} from '../../../src/explainer/host-cut-out';
import {readHost, writeHost} from '../../../src/explainer/host-take';
import {recordingOf, sing as makeSong} from '../../../src/explainer/sing';
import {sameSa} from '../../../src/notes/known';
import {SONG_STYLES, stylesFor, type SongFile, type SongStyle} from '../../../src/notes/lesson';
import {LESSON_IDS, LESSONS, type LessonId} from '../../../src/notes/lessons';
import {ENGLISH, keyOf, LETTERS, type Letters} from '../../../src/notes/names';
import {loadPieces} from '../../../src/notes/piece-library';
import {SA_CLEAR} from '../../../src/notes/read';
import {readSinger, SINGER_FILE, writeSinger} from '../../../src/notes/teacher';
import {platformRoot} from '../../../src/scaffold/channel';
import {type Command, die} from '../command';
import {as, idOf} from '../video';
import {music} from './music';
import {format, style as styles} from './style';

const isLesson = (x?: string): x is LessonId => !!x && x in LESSONS;

export const sing: Command = {
  name: 'sing',
  valued: ['style', 'letters', 'sa', 'lesson', 'piece', 'lyrics'],
  usage: [
    'vp explainer sing <slug> <recording>         a person singing (a video, or only the sound) becomes the video: the notes are',
    '    read from the voice, the shots are cut to its phrases, the singer is cut out and moves with the notes. Free.',
    `    [--lesson ${LESSON_IDS.join('|')}]`,
    '        what kind of lesson; left out, the one of the video\'s format',
    '    [--piece <id>]  the exercise, raga or song that is sung (vp notes pieces): its notes are known, so the voice only gives the timing',
    `    [--style ${Object.keys(SONG_STYLES).join('|')}] [--letters te|en|both] [--again]`,
    '    [--lyrics <file>]  the words, a line for each phrase sung: the Telugu, then | and the English letters (kept as the video\'s lyrics.txt)',
    '    [--sa <Hz>]  the singer\'s Sa, when they know it; kept for the channel\'s next videos',
  ],
  run: async (c) => {
    const {arg, flag, slug, f, pos} = c;
    try {
      const again = flag('again'), file = pos[1] ?? (again ? recordingOf(f) : undefined) ?? die('which recording? vp explainer sing <slug> <video or sound file> (--again: the one it has)');
      const was = again && existsSync(f.notes) ? JSON.parse(readFileSync(f.notes, 'utf8')) as SongFile : undefined;
      const lesson = arg('lesson') ?? (idOf(f.format) !== 'music-lesson' && isLesson(idOf(f.format)) ? idOf(f.format) : was?.lesson) ?? 'music-lesson', letters = arg('letters'), given = arg('sa') === undefined ? undefined : Number(arg('sa'));
      if (!isLesson(lesson)) die(`no lesson "${lesson}" (${LESSON_IDS.join(', ')})`);
      const channel = process.cwd(), pieces = loadPieces(platformRoot(), channel), named = arg('piece') ?? was?.piece, piece = named && named !== 'none' ? pieces.find((p) => p.id === named) ?? die(`no piece "${named}" (${pieces.map((p) => p.id).join(', ')}): vp notes pieces`) : undefined;
      const can = stylesFor(lesson as LessonId), own = idOf(f.style), style = arg('style') ?? (own && (can as string[]).includes(own) ? own : undefined);
      if (style && !(style in SONG_STYLES)) die(`no song style ${style} (${Object.keys(SONG_STYLES).join(', ')})`);
      if (letters && !(LETTERS as readonly string[]).includes(letters)) die(`--letters ${letters}: ${LETTERS.join(', ')}`);
      if (given !== undefined && !(given >= 60 && given <= 600)) die(`--sa ${arg('sa')}: the pitch of Sa in Hz, 60 to 600`);
      const words = arg('lyrics'); if (words && !existsSync(words)) die(`no lyrics file ${words}`);
      // With known notes the voice shows its Sa by itself; without, the one kept for the channel's singer is far surer.
      const kept = readSinger(channel)?.sa, sa = given ?? (piece ? undefined : kept);
      const r = makeSong(f, file, {lesson: lesson as LessonId, piece, style: style as SongStyle, letters: letters as Letters, sa, ...(words ? {lyrics: readFileSync(words, 'utf8')} : {})}), n = r.song.notes;
      console.log(`ok ${LESSONS[lesson as LessonId].title}${piece ? `, ${piece.title.en}` : ''}: ${n.length} notes in ${r.lesson.shots.length} shots, ${r.song.duration.toFixed(1)} s, in ${r.style}. Sa is ${r.song.sa} Hz (${keyOf(r.song.sa)}${sa && !given ? ', the singer\'s own, kept from before' : ''}); the song uses ${[...new Set(n.map((x) => ENGLISH[x.n]))].join(' ')}`);
      if (given || (!kept && r.sure)) { writeSinger(channel, {sa: r.song.sa, from: given ? 'given' : c.slug}); console.log(`  kept Sa ${r.song.sa} Hz for the next videos (${SINGER_FILE})`); }
      else if (kept && !sameSa(kept, r.song.sa)) console.log(`  CHECK: sung at another Sa than the one kept for this singer (${kept} Hz). Fine when they chose another pitch; if this is their usual one now: --again --sa ${r.song.sa}`);
      if (!piece && !sa && r.song.saClear < SA_CLEAR) console.log('  CHECK: it is not clear which note is Sa. Ask the singer, then: --again --sa <Hz>');
      for (const x of r.doubts) console.log(`  CHECK: ${x}`);
      r.lesson.shots.forEach((s, i) => console.log(`  ${s.id} ${r.lesson.times[i][1].toFixed(1).padStart(6)} s  ${(r.seen ? r.lesson.places[i] : 'no picture').padEnd(10)} ${s.line.slice(0, 80)}`));
      if (r.seen && r.lesson.places.some((x) => CUT_OUT.includes(x))) {
        const m = await cutOutIfNeeded(f).catch((e: Error) => {
          if (!(e instanceof NobodySeen)) throw e;
          // still a video: the recording is shown with its own background
          const h = readHost(f)!, seat = h.window ? 'window' as const : 'panel' as const;
          writeHost(f, {...h, layout: seat, shots: Object.fromEntries(Object.entries(h.shots).map(([id, x]) => [id, CUT_OUT.includes(x) ? seat : x]))});
          console.log(`  CHECK: ${e.message}: shown in a ${h.window ? 'round window' : 'side panel'} instead`);
        });
        if (m && m.seen < 0.9) console.log(`  CHECK: a person was found in only ${Math.round(m.seen * 100)}% of the recording: look at the cut-out before building`);
      }
      // What the video is made with, unless its template set it up already. The song is its own music.
      if (idOf(f.format) !== lesson) await format.run(as(c, 'format', {use: lesson as LessonId}));
      if (idOf(f.style) !== r.style) await styles.run(as(c, 'style', {use: r.style}));
      if (!existsSync(f.music)) await music.run(as(c, 'music', {flags: ['none']}));
      console.log(`next: vp explainer scenes ${slug}, then vp explainer build ${slug} --draft`);
    } catch (e) { die((e as Error).message); }
  },
};
