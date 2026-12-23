/**
 * The host: who talks, and where they sit in the picture. A third choice beside FORMAT (what happens, in what order) and
 * STYLE (how it looks). No videos/<slug>/host.json means voice only: nothing about the video changes. With one, a
 * recording of a person (the take) is the narration, and its picture is laid over the shots by cli/explainer/host.py.
 * Browser-safe and pure: `vp explainer host` (host-take.ts) does the files.
 *
 * A new layout is one entry in LAYOUTS here and one function of the same name in host.py (a test holds them together).
 */
import {z} from 'zod';
import type {Alignment} from './timing';
import type {ShotList} from './shots';

export const LAYOUTS = {
  corner: 'a round window in one corner; the picture stays the main thing',
  side: 'a panel on the right, the picture beside it: explaining one idea slowly',
  full: 'the host fills the frame: the hook, a joke, the ending',
  hidden: 'only the voice: the picture needs the whole frame',
} as const;
export type Layout = keyof typeof LAYOUTS;
export const LAYOUT_IDS = Object.keys(LAYOUTS) as [Layout, ...Layout[]];
export const CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const;

export const Host = z.object({
  version: z.literal(1).default(1),
  /** The recording, in the video's folder (host/ is never committed). */
  take: z.string().regex(/^host\/[\w.-]+$/, 'a file in the video\'s host/ folder'),
  /** Seconds into the take where the narration (voice/voice.mp3) starts. */
  offset: z.number().min(0).default(0),
  layout: z.enum(LAYOUT_IDS).default('corner'),
  corner: z.enum(CORNERS).default('bottom-right'),
  /** The round window's width, as a share of the frame's width. */
  size: z.number().min(0.1).max(0.35).default(0.17),
  /** Where the face is in the take (0-1) and how tight the round window crops it (1 = the take's full height). */
  face: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).default([0.5, 0.4]),
  zoom: z.number().min(1).max(4).default(1.6),
  /** Shots with their own layout, by shot id. */
  shots: z.record(z.string(), z.enum(LAYOUT_IDS)).default({}),
}).strict();
export type Host = z.infer<typeof Host>;

export const layoutOf = (h: Host, shot: string): Layout => h.shots[shot] ?? h.layout;

/** The round window as a box in 0-1 of the frame [x0, y0, x1, y1]. host.py places it the same way (MARGIN). */
export const MARGIN = 0.025;
export const cornerBox = (h: Pick<Host, 'corner' | 'size'>, aspect = 16 / 9): [number, number, number, number] => {
  const w = h.size, tall = h.size * aspect, my = MARGIN * aspect;
  const x0 = h.corner.endsWith('right') ? 1 - MARGIN - w : MARGIN, y0 = h.corner.startsWith('bottom') ? 1 - my - tall : my;
  return [x0, y0, x0 + w, y0 + tall];
};

/** What the owner would see wrong: layouts for shots that are gone, and words the round window covers. */
export const hostProblems = (h: Host, s: ShotList): string[] => {
  const ids = new Set(s.shots.map((x) => x.id)), out = Object.keys(h.shots).filter((id) => !ids.has(id)).map((id) => `host.json: no shot ${id}`);
  const [W, H] = s.size, k = W / 1920;
  const [x0, y0, x1, y1] = cornerBox(h, W / H);
  const hits = (a0: number, b0: number, a1: number, b1: number) => a0 < x1 && a1 > x0 && b0 < y1 && b1 > y0;
  for (const sh of s.shots) {
    if (layoutOf(h, sh.id) !== 'corner') continue;
    // Widths are estimates (about 0.58 of the letter height each): close calls are the contact sheet's job.
    for (const t of sh.tags ?? []) {
      const w = (t.text.length * t.size * 0.58 * k) / 2 / W, tall = (t.size * k) / 2 / H;
      if (hits(t.x - w, t.y - tall, t.x + w, t.y + tall)) out.push(`shot ${sh.id}: the host's window covers the label "${t.text}": move the label, or give the shot another layout (vp explainer host <slug> --layout hidden --only ${sh.id})`);
    }
    if (sh.caption && hits(110 / 1920, 1 - (150 * k) / H, (110 + sh.caption.length * 84 * 0.58) / 1920, 1 - (50 * k) / H)) out.push(`shot ${sh.id}: the host's window covers the caption "${sh.caption}": shorten it, or use another corner`);
  }
  return out;
};

