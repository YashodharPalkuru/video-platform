/**
 * Adapters for component kits whose time props mean something else than the platform's.
 * The platform resolves every `at` / `…At` prop to a FRAME within the scene. Kits such as design-studio
 * video-core read a number as MILLISECONDS from scene start (and a string as a cue name), so wrap them:
 *
 *   Title: {component: msTimes(Title), props: ...}
 */
import React from 'react';
import {useVideoConfig} from 'remotion';

const isTimeKey = (k: string) => k === 'at' || /At$/.test(k);

/** Frames -> milliseconds for every time prop, at any depth (bars[i].at too). Pure; exported for tests. */
export const framesToMs = (v: unknown, fps: number, key = ''): unknown => {
  if (Array.isArray(v)) return v.map((x) => framesToMs(x, fps, key));
  if (v && typeof v === 'object' && !React.isValidElement(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, framesToMs(x, fps, k)]));
  return isTimeKey(key) && typeof v === 'number' ? (v / fps) * 1000 : v;
};

export function msTimes<P extends object>(C: React.ComponentType<P>): React.FC<P> {
  const W: React.FC<P> = (props) => {
    const {fps} = useVideoConfig();
    return <C {...(framesToMs(props, fps) as P)} />;
  };
  W.displayName = `msTimes(${C.displayName ?? C.name ?? 'Component'})`;
  return W;
}

type FrameWord = {text: string; from: number; to: number};
/**
 * Caption kits that read word times in SECONDS ({text, start, end}, e.g. video-core Captions) get them from the
 * platform's frames: `Caption: captionsInSeconds(Captions)`. `style` passes through (storyboard meta.captionStyle).
 */
export function captionsInSeconds<P extends {words: {text: string; start: number; end: number}[]; style?: any}>(C: React.ComponentType<P>): React.FC<{words: FrameWord[]; style?: string}> {
  const W: React.FC<{words: FrameWord[]; style?: string}> = ({words, style}) => {
    const {fps} = useVideoConfig();
    const ws = React.useMemo(() => words.map((w) => ({text: w.text, start: w.from / fps, end: w.to / fps})), [words, fps]);
    return <C {...({words: ws, ...(style ? {style} : {})} as unknown as P)} />;
  };
  W.displayName = `captionsInSeconds(${C.displayName ?? C.name ?? 'Captions'})`;
  return W;
}
