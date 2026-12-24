/**
 * Shapes the studio server (cli/studio/) sends to the app (studio-ui). Browser-safe: types only.
 * The app is chat-first: one Claude session per video does the work; the owner picks at taste steps.
 */
import type {StepView} from '../explainer/progress';
import type {Style} from '../styles/spec';
import type {StyleAudit} from '../styles/audit';
import type {Choices, Library} from '../templates/choices';
import type {ChannelDefaults, Sources} from '../templates/defaults';
import type {Fit} from '../templates/fit';
export type {ChoiceKey, Choices, Library} from '../templates/choices';
export type {StepView} from '../explainer/progress';

/** One option on a pick card. Paths are relative to the video folder. */
export type PickOption = {id: string; title: string; body?: string; note?: string; recommended?: boolean; image?: string; audio?: string; video?: string;
  /** Voice step: the ElevenLabs voice this option uses (picking it makes the paid full voice). */
  voice?: string;
  /** Voice step: a line of the script (≤ 300 characters) to hear in these voices (picking it makes the paid samples). */
  sample?: {text: string; voices: {id: string; name: string}[]};
  /** Soundtrack step: a brief for a new ElevenLabs Music track (picking it makes the paid track). */
  music?: string;
  /** Shorts step: make the Shorts in shorts/cuts.json now, reading the ones with their own words in the video's voice (paid) or this Mac's free draft voice. */
  shorts?: 'voice' | 'draft';
  /** Format step (start of a video): the video format to use (templates/formats/<id>): picking it sets it up. */
  format?: string;
  /** Review step: picking it approves the video as it is. */
  approve?: boolean;
  /** Audit step: how many loops of blind audit and fixes to run (0 = skip the audit). */
  audit?: number};
export type ShowItem = {path: string; caption?: string; kind?: 'image' | 'video' | 'audio'};
/** Long steps Claude hands to the studio instead of waiting on them in its own shell. */
/** One layer of a shot on the image review board: painted pictures can be repainted; photos, scenes and overlays are shown in place. */
export type BoardLayer = {kind: 'picture' | 'reveal' | 'scene' | 'photo'; path?: string; image?: string; label: string; paintable: boolean; alsoIn?: string[]; earlier?: string[]; job?: {id: string; status: string}};
export type BoardShot = {id: string; n: number; line: string; picture?: string; preview?: string; layers: BoardLayer[]};
/** The Images step's review board: every shot in order with its layers, the composed still, and the owner's approval. */
export type ImagesBoard = {approved: boolean; ready: boolean; previews?: {id: string; status: string}; shots: BoardShot[]};
export type RunTool = 'build' | 'draft' | 'images' | 'shorts' | 'sheet' | 'scenes' | 'end-card' | 'opening' | 'harness';
export const RUN_TOOLS: RunTool[] = ['build', 'draft', 'images', 'shorts', 'sheet', 'scenes', 'end-card', 'opening', 'harness'];
export type ChatBlock =
  | {kind: 'pick'; step?: string; question?: string; options: PickOption[]; picked?: string}
  | {kind: 'show'; items: ShowItem[]}
  /** Claude asks the studio to run a long step as a job (under Running for you); the studio wakes Claude when it ends. */
  | {kind: 'run'; tool: RunTool; only?: string; /** harness: the owner's words for this step. */ note?: string; job?: string; error?: string}
  /** Claude offers the video's cut Shorts for upload; the owner picks which and when, and the click uploads them. */
  | {kind: 'shorts'; ids?: string[]}
  | {kind: 'publish'; title: string; description: string; tags: string[]; thumbnails: string[]; playlist?: string; schedule?: string; sent?: {job: string; at: string; schedule?: string}};
/** One way to turn talking into text, as Settings shows it (src/studio/dictation-engines.ts). */
export type DictationEngine = {id: string; label: string; about: string; chosen: boolean; ready: boolean;
  /** On this computer: the model's size, whether it can be fetched here, how far that is (0-1), why it failed. */
  mb?: number; download?: boolean; downloading?: number; failed?: string;
  /** A paid service: the sound goes there. USD per minute. */
  online?: {company: string; perMinute: number}; fix?: string};

