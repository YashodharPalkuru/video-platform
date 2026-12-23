/**
 * Style control: which style each shot is drawn in, seen and changed by the owner (the Shots step in the studio).
 * A shot follows the video's style unless it names a guest. Changing one only writes `style` in shots.json; the lead
 * then reworks that shot's picture or scene. Browser-safe.
 */
import {guestProblems} from '../styles/guests';
import {styleIdOf} from '../styles/aliases';
import type {Format, Style} from '../styles/spec';
import type {ShotStyles} from './api-types';

type Shot = {id: string; line: string; style?: string; intent?: string; library?: {scene: string}; [k: string]: unknown};
/** channel.yaml explainer.style: the style new videos start in and the guests the channel's shots may borrow. */
export type ChannelStyle = {main?: string; guests: string[]};
/** Shot id → style id, or null for the video's own style. */
export type ShotStyleChanges = Record<string, string | null>;

const libraryStyle = (s: Shot) => (s.library ? styleIdOf(s.library.scene.split('/')[0]) : undefined);
/** The style a shot is drawn in when it is not the video's. */
const guestOf = (s: Shot, base: string) => { const st = s.style ? styleIdOf(s.style) : libraryStyle(s); return st && st !== base ? st : undefined; };

/** Put the owner's picks on the shots. Throws when a shot or a style does not exist or cannot carry a single shot. */
export const applyShotStyles = <T extends Shot>(shots: T[], base: string, changes: ShotStyleChanges, styles: Map<string, Style>): {shots: T[]; changed: {id: string; from?: string; to?: string}[]} => {
  base = styleIdOf(base);
  for (const id of Object.keys(changes)) if (!shots.some((s) => s.id === id)) throw new Error(`no shot ${id}`);
  const changed: {id: string; from?: string; to?: string}[] = [];
  const out = shots.map((s) => {
    if (!Object.hasOwn(changes, s.id)) return s;
    const pick = changes[s.id], to = pick && styleIdOf(pick) !== base ? styleIdOf(pick) : undefined, from = guestOf(s, base);
    if (to) {
      const st = styles.get(to);
      if (!st) throw new Error(`no style ${to}`);
      if (!st.uses.includes('scene') && !st.uses.includes('title')) throw new Error(`${st.title} is made for whole videos, not for one shot`);
    }
    if (from === to) return s;
    changed.push({id: s.id, ...(from ? {from} : {}), ...(to ? {to} : {})});
    const {style: _, ...rest} = s;
    // Back to the video's style while its library scene is still another style's: name it, so the check holds the lead to it.
    const name = to ?? (libraryStyle(s) && libraryStyle(s) !== base ? base : undefined);
    return (name ? {...rest, style: name} : rest) as T;
  });
  return {shots: out, changed};
};

/** What the Shots step shows: every shot's style, the styles on offer (the channel's guests first), and what the checks say. */
export const shotStylesView = (o: {shots: Shot[]; base: string; styles: Style[]; channel?: ChannelStyle; format?: Pick<Format, 'guests'>; /** The video kit is not installed in the channel. */ noKit?: boolean; times?: Map<string, readonly [number, number]>}): ShotStyles => {
  const base = styleIdOf(o.base), allowed = (o.channel?.guests ?? []).map(styleIdOf);
  const byId = new Map(o.styles.map((s) => [s.id, s]));
  const offer = o.styles.filter((s) => s.id !== base && (s.uses.includes('scene') || s.uses.includes('title')))
    .map((s) => ({id: s.id, title: s.title, bestFor: s.bestFor.slice(0, 2), channel: allowed.includes(s.id), images: s.render !== 'scenes'}))
    .sort((a, b) => Number(b.channel) - Number(a.channel) || a.title.localeCompare(b.title));
  const g = guestProblems({shots: o.shots as Parameters<typeof guestProblems>[0]['shots'], base, styles: byId, format: o.format, times: o.times ?? new Map(), allowed});
  // The owner reads titles, not ids.
  const named = (t: string) => t.replace(/[a-z][a-z0-9-]*/g, (x) => byId.get(x)?.title ?? x);
  // Said here, not when the render stops: these styles are drawn by the kit, which only the owner can install.
  const drawn = [...new Set(o.shots.map((s) => guestOf(s, base)))].filter((x) => x && byId.get(x) && byId.get(x)!.render !== 'painted').map((x) => byId.get(x!)!.title);
  const kit = o.noKit && drawn.length ? [`${drawn.join(', ')} cannot be drawn in this channel yet: the video kit is not installed. Run "vp scenes setup --kit" in the channel folder first.`] : [];
  return {base: {id: base, title: byId.get(base)?.title ?? base}, styles: offer, problems: g.problems.map(named), advice: [...kit, ...g.advice.map(named)],
    shots: o.shots.map((s, i) => { const st = guestOf(s, base); return {id: s.id, n: i + 1, line: s.line, ...(st ? {style: st} : {})}; })};
};

/** What the lead is told after the owner changed shot styles. */
export const shotStylesMessage = (changed: {id: string; from?: string; to?: string}[], base: string, styles: Map<string, Style>) => {
  const t = (id?: string) => { const x = id ?? styleIdOf(base); return styles.get(x)?.title ?? x; };
  return `I picked the style of ${changed.length === 1 ? 'a shot' : `${changed.length} shots`} (already in shots.json):\n${changed.map((c) => `- ${c.id}: ${t(c.to)} (was ${t(c.from)})`).join('\n')}\n`
    + 'Rework only these shots so they fit their new style: the picture, the library scene or scene (a new scene gets a new name, a new image a new file name, so nothing old is reused). Keep the words, the other shots and the styles I picked. Run the check, then tell me in a line what has to be painted or rendered again.';
};
