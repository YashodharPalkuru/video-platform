/**
 * Shapes the studio server sends to the browser app. No runtime code and no Node imports, so the UI (studio-ui/)
 * imports these types directly. The server's own types (state.ts, review.ts) are checked against them.
 */
export type DecisionState = 'none' | 'approved' | 'changes' | 'stale';
export type StepStatus = 'skip' | 'todo' | 'review' | 'approved' | 'changes' | 'stale';
export type OutputKind = 'md' | 'json' | 'claims' | 'storyboard' | 'image' | 'audio' | 'video' | 'text' | 'watch';

export type Decision = {status: 'approved' | 'changes'; at: string; by: string; fingerprint?: string; note?: string};
export type Comment = {
  id: string; at: string; by: string; step?: string; scene?: string; lang?: string; time?: number; file?: string;
  text: string; status: 'open' | 'addressed' | 'resolved'; reply?: string; addressedAt?: string; run?: string;
};
export type OutputFile = {label: string; kind: OutputKind; path: string; lang?: string; mtime: number; size: number};
/** The visual standard result of the latest render per language (out/<slug>/<lang>/render[-draft].json). */
export type StandardResult = {lang: string; ok: boolean; fails: string[]; version: string; mode: string; path: string};
export type StepStandard = {ok: boolean; results: StandardResult[]};
export type StepState = {
  id: string; name: string; runner: 'claude' | 'vp'; skill?: string; vp?: string[]; gate: string;
  status: StepStatus; decision?: Decision; fingerprint: string; outputs: OutputFile[]; missing: string[]; openComments: number; updated?: number;
  /** Render and Check steps: the standard result; approving is refused while it fails. */
  standard?: StepStandard;
  /** Early gates (Visuals, Voice, Stills). estimated = warns; measured = blocks approval. fix = step to rerun with instruction. */
  checks?: GateCheck[];
  stage: StageId; needs: string[]; lane?: boolean;
  /** A step it is made from changed after it was made: that step's id (it should run again). */
  outdatedBy?: string;
};
export type StageId = 'plan' | 'write' | 'picture' | 'produce' | 'publish';
export type GateCheck = {at: 'script' | 'media' | 'visuals' | 'localize' | 'voice' | 'stills' | 'watch'; ok: boolean; fails: string[]; estimated: boolean; fix: {step: string; instruction: string} | null; advice?: string; summary?: string; lang?: string; scenes?: string[]};
export type SceneState = {
  id: string; section?: string; component: string; note?: string;
  narration: Record<string, string>; text: Record<string, Record<string, string>>;
  stills: Record<string, string[]>; audio: Record<string, {path: string; durationSec?: number}>;
  timing: Record<string, {from: number; seconds: number}>;
  fingerprint: string; decision?: Decision; status: DecisionState; comments: number;
};
export type Claim = {id: string; ref?: string; text: string; kind?: string; status?: string; confidence?: string; verified?: boolean; scenes?: string[]; sources?: {url: string; title?: string; publisher?: string}[]; notes?: string};
export type Gates = {script: {hash: string; at: string} | null; draft: {hash: string; at: string} | null; narration: string | null; paid: string[]} | null;

export type RunState = {
  id: string; channel: string; slug: string; step: string; runner: 'claude' | 'vp' | 'action'; label: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'stopped';
  queuedAt: string; startedAt?: string; endedAt?: string; code?: number | null;
  /** Shell-style command shown to the owner. */
  command: string; log: string[];
  /** Claude runs: session to resume for the next feedback round, and what it reported. */
  session?: string; result?: string; costUsd?: number;
  /** Claude runs: the model that actually ran, as Claude Code reported it. */
  model?: string;
  /** Coding agent that ran it when not Claude Code: codex, agy, gemini (src/agents). */
  agent?: string;
  /** Claude runs: this run's tokens (input, output, cache read, cache write). costUsd is its API-equivalent estimate. */
  tokens?: {input: number; output: number; cacheRead: number; cacheWrite: number};
  /** Claude runs: context size of its last model call (tokens), for the video lead's handover. */
  contextTokens?: number;
};
/** at: the step id or stage id the panel belongs to (it shows inside that step), or 'activity' (the Activity pane). Unset: the ⋯ menu. */
export type PanelRef = {ext: string; id: string; title: string; icon?: string; order: number; at?: string};

