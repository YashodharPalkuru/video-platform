/* One composition per scene, named by its id (a shot's "scene" value in shots.json). Add each new scene file to
   episodes.ts; this file needs no changes. `vp explainer scenes` passes {shot, duration, words} as props. */
import React from 'react';
import {Composition} from 'remotion';
import {ShotCtx, ShotProps} from './formats/comic/time';
import {ALL} from './episodes';

const FPS = 30;
const wrap = (Comp: React.FC): React.FC<ShotProps> => (p) => <ShotCtx.Provider value={p}><Comp /></ShotCtx.Provider>;

export const Root: React.FC = () => (
  <>
    {Object.entries(ALL).map(([id, C]) => (
      <Composition key={id} id={id} component={wrap(C)} fps={FPS} width={1920} height={1080} durationInFrames={5 * FPS}
        defaultProps={{shot: id, duration: 5, words: []}}
        calculateMetadata={({props}) => ({durationInFrames: Math.max(1, Math.ceil(props.duration * FPS))})} />
    ))}
  </>
);
