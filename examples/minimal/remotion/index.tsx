import React from 'react';
import {AbsoluteFill, interpolate, registerRoot, useCurrentFrame} from 'remotion';
import {createVideoRoot} from '../../../src/render/createVideo';
import {registry} from './registry';
import sample from '../videos/hello/storyboard.json';

/** The channel's transitions (channel.yaml transitions): cut, fade, wipe. A real channel takes them from its kit. */
const Transition: React.FC<{enter?: string; exit?: string; durationInFrames: number; children: React.ReactNode}> = ({enter, exit, durationInFrames, children}) => {
  const f = useCurrentFrame();
  const k = 10;
  const inP = enter === 'cut' ? 1 : interpolate(f, [0, k], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const outP = exit === 'cut' || !exit ? 1 : interpolate(f, [durationInFrames - k, durationInFrames], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const wipe = enter === 'wipe' ? `inset(0 ${(1 - inP) * 100}% 0 0)` : exit === 'wipe' ? `inset(0 0 0 ${(1 - outP) * 100}%)` : undefined;
  const opacity = (enter === 'wipe' ? 1 : inP) * (exit === 'wipe' ? 1 : outP);
  return <AbsoluteFill style={{opacity, clipPath: wipe}}>{children}</AbsoluteFill>;
};

registerRoot(
  createVideoRoot({
    registry,
    languages: ['en', 'es'],
    sample: sample as never,
    background: (t) => (t === 'dark' ? '#111' : '#F2F2F2'),
    units: {es: 'metric'},
    locales: {es: 'es-ES'},
    sounds: {tick: {file: 'sounds/tick.wav', gain: -16}, bed: 'sounds/bed.wav'},
    Transition,
  }),
);
