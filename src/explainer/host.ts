/**
 * The host: who talks, and where they sit in the picture. A third choice beside FORMAT (what happens, in what order) and
 * STYLE (how it looks). No videos/<slug>/host.json means voice only: nothing about the video changes. With one, the
 * host's picture is laid over the shots by cli/explainer/host.py.
 * Browser-safe and pure: `vp explainer host` (host-take.ts, host-library.ts) does the files.
 *
 * A new layout is one entry in LAYOUTS here and one function of the same name in host.py; a new kind of host is one entry
 * in KINDS and one class in host.py SOURCES (a test holds them together).
 */
import {z} from 'zod';
import {INTENT_IDS, type Intent} from '../styles/intents';
import type {Alignment} from './timing';
import type {ShotList} from './shots';

export const LAYOUTS = {
  corner: 'a round window in one corner; the picture stays the main thing',
  side: 'a panel on the right, the picture beside it: explaining one idea slowly',
  full: 'the host fills the frame: the hook, a joke, the ending',
  hidden: 'only the voice: the picture needs the whole frame',
  front: 'the host cut out of their background, standing on the right in front of the picture',
  close: 'the same, nearer: a held note, the point that matters most',
  centre: 'the same, smaller, in the middle at the bottom: the picture goes on above and beside them',
  window: 'a round window where the picture keeps a place for it (`window` in host.json)',
  panel: 'a panel on the right, over the picture: for a picture that keeps that part free',
} as const;
export type Layout = keyof typeof LAYOUTS;
export const LAYOUT_IDS = Object.keys(LAYOUTS) as [Layout, ...Layout[]];
/** Layouts that show the host without their background: a recording is cut out first (host-cut-out.ts). */
export const CUT_OUT: readonly Layout[] = ['front', 'close', 'centre'];
/** Layouts that cover the picture's right third: a scene that can, moves its subject left. */
export const ON_THE_RIGHT: readonly Layout[] = ['front', 'close', 'panel'];
/** The host covers the picture's right side in this layout: the right-hand ones, and a large window placed there. */
export const besideHost = (h: {window?: {x: number; size: number}}, l: Layout) => ON_THE_RIGHT.includes(l) || (l === 'window' && !!h.window && h.window.size >= 0.25 && h.window.x - h.window.size / 2 > 0.5);
export const CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const;

/** Kinds of host. `drawn`: the engine has a picture for it. */
export const KINDS = {
  voice: {drawn: false, says: 'only the voice, nobody on screen'},
  recording: {drawn: true, says: 'a person\'s own recording: their voice and their picture'},
  character: {drawn: true, says: 'a drawn person or caricature whose mouth follows the voice'},
  avatar: {drawn: false, says: 'an AI copy of a person'},
} as const;
export type Kind = keyof typeof KINDS;
export const KIND_IDS = Object.keys(KINDS) as [Kind, ...Kind[]];
/** A character's pictures: transparent PNGs of one drawing, the same size and place, changing only the mouth and the eyes. */
export const PICTURES = ['closed', 'half', 'open', 'blink'] as const;

const Id = z.string().regex(/^[a-z][a-z0-9-]{0,40}$/);
const IntentId = z.enum(INTENT_IDS as [Intent, ...Intent[]]);
/** Where the host sits by what a shot is for (its `intent`), so one host works with every format; `first` and `last` are the video's first and last shot. */
const Seat = z.enum(LAYOUT_IDS);
const Layouts = z.object({default: Seat.default('corner'), intents: z.partialRecord(IntentId, Seat).default({}), first: Seat.optional(), last: Seat.optional()}).strict();
/** Only what a channel's host changes: no defaults here, or they would win over the platform entry's. */
const OwnLayouts = z.object({default: Seat, intents: z.partialRecord(IntentId, Seat), first: Seat, last: Seat}).partial().strict();
/** A platform entry, templates/host-plans/<id>.json: where any host sits through a video, whoever the host is. */
export const HostPlan = z.object({id: Id, title: z.string().min(1), summary: z.string().min(1), layouts: Layouts}).strict();
export type HostPlan = z.infer<typeof HostPlan>;
/** How the host's picture is framed; the video may change any of it. */
const Frame = z.object({
  corner: z.enum(CORNERS), size: z.number().min(0.1).max(0.35), zoom: z.number().min(1).max(4),
  face: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]), ground: z.string().regex(/^#[0-9a-fA-F]{6}$/),
}).partial().strict();
/** A platform entry, templates/hosts/<id>/host.json. Public: never a real person's face, recording, voice id or consent. */
export const HostEntry = z.object({
  id: Id, title: z.string().min(1), summary: z.string().min(1), kind: z.enum(KIND_IDS),
  layouts: Layouts.default({default: 'corner', intents: {}}), frame: Frame.default({}),
  /** What the owner has to give, in plain words. */
  needs: z.array(z.string()).default([]),
}).strict();
export type HostEntry = z.infer<typeof HostEntry>;
/** A channel's own host, <channel>/hosts/<name>/host.json: a platform entry with this channel's voice (and pictures/). */
export const ChannelHost = z.object({
  title: z.string().min(1), from: Id, voice: z.string().min(1).optional(),
  layouts: OwnLayouts.default({}), frame: Frame.default({}),
}).strict();
export type ChannelHost = z.infer<typeof ChannelHost>;

