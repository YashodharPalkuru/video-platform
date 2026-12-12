/** Master loudness (EBU R128) against LEVELS.master, plus scenes whose voice is much louder or quieter than the rest. */
import {defineCheck, type QaFinding} from '../types';
import {finding, sceneSpan} from '../util';

/** A scene's voiced loudness this far (LU) from the median scene is flagged. */
export const SCENE_JUMP_LU = 4;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

export const loudness = defineCheck({
  id: 'loudness',
  title: 'Loudness and true peak',
  needs: ['loudness'],
  run: ({loudness: l}, {master, qa, mode, plan}) => {
    if (!l) return 'no loudness measured';
    const out: QaFinding[] = [];
    if (!Number.isFinite(l.integrated) || l.integrated < -60) return out; // silent: the audio check reports it
    const sev = mode === 'final' ? 'error' : 'warn';
    const fix = 'vp master <file> (two-pass loudnorm to -14 LUFS, -1 dBTP)';
    if (Math.abs(l.integrated - master.lufs) > qa.loudnessToleranceLU) out.push(finding('loudness', 'integrated', sev, {msg: `${l.integrated.toFixed(1)} LUFS integrated; target ${master.lufs} ±${qa.loudnessToleranceLU}`, fix}));
    if (l.truePeak > master.truePeak) out.push(finding('loudness', 'true-peak', sev, {msg: `true peak ${l.truePeak.toFixed(1)} dBTP; max ${master.truePeak}`, fix}));
    if (!plan) return out;
    // Voiced loudness per scene: momentary values while words are spoken.
    const voiced = plan.scenes.filter((s) => s.audio && s.words.length).map((s) => {
      const spans = s.words.map((w) => [(s.from + w.from) / plan.fps, (s.from + w.to) / plan.fps]);
      const m = l.series.filter((x) => x.m > -70 && spans.some(([a, b]) => x.t >= a + 0.2 && x.t <= b + 0.2)).map((x) => x.m);
      return {id: s.id, lufs: median(m)};
    }).filter((x) => Number.isFinite(x.lufs));
    if (voiced.length < 3) return out;
    const mid = median(voiced.map((x) => x.lufs));
    for (const v of voiced) {
      const d = v.lufs - mid;
      if (Math.abs(d) > SCENE_JUMP_LU) {
        const [a, b] = sceneSpan(plan, v.id);
        out.push(finding('loudness', 'scene-jump', 'warn', {scene: v.id, time: a, end: b, msg: `voice ${Math.abs(d).toFixed(1)} LU ${d > 0 ? 'louder' : 'quieter'} than the other scenes`, fix: 'level the voice stem (vp master --stem) or regenerate this scene'}, plan));
      }
    }
    return out;
  },
});
