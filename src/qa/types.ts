/**
 * vp qa: what a check reads (measurements) and what it says (findings). Checks are pure functions of these types,
 * so they run in tests without ffmpeg or a browser; cli/qa/measure.ts fills them in from a real video.
 */
import type {Plan} from '../engine/plan';
import type {Standard} from '../schema/channel';
import type {Qa} from './config';

export type Severity = 'error' | 'warn' | 'info';
/** long = 16:9 video, short = 9:16 YouTube Short. */
export type Profile = 'long' | 'short';
export type Mode = 'draft' | 'final';

export type QaFinding = {
  /** Stable across runs (check + scene + kind + subject), so the studio can keep comments on a finding. */
  id: string;
  check: string;
  severity: Severity;
  /** Scene id when the problem is inside one scene. */
  scene?: string;
  /** Seconds into the video. */
  time?: number;
  end?: number;
  msg: string;
  /** What to do about it, one line. */
  fix?: string;
  /** Still of the frame, path relative to the report's folder. */
  frame?: string;
  /** Problem area as [x, y, w, h], shares of the frame (0-1), for an overlay on `frame`. */
  box?: [number, number, number, number];
};

// ---- measurements -------------------------------------------------------------------------------------------

export type Probe = {
  formatName: string;
  durationS: number;
  bitRate?: number;
  /** moov atom before mdat (Fast Start). */
  moovFirst?: boolean;
  video?: {codec: string; profile?: string; pixFmt?: string; width: number; height: number; fps: number; fieldOrder?: string; bitRate?: number};
  audio?: {codec: string; profile?: string; channels: number; sampleRate: number; bitRate?: number};
};

/** One decoded sample of the picture (signalstats on a small scaled frame). */
export type PixelSample = {t: number; /** max - min of Y, U and V, 0-255 */ spread: number; /** mean luma 0-255 */ luma: number};

export type MotionRuns = {frozen: [number, number][]; gaps: [number, number][]};

export type Loudness = {
  integrated: number; truePeak: number; lra: number;
  /** Momentary loudness (400 ms window) every 0.1 s, LUFS. */
  series: {t: number; m: number}[];
};

/** Where the narrator is audibly speaking in each scene's voice file: [start, end] seconds within the file. */
export type Speech = Record<string, {file: string; segments: [number, number][]}>;

export type TextItem = {
  text: string;
  /** [x, y, w, h] in composition pixels. */
  box: [number, number, number, number];
  /** Box of the nearest ancestor that hides overflow, when the text pokes out of it. */
  clip?: [number, number, number, number];
  /** The text's element is wider/taller than its box (scrollWidth > clientWidth). */
  overflow?: boolean;
};
export type TextSample = {scene: string; frame: number; time: number; width: number; height: number; items: TextItem[]; still?: string};

export type Measurements = {
  probe?: Probe;
  pixels?: PixelSample[];
  motion?: MotionRuns;
  loudness?: Loudness;
  speech?: Speech;
  /** The SRT shipped next to the video (null = missing). */
  srt?: string | null;
  text?: TextSample[];
};
export type Need = keyof Measurements;

export type QaContext = {
  profile: Profile;
  mode: Mode;
  qa: Qa;
  standard: Standard;
  /** The plan the storyboard gives now (current voice). Absent for a bare file. */
  plan?: Plan;
  /** The plan saved when the video was rendered (out/<slug>/<lang>/plan.json). */
  renderedPlan?: Plan;
  /** Master loudness target (src/audio/mix.ts LEVELS.master). */
  master: {lufs: number; truePeak: number};
};

export type Check = {
  id: string;
  title: string;
  /** Measurements it reads; vp qa takes only what the enabled checks need. */
  needs: Need[];
  /** Needs a storyboard (scene timings); skipped for a bare file. */
  storyboard?: boolean;
  /** Returns findings, or a string = why it was skipped. */
  run: (m: Measurements, ctx: QaContext) => QaFinding[] | string;
};
export const defineCheck = (c: Check) => c;
