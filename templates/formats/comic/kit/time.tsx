/* Timing from the voice for comic scenes (video-platform format "comic"). Platform file: don't edit it in the channel.
   `vp explainer scenes` renders each composition with props {shot, duration, words}: the shot id, its length in
   seconds, and each spoken word with the second it is said (from the start of the shot). */
import React from 'react';
import {getInputProps, useCurrentFrame, useVideoConfig} from 'remotion';

export type ShotProps = {shot: string; duration: number; words: [string, number][]};
/** Root.tsx wraps each composition in this; without it (an older Root) the render's --props are used. */
export const ShotCtx = React.createContext<ShotProps | null>(null);
const useShot = (): ShotProps => {
  const c = React.useContext(ShotCtx);
  if (c && c.words.length) return c;
  const p = getInputProps() as Partial<ShotProps>;
  return {shot: p.shot ?? c?.shot ?? '', duration: p.duration ?? c?.duration ?? 5, words: p.words ?? c?.words ?? []};
};
const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9.]/g, '').replace(/\.$/, '');

/** Seconds into the shot when `word` is said (the nth time, after `after` s). `fallback` when it isn't found. */
export const useWhen = () => {
  const {words} = useShot();
  return (word: string, nth = 0, after = 0, fallback = 0): number => {
    const hits = words.filter(([w, t]) => norm(w) === norm(word) && t >= after);
    return hits[nth] ? hits[nth][1] : fallback;
  };
};
export const useDuration = () => useShot().duration;
/** Seconds since the shot started. */
export const useT = () => { const f = useCurrentFrame(); const {fps} = useVideoConfig(); return f / fps; };

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (u: number) => { const x = clamp(u); return 1 - Math.pow(1 - x, 3); };
export const smooth = (u: number) => { const x = clamp(u); return x * x * (3 - 2 * x); };
/** 0 before `at`, 1 after `at + dur`, eased in between. */
export const ramp = (t: number, at: number, dur = 0.5) => ease((t - at) / dur);
