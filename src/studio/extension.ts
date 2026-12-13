/**
 * Studio extensions: how a platform module (render queue, cost ledger, QA checks, Shorts cutter, asset generator,
 * publish + analytics, channel wizard...) shows up in `vp studio` without touching the UI code.
 *
 * An extension adds panels. A panel is DATA, not React: the server calls view() and the app draws the sections
 * with the design-system components it already has (stats, tables, files, markdown, actions). Actions run vp
 * commands through the studio's run queue, so they get live logs, one-at-a-time scheduling and run history for free.
 *
 * Add one: write the panel next to its module (src/<id>/panel.ts) and set `studio` in src/<id>/module.ts; nothing
 * else changes (see src/platform-module.ts). A workspace can also load its own: workspace.yaml
 * `extensions: [path/to/ext.mjs]` (default export a StudioExtension; checked with isStudioExtension).
 */
import type {Channel} from '../schema/channel';

export type PanelScope = 'video' | 'channel';
export type StudioPanel = {
  id: string;
  title: string;
  /** Design-system icon name (e.g. "play", "file", "image", "zap", "settings"). */
  icon?: string;
  scope: PanelScope;
  /** Position among the tabs (lower first). Built-in tabs use 0-50. */
  order?: number;
  /** Where it shows in a video: a step id ('visuals', 'check') or stage id ('publish'), or 'activity' (the Activity pane).
   * Unset: the video's ⋯ menu. Channel panels: 'library', 'insights' or 'settings' (the channel's left nav). Unset: Insights. */
  at?: string;
  /** Hide the panel when this returns false (e.g. no renders yet). */
  when?: (ctx: PanelContext) => boolean;
};

export type PanelContext = {
  /** Channel repo root (absolute). */
  root: string;
  channel: Channel;
  /** Folder name of the channel in the workspace (used in URLs). */
  channelId: string;
  /** Set for video panels. */
  slug?: string;
  /** Platform repo root (absolute): where cli/vp.mjs lives. */
  platform: string;
};

export type Stat = {label: string; value: string | number; hint?: string};
export type Column = {key: string; label: string; numeric?: boolean};
/** One button. Runs `vp <args...> ` in the channel through the run queue ({slug} is replaced). */
export type PanelAction = {id: string; label: string; vp: string[]; primary?: boolean; /** Ask before running (paid or slow work). */ confirm?: string; disabled?: string};
export type FileRef = {label: string; path: string; kind?: 'image' | 'video' | 'audio' | 'md' | 'json' | 'text'};

export type Section =
  | {kind: 'stats'; title?: string; items: Stat[]}
  | {kind: 'table'; title?: string; caption: string; columns: Column[]; rows: Record<string, string | number | null>[]; empty?: string}
  | {kind: 'files'; title?: string; items: FileRef[]}
  | {kind: 'markdown'; title?: string; text: string}
  | {kind: 'alert'; title?: string; text: string; variant?: 'neutral' | 'error' | 'info'}
  | {kind: 'actions'; title?: string; items: PanelAction[]};

export type PanelView = {sections: Section[]};

export type StudioExtension = {
  id: string;
  /** One line shown in the app's Extensions list. */
  description: string;
  panels: StudioPanel[];
  view: (panelId: string, ctx: PanelContext) => PanelView | Promise<PanelView>;
  /** Extension API it was written for (EXTENSION_API_VERSION). Optional for built-ins. */
  apiVersion?: number;
};

/** Narrow helper so extension files get type checking without importing types separately. */
export const defineExtension = (e: StudioExtension) => e;

/** Extension API version. Bump on a breaking change to the types above; workspace extensions may declare `apiVersion`. */
export const EXTENSION_API_VERSION = 1;
/** Shape check for extensions loaded from a workspace (plain JS, no type checking). Returns what is wrong, or null. */
export const extensionProblem = (x: unknown): string | null => {
  const e = x as Partial<StudioExtension> & {apiVersion?: number};
  if (!e || typeof e !== 'object') return 'no default export';
  if (typeof e.id !== 'string' || !e.id) return 'id missing';
  if (!Array.isArray(e.panels) || e.panels.some((p) => !p || typeof p.id !== 'string' || typeof p.title !== 'string' || (p.scope !== 'video' && p.scope !== 'channel'))) return 'panels must be [{id, title, scope: video|channel}]';
  if (typeof e.view !== 'function') return 'view(panelId, ctx) missing';
  if (e.apiVersion !== undefined && e.apiVersion !== EXTENSION_API_VERSION) return `built for extension API ${e.apiVersion}; this platform has ${EXTENSION_API_VERSION}`;
  return null;
};
