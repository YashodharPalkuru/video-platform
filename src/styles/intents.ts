/**
 * Shot intents and camera moves: the words a FORMAT uses to say what a shot is for, and the moves a STYLE uses to show
 * it. A format's shot recipe names intents only; every style answers each intent with one move and a note on how that
 * move feels in its medium. So one shot list renders in any style. Browser-safe.
 */
export const INTENTS = {
  establish: 'Where we are: the place, the object, the world of the video',
  focus: 'Look at this part: draw the eye to one detail',
  reveal: 'Show what was hidden: the inside, the answer, the new thing',
  context: 'How big, where it fits: the detail in its whole',
  cause: 'This leads to that: carry the eye from cause to effect',
  compare: 'These two side by side: hold both so the difference reads',
  count: 'One, two, three: a still frame so every item can be counted',
  punchline: 'The surprise or the joke: the one hard hit of the video',
  breath: 'Let it land: a held, quiet moment after something big',
  section: 'A new part of the video begins',
} as const;
export type Intent = keyof typeof INTENTS;
export const INTENT_IDS = Object.keys(INTENTS) as Intent[];

/** What each move means. One move per shot; the style decides how it feels (speed, easing, overshoot). */
export const MOVES = {
  push: 'In towards the subject: focus, tension',
  pull: 'Back from the subject: reveal the context, release',
  pan: 'Across: from cause to effect, from one thing to the next',
  tilt: 'Up or down: height, rise and fall',
  drift: 'A barely visible slow move: keeps a still frame alive',
  locked: 'No camera move: things in the frame move, so they can be counted or compared',
  whip: 'A fast blurred pan: a sudden jump, used sparingly',
  crash: 'A sudden fast zoom in: the punchline, at most once or twice a video',
} as const;
export type Move = keyof typeof MOVES;
export const MOVE_IDS = Object.keys(MOVES) as Move[];

/** Moves that land as a hit: a format limits how many a video gets. */
export const HIT_MOVES: Move[] = ['whip', 'crash'];