/** A file the owner attached, in the video's uploads/ folder (src/studio/uploads.ts). */
export type ChatFile = {name: string; /** Relative to the video folder. */ path: string; kind: 'video' | 'audio' | 'image' | 'document'; bytes: number;
  seconds?: number; width?: number; height?: number; /** The recording has sound. */ sound?: boolean};
/** The same file before its message is sent. */
export type Upload = Omit<ChatFile, 'path'> & {id: string};

export type ChatMessage = {
  id: string; role: 'you' | 'claude' | 'studio'; at: string; text: string;
  /** The studio job this message reports (a failed one gets a Retry button). */
  job?: string;
  /** A studio divider: the flow went back to an earlier step and starts round N. Cards before it are replaced. */
  round?: number;
  status?: 'thinking' | 'done' | 'failed';
  /** While Claude works: what it is doing now, and the last few things it did. */
  progress?: string; trail?: string[];
  /** When `progress` last changed, and when the answer ended. */
  progressAt?: string; endedAt?: string;
  /** What Claude did while answering: the owner's words, and the command or file behind it (shown on request). */
  log?: {say: string; cmd?: string}[];
  /** The owner's message waits for Claude's current answer; it is sent when that answer ends. */
  queued?: boolean; tz?: string;
  /** Sent while Claude was working: it joined that answer. */
  added?: boolean;
  /** An added message the lead has read: its answer covers it. */
  taken?: boolean;
  files?: ChatFile[];
  blocks?: ChatBlock[];
  /** The owner pointed at a moment of the video ("0:29"). */
  about?: string;
  session?: string; costUsd?: number; model?: string;
  /** Ran on an API key (paid per use), not the owner's plan: the answer shows its cost. */
  billed?: boolean;
  /** The lead's plan ran out here: who can carry on when the owner clicks (`taken`: who did). With `job`, the step that stopped. */
  limit?: {agent: string; others: {lead: string; label: string}[]; taken?: string};
};
/** sessionRoot: the channel folder the session belongs to; a chat copied to another folder starts a new session there. */
/**
 * `lead`: the model value that leads this video ("opus", "codex:gpt-6.2", "agy"). Taken from the channel's Settings when
 * the video's first message goes and kept for the whole video (one session, one agent); before that the owner may pick
 * another. `leadLocked`: the first message went, so it can no longer change, except by the owner's click when its plan ran out.
 */
export type ChatState = {version: 2; slug: string; messages: ChatMessage[]; session?: string; sessionRoot?: string; lead?: string; leadLocked?: boolean};

/** A tool the studio runs itself (paid voice, upload, a build the owner asked for): a one-job platform queue. */
export type ToolJob = {id: string; slug: string; label: string; command: string; status: 'queued' | 'running' | 'done' | 'failed' | 'stopped';
  queuedAt: string; startedAt?: string; endedAt?: string; code?: number | null; log: string[];
  /** Failed or stopped, and the latest run of its step: the owner can run it again as it was. */
  retry?: boolean};

/** One step, as the step panel shows it: what it holds now, and the owner's earlier picks for it. */
export type StepDetail = {id: string; name: string; text?: string; audio?: string; image?: string; video?: string; images?: string[];
  /** The pick that holds now. */
  picked?: string;
  /** Audit step: each round's video, panel score and what Claude changed after it, to compare the loops. */
  rounds?: {round: number; video?: string; overall?: number; fixes?: string; last?: boolean}[];
  videos?: string[];
  versions: {title: string; at: string}[]; from: string[]; feeds: string[]; redoes: string[]};

