/* What `vp explainer scenes` passes each composition: the shot id, its length in seconds, and each spoken word with
   the second it is said (from the start of the shot). Read it with useShot() in any scene. */
import {getInputProps} from 'remotion';

export type ShotProps = {shot: string; duration: number; /** the video's frame: [1080, 1920] for a Short */ size?: [number, number]; words: [string, number][]};
export const useShot = (): ShotProps => {
  const p = getInputProps() as Partial<ShotProps>;
  return {shot: p.shot ?? '', duration: p.duration ?? 5, words: p.words ?? []};
};
