/* One composition per scene, named by its id (a shot's "scene" value in shots.json). Add each new scene file to
   episodes.ts; this file needs no changes. Each composition takes its length from the shot (props.duration). */
import React from 'react';
import {Composition} from 'remotion';
import {ALL} from './episodes';
import type {ShotProps} from './shot';

const FPS = 30;

export const Root: React.FC = () => (
  <>
    {Object.entries(ALL).map(([id, C]) => (
      <Composition key={id} id={id} component={C as React.FC<ShotProps>} fps={FPS} width={1920} height={1080} durationInFrames={5 * FPS}
        defaultProps={{shot: id, duration: 5, words: []}}
        calculateMetadata={({props}) => ({durationInFrames: Math.max(1, Math.ceil(props.duration * FPS)), width: props.size?.[0] ?? 1920, height: props.size?.[1] ?? 1080})} />
    ))}
  </>
);
