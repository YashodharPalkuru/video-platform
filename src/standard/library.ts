/**
 * The visual library a storyboard can pick from, and how much of it a video uses. Pure.
 *
 * The list mirrors @studio/video-core (grounds.ts, media/, layouts/): names a channel registry exposes as storyboard
 * components. A channel narrows grounds with channel.yaml `grounds`. Used three ways: the Visuals gate's send-back
 * note (so Claude sees every option), `vp library <video>` and the studio's Library panel (used vs available).
 */
import type {Channel} from '../schema/channel';
import {groundOf, sectionOf} from './variety';
import {mediaRefs} from '../media/record';

export type LibraryItem = {name: string; kind: 'ground' | 'media' | 'layout'; use: string};

export const LIBRARY: LibraryItem[] = [
  {name: 'paper', kind: 'ground', use: 'main teaching ground: words, cards, diagrams, treated photos, cutouts'},
  {name: 'ink', kind: 'ground', use: 'hooks, tension, space and night, big numbers (dark is the same ground)'},
  {name: 'blueprint', kind: 'ground', use: 'navy grid: mechanisms, cutaways, measurements'},
  {name: 'deep', kind: 'ground', use: 'dark red with circuit traces: electronics, computing, data'},
  {name: 'accent', kind: 'ground', use: 'full red field, 1-2 beats a video: thesis, twist, section title (white cards)'},
  {name: 'photo', kind: 'ground', use: 'the scene is a full-frame treated photo or footage'},
  {name: 'light', kind: 'ground', use: 'cool off-white, calm explanation'},
  {name: 'Photo', kind: 'media', use: 'a still in a card, sticker or full bleed; treatment mono/duotone/accent/print'},
  {name: 'Cutout', kind: 'media', use: 'an object or portrait as a sticker with a white border'},
  {name: 'Broll', kind: 'media', use: 'footage, muted, treated, usually full bleed on the photo ground'},
  {name: 'Gif', kind: 'media', use: 'a short loop: old film, UI capture, reaction'},
  {name: 'MediaSplit', kind: 'layout', use: 'image one side, words the other (most scenes)'},
  {name: 'FullBleed', kind: 'layout', use: 'the image is the scene, words on a scrim (cold opens, place, scale)'},
  {name: 'PortraitQuote', kind: 'layout', use: 'cutout portrait + pull quote (people, history)'},
  {name: 'Callouts', kind: 'layout', use: 'numbered pins on an image with labels (what you are looking at)'},
  {name: 'Compare', kind: 'layout', use: 'A vs B images and a verdict (then/now, theirs/ours)'},
  {name: 'CardRow', kind: 'layout', use: '2-4 media cards with depth (examples, kinds, steps)'},
  {name: 'PhotoTimeline', kind: 'layout', use: 'dated thumbnails along an axis (history)'},
  {name: 'PinBoard', kind: 'layout', use: 'map or plan with photo pins (where things are)'},
];

const available = (ch?: Pick<Channel, 'grounds'>) => LIBRARY.filter((i) => i.kind !== 'ground' || !ch?.grounds || ch.grounds.includes(i.name));

/** The catalogue as text, for a send-back note or a prompt. */
export const libraryCatalogue = (ch?: Pick<Channel, 'grounds'>) => {
  const items = available(ch);
  const block = (k: LibraryItem['kind'], title: string) => `${title}:\n${items.filter((i) => i.kind === k).map((i) => `- ${i.name}: ${i.use}`).join('\n')}`;
  return `Library (pick from all of it; vp library <video> shows what this video uses):\n${block('ground', 'Grounds (scene.ground)')}\n${block('layout', 'Layouts (scene components)')}\n${block('media', 'Media components (src = media/<file> from vp media get)')}`;
};