export type VideoState = {
  slug: string; dir: string; title: string; langs: string[]; base: string; fps: number; hasStoryboard: boolean;
  /** Draft renders older than something upstream (Visuals, Localize, Voice...): language -> that step's id. */
  staleDraft?: Record<string, string>;
  /** Earlier renders per language, newest first (out/<slug>/<lang>/drafts/). */
  drafts?: Record<string, {path: string; mode: 'draft' | 'final'; at: number; size: number; scores?: string}[]>;
  steps: StepState[]; scenes: SceneState[]; claims: Claim[] | null;
  /** The Media step's shot list with each file's licence record and the scenes that use it (null: no shots.json). */
  shots?: ShotView[] | null; gates: Gates; comments: Comment[]; docs: string[];
  progress: {done: number; total: number};
  runs: RunState[]; panels: PanelRef[];
  /** Autopilot state of this video (null: never started). */
  autopilot?: AutopilotState | null;
  /** The Claude chat about this video (src/studio/assistant.ts). */
  chat?: ChatState;
  /** The video lead, when this video has one. */
  lead?: LeadState | null;
  /** The channel repo folder on this computer (for "Open in Claude Code" commands). */
  root?: string;
};
/** Claude chat (src/studio/assistant.ts): what it can do, and the conversation. */
export type ChatAction = (
  | {do: 'run'; step: string; instruction?: string; langs?: string[]}
  /** Take back the step's approval and every step after it that was made from it, then run the step with a fix. */
  | {do: 'redo'; step: string; instruction: string}
  | {do: 'approve'; step: string; reason: string}
  | {do: 'sendBack'; step: string; reason: string}
  | {do: 'autopilot'; cmd: 'start' | 'pause' | 'resume' | 'stop'}
  | {do: 'comment'; text: string; step?: string; scene?: string}
  /** A platform issue (not the video's content): bundle step, error, logs and commits for the owner to paste into Claude Code. Never a fix. */
  | {do: 'report'; summary: string; step?: string; run?: string}
) & {
  /** The studio-wide chat: which video ("<channel>/<slug>"). */
  video?: string;
};
/** An action Claude proposes: nothing happens until the owner presses Approve (or Dismiss). */
export type ChatActionResult = {action: ChatAction; label: string; state: 'proposed' | 'done' | 'failed' | 'dismissed'; message?: string;
  /** A report action: the text to copy. */
  report?: string};
export type ChatMessage = {
  id: string; role: 'you' | 'claude'; at: string; text: string;
  /** Claude: thinking until its run ends; progress = what it is looking at now. */
  status?: 'thinking' | 'done' | 'failed'; progress?: string; actions?: ChatActionResult[]; session?: string;
  /** What the owner was looking at when they asked. */
  about?: string;
};
export type ChatState = {version: 1; slug: string; messages: ChatMessage[]};
/** A platform-issue report (src/studio/report.ts): markdown to paste into Claude Code. */
export type IssueReport = {title: string; text: string; file?: string};

export type AutopilotDecision = {step: string; at: string; verdict: 'approved' | 'sent back' | 'stopped' | 'warning' | 'started' | 'checking'; reason: string; lang?: string;
  /** started/checking: the run it started (its log and how long it took). */
  run?: string};
export type AutopilotState = {
  version: 1; channel: string; slug: string; mode: 'draft';
  status: 'running' | 'paused' | 'blocked' | 'done' | 'stopped';
  startedAt: string; updatedAt: string; message: string;
  tries: Record<string, number>; fixes: Record<string, number>; instruction: Record<string, string>; reviewing: Record<string, string>;
  decisions: AutopilotDecision[]; runs: string[];
  /** Start over from Topic: steps that must run once more even though their outputs exist. A step leaves the list when its run starts. */
  redo?: Record<string, boolean>;
  /** Run ids Autopilot already paused for running past autopilot.maxRunMinutes (asked once per run). */
  long?: string[];
  /** Last Start/Continue/Try again: runs that failed before it no longer stop Autopilot (the owner asked to try again). */
  resumedAt?: string;
  /** Claude steps waiting for their brief from the video lead (src/studio/lead.ts): the brief run and the run to start after it. */
  briefing?: Record<string, {run: string; at: string; action: {step: string; langs?: string[]; instruction?: string; why?: string; fresh?: boolean | string[]}}>;
  /**
   * Scoped fixes (src/studio/scope.ts): a rerun that may only edit the named scenes of storyboard.json. `before` is the
   * storyboard as it was when the run started (hash per scene, and of its narration), checked when the run ends.
   */
  scoped?: Record<string, {run: string; scenes: string[]; by: 'gate' | 'review'; before: Record<string, {all: string; narration: string}>;
    /** Set when the run ended: what the code check found. */
    verified?: {kept: boolean; narrationKept: boolean; changed: string[]; outside: string[]}}>;
  /** Steps whose current outputs passed Claude's review once: a later scoped gate fix that code can verify needs no second review. */
  passed?: Record<string, boolean>;
  /**
   * step -> its fingerprint (with its inputs') when a scoped fix upstream was verified to change no words (narration, on-screen text):
   * the step (Localize) is still right, so it is approved again as it is instead of being made again.
   */
  kept?: Record<string, string>;
  /** step -> fingerprint of outputs that a verified scoped fix left: approved by the gates alone. */
  scopedOk?: Record<string, string>;
};
/** The video lead: one persistent Claude session per video that briefs and checks each Claude step (src/studio/lead.ts). */
export type LeadState = {
  version: 1; slug: string;
  /** Claude Code session id (--session-id first, --resume after). */
  session: string; startedAt: string; sessionAt?: string;
  /** What the lead keeps: decisions, owner feedback, settled facts, open risks. Carried into a new session on rollover. */
  notes: string; notesAt?: string;
  /** Lead runs seen; context size of the last one (tokens); sessions handed over because the context grew too big. */
  turns?: number; contextTokens?: number; rollovers: number; previous?: string[]; lastRun?: string;
};
export type VideoSummary = {
  slug: string; title: string; langs: string[]; progress: {done: number; total: number};
  current: {id: string; name: string; status: StepStatus} | null; openComments: number; updated: number;
  /** Work going on now: what runs (or what Autopilot is doing). Set by the server for the Home list. */
  live?: {label: string; autopilot: boolean} | null;
  /** Stage of the current step ('done' when every step is approved) and who drives the video (Home board). */
  stage: StageId | 'done';
  pilot: AutopilotState['status'] | null;
  /** Autopilot's last message when it stopped for the owner or finished (the Needs you inbox says it). */
  pilotNote?: string;
};
export type ChannelInfo = {id: string; name: string; handle?: string; languages?: string[]; baseLanguage?: string; error?: string; videos: VideoSummary[]; panels?: PanelRef[]};
export type ClaudeInfo = {available: boolean; version?: string; auth?: string; note?: string} | null;
export type WorkspaceInfo = {
  dir: string; reviewer: string;
  repos: {kind: 'platform' | 'design' | 'channel'; path: string; name: string; exists: boolean; branch: string; changed: number}[];
  channels: ChannelInfo[]; claude: ClaudeInfo; extensions: {id: string; description: string}[];
  /** Who is looking: this computer, or a phone/tablet over Tailscale or Wi-Fi (src/host/remote.ts); the server's OS. */
  client?: {remote: boolean; who?: string; os: string};
};

