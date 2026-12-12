/**
 * Studio extensions: how a platform module (render queue, cost ledger, QA checks, Shorts cutter, asset generator,
 * publish + analytics, channel wizard...) shows up in `vp studio` without touching the UI code.
 *
 * An extension adds panels. A panel is DATA, not React: the server calls view() and the app draws the sections
 * with the design-system components it already has (stats, tables, files, markdown, actions). Actions run vp
 * commands through the studio's run queue, so they get live logs, one-at-a-time scheduling and run history for free.
 *
 * Add one: write src/studio/extensions/<id>.ts exporting a StudioExtension, then add it to BUILTIN in
 * src/studio/extensions/index.ts. A workspace can also load its own: workspace.yaml `extensions: [path/to/ext.mjs]`
 * (default export a StudioExtension).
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
};

/** Narrow helper so extension files get type checking without importing types separately. */
export const defineExtension = (e: StudioExtension) => e;
