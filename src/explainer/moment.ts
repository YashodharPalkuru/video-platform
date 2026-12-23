/** Which shot is on screen at a moment of the built video, so a comment names the one shot to change. Browser-safe. */
export type ShotStart = [id: string, start: number];

/** When each shot starts: the voice's times, moved onto the beat where the build moved them; last, the end card. */
export const shotStarts = (times: [string | number, number, number][], beat: Record<string, number> = {}, tail = 1.5): ShotStart[] =>
  times.length ? [...times.map(([id, from], i): ShotStart => [String(id), i ? beat[String(id)] ?? from : 0]), ['', times[times.length - 1][2] + tail]] : [];

/** "shot s07", or "the end card" after the last one; undefined when the video has no shot times. */
export const shotAt = (starts: ShotStart[] | undefined, seconds: number): string | undefined => {
  const at = starts?.filter(([, from]) => from <= seconds).at(-1);
  return at && (at[0] ? `shot ${at[0]}` : 'the end card');
};
