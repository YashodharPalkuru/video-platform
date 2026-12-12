// A channel's registry: component name -> React component + zod schema of its props.
// Start here: add your scenes, or import components from a kit such as @studio/video-core.
import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {z} from 'zod';
import {TimeRef} from '@studio/video-platform/schema';

const at = TimeRef.optional();

const Title: React.FC<{title: string; sub?: string; at?: number}> = ({title, sub, at = 0}) => {
  const f = useCurrentFrame();
  const o = interpolate(f - at, [0, 12], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', fontFamily: 'sans-serif', opacity: o}}>
      <div style={{fontSize: 120, fontWeight: 700, color: '#111'}}>{title}</div>
      {sub ? <div style={{fontSize: 56, color: '#555', marginTop: 24}}>{sub}</div> : null}
    </AbsoluteFill>
  );
};

const Bars: React.FC<{bars: {label: string; value: number; at?: number}[]}> = ({bars}) => {
  const f = useCurrentFrame();
  const max = Math.max(...bars.map((b) => b.value));
  return (
    <AbsoluteFill style={{justifyContent: 'center', padding: 160, gap: 32, fontFamily: 'sans-serif'}}>
      {bars.map((b) => (
        <div key={b.label} style={{display: 'flex', alignItems: 'center', gap: 24, fontSize: 48}}>
          <div style={{width: 320}}>{b.label}</div>
          <div style={{height: 56, background: '#D02A06', width: `${interpolate(f - (b.at ?? 0), [0, 20], [0, (b.value / max) * 100], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}%`}} />
        </div>
      ))}
    </AbsoluteFill>
  );
};

export const registry = {
  Title: {component: Title, props: z.object({title: z.string().min(1), sub: z.string().optional(), at}).strict()},
  Bars: {component: Bars, props: z.object({bars: z.array(z.object({label: z.string().min(1), value: z.number(), at}).strict()).min(1)}).strict()},
};
