/** Typed client for the vp studio server (cli/studio/). Every write sends x-vp-studio, which the server requires. */
import type {PanelView} from '../../src/studio/extension';
import type {Idea, ScoutRun} from '../../src/ideas/ideas';
import type {AiKeyInfo, DictationEngine, Upload, ImagesBoard, SeriesSummary, StorageInfo, StyleDetail, StyleSuggestions, ShotStyles, StyleSummary, Template, FormatCard, LibraryView, VideoSetup, Shelf, TemplateSummary, VideoName} from '../../src/studio/api-types';
import type {YouTubeAccount, ChannelDraft, PanelRef, Analytics, ChannelProfile, ChannelSettings, InboxView, LessonLevel, QualityCheck, ChatState, KeyStatus, Models, NewChannel, RemoteInfo, SetupInfo, StepDetail, ToolJob, VideoView, WorkspaceInfo, StudioInfo, NotifyView} from '../../src/studio/api-types';

import type {LiveVideo, ReleaseRow, Thread, TodoItem, Chapter, VideoEdits, Reach, ToDo, ToDoSection, Suggestions, Suggestion} from '../../src/youtube/manage';
export type {ToDo, ToDoSection, Suggestions, Suggestion};

export class ApiError extends Error {}
export type Quota = {day: string; units: number; uploads: number; left: {units: number; uploads: number}; limit: number};
export type YtUpload = {lang: string; videoId: string; studio: string; live?: LiveVideo; state: {privacy: string; publishAt?: string; publishedAt?: string; stale?: boolean};
  differences?: {field: string; youtube: string; studio: string}[]; captions: Record<string, string>; localized: Record<string, {at: string}>; todo: TodoItem[]; thumbnailSet?: string};
export type YtVideoTab = {slug: string; connected: boolean; error?: string; quota: Quota; categories: {id: string; name: string}[]; uploads: YtUpload[];
  pack: {title: string; description: string; tags: string[]} | null; languages: {lang: string; base: boolean; title?: string; description?: string; subtitles: boolean; render: boolean; dub?: string}[]; thumbnails: string[]};
export type YtListed = LiveVideo & {studio?: {slug: string; shortId?: string}; seconds?: number};
export type YtPlaylist = {id: string; title: string; description: string; privacy: string; count: number; thumbnail?: string};
export type YtItem = {id: string; videoId: string; title: string; position: number; privacy?: string; thumbnail?: string};
export type YtChannel = {id: string; title: string; handle?: string; description: string; keywords: string; country: string; defaultLanguage: string; trailer: string; banner?: string; avatar?: string; subscribers?: number; videos?: number; todo: TodoItem[]; quota: Quota};
export type ShortLinkItem = {videoId: string; slug: string; title: string; full?: {videoId: string; title: string}; state: 'missing' | 'linked' | 'no full video' | 'not found'; description: string; planned?: string; related: string};
export type YtThread = Thread & {videoTitle: string; needsReply: boolean};
export type YtBulk = {done: string[]; failed: {videoId: string; error: string}[]; quota: Quota};
export type {LiveVideo, ReleaseRow, TodoItem, Chapter, VideoEdits, Reach};
const call = async <T>(method: string, url: string, body?: unknown): Promise<T> => {
  const r = await fetch(url, {method, headers: body === undefined ? {'x-vp-studio': '1'} : {'content-type': 'application/json', 'x-vp-studio': '1'}, body: body === undefined ? undefined : JSON.stringify(body)});
  const j = await r.json().catch(() => ({error: `${r.status} ${r.statusText}`}));
  if (!r.ok || j?.error) throw new ApiError(j?.error ?? `${r.status}`);
  return j as T;
};
/** An idea as the studio shows it (src/ideas/ideas.ts), with the text that starts a video from it. */
export type IdeaView = Idea & {start: string};
export type IdeasView = {enabled: boolean; times: string[]; model: string; count: number; ideas: IdeaView[]; last: ScoutRun | null; next: string | null; running: boolean;
  series: {id: string; title: string; next: number; lastAt?: string; dueAt?: string; daysLeft?: number; about?: string}[]};
