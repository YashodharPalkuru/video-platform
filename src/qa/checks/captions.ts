/**
 * Captions: the SRT shipped with the video is the one today's plan gives, lines are readable, and the word timings
 * the captions (and every {#marker} beat) use match where the narrator actually speaks in the voice file.
 */
import {parseSrt, planCues, type Cue} from '../../engine/captions';
import {defineCheck, type QaFinding} from '../types';
import {finding} from '../util';

const graphemes = (s: string) => [...new Intl.Segmenter(undefined, {granularity: 'grapheme'}).segment(s.replace(/\s+/g, ' ').trim())].length;
const REAL_TIMING = new Set(['provider', 'aligned', 'anchored']);
/** A pause at least this long in the voice file starts a new phrase whose first word we line up. */
const PAUSE_S = 0.3;

export const captions = defineCheck({
  id: 'captions',
  title: 'Captions and voice sync',
  needs: ['srt', 'speech'],
  storyboard: true,
  run: ({srt, speech}, {plan, qa, mode}) => {
    if (!plan) return 'no storyboard';
    const out: QaFinding[] = [];
    const want = planCues(plan);
    if (srt === null) out.push(finding('captions', 'missing', mode === 'final' ? 'error' : 'warn', {msg: 'no .srt next to the video', fix: 'vp render writes <slug>-<lang>.srt; upload it with the video'}));
    else if (srt !== undefined) {
      const have = parseSrt(srt);
      const same = (a: Cue, b: Cue) => a.text === b.text && Math.abs(a.from - b.from) < 0.002 && Math.abs(a.to - b.to) < 0.002;
      const i = want.findIndex((c, k) => !have[k] || !same(c, have[k]));
      if (i >= 0 || have.length !== want.length) {
        const at = want[i >= 0 ? i : want.length - 1]?.from ?? 0;
        out.push(finding('captions', 'stale', 'error', {time: at, msg: `the .srt differs from the storyboard from cue ${(i >= 0 ? i : want.length) + 1} (${have.length} cues, plan has ${want.length})`, fix: 'render again so captions match the voice'}, plan));
      }
    }
    for (const c of want) {
      const len = c.to - c.from;
      const cps = graphemes(c.text) / Math.max(len, 0.01);
      if (len > 0 && cps > qa.captionMaxCps) out.push(finding('captions', 'fast', 'warn', {time: c.from, end: c.to, subject: c.text, msg: `caption reads at ${cps.toFixed(0)} chars/s (max ${qa.captionMaxCps}): "${c.text.slice(0, 60)}"`, fix: 'shorten the sentence or slow the voice'}, plan));
    }
    // Sync: words vs the voice file's speech.
    const estimated: string[] = [];
    for (const s of plan.scenes) {
      if (!s.audio || !s.words.length) continue;
      if (!REAL_TIMING.has(s.timing)) { estimated.push(s.id); continue; }
      const sp = speech?.[s.id];
      if (!sp || !sp.segments.length) continue;
      const fps = plan.fps;
      const words = s.words.map((w) => ({text: w.text, a: (w.from - s.audio!.startFrame) / fps, b: (w.to - s.audio!.startFrame) / fps}));
      // Phrase starts on both sides (first word after a pause), matched to the nearest: robust when the shift is
      // about one word long, which nearest-word matching gets wrong.
      const onsets = sp.segments.filter((seg, i) => i === 0 || seg[0] - sp.segments[i - 1][1] >= PAUSE_S).map((seg) => seg[0]);
      const starts = words.filter((w, i) => i === 0 || w.a - words[i - 1].b >= PAUSE_S * 0.8);
      let worst = {d: 0, t: 0, word: ''};
      for (const o of onsets) {
        const near = starts.reduce((best, w) => (Math.abs(w.a - o) < Math.abs(best.a - o) ? w : best), starts[0]);
        const d = near.a - o;
        if (Math.abs(d) > Math.abs(worst.d)) worst = {d, t: o, word: near.text};
      }
      const at = (s.from + s.audio.startFrame) / fps;
      if (Math.abs(worst.d) > qa.captionDriftS) {
        out.push(finding('captions', 'drift', Math.abs(worst.d) > 2 * qa.captionDriftS ? 'error' : 'warn', {scene: s.id, time: at + worst.t, msg: `words are ${Math.abs(worst.d).toFixed(2)} s ${worst.d > 0 ? 'late' : 'early'} vs the voice near "${worst.word}" (max ${qa.captionDriftS} s)`, fix: 'regenerate the voice with timestamps or re-run the aligner (vp voice --force)'}, plan));
        continue;
      }
      // No phrase drift, but words that sit entirely in silence: timings that do not belong to this audio.
      const silent = words.filter((w) => w.b - w.a > 0.12 && !sp.segments.some(([a, b]) => a < w.b && b > w.a));
      if (silent.length >= Math.max(2, words.length * 0.2)) {
        out.push(finding('captions', 'silent-words', 'warn', {scene: s.id, time: at + silent[0].a, msg: `${silent.length} of ${words.length} words fall in silence in the voice file (first "${silent[0].text}")`, fix: 'word timings do not fit this audio: re-run the aligner'}, plan));
      }
    }
    if (estimated.length) out.push(finding('captions', 'estimated', 'info', {msg: `timing is estimated in ${estimated.length} scene(s) (${estimated.slice(0, 5).join(', ')}${estimated.length > 5 ? '…' : ''}); sync not checked there`, fix: 'final voice gives real word timings'}));
    return out;
  },
});