export type VideoView = {
  slug: string; title: string; steps: StepView[]; chat: ChatState; jobs: ToolJob[]; busy: boolean;
  /** The voice the owner picked, once there is a shot list: Tools can make the full voice again with it. */
  voice?: {name: string; id: string};
  /** Files the app shows, relative to the channel root, when they exist. */
  files: {video?: string; draft?: string; sheet?: string; captions?: string; folder: string};
  /** When each shot starts in the built video ('' = the end card), so a comment at a moment names its shot. */
  shotStarts?: [id: string, start: number][];
  youtube?: {videoId: string; privacy?: string; publishAt?: string; studio: string; done: string[]};
  /** uploaded: the YouTube video id once it is up (url: its YouTube Studio page); sending: its upload is running. */
  shorts: {id: string; title: string; /** About how long it is. */ seconds: number; file?: string; uploaded?: string; url?: string; sending?: boolean}[];
  updated: number;
  /** Why nothing of this video may go to YouTube yet (a voice for testing only), in the owner's words. */
  uploadBlocked?: string;
  /** Marked done by the owner (Tools offers to undo it). */
  markedDone?: {at: string};
  /** The owner dropped this idea: the page offers Restore. */
  dropped?: {at: string; reason?: string};
  /** Module panels for this video (src/<id>/panel.ts). */
  panels?: PanelRef[];
};
export type PanelRef = {ext: string; id: string; title: string; order: number};
/** A video that waits for its owner: `id` is the chat message that asks. answer = the lead said something and asks for nothing. */
export type VideoNeed = {id: string; kind: 'pick' | 'publish' | 'stopped' | 'answer'; text: string};
/** GET /api/notify: the key a browser signs up with, and the devices that get notifications. */
export type NotifyView = {key: string; devices: {id: string; name: string; at: string}[]};
export type VideoSummary = {slug: string; title: string; series?: {id: string; title: string; episode?: number}; updated: number; now?: string; waiting: boolean; published?: boolean; busy: boolean; job?: string; archived?: boolean; template?: string;
  /** It waits for the owner. `unread`: they have not opened the video since. */
  need?: VideoNeed & {unread?: true};
  /** The owner dropped this idea (hidden from home and the library's lists; files kept). `archived` above is renders on a drive. */
  dropped?: {at: string; reason?: string};
  /** Finished: uploaded here (published, at = upload time) or marked done by the owner. The library puts these last. */
  done?: {at?: string; by: 'published' | 'owner'}};
export type ChannelInfo = {id: string; name: string; handle?: string; error?: string; videos: VideoSummary[]};
export type ClaudeInfo = {available: boolean; version?: string; auth?: string; note?: string} | null;
export type WorkspaceInfo = {
  dir: string; channels: ChannelInfo[]; claude: ClaudeInfo;
  client?: {remote: boolean; who?: string; os: string};
  /** The page's script name on the server: another one than the open page's means it is an old version. */
  build?: string;
  /** This computer's disk, where the workspace is. */
  disk?: {free: number; size: number};
  /** The off-site backup failed (error, at), or has not run for two days. Absent when it is fine or not set up. */
  backup?: {error?: string; at?: string; lastOk?: string; running?: boolean};
};
/** The studio server itself (GET /api/studio): Restart and Stop in the header. `launcher` is the always-on page that starts it. */
export type StudioInfo = {pid: number; startedAt: string; port: number; asService: boolean; service: {supported: boolean; installed: boolean}; launcher?: string; canRestart: boolean; working?: string};

/** Settings > Phones and talking (GET /api/remote). `pair` and `qr` for Wi-Fi go only to the studio computer itself. */
export type RemoteInfo =
  | {mode: 'local'; commands: {remote: string; lan: string}}
  | {mode: 'tailscale'; url: string; served: boolean; command?: string; users: string[]; qr: string}
  | {mode: 'lan'; urls: string[]; pair?: string; qr?: string};
export type SetupCheck = {id: string; label: string; ok: boolean; required: boolean; detail?: string; fix?: string; command?: string};
export type SetupInfo = {checks: SetupCheck[]; workspace: string; platformVersion: string};

/** Channel profile: the editable part of channel.yaml (the rest stays as written). */
export type ChannelProfile = {
  name: string; handle?: string; description?: string;
  audience: {country?: string; niche?: string; level?: string};
  languages: string[]; baseLanguage: string;
  voices: Record<string, {provider: string; voice: string; model?: string}>;
  budget: {perRun: number; perMonth: number; spend?: {currency: 'USD' | 'INR'; perMonth?: number; perVideo?: number}};
  youtube: {channelId?: string; privacy: 'private' | 'unlisted'; category?: string; madeForKids?: boolean; containsSyntheticMedia?: boolean};
  banned: string[];
};
export type KeyStatus = {name: string; label: string; provider: string; set: boolean; from?: 'channel' | 'shell'; needed: boolean};
/** Settings' model per job. Any value may name any agent: "opus" (Claude), "codex:gpt-6.2", "agy". `quick` unset = the chat's. */
/** One thing that waits for the owner: a command a lead may not run itself, or a lesson for the channel's memory. */
/** Where a lesson holds: one video, one channel, every channel. Where two disagree, the first of these wins. */
export type LessonLevel = 'video' | 'channel' | 'platform';
export type InboxItem = {id: string; kind: 'command' | 'lesson'; at: string; text: string; paid: boolean; outward: boolean; why?: string; command?: string; quote?: string;
  /** The video whose lead asked. */
  slug?: string;
  /** The level a lesson was proposed for; the owner may take it at another. */
  level?: LessonLevel;
  /** Approved, and it failed: the last thing it said. */
  failed?: string};
