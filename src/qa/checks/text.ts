/**
 * On-screen text, measured in the browser at sampled frames (cli/qa/text-probe): cut by the frame edge, clipped by its
 * box, overflowing its box, outside the safe area, or on top of other text. Long hi/te lines are the usual cause.
 */
import {defineCheck, type QaFinding, type TextItem, type TextSample} from '../types';
import {finding} from '../util';

/** Pixels of slack before a box counts as out (anti-aliasing, sub-pixel layout). */
const SLACK = 2;
type Box = [number, number, number, number];
const area = (b: Box) => Math.max(0, b[2]) * Math.max(0, b[3]);
const inter = (a: Box, b: Box): number => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
const pokesOut = (t: Box, c: Box) => t[0] < c[0] - SLACK || t[1] < c[1] - SLACK || t[0] + t[2] > c[0] + c[2] + SLACK || t[1] + t[3] > c[1] + c[3] + SLACK;
const short = (s: string) => (s.length > 40 ? `${s.slice(0, 40)}…` : s);

export const text = defineCheck({
  id: 'text',
  title: 'Text overflow, clipping and safe area',
  needs: ['text'],
  storyboard: true,
  run: ({text: samples}, {qa, profile, plan}) => {
    if (!samples) return 'text not measured';
    const sa = qa.safeArea[profile];
    const seen = new Map<string, QaFinding>();
    const add = (kind: string, sev: QaFinding['severity'], s: TextSample, it: TextItem, msg: string, fix: string, box: Box = it.box) => {
      const f = finding('text', kind, sev, {scene: s.scene, time: s.time, subject: it.text, msg, fix, ...(s.still ? {frame: s.still} : {}), box: [box[0] / s.width, box[1] / s.height, box[2] / s.width, box[3] / s.height].map((x) => Math.round(x * 1000) / 1000) as Box}, plan);
      const prev = seen.get(f.id);
      // Keep the worst severity, first time seen.
      if (!prev || (prev.severity !== 'error' && sev === 'error')) seen.set(f.id, prev ? {...f, time: prev.time, frame: prev.frame ?? f.frame} : f);
    };
    for (const s of samples) {
      const frame: Box = [0, 0, s.width, s.height];
      const safe: Box = [s.width * sa.left, s.height * sa.top, s.width * (1 - sa.left - sa.right), s.height * (1 - sa.top - sa.bottom)];
      for (const it of s.items) {
        if (pokesOut(it.box, frame)) add('off-frame', 'error', s, it, `text runs off the frame: "${short(it.text)}"`, 'shorten the line or let it wrap (long hi/te lines)');
        else if (it.clip && pokesOut(it.box, it.clip)) add('clipped', 'error', s, it, `text is cut by its box: "${short(it.text)}"`, 'shorten the text or give the box room (fit/wrap)');
        else if (pokesOut(it.box, safe)) add('safe-area', 'warn', s, it, `text outside the ${profile === 'short' ? 'Shorts' : ''} safe area: "${short(it.text)}"`.replace('  ', ' '), profile === 'short' ? 'keep text clear of the Shorts title block (bottom) and buttons (right)' : 'keep text 5% from the sides and 7% from top and bottom');
        if (it.overflow) add('overflow', 'warn', s, it, `text overflows its element: "${short(it.text)}"`, 'the element is narrower than its text; check wrapping in other languages');
      }
      // Text on text: two different strings whose boxes overlap by a third of the smaller one.
      for (let i = 0; i < s.items.length; i++) for (let j = i + 1; j < s.items.length; j++) {
        const a = s.items[i], b = s.items[j];
        if (a.text === b.text) continue;
        const o = inter(a.box, b.box);
        if (o > 0.33 * Math.min(area(a.box), area(b.box)) && o > 64) {
          const u: Box = [Math.min(a.box[0], b.box[0]), Math.min(a.box[1], b.box[1]), 0, 0];
          u[2] = Math.max(a.box[0] + a.box[2], b.box[0] + b.box[2]) - u[0]; u[3] = Math.max(a.box[1] + a.box[3], b.box[1] + b.box[3]) - u[1];
          add('overlap', 'warn', s, {text: `${a.text} / ${b.text}`, box: u}, `text overlaps text: "${short(a.text)}" and "${short(b.text)}"`, 'move one label or shorten them');
        }
      }
    }
    return [...seen.values()];
  },
});
