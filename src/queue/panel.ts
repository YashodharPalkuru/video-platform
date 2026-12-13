/** Studio panel: the channel's batch queues (vp queue). Data from src/queue; buttons run vp queue commands. */
import {join} from 'node:path';
import {defineExtension, type PanelContext, type Section} from '../studio/extension';
import {QueueStore, fmtDuration, summarizeQueue} from './index';
import {readCostLedger, resolvePricing, fmtMoney} from '../ledger';

const LABEL: Record<string, string> = {pending: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', blocked: 'Blocked', held: 'Needs confirm'};
const storeFor = ({root, channel}: PanelContext) => new QueueStore(join(root, channel.paths.out, 'queue'));

export const queueView = (ctx: PanelContext, slug?: string): Section[] => {
  const store = storeFor(ctx);
  const pricing = resolvePricing(ctx.channel.costs);
  const ledger = readCostLedger(join(ctx.root, ctx.channel.paths.ledger));
  // Batch queues only: the studio's own one-job runs (origin.by = studio) are shown in its runs bar.
  const ids = store.ids().reverse().filter((id) => !store.spec(id).origin);
  const forVideo = (id: string) => !slug || store.spec(id).jobs.some((j) => j.slug === slug);
  const latest = ids.find(forVideo);
  const draftAll = slug ? ['queue', 'add', slug, '--steps', 'validate,voice,stills', '--run'] : ['queue', 'add', '--all', '--steps', 'validate,voice,stills', '--run'];
  const actions: Section = {kind: 'actions', items: [
    {id: 'draft', label: slug ? 'Draft this video (voice + stills)' : 'Draft every video (voice + stills)', vp: draftAll, primary: !latest},
    {id: 'render', label: slug ? 'Render all languages (draft)' : 'Render every video (draft)', vp: slug ? ['queue', 'add', slug, '--steps', 'render', '--draft', '--run'] : ['queue', 'add', '--all', '--steps', 'render', '--draft', '--run']},
    ...(latest ? [
      {id: 'resume', label: 'Resume latest queue', vp: ['queue', 'run', latest], primary: true},
      {id: 'retry', label: 'Retry failed', vp: ['queue', 'run', latest, '--retry-failed']},
      // Stop is a light job, so it starts at once even while the queue's render holds the render slot.
      ...(store.runner(latest)?.alive ? [{id: 'stop', label: 'Pause queue', vp: ['queue', 'stop', latest]}] : []),
    ] : []),
  ]};
  if (!latest) return [{kind: 'alert', variant: 'info', text: slug ? 'No queue has run for this video yet.' : 'No queues yet. A queue runs many videos and languages in one go, and picks up where it stopped.'}, actions];

  const s = summarizeQueue(store.read(latest), ledger, pricing);
  const c = s.counts;
  const sections: Section[] = [
    {kind: 'stats', title: s.title, items: [
      {label: 'Done', value: `${c.done} / ${s.total}`, hint: s.running ? 'running now' : c.failed ? `${c.failed} failed` : c.held ? `${c.held} need confirm` : c.pending ? 'paused' : 'finished'},
      {label: 'Time left', value: s.running || c.pending ? `~${fmtDuration(s.leftSeconds)}` : '-', hint: `${fmtDuration(s.spentSeconds)} so far`},
      {label: 'Spent', value: fmtMoney(s.inr, 'INR'), hint: `${fmtMoney(s.usd, 'USD')}${s.credits ? `, ${s.credits} credits` : ''}`},
    ]},
  ];
  const problems = s.jobs.filter((j) => j.status === 'failed' || j.status === 'blocked' || j.status === 'held');
  if (problems.length) sections.push({kind: 'alert', variant: problems.some((j) => j.status === 'failed') ? 'error' : 'neutral', title: `${problems.length} job${problems.length > 1 ? 's' : ''} need attention`, text: problems.slice(0, 6).map((j) => `${j.id}: ${LABEL[j.status]}. ${(j.reason ?? '').split('\n').at(-1)}`).join('\n')});
  sections.push(actions);
  sections.push({kind: 'table', title: 'Jobs', caption: `Jobs in queue ${s.id}`, columns: [{key: 'job', label: 'Job'}, {key: 'status', label: 'Status'}, {key: 'time', label: 'Time', numeric: true}, {key: 'est', label: 'Estimate', numeric: true}, {key: 'spent', label: 'Spent', numeric: true}],
    rows: s.jobs.filter((j) => !slug || j.slug === slug).map((j) => ({job: j.id, status: LABEL[j.status], time: j.seconds !== undefined ? fmtDuration(j.seconds) : null, est: j.estimateS !== undefined ? fmtDuration(j.estimateS) : null, spent: j.usd ? fmtMoney(j.usd * pricing.fx.usdInr, 'INR') : null}))});
  const logs = s.jobs.filter((j) => (!slug || j.slug === slug) && j.status !== 'pending').slice(0, 30);
  if (logs.length) sections.push({kind: 'files', title: 'Logs', items: logs.map((j) => ({label: j.id, path: join(ctx.channel.paths.out, 'queue', s.id, 'logs', `${j.id}.log`), kind: 'text' as const}))});
  if (!slug && ids.length > 1) sections.push({kind: 'table', title: 'Earlier queues', caption: 'Earlier queues, newest first', columns: [{key: 'id', label: 'Queue'}, {key: 'title', label: 'What'}, {key: 'done', label: 'Done', numeric: true}],
    rows: ids.slice(1, 11).map((id) => { const q = store.read(id); const d = q.jobs.filter((j) => q.states[j.id]?.status === 'done').length; return {id, title: q.title, done: `${d} / ${q.jobs.length}`}; })});
  return sections;
};

export const queue = defineExtension({
  id: 'queue',
  description: 'Batch queue: many videos and languages in one run, resumable, with time and cost',
  panels: [
    {id: 'queue', title: 'Queue', icon: 'zap', scope: 'channel', order: 60},
    {id: 'video-queue', title: 'Queue', icon: 'zap', scope: 'video', order: 70, at: 'activity'},
  ],
  view: (panel, ctx) => ({sections: queueView(ctx, panel === 'video-queue' ? ctx.slug : undefined)}),
});
