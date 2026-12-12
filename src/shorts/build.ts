/**
 * Turn a picked run of scenes into a vertical storyboard. Pure data in, data out: the result is an ordinary
 * storyboard, so vp validate / stills / render / check all work on it unchanged.
 *
 * What changes from the long video:
 *  - frame size from channel.yaml shorts (default 1080x1920); components re-lay out from the frame size
 *    (kits read width/height), and per-component swaps (shorts.components) or per-scene `vertical` overrides apply
 *  - first scene: no lead-in silence, hard cut, entrances at 0 + preroll so frame 0 already shows the hook
 *  - burned-in captions in the channel's Shorts style
 *  - optional silent end card from channel.yaml shorts.endCard
 * Voice is reused: the long video's manifest entries are copied for the same scene ids (no new TTS).
 */
import {stripMarkers, type Scene, type Storyboard, type StoryboardInput} from '../schema/storyboard';
import type {ShortsConfig} from '../schema/channel';
import type {VoiceManifest} from '../engine/voice-types';
import type {Candidate} from './pick';
import {quantityRefs} from '../engine/quantities';

const strings = (v: unknown, out: string[] = []): string[] => {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (isPlainObject(v)) Object.values(v).forEach((x) => strings(x, out));
  return out;
};

export const END_CARD_ID = 'end-card';

/** Slug of the n-th short (1-based) of a video. */
export const shortSlug = (slug: string, n: number) => `${slug}-short-${n}`;

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Objects merge key by key; anything else (arrays included) replaces. */
export const mergeProps = (a: Record<string, unknown>, b: Record<string, unknown> = {}): Record<string, unknown> => {
  const out = {...a};
  for (const [k, v] of Object.entries(b)) out[k] = isPlainObject(v) && isPlainObject(out[k]) ? mergeProps(out[k] as Record<string, unknown>, v) : v;
  return out;
};

/** A scene as it plays in vertical: channel component swap first, then the scene's own `vertical` override. */
export const verticalScene = (s: Scene, cfg: ShortsConfig): Scene => {
  const swap = cfg.components[s.component];
  let component = swap?.use ?? s.component;
  let props = mergeProps(s.props, swap?.props);
  if (s.vertical?.component) component = s.vertical.component;
  if (s.vertical?.props) props = mergeProps(props, s.vertical.props);
  const {vertical: _drop, ...rest} = s;
  return {...rest, component, props};
};

const isTimeKey = (k: string) => k === 'at' || /At$/.test(k);
/** Every entrance time (`at`, `…At`) set to 0: the hook scene shows everything from its first frame. */
export const startAtZero = (v: unknown, key = ''): unknown =>
  Array.isArray(v) ? v.map((x) => startAtZero(x, key))
  : isPlainObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, startAtZero(x, k)]))
  : isTimeKey(key) && (typeof v === 'number' || typeof v === 'string') ? 0 : v;

/**
 * Working title per language: the writer's pick title, else the short's first spoken sentence (the hook), else the
 * long video's title. Lines with quantity tokens fall back to the long title (they need the unit system to read).
 */
export const shortTitle = (sb: Storyboard, first: Scene, pickTitle?: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(sb.meta.title).map(([l, long]) => {
    if (pickTitle?.[l]) return [l, pickTitle[l]];
    const said = stripMarkers(first.narration?.[l] ?? '');
    const hook = (/^(.+?[.!?।])(\s|$)/u.exec(said)?.[1] ?? said).trim();
    return [l, hook && !hook.includes('{q:') && hook.length <= 100 ? hook : long];
  })) as Record<string, string>;

export type BuildInput = {storyboard: Storyboard; candidate: Candidate; config: ShortsConfig; n: number; sourceHash?: string};

export const buildShort = ({storyboard: sb, candidate: c, config: cfg, n, sourceHash}: BuildInput): StoryboardInput => {
  const picked = c.scenes.map((id) => sb.scenes.find((s) => s.id === id)!);
  const scenes: Scene[] = picked.map((s) => verticalScene(s, cfg));
  // Hook: frame 0 must already show the first scene (the feed autoplays; a blank opening loses the viewer).
  scenes[0] = {
    ...scenes[0],
    props: startAtZero(scenes[0].props) as Record<string, unknown>,
    duration: {...scenes[0].duration, padBefore: 0},
    motion: {...scenes[0].motion, enter: 'cut', ...(cfg.preroll ? {preroll: cfg.preroll} : {})},
  };
  // The last scene's transition would lead into the end card or nothing: keep it only when an end card follows.
  const last = scenes.length - 1;
  if (!cfg.endCard && scenes[last].motion.transition) scenes[last] = {...scenes[last], motion: {...scenes[last].motion, transition: undefined}};
  if (cfg.endCard) {
    scenes.push({
      id: END_CARD_ID,
      component: cfg.endCard.component,
      props: cfg.endCard.props,
      text: {title: Object.fromEntries(Object.entries(sb.meta.title)), ...cfg.endCard.text},
      motion: {enter: 'cut', pace: 1, drift: true},
      duration: {fixed: cfg.endCard.seconds, min: 1.5, padBefore: 0, padAfter: 0},
      music: 'open',
      note: 'End card added by vp shorts (channel.yaml shorts.endCard).',
    });
  }
  const used = new Set(strings(scenes.map((s) => [s.narration, s.text, s.props])).flatMap(quantityRefs));
  const {shorts: _hints, approved: _approved, ...rest} = sb;
  return {
    ...rest,
    meta: {
      ...sb.meta,
      slug: shortSlug(sb.meta.slug, n),
      title: shortTitle(sb, picked.find((p) => p.narration) ?? picked[0], c.title),
      width: cfg.width,
      height: cfg.height,
      burnCaptions: cfg.captions !== false,
      ...(cfg.captions !== false ? {captionStyle: cfg.captions} : {}),
      derivedFrom: {slug: sb.meta.slug, kind: 'short', scenes: c.scenes, ...(sourceHash ? {hash: sourceHash} : {})},
    },
    quantities: Object.fromEntries(Object.entries(sb.quantities).filter(([k]) => used.has(k))),
    scenes,
  } as StoryboardInput;
};

/** The long video's voice entries for the short's scenes. Audio files are shared, not copied. */
export const voiceSubset = (m: VoiceManifest, sceneIds: string[]): VoiceManifest => ({
  ...m,
  scenes: Object.fromEntries(sceneIds.filter((id) => m.scenes[id]).map((id) => [id, m.scenes[id]])),
});
