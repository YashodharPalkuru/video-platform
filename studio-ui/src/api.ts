/** Typed client for the vp studio server (cli/studio.ts). Every write sends x-vp-studio, which the server requires. */
import type {Comment, PanelRef, RunState, VideoState, WorkspaceInfo} from '../../src/studio/api-types';
import type {PanelView} from '../../src/studio/extension';

export class ApiError extends Error {}
const call = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
  const r = await fetch(url, {method, headers: body === undefined ? {'x-vp-studio': '1'} : {'content-type': 'application/json', 'x-vp-studio': '1'}, body: body === undefined ? undefined : JSON.stringify(body)});
  const j = await r.json().catch(() => ({error: `${r.status} ${r.statusText}`}));
  if (!r.ok || j.error) throw new ApiError(j.error ?? `${r.status}`);
  return j as T;
};
const enc = encodeURIComponent;
const v = (ch: string, slug: string) => `/api/channels/${enc(ch)}/videos/${enc(slug)}`;

export const api = {
  workspace: () => call<WorkspaceInfo>('GET', '/api/workspace'),
  newVideo: (ch: string, body: {title: string; slug?: string; idea?: string}) => call<{slug: string}>('POST', `/api/channels/${enc(ch)}/videos`, body),
  video: (ch: string, slug: string) => call<VideoState>('GET', v(ch, slug)),
  decide: (ch: string, slug: string, kind: 'step' | 'scene', id: string, status: 'approved' | 'changes' | null, note?: string) =>
    call<{video: VideoState; gate?: {ok: boolean; message: string}}>('POST', `${v(ch, slug)}/decision`, {kind, id, status, note}),
  comment: (ch: string, slug: string, c: Partial<Comment> & {text: string}) => call<{comment: Comment}>('POST', `${v(ch, slug)}/comments`, c),
  setComment: (ch: string, slug: string, id: string, status: Comment['status']) => call<{comment: Comment}>('PATCH', `${v(ch, slug)}/comments/${enc(id)}`, {status}),
  run: (ch: string, slug: string, body: {step?: string; langs?: string[]; action?: {ext: string; panel: string; id: string}; extra?: Record<string, unknown>}) =>
    call<{run: RunState}>('POST', `${v(ch, slug)}/runs`, body),
  stopRun: (id: string) => call<{ok: boolean}>('POST', `/api/runs/${enc(id)}/stop`, {}),
  panel: (ch: string, p: PanelRef, slug?: string) => call<PanelView>('GET', slug ? `${v(ch, slug)}/panels/${enc(p.ext)}/${enc(p.id)}` : `/api/channels/${enc(ch)}/panels/${enc(p.ext)}/${enc(p.id)}`),
  /** URL of a channel file (images, audio, video: served with Range support). */
  file: (ch: string, path: string, bust?: number | string) => `/api/channels/${enc(ch)}/file?path=${enc(path)}${bust ? `&t=${bust}` : ''}`,
  text: async (ch: string, path: string) => {
    const r = await fetch(api.file(ch, path, Date.now()));
    if (!r.ok) throw new ApiError(`${path}: ${r.status}`);
    return r.text();
  },
};
