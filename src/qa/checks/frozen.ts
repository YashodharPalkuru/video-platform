/** Pace rules 1-2 of the standard, per place in the video (vp render only prints the worst value). */
import {defineCheck, type QaFinding} from '../types';
import {clock, finding} from '../util';

export const frozen = defineCheck({
  id: 'frozen',
  title: 'Frozen picture and long gaps',
  needs: ['motion'],
  run: ({motion}, {standard, mode, plan}) => {
    if (!motion) return 'no motion runs';
    const {maxFrozenS, maxBeatGapS} = standard.pace;
    const out: QaFinding[] = [];
    for (const [t, len] of motion.frozen) out.push(finding('frozen', 'still', mode === 'final' ? 'error' : 'warn', {time: t, end: t + len, subject: clock(t), msg: `nothing moves for ${len.toFixed(1)} s (max ${maxFrozenS} s)`, fix: 'add small motion (counter, pulse, drift) or a beat'}, plan));
    for (const [t, len] of motion.gaps) out.push(finding('frozen', 'gap', 'warn', {time: t, end: t + len, subject: clock(t), msg: `no big change for ${len.toFixed(1)} s (max ${maxBeatGapS} s)`, fix: plan ? 'add a {#marker} beat in this stretch' : 'add a move, a label or a cut in this stretch'}, plan));
    return out;
  },
});
