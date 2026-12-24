/**
 * The numbers of the video's format (format.json) against its shot list: length, speaking speed, camera variety,
 * breaths and the parts it must have. Advice, never a block: the owner may want a 30 second video. Browser-safe.
 */
import type {Format, Style} from '../styles/spec';
import {styleIdOf} from '../styles/aliases';
import {scriptLanguage, wordsPerSecond} from './timing';
import type {Shot} from './shots';

export type FormatCheck = {format: Format; shots: Shot[]; times: Map<string, readonly [number, number]>; /** The video's style, then any guest: their camera answer per intent. */ base?: string; styles: Map<string, Style>; endCard: number};

const clock = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} min`);

export const formatAdvice = ({format, shots, times, base, styles, endCard}: FormatCheck): string[] => {
  const out: string[] = [], text = shots.map((s) => s.line).join(' '), words = text.split(/\s+/).filter(Boolean).length;
  const spoken = times.size ? Math.max(...[...times.values()].map(([, b]) => b)) : 0;
  const seconds = (spoken || words / wordsPerSecond(text)) + endCard, [min, max] = format.length;
  if (seconds < min || seconds > max) out.push(`the video is ${spoken ? '' : 'about '}${clock(seconds)}; the ${format.title} format is ${clock(min)} to ${clock(max)}`);
  // Words a minute only means something for scripts written like English: Telugu or Hindi words are longer.
  if (spoken && !scriptLanguage(text)) {
    const wpm = Math.round(words / (spoken / 60)), [lo, hi] = format.pace.wpm;
    if (wpm < lo * 0.95 || wpm > hi * 1.05) out.push(`the voice speaks ${wpm} words a minute; the format asks for ${lo} to ${hi}`);
  }
  const intents = shots.filter((s) => s.intent);
  if (intents.length && intents.length >= shots.length / 2) {
    const move = (s: Shot) => { const st = styles.get(styleIdOf(s.style ?? s.library?.scene.split('/')[0] ?? base ?? '')); return s.intent && st ? st.camera[s.intent]?.move : undefined; };
    const moves = shots.map(move), kinds = new Set(moves.filter(Boolean));
    if (kinds.size && kinds.size < format.camera.minMoves && shots.length >= format.camera.minMoves) out.push(`only ${kinds.size} different camera move${kinds.size === 1 ? '' : 's'}; the format asks for at least ${format.camera.minMoves}`);
    let run = 0;
    moves.forEach((m, i) => { run = m && m === moves[i - 1] ? run + 1 : 1; if (m && run === format.camera.maxRepeat + 1) out.push(`shot ${shots[i].id}: the same camera move (${m}) more than ${format.camera.maxRepeat} shots in a row`); });
    const breaths = shots.filter((s) => s.intent === 'breath').length;
    if (breaths < format.pace.breaths && seconds >= min) out.push(`${breaths} quiet shot${breaths === 1 ? '' : 's'} (intent breath); the format asks for ${format.pace.breaths}`);
  }
  for (const need of format.required) if (!(REQUIRED[need] ?? (() => true))(shots, endCard)) out.push(`no ${need}; the format asks for one`);
  return out;
};
/** How each part a format can require is recognised. A part not listed here is not checked. */
const REQUIRED: Record<string, (shots: Shot[], endCard: number) => boolean> = {
  'end screen': (_s, endCard) => endCard > 0,
  'sources card': (shots) => shots.some((s) => /\bsources?\b/i.test([s.caption, s.picture, ...(s.tags ?? []).map((t) => t.text), JSON.stringify(s.library?.props ?? ''), s.scene, s.overlay].flat().join(' '))),
};
