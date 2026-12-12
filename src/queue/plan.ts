/** Turn "these videos, these languages, these steps" into jobs with dependencies. Pure; tested in test/queue.test.ts. */
import type {JobEstimate, JobSpec, QueueOptions, Step} from './types';

/** Voice providers that cost nothing (same list as engine/gates FREE_PROVIDERS). */
const FREE = new Set(['draft', 'espeak']);

export const STEP_ORDER: Step[] = ['validate', 'voice', 'stills', 'render'];

export type PlanInput = QueueOptions & {
  videos: {slug: string; langs: string[]}[];
  /** Optional per-job estimate (seconds, credits, usd). */
  estimate?: (job: Omit<JobSpec, 'estimate'>) => JobEstimate | undefined;
};

/**
 * Per video: validate once; then per language voice -> (stills, render). Stills and render both wait for that
 * language's voice (timing comes from it); render does not wait for stills, which are for review.
 * Steps not asked for are left out and their dependants depend on what is left (e.g. render alone = validate -> render).
 */
export const planJobs = (input: PlanInput): JobSpec[] => {
  const want = new Set(input.steps);
  for (const s of input.steps) if (!STEP_ORDER.includes(s)) throw new Error(`unknown step "${s}" (known: ${STEP_ORDER.join(', ')})`);
  const jobs: JobSpec[] = [];
  const push = (j: Omit<JobSpec, 'estimate'>) => { const estimate = input.estimate?.(j); jobs.push(estimate ? {...j, estimate} : j); return j.id; };
  for (const {slug, langs} of input.videos) {
    const validate = want.has('validate') ? push({id: `${slug}.validate`, slug, step: 'validate', args: ['validate', slug], after: [], slot: 'light'}) : undefined;
    const base = validate ? [validate] : [];
    for (const lang of langs) {
      const l = ['--lang', lang];
      const paid = !!input.finalVoice || (!!input.voiceProvider && !FREE.has(input.voiceProvider));
      const voice = want.has('voice')
        ? push({id: `${slug}.${lang}.voice`, slug, lang, step: 'voice', args: ['voice', slug, ...l, ...(paid ? ['--final'] : []), ...(input.voiceProvider ? ['--provider', input.voiceProvider] : [])], after: base, slot: paid ? 'paid' : 'light', ...(paid ? {paid} : {})})
        : undefined;
      const afterVoice = voice ? [voice] : base;
      if (want.has('stills')) push({id: `${slug}.${lang}.stills`, slug, lang, step: 'stills', args: ['stills', slug, ...l], after: afterVoice, slot: 'stills'});
      if (want.has('render'))
        push({id: `${slug}.${lang}.render`, slug, lang, step: 'render', args: ['render', slug, ...l, ...(input.mode === 'draft' ? ['--draft'] : []), ...(input.allowBelowStandard ? ['--allow-below-standard'] : [])], after: afterVoice, slot: 'render'});
    }
  }
  const ids = new Set<string>();
  for (const j of jobs) { if (ids.has(j.id)) throw new Error(`duplicate job ${j.id} (a video listed twice?)`); ids.add(j.id); }
  return jobs;
};

/** Queue id: sortable time + short random part, safe as a folder name. */
export const newQueueId = (now = new Date(), rand = Math.random) => `${now.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}-${Math.floor(rand() * 36 ** 4).toString(36).padStart(4, '0')}`;