const enc = encodeURIComponent;
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };
const c = (ch: string) => `/api/channels/${enc(ch)}`;
const v = (ch: string, slug: string) => `${c(ch)}/videos/${enc(slug)}`;

const q = (ch?: string) => (ch ? `?channel=${enc(ch)}` : '');
export type Dictation = {ready: boolean; engine: string; fix?: string; engines: DictationEngine[]};
/** Send a file's bytes; `onProgress` gets 0-1. */
const putFile = <T>(url: string, file: File, onProgress?: (f: number) => void) => {
  const x = new XMLHttpRequest();
  const sent = new Promise<T>((resolve, reject) => {
    x.open('PUT', url);
    x.setRequestHeader('x-vp-studio', '1');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onload = () => { let j: any = {}; try { j = JSON.parse(x.responseText); } catch { /* */ } x.status < 300 && !j.error ? resolve(j) : reject(new ApiError(j.error ?? `${x.status}`)); };
    x.onerror = () => reject(new ApiError('The upload stopped: check the connection to the studio computer'));
    x.onabort = () => reject(new ApiError('Stopped'));
    x.send(file);
  });
  return {sent, stop: () => x.abort()};
};

export const api = {
  workspace: () => call<WorkspaceInfo>('GET', '/api/workspace'),
  backUpNow: () => call<{ok: boolean}>('POST', '/api/backup', {}),
  studio: () => call<StudioInfo>('GET', '/api/studio'),
  library: (ch?: string) => call<LibraryView>('GET', `/api/library${ch ? `?channel=${encodeURIComponent(ch)}` : ''}`),
  formats: () => call<{formats: FormatCard[]}>('GET', '/api/library/formats'),
  voiceFile: (ch: string, id: string) => `/api/channels/${encodeURIComponent(ch)}/voice/${encodeURIComponent(id)}`,
  videoSetup: (ch: string, slug: string) => call<VideoSetup>('GET', `${v(ch, slug)}/setup`),
  /** What this video is made with: single choices (null = ask me), or another template (null = none). */
  changeSetup: (ch: string, slug: string, change: {choices?: Record<string, string | null>; template?: string | null}) => call<VideoSetup>('PUT', `${v(ch, slug)}/setup`, change),
  /** Save a set-up as a template: `template` = the one it started from, `choices` = what is different. */
  saveSetup: (ch: string, slug: string, o: {title: string; template?: string; choices?: Record<string, string>}) => call<TemplateSummary>('POST', `${v(ch, slug)}/setup/template`, o),
  /** Every template, format and style with clips to watch. */
  shelf: () => call<Shelf>('GET', '/api/library/shelf'),
  suggestSetup: (ch: string, slug: string) => call<VideoSetup>('POST', `${v(ch, slug)}/setup/fit`, {}),
  templates: () => call<{templates: TemplateSummary[]}>('GET', '/api/templates'),
  template: (id: string) => call<Template>('GET', `/api/templates/${encodeURIComponent(id)}`),
  saveTemplate: (id: string, text: string) => call<Template>('PUT', `/api/templates/${encodeURIComponent(id)}`, {text}),
  newTemplate: (text: string, video?: {channel: string; slug: string}) => call<Template>('POST', '/api/templates', {text, video}),
  draftTemplate: (o: {video?: {channel: string; slug: string}; example?: {channel: string; style: string}}) => call<{text: string}>('POST', '/api/templates/draft', o),
  talkTemplate: (messages: {role: 'you' | 'claude'; text: string}[], base?: {template?: string; channel?: string; style?: string}) => call<{reply: string; template?: string}>('POST', '/api/templates/talk', {messages, ...base}),
  styles: () => call<{styles: StyleSummary[]}>('GET', '/api/styles'),
  style: (id: string) => call<StyleDetail>('GET', `/api/styles/${encodeURIComponent(id)}`),
  suggestStyles: (topic: string) => call<StyleSuggestions>('POST', '/api/styles/suggest', {topic}),
  styleFile: (id: string, p: string) => `/api/styles/${encodeURIComponent(id)}/file?p=${encodeURIComponent(p)}`,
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
  notify: () => call<NotifyView>('GET', '/api/notify'),
  notifyDevice: (subscription: PushSubscriptionJSON, name: string) => call<{id: string}>('POST', '/api/notify/device', {subscription, name}),
  notifyOff: (id: string) => call<{ok: boolean}>('POST', '/api/notify/off', {id}),
  notifyTest: (id: string) => call<{ok: boolean}>('POST', '/api/notify/test', {id}),
  notifyHere: (channel: string, slug: string) => call<{ok: boolean}>('POST', '/api/notify/here', {channel, slug}),
  createChannel: (body: NewChannel) => call<{id: string; dir: string; git: boolean}>('POST', '/api/channels', body),
  channelDraft: (brief: string) => call<{draft: ChannelDraft}>('POST', '/api/channel-draft', {brief}),
  instructionsDraft: (ch: string, ask?: string) => call<{text: string; sources: {brief: boolean; youtube: boolean; styles: string[]}}>('POST', `${c(ch)}/instructions-draft`, {ask}),
  studyVideo: (ch: string, url: string, id?: string) => call<{ok: boolean; job: ToolJob}>('POST', `${c(ch)}/style`, {url, id}),
  /** An example video from this device; `onProgress` gets 0-1 while it uploads. */
  uploadStyleVideo: (ch: string, file: File, onProgress?: (f: number) => void, id?: string) =>
    putFile<{ok: boolean; job: ToolJob}>(`${c(ch)}/style-upload?name=${enc(file.name)}${id ? `&id=${enc(id)}` : ''}`, file, onProgress).sent,
  /** A file for the next chat message; it waits on the studio computer until the message goes. */
  upload: (ch: string, file: File, onProgress: (f: number) => void) => putFile<Upload>(`${c(ch)}/uploads?name=${enc(file.name)}`, file, onProgress),
  dropUpload: (ch: string, id: string) => call<{ok: boolean}>('DELETE', `${c(ch)}/uploads/${enc(id)}`),
  dictation: (ch?: string) => call<Dictation>('GET', `/api/dictation${q(ch)}`),
  dictationDo: (what: 'choose' | 'download', id: string, ch?: string) => call<Dictation>('POST', `/api/dictation/${what}${q(ch)}`, {id}),
  readYoutubeChannel: (ch: string) => call<{ok: boolean; job: ToolJob}>('POST', `${c(ch)}/style`, {youtube: true}),
  settings: (ch: string) => call<ChannelSettings>('GET', `${c(ch)}/settings`),
  saveProfile: (ch: string, p: ChannelProfile) => call<{profile: ChannelProfile}>('PUT', `${c(ch)}/profile`, p),
  youtubeLogin: (ch: string, change = false) => call<{url: string}>('POST', `${c(ch)}/youtube-login`, {change}),
  youtubeSignOut: (ch: string) => call<{ok: true}>('DELETE', `${c(ch)}/youtube-login`),
  youtubeAccount: (ch: string) => call<YouTubeAccount>('GET', `${c(ch)}/youtube-account`),
  youtubeFinish: (ch: string, url: string) => call<YouTubeAccount>('POST', `${c(ch)}/youtube-finish`, {url}),
  youtubeClient: (ch: string, json: string) => call<{ok: true}>('PUT', `${c(ch)}/youtube-client`, {json}),
  saveModels: (ch: string, m: Models) => call<{models: Models}>('PUT', `${c(ch)}/models`, m),
  testModel: (ch: string, value: string) => call<{ok: boolean; seconds: number; answer?: string; error?: string}>('POST', `${c(ch)}/models/test`, {value}),
  takeOver: (ch: string, slug: string, message: string, lead: string) => call<ChatState>('POST', `${v(ch, slug)}/chat/take-over`, {message, lead}),
  setLead: (ch: string, slug: string, lead: string) => call<ChatState>('POST', `${v(ch, slug)}/chat/lead`, {lead}),
  saveInstructions: (ch: string, text: string) => call<{ok: boolean}>('PUT', `${c(ch)}/instructions`, {text}),
  setKey: (ch: string, name: string, value: string) => call<{keys: KeyStatus[]}>('PUT', `${c(ch)}/keys/${enc(name)}`, {value}),
  analytics: (ch: string, video?: string) => call<Analytics>('GET', `${c(ch)}/analytics${video ? `?video=${enc(video)}` : ''}`),
  bench: (ch: string) => call<{suites: QualityCheck[]}>('GET', `${c(ch)}/bench`),
  runBench: (ch: string) => call<{job: ToolJob}>('POST', `${c(ch)}/bench`, {}),
  acceptBench: (ch: string, suite: string, batch: string) => call<{suites: QualityCheck[]}>('POST', `${c(ch)}/bench/${enc(suite)}/accept`, {batch}),
  inbox: (ch: string) => call<InboxView>('GET', `${c(ch)}/inbox`),
  inboxRequest: (ch: string, id: string, action: 'approve' | 'decline' | 'again', level?: LessonLevel) => call<InboxView | {job: ToolJob}>('POST', `${c(ch)}/inbox/requests/${enc(id)}`, {action, ...(level ? {level} : {})}),
  retireLesson: (ch: string, id: string) => call<InboxView>('POST', `${c(ch)}/inbox/lessons/${enc(id)}`, {action: 'retire'}),
  ideas: (ch: string) => call<IdeasView>('GET', `${c(ch)}/ideas`),
  scoutIdeas: (ch: string) => call<IdeasView>('POST', `${c(ch)}/ideas/scout`, {}),
  ideaAction: (ch: string, id: string, action: 'save' | 'unsave' | 'drop' | 'restore', reason?: string) => call<IdeasView>('POST', `${c(ch)}/ideas/${enc(id)}`, {action, ...(reason ? {reason} : {})}),
  talkIdea: (ch: string, id: string, text: string) => call<{reply: string; changed: boolean; idea: IdeaView}>('POST', `${c(ch)}/ideas/${enc(id)}/talk`, {text}),
  newVideo: (ch: string, text: string, instructions?: string, name?: {title: string; slug: string; series?: string; episode?: number; template?: string; choices?: Record<string, string | null>; idea?: string; lead?: string; files?: string[]}) => call<{slug: string; warning?: string}>('POST', `${c(ch)}/videos`, {text, instructions, ...name, tz: tz()}),
  nameVideo: (ch: string, text: string, instructions?: string, series?: string) => call<VideoName>('POST', `${c(ch)}/video-name`, {text, instructions, series}),
  series: (ch: string) => call<{series: SeriesSummary[]}>('GET', `${c(ch)}/series`),
  newSeries: (ch: string, title: string) => call<SeriesSummary>('POST', `${c(ch)}/series`, {title}),
  video: (ch: string, slug: string) => call<VideoView>('GET', v(ch, slug)),
  sendQueued: (ch: string, slug: string, id: string) => call<ChatState>('POST', `${v(ch, slug)}/chat/queued/${enc(id)}/send`, {}),
  dropQueued: (ch: string, slug: string, id: string) => call<ChatState>('DELETE', `${v(ch, slug)}/chat/queued/${enc(id)}`),
  chat: (ch: string, slug: string, text: string, about?: string, files?: string[]) => call<ChatState>('POST', `${v(ch, slug)}/chat`, {text, about, files, tz: tz()}),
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
  /** Drop an idea (hidden from home and the library, files kept) or restore it (on: false). */
  /** Mark a video done by hand, or undo it (on: false). */
  markDone: (ch: string, slug: string, on: boolean) => call<{ok: boolean}>('POST', `${v(ch, slug)}/done`, {on}),
  drop: (ch: string, slug: string, on: boolean, reason?: string) => call<{ok: boolean}>('POST', `${v(ch, slug)}/drop`, {on, ...(reason ? {reason} : {})}),
  keepStep: (ch: string, slug: string, step: string) => call<{ok: boolean}>('POST', `${v(ch, slug)}/steps/${enc(step)}/keep`, {}),
  redoStep: (ch: string, slug: string, step: string) => call<ChatState>('POST', `${v(ch, slug)}/steps/${enc(step)}/redo`, {}),
  shotStyles: (ch: string, slug: string) => call<ShotStyles>('GET', `${v(ch, slug)}/shot-styles`),
  /** check: what the picks would do, nothing saved. */
  setShotStyles: (ch: string, slug: string, changes: Record<string, string | null>, check?: boolean) => call<ShotStyles>('POST', `${v(ch, slug)}/shot-styles`, {changes, ...(check ? {check} : {})}),
  retryJob: (ch: string, id: string) => call<{ok: boolean; job: ToolJob}>('POST', `${c(ch)}/jobs/${enc(id)}/retry`, {}),
  stopJob: (id: string) => call<{ok: boolean}>('POST', `/api/jobs/${enc(id)}/stop`, {}),
  yt: {
    quota: (ch: string) => call<Quota>('GET', `${c(ch)}/youtube/quota`),
    todo: (ch: string) => call<YtToDo>('GET', `${c(ch)}/youtube/todo`),
    todoPrefs: (ch: string, b: {skip?: string; unskipAll?: boolean; section?: ToDoSection; on?: boolean}) => call<{skipped: Record<string, string>; off: ToDoSection[]}>('POST', `${c(ch)}/youtube/todo`, b),
    dashboard: (ch: string) => call<YtDashboard>('GET', `${c(ch)}/youtube/dashboard`),
    suggest: (ch: string) => call<Suggestions>('POST', `${c(ch)}/youtube/suggest`, {}),
    lesson: (ch: string, text: string, slug?: string) => call<{ok: true; file: string}>('POST', `${c(ch)}/youtube/lesson`, {text, ...(slug ? {slug} : {})}),
    pull: (ch: string) => call<{ok: true; job: ToolJob}>('POST', `${c(ch)}/youtube/pull`, {}),
    numbers: (ch: string, slug: string) => call<YtNumbers>('GET', `${v(ch, slug)}/youtube/numbers`),
    releases: (ch: string, live = true) => call<{rows: ReleaseRow[]; error?: string; quota: Quota}>('GET', `${c(ch)}/youtube/releases${live ? '' : '?live=0'}`),
    schedule: (ch: string, items: {videoId: string; publishAt?: string | null; privacy?: 'private' | 'unlisted' | 'public'}[]) =>
      call<{done: {videoId: string; privacy: string; publishAt?: string}[]; failed: {videoId: string; error: string}[]; quota: Quota}>('POST', `${c(ch)}/youtube/schedule`, {items}),
    stagger: (ch: string, start: string, count: number, everyHours: number, firstAfterHours: number) => call<{times: string[]}>('POST', `${c(ch)}/youtube/stagger`, {start, count, everyHours, firstAfterHours}),
    uploads: (ch: string, page?: string) => call<{items: YtListed[]; next?: string; total?: number; quota: Quota}>('GET', `${c(ch)}/youtube/uploads${page ? `?page=${enc(page)}` : ''}`),
    bulk: (ch: string, ids: string[], action: 'private' | 'unlisted' | 'public' | 'playlist' | 'delete', extra: {playlistId?: string; confirm?: string} = {}) => call<YtBulk>('POST', `${c(ch)}/youtube/bulk`, {ids, action, ...extra}),
    playlists: (ch: string) => call<{playlists: YtPlaylist[]; quota: Quota}>('GET', `${c(ch)}/youtube/playlists`),
    newPlaylist: (ch: string, p: {title: string; description: string; privacy: string}) => call<{id: string}>('POST', `${c(ch)}/youtube/playlists`, p),
    savePlaylist: (ch: string, id: string, p: {title: string; description: string; privacy: string}) => call<{ok: true}>('PUT', `${c(ch)}/youtube/playlists/${enc(id)}`, p),
    deletePlaylist: (ch: string, id: string) => call<{ok: true}>('DELETE', `${c(ch)}/youtube/playlists/${enc(id)}?confirm=yes`),
    items: (ch: string, id: string) => call<{items: YtItem[]; quota: Quota}>('GET', `${c(ch)}/youtube/playlists/${enc(id)}/items`),
    addItem: (ch: string, id: string, videoId: string) => call<{id: string}>('POST', `${c(ch)}/youtube/playlists/${enc(id)}/items`, {videoId}),
    moveItem: (ch: string, item: string, playlistId: string, videoId: string, position: number) => call<{ok: true}>('PUT', `${c(ch)}/youtube/playlist-items/${enc(item)}`, {playlistId, videoId, position}),
    removeItem: (ch: string, item: string) => call<{ok: true}>('DELETE', `${c(ch)}/youtube/playlist-items/${enc(item)}`),
    channel: (ch: string) => call<YtChannel>('GET', `${c(ch)}/youtube/channel`),
    saveChannel: (ch: string, b: Partial<Pick<YtChannel, 'description' | 'keywords' | 'country' | 'defaultLanguage' | 'trailer'>>) => call<{ok: true; quota: Quota}>('PUT', `${c(ch)}/youtube/channel`, b),
    image: async (ch: string, what: 'banner' | 'watermark', file: File) => {
      const r = await fetch(`${c(ch)}/youtube/${what}`, {method: 'PUT', headers: {'x-vp-studio': '1', 'content-type': file.type || 'image/png'}, body: file});
      const j = await r.json().catch(() => ({error: `${r.status}`}));
      if (!r.ok || j.error) throw new ApiError(j.error ?? `${r.status}`);
      return j as {ok: true; quota: Quota};
    },
    removeWatermark: (ch: string) => call<{ok: true}>('DELETE', `${c(ch)}/youtube/watermark`),
    comments: (ch: string, o: {status?: string; video?: string; page?: string} = {}) => call<{threads: YtThread[]; next?: string; me: string; quota: Quota}>('GET', `${c(ch)}/youtube/comments?${new URLSearchParams(Object.entries(o).filter(([, x]) => x) as [string, string][])}`),
    shortsLinks: (ch: string) => call<{items: ShortLinkItem[]; cost: {perShort: number}; quota: Quota}>('GET', `${c(ch)}/youtube/shorts-links`),
    addShortsLinks: (ch: string, ids: string[]) => call<{done: string[]; failed: {videoId: string; error: string}[]; quota: Quota}>('POST', `${c(ch)}/youtube/shorts-links`, {ids, confirm: 'yes'}),
    draftReply: (ch: string, b: {text: string; author?: string; videoTitle?: string; videoId?: string; context?: string; previous?: string; change?: string}) => call<{text: string}>('POST', `${c(ch)}/youtube/comments/draft`, b),
    translate: (ch: string, id: string, text: string) => call<{lang: string; name: string; english: string}>('POST', `${c(ch)}/youtube/comments/translate`, {id, text}),
    meaning: (ch: string, text: string) => call<{text: string}>('POST', `${c(ch)}/youtube/comments/meaning`, {text}),
    toLanguage: (ch: string, text: string, comment: string) => call<{text: string}>('POST', `${c(ch)}/youtube/comments/to-language`, {text, comment}),
    editReply: (ch: string, id: string, text: string) => call<{text: string; quota: Quota}>('PUT', `${c(ch)}/youtube/comments/${enc(id)}`, {text}),
    reply: (ch: string, id: string, text: string) => call<{id: string; quota: Quota}>('POST', `${c(ch)}/youtube/comments/${enc(id)}/reply`, {text}),
    moderate: (ch: string, ids: string[], status: 'published' | 'rejected') => call<{ok: true}>('POST', `${c(ch)}/youtube/comments/moderate`, {ids, status}),
    deleteComment: (ch: string, id: string) => call<{ok: true}>('DELETE', `${c(ch)}/youtube/comments/${enc(id)}`),
    live: (ch: string) => call<{videos: {id: string; title: string; privacy: string; publishedAt?: string; stats: {views?: number; likes?: number; comments?: number}}[]; at: string; quota: Quota}>('GET', `${c(ch)}/youtube/live`),
    reach: (ch: string) => call<{job: {id: string; createTime: string; checkedAt?: string} | null; videos: Record<string, Reach>; files: number}>('GET', `${c(ch)}/youtube/reach`),
    fetchReach: (ch: string) => call<{job: {id: string; createTime: string} | null; videos: Record<string, Reach>; files: number; added: number; waiting: boolean}>('POST', `${c(ch)}/youtube/reach`, {}),
    video: (ch: string, slug: string) => call<YtVideoTab>('GET', `${v(ch, slug)}/youtube`),
    save: (ch: string, slug: string, edits: VideoEdits, lang?: string) => call<{live: LiveVideo; quota: Quota}>('PUT', `${v(ch, slug)}/youtube`, {edits, ...(lang ? {lang} : {})}),
    thumbnail: (ch: string, slug: string, file: string, lang?: string) => call<{ok: true}>('POST', `${v(ch, slug)}/youtube/thumbnail`, {file, ...(lang ? {lang} : {})}),
    captions: (ch: string, slug: string) => call<{done: string[]; failed?: {lang: string; error: string}[]; note?: string}>('POST', `${v(ch, slug)}/youtube/captions`, {}),
    translation: (ch: string, slug: string, lang: string, title: string, description: string) => call<{ok: true}>('PUT', `${v(ch, slug)}/youtube/translation`, {lang, title, description}),
    draftTranslation: (ch: string, slug: string, lang: string) => call<{title: string; description: string}>('POST', `${v(ch, slug)}/youtube/translation-draft`, {lang}),
    sendTranslations: (ch: string, slug: string) => call<{done: string[]}>('POST', `${v(ch, slug)}/youtube/translations`, {}),
    chapters: (ch: string, slug: string) => call<{chapters: Chapter[]; description: string}>('POST', `${v(ch, slug)}/youtube/chapters`, {}),
    tick: (ch: string, slug: string, id: string, done: boolean, lang?: string) => call<{ok: true}>('POST', `${v(ch, slug)}/youtube/todo`, {id, done, ...(lang ? {lang} : {})}),
    dub: (ch: string, slug: string, lang: string) => call<{job: ToolJob}>('POST', `${v(ch, slug)}/youtube/dub`, {lang}),
  },
  /** URL of a channel file (images, audio, video: served with Range support). */
  file: (ch: string, path: string, bust?: number | string) => `${c(ch)}/file?path=${enc(path)}${bust ? `&t=${bust}` : ''}`,
};

