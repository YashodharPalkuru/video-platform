/**
 * Which target runs a queue job (channel.yaml `run:`). Pure: tested without a cloud.
 * Local stays the default for everything; a channel moves only what it names (e.g. `where: {render: cloud}`).
 */
import type {JobSpec} from '../queue/types';
import type {RunConfig, TargetConfig} from './config';

export type Route = {name: 'local'; reason?: string} | {name: string; target: TargetConfig};

/** The vp command a job runs ('@studio-vp' is the studio's marker for "the studio's own vp"). */
export const vpCommand = (job: Pick<JobSpec, 'kind' | 'args'>) => (job.kind === 'claude' ? undefined : (job.args[0] === '@studio-vp' ? job.args[1] : job.args[0]));
const isAgent = (job: Pick<JobSpec, 'kind'>) => !!job.kind && job.kind !== 'vp';
/** A run that continues a saved session (the video lead): the session files are on this computer. */
const resumes = (job: Pick<JobSpec, 'args'>) => job.args.some((a) => a === '--resume' || a === '--session-id' || a.startsWith('@lead-session'));

export const routeJob = (job: Pick<JobSpec, 'kind' | 'args' | 'step'>, cfg?: RunConfig): Route => {
  if (!cfg) return {name: 'local'};
  const keys = isAgent(job) ? [job.step, 'agent'] : [job.step, vpCommand(job)];
  const hit = keys.map((k) => (k ? cfg.where[k] : undefined)).find(Boolean) ?? cfg.default ?? 'local';
  if (hit === 'local') return {name: 'local'};
  const target = cfg.targets[hit];
  if (!target) throw new Error(`channel.yaml run: names target "${hit}", which run.targets does not define (targets: ${['local', ...Object.keys(cfg.targets)].join(', ')})`);
  if (isAgent(job)) {
    if (resumes(job)) return {name: 'local', reason: `${hit}: a run that resumes a saved Claude session stays on this computer (the session lives here)`};
    if (target.kind === 'cloudrun') return {name: 'local', reason: `${hit}: Cloud Run runs vp work only; agent runs stay on this computer`};
    if (target.kind === 'command' && !target.agents) return {name: 'local', reason: `${hit}: agent runs stay local unless the target sets agents: true`};
  }
  return {name: hit, target};
};

/** Every routing decision for a list of jobs, for `vp run plan` and the studio. */
export const describeRoutes = (jobs: Pick<JobSpec, 'id' | 'kind' | 'args' | 'step'>[], cfg?: RunConfig) =>
  jobs.map((j) => { const r = routeJob(j, cfg); return {job: j.id, where: r.name, ...('reason' in r && r.reason ? {note: r.reason} : {})}; });

// ---- Cloud Run ----

/** Files never uploaded: dependencies, git history, queue state, and secrets (.env stays on this computer). */
export const SYNC_EXCLUDE = '^(node_modules|\\.git|out/queue)/|(^|/)\\.env(\\..*)?$|(^|/)\\.DS_Store$';

export type CloudJob = {id: string; args: string[]; prefix: string};
/** The job for the worker, as one env value with no commas (gcloud splits --update-env-vars on commas). */
export const encodeJob = (j: CloudJob) => Buffer.from(JSON.stringify(j)).toString('base64');
export const decodeJob = (b64: string): CloudJob => JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));

/** The gcloud commands of one cloud job, in order: upload the channel, run the job and wait, bring results back. */
export const cloudRunPlan = (o: {target: Extract<TargetConfig, {kind: 'cloudrun'}>; root: string; channel: string; job: {id: string; args: string[]}}) => {
  const g = o.target.gcloud ?? 'gcloud';
  const prefix = `${o.target.bucket.replace(/\/+$/, '')}/${o.channel}`;
  const args = o.job.args[0] === '@studio-vp' ? o.job.args.slice(1) : o.job.args;
  const env = `VP_JOB_B64=${encodeJob({id: o.job.id, args, prefix})}`;
  return {
    prefix,
    steps: [
      {label: `upload channel to ${prefix}`, cmd: [g, 'storage', 'rsync', o.root, prefix, '--recursive', `--exclude=${SYNC_EXCLUDE}`, '--quiet']},
      {label: `run on Cloud Run job ${o.target.job} (${o.target.region})`, cmd: [g, 'run', 'jobs', 'execute', o.target.job, `--project=${o.target.project}`, `--region=${o.target.region}`, '--wait',
        ...(o.target.timeoutS ? [`--task-timeout=${o.target.timeoutS}s`] : []), `--update-env-vars=${env}`]},
      {label: 'download results', cmd: [g, 'storage', 'rsync', prefix, o.root, '--recursive', `--exclude=${SYNC_EXCLUDE}`, '--quiet']},
    ],
  };
};
