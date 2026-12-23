/** Panels that modules and the workspace's own extensions add to a video or a channel. */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {MODULES} from '../../src/modules.gen';
import type {Channel} from '../../src/schema/channel';
import {extensionProblem, type PanelContext, type StudioExtension} from '../../src/studio/extension';
import {abs} from '../../src/studio/workspace';
import {HttpError} from './http';
import {PLATFORM, WS, WS_DIR} from './workspace';
import {needYoutube} from './youtube-login';

/** Module panels (src/<id>/panel.ts via module.ts `studio`) plus the workspace's own (workspace.yaml extensions). */
const EXTENSIONS: StudioExtension[] = MODULES.flatMap((m) => (m.studio ? [m.studio] : []));

for (const e of WS.extensions ?? []) {
  try {
    const x = (await import(pathToFileURL(abs(WS_DIR, e)).href)).default;
    const bad = extensionProblem(x);
    if (bad) console.warn(`extension ${e} not loaded: ${bad}`); else EXTENSIONS.push(x);
  } catch (err) { console.warn(`extension ${e} not loaded: ${(err as Error).message}`); }
}

/** Video panels that make sense for an explainer (a workspace extension's own panels show only on an old storyboard video). */
const EXPLAINER_PANELS = new Set(['youtube/publish', 'costs/video-costs', 'qa/qa']);
/** A video made in this studio, even before it has a shot list (videos of the removed storyboard pipeline have storyboard.json). */
const studioVideo = (ctx: PanelContext) => !existsSync(join(ctx.root, ctx.channel.paths.videos, ctx.slug!, 'storyboard.json'));

export const panelsFor = (ctx: PanelContext, scope: 'video' | 'channel') =>
  EXTENSIONS.flatMap((x) => x.panels.filter((p) => { try { return p.scope === scope && (!p.when || p.when(ctx)) && (scope === 'channel' || !ctx.slug || !studioVideo(ctx) || EXPLAINER_PANELS.has(`${x.id}/${p.id}`)); } catch { return false; } })
    .map((p) => ({ext: x.id, id: p.id, title: p.title, order: p.order ?? 100}))).sort((a, b) => a.order - b.order);

export const panelView = async (ctx: PanelContext, ext: string, panel: string) => {
  const x = EXTENSIONS.find((e) => e.id === ext);
  if (!x || !x.panels.some((p) => p.id === panel)) throw new HttpError(404, `no panel ${ext}/${panel}`);
  if (ctx.slug && !panelsFor(ctx, 'video').some((p) => p.ext === ext && p.id === panel)) throw new HttpError(404, `panel ${ext}/${panel} is not for this video`);
  return x.view(panel, ctx);
};

/** A panel button runs only the vp args its own panel declares (looked up here, never taken from the request). */
export const panelAction = async (ctx: PanelContext, b: {ext?: unknown; panel?: unknown; id?: unknown}) => {
  const view = await panelView(ctx, String(b.ext), String(b.panel));
  const a = view.sections.flatMap((x) => (x.kind === 'actions' ? x.items : [])).find((x) => x.id === b.id);
  if (!a) throw new HttpError(404, 'no such action');
  if (a.disabled) throw new HttpError(409, a.disabled);
  if (a.vp.includes('--upload')) needYoutube(ctx.channel);
  return {label: a.label, args: a.vp.map((x) => x.replaceAll('{slug}', ctx.slug ?? ''))};
};

/** What a panel is told about where it is shown: a video, or its channel. */
export const panelCtx = (c: {channel: string; root: string; ch: Channel; slug?: string}): PanelContext => ({root: c.root, channel: c.ch, channelId: c.channel, platform: PLATFORM, ...(c.slug ? {slug: c.slug} : {})});