export type YtToDo = ToDo & {connected: boolean; error?: string; quota: Quota};
export type YtDashVideo = {slug: string; kind: 'video' | 'short'; title: string; videoId: string; lang: string; shortId?: string; privacy?: string; publishAt?: string; publishedAt?: string;
  views?: number; thumbnail?: string; file?: string; impressions?: number; ctr?: number; days?: number; avgViewPct?: number};
export type YtDashboard = {
  totals: {views: number; subscribers?: number; subscribersGained?: number; impressions?: number; ctr?: number; avgViewPct?: number; minutes?: number};
  videos: YtDashVideo[]; live: boolean; reach: {started: string | null; checkedAt: string | null; files: number} | null;
  /** YouTube Analytics views per day (final up to `through`); notCounted = live views Analytics has not counted yet. */
  daily: {days: {day: string; views: number}[]; through: string | null; at: string; notCounted: number} | null; insightsError?: string;
  costs: {month: string; spentUsd: number; claudeUsd: number; lines: {label: string; detail: string; usd: number}[];
    videos: Record<string, {costUsd: number; claudeUsd: number; claudeRuns: number; voiceUsd: number; voiceChars: number; musicUsd: number; images: number; imagesUsd: number; renderMin: number; otherUsd: number}>};
  studio: {slug: string; title: string; costUsd: number; claudeUsd: number}[];
  suggestions?: Suggestions; suggestionsStale: boolean; error?: string; quota: Quota;
};
export type YtNumbers = {slug: string; title: string; day?: number; metrics?: Record<string, number>; retention?: {ratio: number; t: number; watch: number; relative?: number}[];
  traffic?: {source: string; views: number; minutes: number}[]; signals?: {dips?: {at: number; to: number; drop: number; scene?: string}[]; ret30?: number | null; topSource?: string | null};
  reach?: Reach; suggestions: Suggestion[]};
