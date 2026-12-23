/**
 * Guest scenes: a shot can borrow another style (shot.style) inside the video's base style. These checks keep the mix
 * designed rather than pasted: few guest styles, a small share of the runtime, runs long enough to read, every guest
 * usable as a scene and able to enter through a bridge. Browser-safe.
 */
import type {Format, Style} from './spec';
import {styleIdOf} from './aliases';

export type GuestShot = {id: string; style?: string; intent?: string; library?: {scene: string}};
/** The style a shot is drawn in when it is not the base: named on the shot, else the one its library scene belongs to. */
const guestStyle = (s: GuestShot) => { const st = s.style ?? s.library?.scene.split('/')[0]; return st ? styleIdOf(st) : undefined; };
export type GuestRun = {style: string; shots: string[]; seconds: number};

/** Consecutive shots in the same guest style, with their length from the voice timings (id -> [start, end] s). */
export const guestRuns = (shots: GuestShot[], base: string, times: Map<string, readonly [number, number]>): GuestRun[] => {
  shots = shots.map((s) => ({...s, style: base || s.style ? guestStyle(s) : undefined})); base = styleIdOf(base); // no base picked yet: only a shot that names a style is a guest
  const runs: GuestRun[] = [];
  for (const sh of shots) {
    const st = sh.style && sh.style !== base ? sh.style : undefined;
    const span = times.get(sh.id), sec = span ? span[1] - span[0] : 0;
    const last = runs[runs.length - 1];
    if (st && last && last.style === st && last.shots[last.shots.length - 1] === prevId(shots, sh.id)) { last.shots.push(sh.id); last.seconds += sec; }
    else if (st) runs.push({style: st, shots: [sh.id], seconds: sec});
  }
  return runs;
};
const prevId = (shots: GuestShot[], id: string) => { const i = shots.findIndex((s) => s.id === id); return i > 0 ? shots[i - 1].id : undefined; };

export const guestProblems = (o: {shots: GuestShot[]; base: string; styles: Map<string, Style>; format?: Pick<Format, 'guests'>; times: Map<string, readonly [number, number]>; /** The channel's guest styles; empty or absent = any. */ allowed?: string[]}): {problems: string[]; advice: string[]} => {
  const rules = o.format?.guests ?? {max: 3, share: 0.3, minRun: 4};
  const runs = guestRuns(o.shots, o.base, o.times);
  // problems: the scene cannot work. advice: the format's taste limits, which the owner may go past on purpose.
  const out: string[] = [], advice: string[] = [];
  for (const s of o.shots) if (s.style && s.library && styleIdOf(s.style) !== styleIdOf(s.library.scene.split('/')[0])) out.push(`shot ${s.id}: style ${s.style} but its library scene is ${s.library.scene}`);
  const titleShot = (id: string) => { const i = o.shots.findIndex((s) => s.id === id); return i === 0 || i === o.shots.length - 1 || o.shots[i].intent === 'section'; };
  // Title styles on the first, last and section shots are exempt from the caps (count, share, minimum run).
  const titles = new Set<GuestRun>();
  for (const r of runs) {
    const st = o.styles.get(r.style);
    if (!st) { out.push(`shots ${r.shots.join(',')}: no style "${r.style}"`); continue; }
    const asTitle = st.uses.includes('title') && r.shots.every(titleShot);
    if (asTitle) titles.add(r);
    if (!st.uses.includes('scene') && !asTitle) out.push(`shots ${r.shots.join(',')}: style ${r.style} is not made for guest scenes (uses: ${st.uses.join(', ')})`);
    if (!asTitle && !st.bridges.length) out.push(`shots ${r.shots.join(',')}: style ${r.style} has no bridge to enter and leave by`);
    if (o.times.size && !asTitle && r.seconds < rules.minRun) advice.push(`shots ${r.shots.join(',')}: the ${r.style} guest runs ${r.seconds.toFixed(1)} s, under ${rules.minRun} s`);
  }
  const scenes = runs.filter((r) => !titles.has(r));
  const kinds = [...new Set(scenes.map((r) => r.style))];
  if (kinds.length > rules.max) advice.push(`${kinds.length} guest styles (${kinds.join(', ')}): at most ${rules.max}`);
  const off = o.allowed?.length ? kinds.filter((k) => !o.allowed!.map(styleIdOf).includes(k)) : [];
  if (off.length) advice.push(`${off.join(', ')}: not one of the channel's guest styles (${o.allowed!.join(', ')})`);
  const total = [...o.times.values()].reduce((a, [s, e]) => a + (e - s), 0);
  const guest = scenes.reduce((a, r) => a + r.seconds, 0);
  if (total > 0 && guest / total > rules.share) advice.push(`guest scenes are ${Math.round((100 * guest) / total)}% of the video: at most ${Math.round(rules.share * 100)}%`);
  return {problems: out, advice};
};