export const Host = z.object({
  version: z.literal(1).default(1),
  /** The library host it came from, and the voice that belongs to it. */
  name: Id.optional(), voice: z.string().optional(),
  /** The library plan its layouts came from. */
  plan: Id.optional(),
  kind: z.enum(['recording', 'character']).default('recording'),
  /** recording: the file, in the video's folder (host/ is never committed). Missing until one is taken in. */
  take: z.string().regex(/^host\/[\w.-]+$/, 'a file in the video\'s host/ folder').optional(),
  /** recording: seconds into the take where the narration (voice/voice.mp3) starts. */
  offset: z.number().min(0).default(0),
  /** recording: the black and white video that cuts the person out, and the box they stay in (0-1 of the recording's frame). */
  matte: z.string().regex(/^host\/[\w.-]+$/).optional(),
  person: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  /** The host glides from one shot's layout to the next instead of cutting (a song: the picture runs on under them). */
  ease: z.boolean().optional(),
  layout: z.enum(LAYOUT_IDS).default('corner'),
  corner: z.enum(CORNERS).default('bottom-right'),
  /** The round window's width, as a share of the frame's width. */
  size: z.number().min(0.1).max(0.35).default(0.17),
  /** Layout `window`: its middle and its width, as shares of the frame (size: of its width). */
  window: z.object({x: z.number().min(0).max(1), y: z.number().min(0).max(1), size: z.number().min(0.08).max(0.5)}).strict().optional(),
  /** Where the face is in the host's frame (0-1) and how tight the round window crops it (1 = the full height). */
  face: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).default([0.5, 0.4]),
  zoom: z.number().min(1).max(4).default(1.6),
  /** character: the colour behind it. */
  ground: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#f2efe6'),
  /** Layouts of the first and last shot, and by what a shot is for; a shot's own (`shots`, by id) wins. */
  first: z.enum(LAYOUT_IDS).optional(), last: z.enum(LAYOUT_IDS).optional(),
  intents: z.partialRecord(IntentId, z.enum(LAYOUT_IDS)).default({}),
  shots: z.record(z.string(), z.enum(LAYOUT_IDS)).default({}),
}).strict();
export type Host = z.infer<typeof Host>;

/** The shot's own layout, else the first or last shot's, else its intent's, else the video's. host.py Host.layout does the same. */
export const layoutOf = (h: Host, shot: {id: string; intent?: string}, shots: {id: string}[]): Layout =>
  h.shots[shot.id] ?? (shot.id === shots[0]?.id ? h.first : undefined) ?? (shot.id === shots.at(-1)?.id ? h.last : undefined) ?? h.intents[shot.intent as Intent] ?? h.layout;

/** The layouts a video's shots use. */
export const layoutsIn = (h: Host, shots: {id: string; intent?: string}[]): Layout[] => [...new Set(shots.map((s) => layoutOf(h, s, shots)))];

/** A library host for one video. Who wins: the channel's host over the platform entry it comes from. */
export const hostFrom = (name: string, entry: HostEntry, own?: ChannelHost): Host => {
  const {default: layout, ...seats} = {...entry.layouts, ...own?.layouts, intents: {...entry.layouts.intents, ...own?.layouts.intents}};
  return Host.parse({name, kind: entry.kind, ...(own?.voice ? {voice: own.voice} : {}), ...entry.frame, ...own?.frame, layout, ...seats});
};
/** The host sits where the plan says, instead of where its own library entry does. Layouts set for single shots stay. */
export const withPlan = (h: Host, p: HostPlan): Host => ({...h, plan: p.id, layout: p.layouts.default, intents: p.layouts.intents, first: p.layouts.first, last: p.layouts.last});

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
    if (layoutOf(h, sh, s.shots) !== 'corner') continue;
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
