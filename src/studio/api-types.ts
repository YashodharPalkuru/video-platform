/**
 * Shapes the studio server sends to the browser app. No runtime code and no Node imports, so the UI (studio-ui/)
 * imports these types directly. The server's own types (state.ts, review.ts) are checked against them.
 */
export type DecisionState = 'none' | 'approved' | 'changes' | 'stale';
export type StepStatus = 'skip' | 'todo' | 'review' | 'approved' | 'changes' | 'stale';
export type OutputKind = 'md' | 'json' | 'claims' | 'storyboard' | 'image' | 'audio' | 'video' | 'text';

export type Decision = {status: 'approved' | 'changes'; at: string; by: string; fingerprint?: string; note?: string};
export type Comment = {
  id: string; at: string; by: string; step?: string; scene?: string; lang?: string; time?: number; file?: string;
  text: string; status: 'open' | 'addressed' | 'resolved'; reply?: string; addressedAt?: string; run?: string;
};
export type OutputFile = {label: string; kind: OutputKind; path: string; lang?: string; mtime: number; size: number};
export type StepState = {
  id: string; name: string; runner: 'claude' | 'vp'; skill?: string; vp?: string[]; gate: string;
  status: StepStatus; decision?: Decision; fingerprint: string; outputs: OutputFile[]; missing: string[]; openComments: number; updated?: number;
};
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
};
export type PanelRef = {ext: string; id: string; title: string; icon?: string; order: number};

export type VideoState = {
  slug: string; dir: string; title: string; langs: string[]; base: string; theme?: string; fps: number; hasStoryboard: boolean;
  steps: StepState[]; scenes: SceneState[]; claims: Claim[] | null; gates: Gates; comments: Comment[]; docs: string[];
  progress: {done: number; total: number};
  runs: RunState[]; panels: PanelRef[];
};
export type VideoSummary = {
  slug: string; title: string; langs: string[]; progress: {done: number; total: number};
  current: {id: string; name: string; status: StepStatus} | null; openComments: number; updated: number;
};
export type ChannelInfo = {id: string; name: string; handle?: string; languages?: string[]; baseLanguage?: string; error?: string; videos: VideoSummary[]; panels?: PanelRef[]};
export type ClaudeInfo = {available: boolean; version?: string; auth?: string; note?: string} | null;
export type WorkspaceInfo = {
  dir: string; reviewer: string;
  repos: {kind: 'platform' | 'design' | 'channel'; path: string; name: string; exists: boolean; branch: string; changed: number}[];
  channels: ChannelInfo[]; claude: ClaudeInfo; extensions: {id: string; description: string}[];
};
