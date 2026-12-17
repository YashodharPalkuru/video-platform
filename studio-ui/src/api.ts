/** Typed client for the vp studio server (cli/studio.ts). Every write sends x-vp-studio, which the server requires. */
import type {PanelView} from '../../src/studio/extension';
import type {AiKeyInfo, ImagesBoard, SeriesSummary, StorageInfo, Template, TemplateSummary, VideoName} from '../../src/studio/api-types';
import type {ChannelDraft, PanelRef, Analytics, ChannelProfile, ChannelSettings, ChatState, KeyStatus, Models, NewChannel, RemoteInfo, SetupInfo, StepDetail, ToolJob, VideoView, WorkspaceInfo, StudioInfo} from '../../src/studio/api-types';

export class ApiError extends Error {}
const call = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
  const r = await fetch(url, {method, headers: body === undefined ? {'x-vp-studio': '1'} : {'content-type': 'application/json', 'x-vp-studio': '1'}, body: body === undefined ? undefined : JSON.stringify(body)});
  const j = await r.json().catch(() => ({error: `${r.status} ${r.statusText}`}));
  if (!r.ok || j?.error) throw new ApiError(j?.error ?? `${r.status}`);
  return j as T;
};
const enc = encodeURIComponent;
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };
const c = (ch: string) => `/api/channels/${enc(ch)}`;
const v = (ch: string, slug: string) => `${c(ch)}/videos/${enc(slug)}`;

