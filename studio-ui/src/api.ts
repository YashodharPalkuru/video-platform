/** Typed client for the vp studio server (cli/studio.ts). Every write sends x-vp-studio, which the server requires. */
import type {ChannelProfile, ChannelSettings, Comment, RemoteInfo, InstallState, ChatState, IssueReport, KeyStatus, NewChannel, PanelRef, RunState, SetupInfo, SkillInfo, VideoState, WorkspaceInfo} from '../../src/studio/api-types';
import type {PanelView} from '../../src/studio/extension';

export class ApiError extends Error {}
/** Who is looking (from /api/workspace): a phone or tablet sees that sessions and terminals open on the studio computer. */
export const viewer = {remote: false};
const call = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
  const r = await fetch(url, {method, headers: body === undefined ? {'x-vp-studio': '1'} : {'content-type': 'application/json', 'x-vp-studio': '1'}, body: body === undefined ? undefined : JSON.stringify(body)});
  const j = await r.json().catch(() => ({error: `${r.status} ${r.statusText}`}));
  if (!r.ok || j?.error) throw new ApiError(j?.error ?? `${r.status}`);
  return j as T;
};
const enc = encodeURIComponent;
/** The owner's time zone: chat answers say times in it. */
const browserTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };
const v = (ch: string, slug: string) => `/api/channels/${enc(ch)}/videos/${enc(slug)}`;

const c = (ch: string) => `/api/channels/${enc(ch)}`;
export const api = {
  workspace: () => call<WorkspaceInfo>('GET', '/api/workspace'),
  setup: (fresh?: boolean) => call<SetupInfo>('GET', `/api/setup${fresh ? '?fresh=1' : ''}`),
  remote: () => call<RemoteInfo>('GET', '/api/remote'),
  skills: (ch?: string) => call<{skills: SkillInfo[]}>('GET', `/api/skills${ch ? `?channel=${enc(ch)}` : ''}`),
  createChannel: (body: NewChannel) => call<{id: string; dir: string; git: boolean}>('POST', '/api/channels', body),
  settings: (ch: string) => call<ChannelSettings>('GET', `${c(ch)}/settings`),
  saveProfile: (ch: string, p: ChannelProfile) => call<{profile: ChannelProfile}>('PUT', `${c(ch)}/profile`, p),
  setKey: (ch: string, name: string, value: string) => call<{keys: KeyStatus[]}>('PUT', `${c(ch)}/keys/${enc(name)}`, {value}),
  install: (ch: string) => call<InstallState>('POST', `${c(ch)}/install`, {}),
  installState: (ch: string) => call<InstallState | null>('GET', `${c(ch)}/install`),
  saveRule: (ch: string, path: string, text: string) => call<{ok: boolean}>('PUT', `${c(ch)}/rules?path=${enc(path)}`, {text}),
  newVideo: (ch: string, body: {title: string; slug?: string; idea?: string; languages?: string[]}) => call<{slug: string}>('POST', `/api/channels/${enc(ch)}/videos`, body),
  video: (ch: string, slug: string) => call<VideoState>('GET', v(ch, slug)),
  setLanguages: (ch: string, slug: string, languages: string[]) => call<{languages: string[]; video: VideoState}>('POST', `${v(ch, slug)}/languages`, {languages}),
  decide: (ch: string, slug: string, kind: 'step' | 'scene', id: string, status: 'approved' | 'changes' | null, note?: string) =>
    call<{video: VideoState; gate?: {ok: boolean; message: string}}>('POST', `${v(ch, slug)}/decision`, {kind, id, status, note}),
  swapShot: (ch: string, slug: string, scene: string, file: string) => call<{ok: boolean; replaced: number}>('POST', `${v(ch, slug)}/shots`, {scene, file}),
  comment: (ch: string, slug: string, c: Partial<Comment> & {text: string}) => call<{comment: Comment}>('POST', `${v(ch, slug)}/comments`, c),
  setComment: (ch: string, slug: string, id: string, status: Comment['status']) => call<{comment: Comment}>('PATCH', `${v(ch, slug)}/comments/${enc(id)}`, {status}),
  run: (ch: string, slug: string, body: {step?: string; langs?: string[]; action?: {ext: string; panel: string; id: string}; extra?: Record<string, unknown>}) =>
    call<{run: RunState}>('POST', `${v(ch, slug)}/runs`, body),
  runStage: (ch: string, slug: string, stage: string) => call<{started: number; video: VideoState}>('POST', `${v(ch, slug)}/stage/${enc(stage)}`, {}),
  autopilot: (ch: string, slug: string, cmd: 'start' | 'pause' | 'resume' | 'stop' | 'restart') => call<{video: VideoState}>('POST', `${v(ch, slug)}/autopilot/${cmd}`, {}),
  chat: (ch: string, slug: string, text: string, about?: string) => call<ChatState>('POST', `${v(ch, slug)}/chat`, {text, about, tz: browserTz()}),
  chatStop: (ch: string, slug: string) => call<{ok: boolean}>('POST', `${v(ch, slug)}/chat/stop`, {}),
  chatAct: (ch: string, slug: string, message: string, index: number, approve: boolean) => call<ChatState>('POST', `${v(ch, slug)}/chat/act`, {message, index, approve}),
  report: (ch: string, slug: string, o: {step?: string; run?: string}) => call<IssueReport>('GET', `${v(ch, slug)}/report?${new URLSearchParams(Object.entries(o).filter(([, x]) => x) as [string, string][])}`),
  openSession: (session: string, where: 'desktop' | 'terminal', channel?: string) => call<{ok: boolean; message: string}>('POST', '/api/open-session', {session, where, channel}),
  studioChat: () => call<ChatState>('GET', '/api/studio/chat'),
  studioAsk: (text: string) => call<ChatState>('POST', '/api/studio/chat', {text, tz: browserTz()}),
  studioStop: () => call<{ok: boolean}>('POST', '/api/studio/chat/stop', {}),
  studioAct: (message: string, index: number, approve: boolean) => call<ChatState>('POST', '/api/studio/chat/act', {message, index, approve}),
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