/** One word whisper heard, in seconds. */
export type Heard = {text: string; from: number; to: number};
/** whisper.cpp's JSON with one word per segment (-ml 1 -sow -oj). */
export const heardWords = (json: unknown): Heard[] => {
  const rows = (json as {transcription?: {text?: string; offsets?: {from: number; to: number}}[]})?.transcription ?? [];
  return rows.flatMap((r) => { const text = (r.text ?? '').trim(); return text && r.offsets && !/^[[(].*[\])]$/.test(text) ? [{text, from: r.offsets.from / 1000, to: r.offsets.to / 1000}] : []; });
};

const plain = (w: string) => w.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const same = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 4) === b.slice(0, 4));

export type Match = {alignment: Alignment; /** Lines that were not said, or said in other words. */ missing: {id: string; line: string; share: number}[]; /** Long runs said but not in the script: a repeat, a mistake, an aside. */ extra: {from: number; to: number; text: string}[]};
/**
 * The script's words timed by what was heard: the longest common run of words, and words whisper wrote differently
 * ("1,700" / "seventeen hundred") placed between their neighbours. Same shape as ElevenLabs' alignment, so shot times,
 * captions and Shorts work as with any voice.
 */
export function matchTake(lines: {id: string; line: string}[], heard: Heard[]): Match {
  const said = lines.flatMap((l) => l.line.trim().split(/\s+/).filter(Boolean).map((w) => ({id: l.id, w, k: plain(w)})));
  const h = heard.map((x) => plain(x.text)), n = said.length, m = h.length;
  const best = Array.from({length: n + 1}, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i][j] = said[i].k && same(said[i].k, h[j]) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const at: (number | undefined)[] = Array(n).fill(undefined), used = new Set<number>();
  // On a tie the script waits: when a line was said twice, the later, complete take is the one that counts.
  for (let i = 0, j = 0; i < n && j < m;) {
    if (best[i][j + 1] === best[i][j]) j++;
    else if (said[i].k && same(said[i].k, h[j]) && best[i][j] === best[i + 1][j + 1] + 1) { at[i++] = j; used.add(j++); }
    else i++;
  }
  // Times: matched words as heard; the ones between share the gap.
  const span: [number, number][] = Array(n);
  const end = heard.at(-1)?.to ?? 0;
  for (let i = 0; i < n; i++) {
    if (at[i] !== undefined) { span[i] = [heard[at[i]!].from, heard[at[i]!].to]; continue; }
    let e = i; while (e < n && at[e] === undefined) e++;
    const a = i ? span[i - 1][1] : 0, b = Math.max(a, e < n ? heard[at[e]!].from : end), step = (b - a) / (e - i);
    for (let q = i; q < e; q++) span[q] = [a + (q - i) * step, a + (q - i + 1) * step];
    i = e - 1;
  }
  const al: Alignment = {characters: [], character_start_times_seconds: [], character_end_times_seconds: []};
  const put = (c: string, a: number, b: number) => { al.characters.push(c); al.character_start_times_seconds.push(+a.toFixed(3)); al.character_end_times_seconds.push(+b.toFixed(3)); };
  said.forEach((s, i) => {
    const [a, b] = span[i], cs = [...s.w];
    if (i) put(' ', span[i - 1][1], a);
    cs.forEach((c, q) => put(c, a + ((b - a) * q) / cs.length, a + ((b - a) * (q + 1)) / cs.length));
  });
  const missing = lines.flatMap((l) => {
    const mine = said.flatMap((s, i) => (s.id === l.id && s.k ? [at[i] !== undefined] : [])), share = mine.length ? mine.filter(Boolean).length / mine.length : 1;
    return share < 0.6 ? [{id: l.id, line: l.line, share: +share.toFixed(2)}] : [];
  });
  const extra: Match['extra'] = [];
  for (let j = 0; j < m; j++) {
    if (used.has(j)) continue;
    let e = j; while (e < m && !used.has(e)) e++;
    if (e - j >= 5) extra.push({from: heard[j].from, to: heard[e - 1].to, text: heard.slice(j, e).map((x) => x.text).join(' ')});
    j = e;
  }
  return {alignment: al, missing, extra};
}
/** The alignment moved so the narration starts at `offset` seconds of the take. */
export const shiftAlignment = (al: Alignment, offset: number): Alignment => ({
  characters: al.characters,
  character_start_times_seconds: al.character_start_times_seconds.map((t) => +Math.max(0, t - offset).toFixed(3)),
  character_end_times_seconds: al.character_end_times_seconds.map((t) => +Math.max(0, t - offset).toFixed(3)),
});
