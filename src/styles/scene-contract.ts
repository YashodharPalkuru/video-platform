/**
 * What a library scene needs from a shot, from scene-contract-data.ts (generated from the kit by
 * scripts/scene-contract.mjs): its length and the props it reads. The shot check uses it to stop the faults a person
 * used to catch by eye in a render: a scene showing its built-in demo words ("AERO 4") because the shot left a field
 * out, a prop the scene never reads, and a line of narration the scene can't fill. The render uses it to set `pace`.
 */
import {SCENE_CONTRACT, type SceneContract} from './scene-contract-data';

export {SCENE_CONTRACT};
export type {SceneContract};

/** Props every scene takes, read by the kit around the scene rather than by the scene's own code. */
const COMMON = new Set(['palette', 'pace', 'cast', 'at']);
/** Slowest and fastest a scene may play to fit its line: below half speed its moves crawl, above 1.5 they blur. */
export const PACE_MIN = 0.5, PACE_MAX = 1.5;

export const sceneContract = (scene: string): SceneContract | undefined => SCENE_CONTRACT[scene];

/** Library scenes, optionally of one style, in catalogue order. */
export const libraryScenes = (style?: string) => Object.entries(SCENE_CONTRACT).filter(([k]) => !style || k.startsWith(`${style}/`));

const quote = (s: string) => `"${s.length > 28 ? `${s.slice(0, 28)}…` : s}"`;

/** Problems with a shot's `library` before anything renders: unknown scene, demo text left in, props it ignores. */
export const contractProblems = (scene: string, props: Record<string, unknown> | undefined): string[] => {
  const c = SCENE_CONTRACT[scene];
  if (!c) {
    const style = scene.split('/')[0], same = libraryScenes(style).map(([k]) => k.split('/')[1]);
    return [`${scene} is not in the kit's library${same.length ? ` (${style} has ${same.join(', ')})` : ' (vp scenes list)'}`];
  }
  if (!c.reads) return [];
  const out: string[] = [], p = props ?? {};
  for (const f of ['title', 'sub', 'label'] as const) {
    const demo = c.reads[f];
    if (typeof demo === 'string' && demo && (p[f] === undefined || p[f] === '')) out.push(`${scene} shows its demo ${f} ${quote(demo)}: give props.${f} this video's words`);
  }
  const items = c.reads.items;
  if (typeof items === 'number' && items > 0 && !(Array.isArray(p.items) && p.items.length)) out.push(`${scene} shows its ${items > 1 ? `${items} demo items` : 'demo items'}: give props.items this video's list`);
  // Demo numbers under this video's words: the shot sets the title but the scene still counts its built-in readings.
  const values = c.reads.values, own = ['title', 'sub', 'label', 'items'].some((f) => p[f] !== undefined && p[f] !== '');
  if (typeof values === 'number' && values > 0 && own && !(Array.isArray(p.values) ? p.values.length : p.values !== undefined && p.values !== ''))
    out.push(`${scene} shows its demo numbers under this video's words: give props.values this video's ${values > 1 ? `${values} numbers` : 'number'}`);
  for (const k of Object.keys(p)) if (!COMMON.has(k) && !(k in c.reads)) out.push(`${scene} does not read props.${k} (it reads ${Object.keys(c.reads).join(', ') || 'no props'})`);
  return out;
};

/** The pace that makes the scene fill `duration` seconds: its own length over the shot's, kept within PACE_MIN..PACE_MAX.
 *  With `beats` the shot says when each step lands, in real seconds, so the scene plays at its own speed. */
export const paceFor = (scene: string, duration: number, beats?: number[]): number | undefined => {
  const c = SCENE_CONTRACT[scene];
  if (!c || c.song || !(duration > 0)) return undefined;
  if (beats?.length) return 1;
  const k = c.seconds / duration;
  return Math.round(Math.min(PACE_MAX, Math.max(PACE_MIN, k)) * 1000) / 1000;
};

/** A line the scene can't fill even at its slowest (it freezes on its last frame) or plays too fast to read at its fastest. */
export const lengthProblems = (scene: string, duration: number, pace?: number, beats?: number[]): string[] => {
  const c = SCENE_CONTRACT[scene];
  if (!c || c.song || !(duration > 0)) return [];
  if (beats?.length) {
    const late = beats.filter((b) => b > duration - 0.5);
    return late.length ? [`${scene} has a step at ${late[0]} s but the line is ${duration.toFixed(1)} s: move props.beats earlier, onto the words they belong to`] : [];
  }
  const runs = (k: number) => c.seconds / k, d = duration.toFixed(1);
  if (pace) return runs(pace) + 0.5 < duration ? [`${scene} at pace ${pace} runs ${runs(pace).toFixed(1)} s but the line is ${d} s: it holds a still frame for ${(duration - runs(pace)).toFixed(1)} s`] : [];
  if (duration > runs(PACE_MIN) + 0.5) return [`${scene} runs ${c.seconds} s (at most ${runs(PACE_MIN).toFixed(1)} s slowed down) but the line is ${d} s: split the line over two shots or pick a longer scene`];
  if (duration < runs(PACE_MAX) - 0.3) return [`${scene} runs ${c.seconds} s (at least ${runs(PACE_MAX).toFixed(1)} s sped up) but the line is ${d} s: its last moves would be cut; give it more words or pick a shorter scene`];
  return [];
};
