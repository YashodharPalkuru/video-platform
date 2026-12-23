/** A singing recording in, a music video's voice, notes, shots and singer out. */
import {existsSync} from 'node:fs';
import {CUT_OUT} from '../../../src/explainer/host';
import {cutOutIfNeeded, NobodySeen} from '../../../src/explainer/host-cut-out';
import {readHost, writeHost} from '../../../src/explainer/host-take';
import {recordingOf, sing as makeSong} from '../../../src/explainer/sing';
import {SONG_STYLES, type SongStyle} from '../../../src/notes/lesson';
import {ENGLISH, keyOf, LETTERS, type Letters} from '../../../src/notes/names';
import {SA_CLEAR} from '../../../src/notes/read';
import {type Command, die} from '../command';
import {as, idOf} from '../video';
import {music} from './music';
import {format, style as styles} from './style';

const FORMAT = 'music-lesson';

export const sing: Command = {
  name: 'sing',
  valued: ['style', 'letters', 'sa'],
  usage: [
    'vp explainer sing <slug> <recording>         a person singing (a video, or only the sound) becomes the video: the notes are',
    '    read from the voice, the shots are cut to its phrases, the singer is cut out and moves with the notes. Free.',
    '    [--style dusk-river|muggu] [--letters te|en|both] [--sa <Hz>, when the singer says Sa is another note] [--again]',
  ],
  run: async (c) => {
    const {arg, flag, slug, f, pos} = c;
    try {
      const file = pos[1] ?? (flag('again') ? recordingOf(f) : undefined) ?? die('which recording? vp explainer sing <slug> <video or sound file> (--again: the one it has)');
      const own = idOf(f.style), style = arg('style') ?? (own && own in SONG_STYLES ? own : undefined), letters = arg('letters'), sa = arg('sa') === undefined ? undefined : Number(arg('sa'));
      if (style && !(style in SONG_STYLES)) die(`no song style ${style} (${Object.keys(SONG_STYLES).join(', ')})`);
      if (letters && !(LETTERS as readonly string[]).includes(letters)) die(`--letters ${letters}: ${LETTERS.join(', ')}`);
      if (sa !== undefined && !(sa >= 60 && sa <= 600)) die(`--sa ${arg('sa')}: the pitch of Sa in Hz, 60 to 600`);
      const r = makeSong(f, file, {style: style as SongStyle, letters: letters as Letters, sa}), n = r.song.notes;
      console.log(`ok ${n.length} notes in ${r.lesson.shots.length} shots, ${r.song.duration.toFixed(1)} s, in ${r.style}. Sa is ${r.song.sa} Hz (${keyOf(r.song.sa)}); the song uses ${[...new Set(n.map((x) => ENGLISH[x.n]))].join(' ')}`);
      if (r.song.saClear < SA_CLEAR && !sa) console.log('  CHECK: it is not clear which note is Sa. Ask the singer, then: --again --sa <Hz>');
      r.lesson.shots.forEach((s, i) => console.log(`  ${s.id} ${r.lesson.times[i][1].toFixed(1).padStart(6)} s  ${(r.seen ? r.lesson.places[i] : 'no picture').padEnd(10)} ${s.line.slice(0, 80)}`));
      if (r.seen && r.lesson.places.some((x) => CUT_OUT.includes(x))) {
        const m = await cutOutIfNeeded(f).catch((e: Error) => {
          if (!(e instanceof NobodySeen)) throw e;
          // still a video: the recording is shown with its own background
          const h = readHost(f)!;
          writeHost(f, {...h, layout: 'panel', shots: Object.fromEntries(Object.entries(h.shots).map(([id, x]) => [id, CUT_OUT.includes(x) ? 'panel' as const : x]))});
          console.log(`  CHECK: ${e.message}: shown in a side panel instead`);
        });
        if (m && m.seen < 0.9) console.log(`  CHECK: a person was found in only ${Math.round(m.seen * 100)}% of the recording: look at the cut-out before building`);
      }
      // What the video is made with, unless its template set it up already. The song is its own music.
      if (idOf(f.format) !== FORMAT) await format.run(as(c, 'format', {use: FORMAT}));
      if (idOf(f.style) !== r.style) await styles.run(as(c, 'style', {use: r.style}));
      if (!existsSync(f.music)) await music.run(as(c, 'music', {flags: ['none']}));
      console.log(`next: vp explainer scenes ${slug}, then vp explainer build ${slug} --draft`);
    } catch (e) { die((e as Error).message); }
  },
};
