/**
 * videos/<slug>/shorts/shorts.json: what `vp shorts` cut and where the files are. Review tools (vp studio) list it.
 * All paths are relative to the channel root. Rewritten on every run; outputs are filled in as stills/renders finish.
 */
import type {Reason} from './pick';

export const SHORTS_MANIFEST_VERSION = 1;

export type ShortOutputs = {
  /** Final or draft MP4 with burned-in captions. */
  video?: string;
  srt?: string;
  /** Review frames and contact sheet from vp stills. */
  contactSheet?: string;
  stills?: string[];
  /** First frame (what the feed shows before play). */
  firstFrame?: string;
};

export type ShortEntry = {
  /** 1-based, in pick order. */
  n: number;
  slug: string;
  /** Storyboard the short renders from. */
  storyboard: string;
  title: Record<string, string | undefined>;
  scenes: string[];
  /** Planned length per language, seconds. */
  seconds: Record<string, number>;
  score: number;
  reasons: Reason[];
  picked: boolean;
  warnings: string[];
  outputs: Record<string, ShortOutputs>;
};

export type ShortsManifest = {
  version: typeof SHORTS_MANIFEST_VERSION;
  source: {slug: string; storyboard: string; hash: string};
  createdAt: string;
  settings: {count: number; maxSeconds: number; width: number; height: number; captions: string | false; endCard: string | null};
  shorts: ShortEntry[];
  /** Next-best runs that were not cut (overlap or count), for the reviewer to swap in with storyboard shorts.picks. */
  alternatives: {scenes: string[]; seconds: Record<string, number>; score: number; reasons: Reason[]}[];
};
