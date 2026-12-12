/** Black or blank (one flat colour) frames: a scene that failed to draw, a missing asset, a transition stuck open. */
import {defineCheck, type QaFinding} from '../types';
import {clock, finding, runsWhere} from '../util';

/** Spread of Y/U/V on a small frame at or under this is one flat colour (codec noise stays under ~4). */
export const FLAT_SPREAD = 6;
const STEP = 0.2;

export const blank = defineCheck({
  id: 'blank',
  title: 'Black or blank frames',
  needs: ['pixels'],
  run: ({pixels}, {qa, plan}) => {
    if (!pixels) return 'no frames decoded';
    const out: QaFinding[] = [];
    for (const [a, b] of runsWhere(pixels, (p) => p.spread <= FLAT_SPREAD, STEP)) {
      const len = b - a;
      if (len < qa.blankMinS) continue;
      const luma = pixels.filter((p) => p.t >= a && p.t < b).reduce((s, p, _, xs) => s + p.luma / xs.length, 0);
      const black = luma < 24;
      const sev = black && len >= 1 ? 'error' : 'warn';
      out.push(finding('blank', black ? 'black' : 'flat', sev, {time: a, end: b, subject: clock(a), msg: `${black ? 'black' : 'blank (one flat colour)'} for ${len.toFixed(1)} s at ${clock(a)}`, fix: 'check the scene draws (missing asset, wrong component, opacity 0, a transition that never opens)'}, plan));
    }
    return out;
  },
});