export const api = {
  workspace: () => call<WorkspaceInfo>('GET', '/api/workspace'),
  studio: () => call<StudioInfo>('GET', '/api/studio'),
  templates: () => call<{templates: TemplateSummary[]}>('GET', '/api/templates'),
  template: (id: string) => call<Template>('GET', `/api/templates/${encodeURIComponent(id)}`),
  saveTemplate: (id: string, text: string) => call<Template>('PUT', `/api/templates/${encodeURIComponent(id)}`, {text}),
  newTemplate: (text: string, video?: {channel: string; slug: string}) => call<Template>('POST', '/api/templates', {text, video}),
  draftTemplate: (o: {video?: {channel: string; slug: string}; example?: {channel: string; style: string}}) => call<{text: string}>('POST', '/api/templates/draft', o),
  talkTemplate: (messages: {role: 'you' | 'claude'; text: string}[], base?: {template?: string; channel?: string; style?: string}) => call<{reply: string; template?: string}>('POST', '/api/templates/talk', {messages, ...base}),
  templateFile: (id: string, p: string) => `/api/templates/${encodeURIComponent(id)}/file?p=${encodeURIComponent(p)}`,
  storage: () => call<StorageInfo>('GET', '/api/storage'),
  setStorage: (dir: string | null, auto?: boolean) => call<StorageInfo>('PUT', '/api/storage', {dir, auto}),
  archive: (ch: string, slug: string, restore?: boolean) => call<{ok: boolean; job: ToolJob}>('POST', `/api/channels/${encodeURIComponent(ch)}/videos/${encodeURIComponent(slug)}/archive`, {restore}),
  studioAction: (what: 'restart' | 'stop', force?: boolean) => call<{ok: boolean}>('POST', `/api/studio/${what}`, {force}),
  aiKeys: () => call<{providers: AiKeyInfo[]}>('GET', '/api/ai-keys'),
  setAiKey: (id: AiKeyInfo['id'], mode: AiKeyInfo['mode'], key?: string) => call<{providers: AiKeyInfo[]}>('PUT', `/api/ai-keys/${id}`, {mode, ...(key ? {key} : {})}),
  removeAiKey: (id: AiKeyInfo['id']) => call<{providers: AiKeyInfo[]}>('DELETE', `/api/ai-keys/${id}`),
  claudeLogin: () => call<{ok: boolean; signedIn?: boolean; opened?: boolean}>('POST', '/api/claude-login'),
  setup: (fresh?: boolean) => call<SetupInfo>('GET', `/api/setup${fresh ? '?fresh=1' : ''}`),
  remote: () => call<RemoteInfo>('GET', '/api/remote'),
  createChannel: (body: NewChannel) => call<{id: string; dir: string; git: boolean}>('POST', '/api/channels', body),
  channelDraft: (brief: string) => call<{draft: ChannelDraft}>('POST', '/api/channel-draft', {brief}),
  instructionsDraft: (ch: string, ask?: string) => call<{text: string; sources: {brief: boolean; youtube: boolean; styles: string[]}}>('POST', `${c(ch)}/instructions-draft`, {ask}),
  studyVideo: (ch: string, url: string, id?: string) => call<{ok: boolean; job: ToolJob}>('POST', `${c(ch)}/style`, {url, id}),
  /** An example video from this device; `onProgress` gets 0-1 while it uploads. */
  uploadStyleVideo: (ch: string, file: File, onProgress?: (f: number) => void, id?: string) => new Promise<{ok: boolean; job: ToolJob}>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', `${c(ch)}/style-upload?name=${enc(file.name)}${id ? `&id=${enc(id)}` : ''}`);
    x.setRequestHeader('x-vp-studio', '1');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onload = () => { let j: any = {}; try { j = JSON.parse(x.responseText); } catch { /* */ } x.status < 300 && !j.error ? resolve(j) : reject(new ApiError(j.error ?? `${x.status}`)); };
    x.onerror = () => reject(new ApiError('the upload stopped: check the connection to the studio computer'));
    x.send(file);
  }),
  readYoutubeChannel: (ch: string) => call<{ok: boolean; job: ToolJob}>('POST', `${c(ch)}/style`, {youtube: true}),
  settings: (ch: string) => call<ChannelSettings>('GET', `${c(ch)}/settings`),
  saveProfile: (ch: string, p: ChannelProfile) => call<{profile: ChannelProfile}>('PUT', `${c(ch)}/profile`, p),
  youtubeLogin: (ch: string) => call<{url: string}>('POST', `${c(ch)}/youtube-login`),
  youtubeFinish: (ch: string, url: string) => call<{channelTitle: string}>('POST', `${c(ch)}/youtube-finish`, {url}),
  youtubeClient: (ch: string, json: string) => call<{ok: true}>('PUT', `${c(ch)}/youtube-client`, {json}),
  saveModels: (ch: string, m: Models) => call<{models: Models}>('PUT', `${c(ch)}/models`, m),
  saveInstructions: (ch: string, text: string) => call<{ok: boolean}>('PUT', `${c(ch)}/instructions`, {text}),
  setKey: (ch: string, name: string, value: string) => call<{keys: KeyStatus[]}>('PUT', `${c(ch)}/keys/${enc(name)}`, {value}),
  analytics: (ch: string, video?: string) => call<Analytics>('GET', `${c(ch)}/analytics${video ? `?video=${enc(video)}` : ''}`),
  newVideo: (ch: string, text: string, instructions?: string, name?: {title: string; slug: string; series?: string; episode?: number; template?: string}) => call<{slug: string; warning?: string}>('POST', `${c(ch)}/videos`, {text, instructions, ...name, tz: tz()}),
  nameVideo: (ch: string, text: string, instructions?: string, series?: string) => call<VideoName>('POST', `${c(ch)}/video-name`, {text, instructions, series}),
  series: (ch: string) => call<{series: SeriesSummary[]}>('GET', `${c(ch)}/series`),
  newSeries: (ch: string, title: string) => call<SeriesSummary>('POST', `${c(ch)}/series`, {title}),
  video: (ch: string, slug: string) => call<VideoView>('GET', v(ch, slug)),
  sendQueued: (ch: string, slug: string, id: string) => call<ChatState>('POST', `${v(ch, slug)}/chat/queued/${enc(id)}/send`, {}),
  dropQueued: (ch: string, slug: string, id: string) => call<ChatState>('DELETE', `${v(ch, slug)}/chat/queued/${enc(id)}`),
  chat: (ch: string, slug: string, text: string, about?: string) => call<ChatState>('POST', `${v(ch, slug)}/chat`, {text, about, tz: tz()}),
  stop: (ch: string, slug: string) => call<{ok: boolean}>('POST', `${v(ch, slug)}/chat/stop`, {}),
  pick: (ch: string, slug: string, message: string, block: number, option: string) => call<ChatState>('POST', `${v(ch, slug)}/pick`, {message, block, option}),
  publish: (ch: string, slug: string, body: {message: string; block: number; title: string; description: string; tags: string[]; thumbnail?: string; schedule?: string; playlist?: string}) =>
    call<{job: ToolJob}>('POST', `${v(ch, slug)}/publish`, body),
  tool: (ch: string, slug: string, tool: 'build' | 'draft' | 'shorts' | 'short-upload' | 'voice', body: Record<string, unknown> = {}) => call<{job: ToolJob}>('POST', `${v(ch, slug)}/tools/${tool}`, body),
  panels: (ch: string) => call<{panels: PanelRef[]; jobs: ToolJob[]}>('GET', `${c(ch)}/panels`),
  panel: (ch: string, p: {ext: string; id: string}, slug?: string) => call<PanelView>('GET', `${slug ? v(ch, slug) : c(ch)}/panels/${enc(p.ext)}/${enc(p.id)}`),
  panelAction: (ch: string, a: {ext: string; panel: string; id: string}, slug?: string) => call<{job: ToolJob}>('POST', `${slug ? v(ch, slug) : c(ch)}/panel-action`, a),
  imagesBoard: (ch: string, slug: string) => call<ImagesBoard>('GET', `${v(ch, slug)}/images`),
  imagesPreviews: (ch: string, slug: string) => call<{ok: boolean; job: ToolJob}>('POST', `${v(ch, slug)}/images/previews`, {}),
  imagesRedo: (ch: string, slug: string, image: string, note: string) => call<{ok: boolean; job: ToolJob}>('POST', `${v(ch, slug)}/images/redo`, {image, note}),
  imagesApprove: (ch: string, slug: string) => call<{ok: boolean}>('POST', `${v(ch, slug)}/images/approve`, {}),
  stepDetail: (ch: string, slug: string, step: string) => call<StepDetail>('GET', `${v(ch, slug)}/steps/${enc(step)}`),
  redoStep: (ch: string, slug: string, step: string) => call<ChatState>('POST', `${v(ch, slug)}/steps/${enc(step)}/redo`, {}),
  retryJob: (ch: string, id: string) => call<{ok: boolean; job: ToolJob}>('POST', `${c(ch)}/jobs/${enc(id)}/retry`, {}),
  stopJob: (id: string) => call<{ok: boolean}>('POST', `/api/jobs/${enc(id)}/stop`, {}),
  /** URL of a channel file (images, audio, video: served with Range support). */
  file: (ch: string, path: string, bust?: number | string) => `${c(ch)}/file?path=${enc(path)}${bust ? `&t=${bust}` : ''}`,
};