/** Setup > Phones and tablets (GET /api/remote). `pair` and `qr` for Wi-Fi go only to the studio computer itself. */
export type RemoteInfo =
  | {mode: 'local'; commands: {remote: string; lan: string}}
  | {mode: 'tailscale'; url: string; served: boolean; command?: string; users: string[]; qr: string}
  | {mode: 'lan'; urls: string[]; pair?: string; qr?: string};

/** One readiness check (Setup screen). `fix` is the exact next step when it fails. */
export type SetupCheck = {id: string; label: string; ok: boolean; required: boolean; detail?: string; fix?: string; /** The command to copy, when the fix is one. */ command?: string};
export type SetupInfo = {checks: SetupCheck[]; workspace: string; platformVersion: string; channelsDir: string};

/** Channel profile: the editable part of channel.yaml (the rest stays as written). */
export type ChannelProfile = {
  name: string; handle?: string; description?: string;
  audience: {country?: string; niche?: string; level?: string};
  languages: string[]; baseLanguage: string;
  voices: Record<string, {provider: string; voice: string; model?: string}>;
  budget: {perRun: number; perMonth: number; spend?: {currency: 'USD' | 'INR'; perMonth?: number; perVideo?: number}};
  youtube: {channelId?: string; privacy: 'private' | 'unlisted'; category?: string; madeForKids?: boolean; containsSyntheticMedia?: boolean};
  banned: string[];
  /**
   * Claude model per kind of run (channel.yaml `models:` laid over the platform defaults, src/models/config.ts).
   * `values` is what runs; `platform` is what runs when the channel says nothing. Saving writes only the differences.
   */
  models?: {values: ModelMap; platform: ModelMap};
};
/** `all`: one model for every run; the other entries are kept but unused while it is set. */
export type ModelMap = {all?: string; default: string; steps: Record<string, string>; review: string; lead: string; fix: string};
/** A secret the channel can keep in its .env. The value never leaves the server: only whether it is set. */
export type KeyStatus = {name: string; label: string; provider: string; set: boolean; from?: 'channel' | 'shell'; needed: boolean};
export type ChannelSettings = {id: string; root: string; profile: ChannelProfile; keys: KeyStatus[]; installed: boolean; git: boolean;
  rules: {path: string; title: string}[]; install?: InstallState};
export type InstallState = {status: 'running' | 'done' | 'failed'; startedAt: string; endedAt?: string; code?: number | null; log: string[]};
/** New channel answers (same fields as `vp create-channel`). */
export type NewChannel = {name: string; handle?: string; country?: string; niche?: string; level?: string; languages?: string[]; baseLanguage?: string;
  owner?: string; madeForKids?: boolean; containsSyntheticMedia?: boolean; folder?: string};
export type SkillInfo = {name: string; description: string; path: string; channelFiles: string[]};

/** One shot of the Media step: what the scene needs, the picked file and its record, and who uses it. */
export type ShotView = {scene: string; need: string; kind: string; note?: string; file?: string; candidates: string[];
  title?: string; provider?: string; sourceUrl?: string; licence?: string; status?: string; credit?: string; usedBy: string[];
  /** Every option with its vision-check score (0-10) and why; `pick` marks the one in use. Paths include the public dir. */
  options?: {file: string; path: string; score?: number; why?: string; pick: boolean}[]; fit?: string};
