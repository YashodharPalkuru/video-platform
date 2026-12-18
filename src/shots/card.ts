/**
 * Shot cards: the platform's library of shot recipes (templates/shots/<id>.json). A card says what a shot DOES (its
 * choreography, length, beat hits, the intents it serves and the content it fits), never what it looks like: the
 * video's style draws it (camera grammar per intent, its own transitions and textures). So one card works in every
 * style. A shot in shots.json names its card (`card`); `vp explainer check` holds the shot to the card. Browser-safe.
 */
import {z} from 'zod';
import {INTENT_IDS, MOVE_IDS, type Intent, type Move} from '../styles/intents';

export const CATEGORIES = {
  open: 'Opening and titles: the first seconds, chapter cards',
  reveal: 'Show what was hidden: inside, answer, new thing',
  explain: 'How it works: process, cause and effect, parts',
  compare: 'Two or more things side by side',
  data: 'Numbers, charts and counts',
  maths: 'Equations, graphs, planes and surfaces',
  place: 'Where: maps, globes, scale',
  rhythm: 'Cut to the music: quick hits on the beat',
  close: 'Endings: the payoff, the calm after',
} as const;
export type Category = keyof typeof CATEGORIES;

const Id = z.string().regex(/^[a-z][a-z0-9-]{1,30}$/);

export const ShotCard = z.object({
  id: Id,
  title: z.string().min(1),
  category: z.enum(Object.keys(CATEGORIES) as [Category, ...Category[]]),
  /** What the viewer sees happen, in one sentence. */
  summary: z.string().min(1),
  /** What the shot is for: a shot that names this card uses one of these intents. */
  intents: z.array(z.enum(INTENT_IDS as [Intent, ...Intent[]])).min(1),
  /** The script content it fits: when to reach for it. */
  fits: z.string().min(1),
  /** Seconds [min, max]: shorter does not read, longer goes flat. */
  length: z.tuple([z.number().min(0.5), z.number().min(0.5)]),
  /** Choreography in order: `at` is the share of the shot (0-1) where the step starts. */
  steps: z.array(z.object({at: z.number().min(0).max(1), what: z.string().min(1)})).min(2),
  /** Accents meant to land on the soundtrack's beat (0 = none). */
  hits: z.number().int().min(0).max(8).default(0),
  /** Camera moves that suit it (the style decides how each feels). */
  moves: z.array(z.enum(MOVE_IDS as [Move, ...Move[]])).min(1),
  /** How it is made: a Remotion scene (`shot.scene`), a painted image with the build's layers (motion, reveal,
   *  tags, flows), or either. */
  made: z.enum(['scene', 'image', 'either']),
  /** Kit pieces that already do the hard part, as package/Export (e.g. video-math/WarpGrid). */
  kit: z.array(z.string().regex(/^video-(core|math|geo)\/[A-Z]\w+$/)).default([]),
  /** Most uses in one video: more and it reads as a template. */
  maxPerVideo: z.number().int().min(1).max(20).default(2),
  pitfalls: z.array(z.string().min(1)).min(1),
  /** A starting point for the shot in shots.json (fields of src/explainer/shots.ts). */
  example: z.record(z.string(), z.unknown()).optional(),
}).strict();
export type ShotCard = z.infer<typeof ShotCard>;

export const cardProblems = (c: ShotCard): string[] => {
  const out: string[] = [];
  if (c.length[0] > c.length[1]) out.push(`card ${c.id}: length min is above max`);
  for (let i = 1; i < c.steps.length; i++) if (c.steps[i].at < c.steps[i - 1].at) out.push(`card ${c.id}: steps are not in order`);
  if (c.made === 'scene' && c.example && !('scene' in c.example)) out.push(`card ${c.id}: made as a scene but its example has no "scene"`);
  return out;
};

/** Cards for an intent (and optional category), best fit first: cards made for fewer intents are more specific. */
export const cardsFor = (cards: ShotCard[], o: {intent?: Intent; category?: Category} = {}) =>
  cards.filter((c) => (!o.intent || c.intents.includes(o.intent)) && (!o.category || c.category === o.category))
    .sort((a, b) => a.intents.length - b.intents.length || a.id.localeCompare(b.id));
