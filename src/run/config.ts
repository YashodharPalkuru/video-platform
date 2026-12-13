/** channel.yaml `run:`: where each kind of work runs (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

/**
 * Targets a job can run on. `local` (this computer) always exists and is the default.
 *   cloudrun  a Google Cloud Run job (worker/Dockerfile): the channel folder goes up to a Cloud Storage bucket, the job
 *             runs `vp <args>` there, the results come back. For vp work (voice, stills, render, qa, shorts).
 *   command   any command you own (ssh to a bigger machine, another cloud's CLI, a script). It gets the job as
 *             VP_JOB_JSON / VP_JOB_B64 and runs it however it likes; exit code and output are the job's.
 */
const Name = z.string().regex(/^[a-z][\w-]{0,31}$/, 'a short name: lowercase letters, digits, - or _');
export const CloudRunTarget = z.object({
  kind: z.literal('cloudrun'),
  /** Google Cloud project id. */
  project: z.string().min(1),
  /** Cloud Run region, e.g. asia-south1 (Mumbai). */
  region: z.string().min(1),
  /** The Cloud Run job's name (deployed once from worker/: see docs/where-work-runs.md). */
  job: z.string().min(1).default('vp-worker'),
  /** Where the channel folder is copied for the job: gs://bucket/prefix. The channel id is added below it. */
  bucket: z.string().regex(/^gs:\/\/[^/]+/, 'a gs:// bucket path'),
  /** Longest a job may run, seconds (Cloud Run task timeout). */
  timeoutS: z.number().int().positive().max(604800).optional(),
  /** gcloud binary (default gcloud on PATH). */
  gcloud: z.string().optional(),
});
export const CommandTarget = z.object({
  kind: z.literal('command'),
  /** Program and its arguments, e.g. ["ssh", "big-box", "cd ~/ch && npx vp"]: the job's vp arguments are appended. */
  command: z.array(z.string().min(1)).min(1),
  /** Also send agent (Claude) jobs here. Off by default: their sessions and folders are on this computer. */
  agents: z.boolean().default(false),
});
export const Target = z.discriminatedUnion('kind', [CloudRunTarget, CommandTarget]);

export const Run = z.object({
  /** Where work runs unless a rule below says otherwise: `local` or a target name. */
  default: z.string().default('local'),
  /**
   * Per kind of work: a studio step id (voice, stills, render, check...), a vp command (render, stills, qa, shorts,
   * voice), or `agent` (every Claude/agent run). First match wins in that order. Value: `local` or a target name.
   */
  where: z.record(z.string(), z.string()).default({}),
  /** Named places to run, besides `local`. */
  targets: z.record(Name, Target).default({}),
});
export type RunConfig = z.infer<typeof Run>;
export type TargetConfig = z.infer<typeof Target>;

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = Run.prefault({});
