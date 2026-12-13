/**
 * Batch queue data model. A queue is a list of jobs (one vp command each) with dependencies, saved as files so a
 * crash, Ctrl-C or reboot loses nothing: `vp queue run` picks up where it stopped.
 *
 *   <out>/queue/<id>/queue.json         the plan: jobs, commands, dependencies, estimates (written once)
 *   <out>/queue/<id>/jobs/<job>.json    one status file per job (the runner rewrites it on every change)
 *   <out>/queue/<id>/logs/<job>.log     the command's stdout + stderr
 *   <out>/queue/<id>/run.lock           pid of the runner while it runs; cancel = request to stop
 */

/** Built-in steps. Any vp command can be a job (`args`); the step name is for display, grouping and estimates. */
export type Step = 'validate' | 'voice' | 'stills' | 'render' | (string & {});

/**
 * Concurrency class. Each slot has its own limit, under the queue-wide one:
 *   paid: jobs that spend money: ONE at a time, so each job's cap check sees the previous job's spend
 *   render, stills: Chrome-heavy, already parallel inside (Remotion workers)
 *   light: validate, draft voice, other quick work
 */
export type Slot = 'paid' | 'render' | 'stills' | 'light' | 'claude' | (string & {});
/**
 * Jobs per slot. The limit holds across every runner of the channel (the CLI's `vp queue run` and the studio), not
 * only inside one queue: a runner leases a slot (QueueStore.leaseSlot) before it starts a job.
 *   claude: a Claude Code run from the studio (one at a time: it edits the channel repo)
 */
export const DEFAULT_LIMITS: Record<string, number> = {paid: 1, render: 1, stills: 1, light: 4, claude: 2};

export type JobEstimate = {seconds?: number; credits?: number; usd?: number};

export type JobSpec = {
  /** Unique in the queue, readable: <slug>.<lang>.<step> or <slug>.<step>. */
  id: string;
  slug: string;
  lang?: string;
  step: Step;
  /** What runs: `vp` (default) with `args` as vp arguments, or `claude` with `args` as Claude Code CLI arguments. */
  kind?: 'vp' | 'claude';
  /** kind claude: which coding agent runs it (src/agents): claude (default), codex, agy, gemini. `args` are that CLI's. */
  agent?: 'claude' | 'codex' | 'agy' | 'gemini';
  /** vp arguments, e.g. ["render", "demo", "--lang", "te"] (or claude arguments for kind claude). */
  args: string[];
  /** Job ids that must finish (done) first. */
  after: string[];
  slot: Slot;
  /** Spends money: held until the run is started with confirmation. */
  paid?: boolean;
  estimate?: JobEstimate;
};

/**
 * pending   waiting for its turn or its dependencies
 * running   started (a stale "running" from a dead runner goes back to pending on resume)
 * done      exit code 0
 * failed    non-zero exit (retried with --retry-failed)
 * blocked   a dependency failed or is blocked
 * held      paid job; the run was not confirmed (vp queue run --confirm)
 */
export type JobStatus = 'pending' | 'running' | 'done' | 'failed' | 'blocked' | 'held';

export type JobState = {
  id: string;
  status: JobStatus;
  attempts: number;
  startedAt?: string;
  endedAt?: string;
  seconds?: number;
  exitCode?: number | null;
  /** Last lines of output on failure, or why the job is blocked/held. */
  reason?: string;
  pid?: number;
  /** What the job reported (Claude runs: session to resume, final message, API-price estimate). */
  meta?: JobMeta;
};
/** costUsd/tokens: this run's own share (a resumed session's totals minus what earlier runs already logged). */
export type JobMeta = {session?: string; result?: string; costUsd?: number; tokens?: {input: number; output: number; cacheRead: number; cacheWrite: number}; models?: string[]; contextTokens?: number;
  /** Claude runs: the model that actually ran (from the run's first stream line), e.g. claude-opus-5-5. */
  model?: string;
  /** Agent runs other than Claude: which agent ran it (codex, agy, gemini). */
  agent?: string};

export type QueueOptions = {
  /** What was asked, for the record (and the studio). */
  steps: Step[];
  mode?: 'draft' | 'final';
  finalVoice?: boolean;
  /** Voice provider for every voice job (vp voice --provider), e.g. espeak on Linux. Default: the voice command's own choice. */
  voiceProvider?: string;
  allowBelowStandard?: boolean;
};

export type QueueSpec = {
  version: 1;
  id: string;
  createdAt: string;
  title: string;
  /** Channel root (absolute): every job runs there. */
  channelRoot: string;
  options: QueueOptions;
  jobs: JobSpec[];
  /** Who queued it, when not the `vp queue` CLI: the studio records the step a run belongs to. */
  origin?: QueueOrigin;
};
export type QueueOrigin = {by: 'studio'; channel: string; slug: string; step: string; runner: 'vp' | 'claude' | 'action'; label: string; command: string};

export type RunnerInfo = {pid: number; startedAt: string; host: string; alive: boolean; stopRequested: boolean};

export type QueueView = QueueSpec & {states: Record<string, JobState>; runner?: RunnerInfo};