export type LibraryUsage = {
  scenes: number;
  grounds: {used: Record<string, number>; unused: string[]};
  layouts: {used: Record<string, number>; unused: string[]};
  media: {used: Record<string, number>; unused: string[]; scenesWithMedia: number; files: number};
  /** Sections with no real media. */
  sectionsWithoutMedia: string[];
  /** Share of the library's grounds + layouts + media components this video uses (0-1). */
  coverage: number;
};

type Board = {meta: {theme: string}; scenes: Array<{id: string; component: string; ground?: string; section?: string; props?: unknown}>};

export function libraryUsage(sb: Board, ch?: Pick<Channel, 'grounds'>): LibraryUsage {
  const items = available(ch);
  const count = (xs: string[]) => xs.reduce<Record<string, number>>((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
  const g = count(sb.scenes.map((s) => groundOf(s, sb)));
  const comps = count(sb.scenes.map((s) => s.component));
  const names = (k: LibraryItem['kind']) => items.filter((i) => i.kind === k).map((i) => i.name);
  const pick = (k: LibraryItem['kind'], used: Record<string, number>) => Object.fromEntries(Object.entries(used).filter(([n]) => names(k).includes(n)));
  // Media components also count when a layout draws them (a MediaSplit with a .gif uses Gif) and when any prop names a file.
  const refs = sb.scenes.map((s) => ({s, refs: mediaRefs({scenes: [s]})}));
  const mediaUsed = pick('media', comps);
  for (const {refs: r} of refs) for (const x of r) {
    const k = /\.gif$/i.test(x.path) ? 'Gif' : /\.(mp4|mov|webm)$/i.test(x.path) ? 'Broll' : null;
    if (k && !mediaUsed[k]) mediaUsed[k] = 0;
    if (k) mediaUsed[k] += 1;
  }
  if (refs.some((r) => r.refs.some((x) => /\.(jpe?g|png|webp|avif)$/i.test(x.path))) && !mediaUsed.Photo && !mediaUsed.Cutout) mediaUsed.Photo = 0;
  const secs = [...new Set(sb.scenes.map(sectionOf))];
  const withMedia = new Set(refs.filter((r) => r.refs.length).map((r) => sectionOf(r.s)));
  const gu = pick('ground', g), lu = pick('layout', comps);
  const usedN = Object.keys(gu).length + Object.keys(lu).length + Object.keys(mediaUsed).length;
  return {
    scenes: sb.scenes.length,
    grounds: {used: gu, unused: names('ground').filter((n) => !(n in gu))},
    layouts: {used: lu, unused: names('layout').filter((n) => !(n in lu))},
    media: {used: mediaUsed, unused: names('media').filter((n) => !(n in mediaUsed)), scenesWithMedia: refs.filter((r) => r.refs.length).length, files: new Set(refs.flatMap((r) => r.refs.map((x) => x.path))).size},
    sectionsWithoutMedia: secs.filter((s) => !withMedia.has(s)),
    coverage: items.length ? Math.round((usedN / items.length) * 100) / 100 : 0,
  };
}

export const describeUsage = (u: LibraryUsage) => {
  const fmt = (m: Record<string, number>) => Object.entries(m).map(([k, n]) => `${k} ${n}`).join(', ') || 'none';
  return [
    `library: ${Math.round(u.coverage * 100)}% of the kit used, ${u.scenes} scenes`,
    `grounds  ${fmt(u.grounds.used)}${u.grounds.unused.length ? `  · unused: ${u.grounds.unused.join(', ')}` : ''}`,
    `layouts  ${fmt(u.layouts.used)}${u.layouts.unused.length ? `  · unused: ${u.layouts.unused.join(', ')}` : ''}`,
    `media    ${fmt(u.media.used)} · ${u.media.scenesWithMedia} scenes, ${u.media.files} files${u.media.unused.length ? `  · unused: ${u.media.unused.join(', ')}` : ''}`,
    ...(u.sectionsWithoutMedia.length ? [`sections without real media: ${u.sectionsWithoutMedia.join(', ')}`] : []),
  ].join('\n');
};
