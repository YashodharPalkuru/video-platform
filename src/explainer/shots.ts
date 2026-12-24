/**
 * The explainer's shot list, videos/<slug>/shots.json: one shot per script line, the picture that follows those exact
 * words, and what moves on it. Claude writes it (the owner picks one of three shot lists); `vp explainer voice` times
 * it, `vp explainer images` paints it, `vp explainer build` (cli/explainer/build.py) renders it. Browser-safe: zod only.
 * Coordinates are 0-1 of the frame; sizes are for a 1920 x 1080 frame (1080 x 1920 for a Short).
 */
import {mediaMet, sceneMedia} from '../styles/scene-media';
import {fitProblems} from '../styles/scene-fit';
import {contractProblems} from '../styles/scene-contract';
import {itemProblems} from '../styles/scene-items';
import {z} from 'zod';
import {INTENT_IDS, type Intent} from '../styles/intents';

const Point = z.tuple([z.number(), z.number()]);
const Color = z.union([z.enum(['blue', 'orange', 'white', 'grey', 'gray', 'red', 'green', 'yellow', 'warm']), z.tuple([z.number(), z.number(), z.number()])]);

export const Flow = z.object({
  /** Particles run along each path (two or more points). Blue = cool air, orange = hot gas (owner's rule). */
  paths: z.array(z.array(Point).min(2)).min(1),
  color: Color.default('blue'),
  count: z.number().int().min(1).max(60).default(12),
  speed: z.number().min(10).max(2000).default(320),
  size: z.number().min(1).max(40).default(7),
  trail: z.number().int().min(0).max(12).default(5),
  from: z.number().min(0).optional(), until: z.number().optional(),
  /** Change colour part-way (e.g. "cool" air turning warm on "not cool"). */
  then: z.object({at: z.number(), color: Color}).optional(),
}).strict();

export const Tag = z.object({
  text: z.string().min(1).max(40), x: z.number().min(0).max(1), y: z.number().min(0).max(1),
  color: Color.default('white'),
  /** 84 px is readable on a phone; smaller fails the owner's rule. */
  size: z.number().min(60).max(160).default(84),
  at: z.number().min(0).default(0), until: z.number().optional(),
  /** Draw a leader line to this point. */
  point: Point.optional(),
}).strict();

export const Shot = z.object({
  id: z.string().regex(/^[\w-]+$/),
  /** The exact words of the script this shot covers (voice timing finds them in the spoken text). */
  line: z.string().min(1),
  /** An emotion or delivery cue for the voice, sent before the line on models with audio tags (Eleven v3/v4), e.g.
   *  "[curious]" or "[warm, slowly]". Spoken as a direction, never shown on screen or in subtitles. */
  cue: z.string().regex(/^\[[^\[\]]{1,60}\]$/, 'one tag in square brackets, e.g. [curious]').optional(),
  /** What the picture shows, for the image prompt (one image per shot, same hero object everywhere). */
  picture: z.string().optional(),
  /** The viewer's question at this moment. */
  question: z.string().optional(),
  /** Background: an image in the video folder (images/<name>.png), "grid" (navy blueprint grid) or "#rrggbb". */
  image: z.string().optional(),
  /**
   * A 3D or motion-graphics scene: the id of a composition in the channel's Remotion project (scenes/). `vp explainer
   * scenes` renders it to videos/<slug>/scenes/<id>/ (PNG frames, 30 fps, as long as the shot) and the build plays it
   * as the shot's picture, over the painted image if the frames are transparent. Tags, flows and overlays draw on top.
   */
  scene: z.string().regex(/^[A-Za-z0-9][\w-]{0,59}$/, 'a Remotion composition id (letters, digits, - and _)').optional(),
  /**
   * A scene from the video kit's style library (design-studio video-core/styles: `<style>/<scene>`, e.g.
   * "orbit-view/zoom-to-site") with its text and numbers. Renders through the scenes project's StyleScene composition
   * (vp scenes setup --kit); `scene` is still needed and names the frames folder, unique per shot.
   */
  library: z.object({
    scene: z.string().regex(/^[a-z0-9-]{2,40}\/[a-z0-9-]{2,40}$/, 'a library scene: <style>/<scene>'),
    props: z.object({
      title: z.string().optional(), sub: z.string().optional(), label: z.string().optional(),
      items: z.array(z.string()).optional(), values: z.array(z.number()).optional(), images: z.array(z.string()).optional(),
      at: z.number().optional(), palette: z.record(z.string(), z.string()).optional(),
      /** The shot's hero object as a real or generated picture (e.g. images/chip.png): the scene grades it to the style. */
      hero: z.string().optional(),
      /** Playback speed (0.5-1.5). Left out, vp explainer scenes sets the pace that fills the shot's line. */
      pace: z.number().min(0.25).max(2).optional(),
      /** Seconds into the shot when each step of the scene lands (scenes that count or cut in steps read it), so it
       *  waits for its spoken word. The scene then plays at its own speed. */
      beats: z.array(z.number().min(0)).max(12).optional(),
      /** Who the style's drawn people are: 'everyday' or 'epic' (myth and legend). */
      cast: z.enum(['everyday', 'epic']).optional(),
    }).strict().optional(),
  }).strict().optional(),
  /** Reference images for the image prompt besides the picked look (e.g. the hero object's shape). */
  refs: z.array(z.string()).optional(),
  motion: z.object({
    zoom: z.tuple([z.number().min(1).max(4), z.number().min(1).max(4)]).optional(),
    focus: Point.optional(), to: Point.optional(), ease: z.enum(['in-out', 'linear']).optional(),
  }).strict().optional(),
  /** Dissolve into another image (the real → blueprint reveal). */
  reveal: z.object({image: z.string(), at: z.number().min(0).default(1), dur: z.number().min(0.1).default(1.2)}).strict().optional(),
  caption: z.string().max(60).optional(),
  tags: z.array(Tag).optional(),
  flows: z.array(Flow).optional(),
  /** Function name(s) in the video's overlays.py, for drawing only this video needs (bars, stacks). */
  overlay: z.union([z.string(), z.array(z.string())]).optional(),
  whoosh: z.boolean().optional(),
  /** What the shot is for (src/styles/intents.ts): the style's camera grammar picks the move from it. */
  intent: z.enum(INTENT_IDS as [Intent, ...Intent[]]).optional(),
  /** A guest style for this shot only (templates/styles/<id>), inside the video's base style (style.json). */
  style: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/).optional(),
  /** The shot card it follows (templates/shots/<id>.json, `vp shots list`): its steps, length and beat hits. */
  card: z.string().regex(/^[a-z][a-z0-9-]{1,30}$/).optional(),
  /**
   * How this shot hands over to the next: cut (default), push (fly into `exit`, the next shot opens as an iris from
   * there), whip (a fast pan), dissolve. Use them where the story moves deeper or changes section, not on every shot.
   */
  join: z.enum(['cut', 'push', 'whip', 'dissolve']).optional(),
  /** Where the eye is when this shot ends (0-1 of the frame): a push flies in here. Default the centre. */
  exit: Point.optional(),
}).strict();
export type Shot = z.infer<typeof Shot>;