export type InboxView = {waiting: InboxItem[]; lessons: {id: string; text: string; source: string; at: string; level: LessonLevel; /** The one video it is about. */ video?: string}[]};
/** Where the harness keeps lessons, approvals and jobs (channel.yaml explainer.harness): local or dynamo:<table>[@region]. */
export type HarnessSettings = {store: string; /** The quality check: started by the owner, or by itself at night when something changed. */ checks: 'ask' | 'night'};
/** One suite of the quality check (`vp harness bench status --json`): its last score, and why it should run again. */
export type QualityCheck = {suite: string; topics: number; due: string[]; at?: string; batch?: string; mean?: number; before?: number; dropped?: boolean; failed?: number};
export type Models = {chat: string; research: string; story: string; critic: string; quick?: string; images: 'codex' | 'agy'; voice?: {id: string; name?: string}; harness?: HarnessSettings;
  /** The channel's main and guest styles (channel.yaml explainer.style); null on save = none. */
  style?: {main?: string; guests: string[]} | null;
  /** What else its new videos start with (channel.yaml explainer.defaults); null on save = the platform's. */
  defaults?: ChannelDefaults | null};
export type ChannelSettings = {id: string; root: string; profile: ChannelProfile; keys: KeyStatus[]; instructions: string; models: Models;
  youtube: {connected: boolean; client?: boolean; clientFile?: string; signedInAt?: string; account?: YouTubeAccount; /** channel.yaml youtube.channelId: the only channel accepted. */ lockedTo?: string}; accounts: {claude: string; codex: string; agy: string};
  /** Example videos studied (style/<id>/style.md), the owner's YouTube channel read, and the brief kept from New channel. */
  style?: {guides: StyleGuideRef[]; youtube: boolean; brief: boolean}};
/** The YouTube channel a sign-in belongs to. */
export type YouTubeAccount = {id: string; title: string; handle?: string; picture?: string};
export type StyleGuideRef = {id: string; title: string; by?: string; url?: string; file: string};
export type ChannelDraft = {name: string; handle?: string; niche: string; level: string; country?: string; instructions: string};
export type NewChannel = {name: string; handle?: string; country?: string; niche?: string; level?: string; languages?: string[]; baseLanguage?: string;
  owner?: string; madeForKids?: boolean; containsSyntheticMedia?: boolean; folder?: string; instructions?: string;
  /** The owner's own description (dictated or typed), kept as brief.md. */
  brief?: string};

/** Analytics: YouTube numbers (from `vp analytics` files) and what each video cost (the ledger). */
export type Analytics = {
  channel: string; sample: boolean;
  totals: {subscribers?: number; subscribersGained?: number; views28d?: number; avgViewPct?: number; spentThisMonthUsd: number; videosThisMonth: number};
  daily: {day: string; views: number}[];
  videos: {slug: string; title: string; views?: number; avgViewPct?: number; costUsd: number; costPer1k?: number; published: boolean}[];
  breakdown: {slug: string; lines: {label: string; detail: string; usd: number}[]} | null;
};

