/** Missing sound: a silent track, long silences in the mix, scenes whose narration never plays. */
import {defineCheck, type QaFinding} from '../types';
import {clock, finding, runsWhere} from '../util';

/** Momentary loudness under this is silence, LUFS. */
export const SILENT_LUFS = -50;

export const audio = defineCheck({
  id: 'audio',
  title: 'Missing or silent audio',
  needs: ['loudness'],
  run: ({loudness: l}, {qa, plan, mode}) => {
    if (!l) return 'no audio measured';
    const out: QaFinding[] = [];
    if (!Number.isFinite(l.integrated) || l.integrated < -60 || !l.series.some((x) => x.m > SILENT_LUFS))
      return [finding('audio', 'silent', 'error', {msg: 'the audio track is silent', fix: 'voice files missing under public/voice? run vp voice, then render again'})];
    for (const [a, b] of runsWhere(l.series, (x) => x.m < SILENT_LUFS, 0.1)) {
      // The 400 ms window lags; trim it so a run lines up with what you hear.
      if (b - a - 0.4 > qa.silenceMaxS) out.push(finding('audio', 'silence', 'warn', {time: a, end: b, subject: clock(a), msg: `${(b - a).toFixed(1)} s of silence at ${clock(a)}`, fix: 'intended? otherwise check the music bed and voice'}, plan));
    }
    if (!plan) return out;
    for (const s of plan.scenes) {
      if (!s.words.length || s.timing === 'no-voice') continue;
      if (!s.audio) { out.push(finding('audio', 'no-voice', mode === 'final' ? 'error' : 'info', {scene: s.id, time: s.from / plan.fps, msg: `${s.id} has narration but no voice file (timing estimated)`, fix: 'vp voice <video>, then render again'}, plan)); continue; }
      const spans = s.words.map((w) => [(s.from + w.from) / plan.fps, (s.from + w.to) / plan.fps + 0.4]);
      const xs = l.series.filter((x) => spans.some(([a, b]) => x.t >= a && x.t <= b));
      if (xs.length >= 5 && xs.filter((x) => x.m < SILENT_LUFS).length / xs.length > 0.8)
        out.push(finding('audio', 'voice-missing', 'error', {scene: s.id, time: (s.from + s.words[0].from) / plan.fps, msg: `narration of ${s.id} is not audible`, fix: `check ${s.audio.src} plays, then render again`}, plan));
    }
    return out;
  },
});