export const ShotList = z.object({
  version: z.literal(1).default(1),
  /** The frame. [1080, 1920] makes a tall video (a Short): the format's aspect says which. */
  size: z.tuple([z.number(), z.number()]).default([1920, 1080]),
  /** A tall video draws the words being said on the picture; false leaves them out. */
  captions: z.boolean().optional(),
  fps: z.number().int().min(12).max(60).default(30),
  /** Seconds after the last word. */
  tail: z.number().min(0).max(10).optional(),
  musicVolume: z.number().min(0).max(1).optional(),
  /** Cuts land on the soundtrack's beat (within 150 ms) when it has a beat grid. false keeps every cut exactly on the voice. */
  beatSnap: z.boolean().optional(),
  /** The end card's line under "Watch next": the next video's title (the channel's end screen points there). */
  next: z.string().min(1).max(120).optional(),
  /** The finish over painted and photo shots: moving grain and a soft vignette (0 turns one off). Scenes carry their own. */
  finish: z.object({grain: z.number().min(0).max(0.3).optional(), vignette: z.number().min(0).max(1).optional()}).strict().optional(),
  shots: z.array(Shot).min(1),
}).strict();
export type ShotList = z.infer<typeof ShotList>;

/** Problems a person would catch at a glance: ids, missing pictures, duplicate lines. */
export const shotProblems = (s: ShotList, exists: (rel: string) => boolean = () => true, written: (scene: string) => boolean = () => true): string[] => {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const sh of s.shots) {
    if (ids.has(sh.id)) out.push(`shot ${sh.id}: id used twice`);
    ids.add(sh.id);
    for (const img of sh.scene ? [] : [sh.image, sh.reveal?.image]) if (img && img !== 'grid' && !img.startsWith('#') && !exists(img)) out.push(`shot ${sh.id}: ${img} does not exist yet`);
    if (sh.library) for (const f of [...contractProblems(sh.library.scene, sh.library.props), ...fitProblems(sh.library.scene, sh.library.props), ...itemProblems(sh.library.scene, sh.library.props)]) out.push(`shot ${sh.id}: ${f}`);
    { const m = sh.library && sceneMedia(sh.library.scene);
      if (m && m.need === 'required' && !mediaMet(m, sh.library?.props)) out.push(`shot ${sh.id}: ${sh.library!.scene} needs pictures in library.props.${m.prop} (${m.what}); without them it shows a placeholder (vp media wants)`); }
    if (sh.library && !sh.scene) out.push(`shot ${sh.id}: a library scene needs "scene" too (the frames folder name, e.g. "${sh.id}-${sh.library.scene.split('/')[1]}")`);
    if (sh.scene && !exists(`scenes/${sh.scene}`)) out.push(`shot ${sh.id}: scene ${sh.scene} is not rendered yet (${sh.library || written(sh.scene) ? 'vp explainer scenes' : 'no code in the scenes project names it: write it first, or use a library scene'})`);
  }
  return out;
};
