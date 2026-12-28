/** A recording of a known piece, or of one kind of lesson, as a song with its parts. Pure: files are explainer/sing.ts's. */
import {follow, GOOD, type Followed} from './follow';
import type {SongFile} from './lesson';
import {byRests, extrasOf, lessonKind, TUNE, type LessonId, type Plan} from './lessons';
import {ENGLISH, type Letters} from './names';
import {scaleIn, type Piece} from './pieces';
import {readSong, songFrom, voiceOf, type Heard} from './read';

export type LessonAsk = {lesson: LessonId; piece?: Piece; letters: Letters; /** Hz. */ sa?: number};
/** `doubts`: what a person should look at before trusting the result. */
export type Known = {song: SongFile; /** The Sa is sure enough to keep for the singer. */ sure: boolean; doubts: string[]};
/** A note this far from its step (semitones), or this short (seconds), was not sung there: the voice was pressed into it. */
const OFF = 0.6, SQUEEZED = 0.12;
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

/** Reads the notes nobody wrote down; a repeat-after-me lesson is cut where the voice rests. */
function unknown(h: Heard, o: LessonAsk): Known {
  const kind = lessonKind(o.lesson);
  if (kind.needs) throw new Error(`"${kind.title}" needs ${kind.needs}: name it with --piece (vp notes pieces lists them)`);
  const song: SongFile = {...readSong(h, {sa: o.sa}), letters: o.letters, duration: h.duration, lesson: o.lesson};
  if (!kind.turns) return {song, sure: false, doubts: []};
  const parts = byRests(song.notes, h.duration);
  if (parts.length < 2) throw new Error('no rests were heard between phrases: leave a short silence after each phrase, or name the exercise with --piece');
  return {song: {...song, parts}, sure: false, doubts: []};
}

export function hearLesson(h: Heard, o: LessonAsk): Known {
  const p = o.piece; if (!p) return unknown(h, o);
  const kind = lessonKind(o.lesson);
  if (kind.fits && !kind.fits(p)) throw new Error(`"${kind.title}" needs ${kind.needs}, and ${p.title.en} is not one (vp notes pieces says what each is for)`);
  const v = voiceOf(h);
  let best: {plan: Plan; sung: Followed} | undefined;
  for (const plan of kind.plans(p)) {
    let sung: Followed; try { sung = follow(v, plan.map((t) => t.notes), {sa: o.sa, open: kind.open}); } catch { continue; }
    if (!best || sung.cost < best.sung.cost) best = {plan, sung};
  }
  if (!best) throw new Error(`the recording is too short for ${p.title.en}`);
  const {plan, sung} = best, sa = sung.sa, doubts: string[] = [];
  const astray = sung.notes.filter((n) => Math.abs(n.off) > OFF || n.d < SQUEEZED), share = astray.length / sung.notes.length;
  if (sung.miss > GOOD || share > 0.4) throw new Error(`this does not sound like ${p.title.en}: ${astray.length} of its ${sung.notes.length} notes were not heard where they should be. Name another piece, or none (without --piece the notes are read from the voice)`);
  const last = sung.notes[sung.notes.length - 1], end = last.t + last.d;
  let x = extrasOf(plan, sung, p, h.duration);
  if (kind.finish) x = kind.finish(x, p, sung);
  const base = songFrom(v, sa, sung.clear, scaleIn(p), x.notes);
  if (kind.open && x.parts.length) {
    // she sings on: the raga in a tune, read freely with the scale and the Sa already known
    try {
      const more = readSong(h, {sa: base.sa, scale: base.scale, after: end + 0.1}).notes;
      const first = more[0]; if (more.length > 2) {
        const at = +Math.max(end, first.t - 0.4).toFixed(3), parts = [...x.parts], a = x.notes.length;
        parts[parts.length - 1] = {...parts[parts.length - 1], to: at};
        x = {...x, notes: [...x.notes, ...more], parts: [...parts, {...TUNE, from: at, to: h.duration, notes: [a, a + more.length]}]};
      }
    } catch { /* nothing more was sung */ }
  }
  const wrong = x.notes.find((n) => n.off !== undefined);
  const far = astray.filter((n) => x.notes[sung.notes.indexOf(n)] !== wrong);
  if (share >= 0.2) doubts.push(`${astray.length} of ${sung.notes.length} notes were not heard where ${p.title.en} has them. Is it the right piece?`);
  else if (far.length) doubts.push(`sung away from its step: ${far.slice(0, 5).map((n) => `${ENGLISH[n.n]} at ${n.t.toFixed(1)} s`).join(', ')}. Listen there`);
  if (p.unchecked.length) doubts.push(`nobody who knows this song has checked its ${p.unchecked.join(' and ')}: ask the teacher`);
  return {song: {...base, ...x, ...(x.parts.length ? {} : {parts: undefined}), letters: o.letters, duration: h.duration, lesson: o.lesson, piece: p.id}, sure: sung.clear >= 0.2, doubts};
}
/** Whether two Sas are the same note, whatever the octave's tuning today. */
export const sameSa = (a: number, b: number) => Math.abs(cents(a, b)) < 80;