/** A series in the channel (series/<id>/), as the new-video form lists it. */
export type SeriesSummary = {id: string; title: string; code: string; episodes: number; next: number; playlist: boolean};
/** A proposed name for a new video: nothing is written until the owner starts it. */
export type VideoName = {title: string; slug: string; fromClaude: boolean; series?: string; episode?: number};
/** Settings › This computer (GET/PUT /api/storage). */
export type StorageInfo = {
  archive: {dir: string; auto?: boolean; present: boolean; space?: {free: number; size: number}} | null;
  drives: {name: string; path: string; free: number; size: number}[];
  here: {free: number; size: number} | null;
  videos: {channel: string; channelName: string; slug: string; title: string; published: boolean; busy: boolean; here: number; archived?: {dir: string; at: string; files: number; bytes: number}; job?: string}[];
};
/** Templates (workspace level, templates/<id>/template.md). choices: what it decides; shipped: the platform's own, read-only. */
export type TemplateSummary = {id: string; title: string; summary: string; updated: number; previews: string[]; choices: Choices; shipped?: boolean; from?: string;
  /** No previews of its own: its style's poster stands in. */ poster?: {style: string; file: string}};
/** A voice a template or a channel can name. */
export type LibraryVoice = {id: string; name: string; from: 'narrator' | 'channel' | 'catalogue'; lang?: string; about?: string};
/** A format as the Library page shows it. */
export type FormatCard = {id: string; title: string; summary: string; length: [number, number]; wpm: [number, number]; sections: {name: string; share: number}[]};
/** What a template can pick from (GET /api/library, /api/channels/<id>/library adds the channel's voices). */
export type LibraryView = Library & {voices: LibraryVoice[]};
/** A short clip in a style's folder (api.styleFile); `says`: the part of the story it stands for. */
export type Clip = {video: string; poster: string; says?: string};
/** An entry of the picker inside a video: its clips play one after the other, all from the style in `shownIn`. */
export type ShelfItem = {id: string; title: string; summary: string; shownIn?: string; clips: Clip[]};
/** The library with previews (GET /api/library/shelf). `pictures`: a template's own, for one that names no style. */
export type Shelf = {
  templates: (ShelfItem & {choices: Choices; own?: boolean; pictures: string[]})[];
  formats: (ShelfItem & {length: [number, number]; tall: boolean})[];
  styles: (ShelfItem & {bestFor: string[]; images: boolean})[]};
export type Template = TemplateSummary & {text: string};
/** Styles (platform library, templates/styles/<id>/): the studio's Styles gallery. Read-only. */
export type StyleSummary = {id: string; title: string; summary: string; family?: string; bestFor: string[]; needs: string[]; uses: ('video' | 'scene' | 'title')[];
  render: 'scenes' | 'painted' | 'hybrid'; palette: string[]; signatures: {id: string; fits: string}[]; preview?: {video?: string; poster: string}; problems: string[]; broken?: string;
  /** The auditor's score (src/styles/audit.ts) and its first fix. */
  audit?: {score: number; top?: string; look?: number; files?: number; status?: 'draft' | 'ready'}};
/** clips: the library scenes that have a preview clip (templates/styles/<id>/previews/<scene>.mp4). */
export type StyleDetail = StyleSummary & {spec: Style; text: string; clips: string[]; audit?: StyleAudit};
/** The Shots step's style picks. `style` on a shot = a guest; absent = the video's own. `channel`: one of the channel's guests; `images`: it needs painted pictures. */
export type ShotStyles = {base: {id: string; title: string}; shots: {id: string; n: number; line: string; style?: string}[];
  styles: {id: string; title: string; bestFor: string[]; channel: boolean; images: boolean}[]; problems: string[]; advice: string[]; /** Saved, but the lead could not start. */ warning?: string};
/** What a video is made with and who decided each part, and what would suit it (GET/PUT …/videos/<slug>/setup). */
export type VideoSetup = {template?: {id: string; title: string}; choices: Choices; from: Sources; fit?: Fit; /** A suggestion is being worked out. */ fitting?: boolean; /** The last change is being set up; the next one waits. */ settingUp?: boolean};
/** POST /api/styles/suggest {topic}: base styles ranked, the top ones with a reason; guest styles that fit a part of it. */
export type StyleSuggestions = {base: {id: string; score: number; why: string; quality?: number; draft?: boolean}[]; guests: {id: string; need: string; why: string}[]};

/** Settings › Accounts and keys: plan or API key for each AI company (never the key itself). */
export type AiKeyInfo = {id: 'anthropic' | 'openai' | 'google'; label: string; plan: string; console: string; mode: 'plan' | 'key'; keySet: boolean};
