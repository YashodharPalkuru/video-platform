import type {Plan} from './plan';

/** SRT timestamp, hh:mm:ss,mmm. */
export const srtTime = (sec: number) => {
  const ms = Math.round(sec * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

export type Cue = {from: number; to: number; text: string};

/** Caption cues from the plan's word timings: lines of <= 7 words or <= 3.5 s, never across scenes, seconds. */
export const planCues = (plan: Plan): Cue[] => {
  const cues: Cue[] = [];
  for (const s of plan.scenes) {
    let cur: typeof s.words = [];
    const flush = () => { if (cur.length) cues.push({from: (s.from + cur[0].from) / plan.fps, to: (s.from + cur[cur.length - 1].to) / plan.fps, text: cur.map((w) => w.text).join(' ')}); cur = []; };
    for (const w of s.words) {
      if (cur.length >= 7 || (cur.length && (w.to - cur[0].from) / plan.fps > 3.5)) flush();
      cur.push(w);
      if (/[.!?।]$/.test(w.text)) flush();
    }
    flush();
  }
  return cues;
};

/** The SRT `vp render` writes next to each MP4. */
export const toSrt = (plan: Plan) => planCues(plan).map((c, i) => `${i + 1}\n${srtTime(c.from)} --> ${srtTime(c.to)}\n${c.text}\n`).join('\n');

/** Parse an SRT file into cues (seconds). Tolerates CRLF and dot decimals. */
export const parseSrt = (srt: string): Cue[] => {
  const t = (x: string) => { const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(x); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : NaN; };
  return srt.replace(/\r/g, '').split(/\n{2,}/).map((b) => b.trim().split('\n')).flatMap((l) => {
    const i = l.findIndex((x) => x.includes('-->'));
    if (i < 0) return [];
    const [a, b] = l[i].split('-->');
    return [{from: t(a), to: t(b), text: l.slice(i + 1).join('\n')}];
  });
};
