/**
 * The library as the picker inside a video shows it: every template, format and style with short clips to watch. A style
 * shows its own scenes; a format or a template plays its story part by part, each part in a scene of the style it is
 * shown in. The clips are the previews every style folder already ships (templates/styles/<id>/previews), so a new
 * folder shows up here by itself. Node only (fs).
 */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import type {Clip, Shelf} from '../studio/api-types';
import {styleIdOf} from '../styles/aliases';
import {loadFormats, loadStylesLenient, type Entry} from '../styles/library';
import {SCENE_CONTRACT} from '../styles/scene-contract-data';
import type {Style} from '../styles/spec';
import {listTemplates} from '../templates/templates';

type Scene = Clip & {intents: string[]};
type Section = {name: string; intents: string[]};

/** One clip for each part of a story: the scene that fits what the part does, one not shown yet first, never twice in a row. */
export const storyClips = (sections: Section[], scenes: Scene[]): Clip[] => {
  const used = new Map<Scene, number>();
  let last: Scene | undefined;
  const least = (l: Scene[]) => [...l].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0];
  return sections.flatMap((s) => {
    const fits = scenes.filter((x) => x.intents.some((i) => s.intents.includes(i)));
    const x = [fits.filter((y) => !used.has(y)), scenes.filter((y) => !used.has(y)), fits.filter((y) => y !== last), scenes.filter((y) => y !== last), scenes].flatMap((l) => least(l) ?? [])[0];
    if (!x) return [];
    last = x;
    used.set(x, (used.get(x) ?? 0) + 1);
    return [{video: x.video, poster: x.poster, says: s.name}];
  });
};

/** A style's scenes that have a clip, its own preview first. */
export const styleScenes = ({dir, spec}: Entry<Style>): Scene[] => {
  const lib = spec.library, main = spec.preview;
  const all = (lib?.scenes ?? []).map((id) => ({video: `previews/${id}.mp4`, poster: `previews/${id}.jpg`, intents: SCENE_CONTRACT[`${lib!.style}/${id}`]?.intents ?? []}))
    .filter((c) => existsSync(join(dir, c.video)) && existsSync(join(dir, c.poster)));
  const first = main?.video ? all.find((c) => c.video === main.video) ?? {video: main.video, poster: main.poster, intents: []} : undefined;
  return first ? [first, ...all.filter((c) => c !== first)] : all;
};
const clip = ({video, poster}: Clip): Clip => ({video, poster});

export const shelf = (ws: string, platform: string): Shelf => {
  const styles = loadStylesLenient(platform).styles.filter((x) => !x.problems.length), formats = loadFormats(platform).filter((x) => !x.problems.length);
  const scenes = new Map(styles.map((s) => [s.id, styleScenes(s)])), titleOf = (id: string) => styles.find((s) => s.id === id)?.spec.title ?? id;
  const told = (format: string | undefined, style: string): {shownIn: string; clips: Clip[]} => {
    const sections = formats.find((f) => f.id === format)?.spec.sections, own = scenes.get(style) ?? [];
    return sections && own.length ? {shownIn: style, clips: storyClips(sections, own)} : {shownIn: style, clips: own.slice(0, 4).map(clip)};
  };
  const templates: Shelf['templates'] = listTemplates(ws, platform).map((t) => {
    const style = t.choices.style && styleIdOf(t.choices.style);
    return {id: t.id, title: t.title, summary: t.summary, choices: t.choices, ...(t.shipped ? {} : {own: true}), ...(style ? told(t.choices.format, style) : {clips: []}), pictures: t.previews};
  });
  // A format looks like nothing by itself: it is shown in the style of a template that tells it.
  const example = (format: string) => { const s = templates.find((t) => t.choices.format === format && t.shownIn)?.shownIn; return s ?? styles.find((x) => x.spec.uses.includes('video'))?.id; };
  return {
    templates,
    formats: formats.map(({id, spec}) => { const s = example(id); return {id, title: spec.title, summary: spec.summary, length: spec.length, tall: spec.aspect === '9:16', ...(s ? told(id, s) : {clips: []})}; }),
    styles: styles.filter((s) => s.spec.uses.includes('video')).map(({id, spec}) => ({id, title: spec.title, summary: spec.summary, bestFor: spec.bestFor.slice(0, 2), images: spec.render !== 'scenes', shownIn: id, clips: (scenes.get(id) ?? []).slice(0, 4).map(clip)}))
      .sort((a, b) => titleOf(a.id).localeCompare(titleOf(b.id))),
  };
};
