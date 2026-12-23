/**
 * The opening on its own: which shots play in the first half minute. Seeing those move costs a few pictures, the whole
 * video costs dozens, so what is wrong with the look, the pace or the first words shows up while it is cheap. Pure.
 */
export const OPENING_SECONDS = 30;
/** A video up to this long is drawn whole: its opening is most of it. */
export const WHOLE_SECONDS = 60;

/** Shot ids that start inside the opening, and the last of them; undefined when the video is too short to need one. */
export const openingShots = (times: [string | number, number, number][], seconds = OPENING_SECONDS): {ids: string[]; last: string} | undefined => {
  if (!times.length || times[times.length - 1][2] <= WHOLE_SECONDS) return undefined;
  const ids = times.filter(([, from], i) => i === 0 || from < seconds).map(([id]) => String(id));
  return {ids, last: ids[ids.length - 1]};
};
