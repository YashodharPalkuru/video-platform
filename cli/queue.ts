/**
 * Batch queue: many videos x languages x steps, resumable, with limits, per-job status files, and a time/cost report.
 *   vp queue add <video...> | --all [--lang en,te] [--steps voice,stills,render] [--draft] [--final-voice] [--provider espeak] [--allow-below-standard] [--run]
 *   vp queue run [<id>] [-j 2] [--confirm] [--retry-failed] [--retries 1]   resume or start (default: newest queue)
 *   vp queue status [<id>] [--json]
 *   vp queue list
 *   vp queue stop [<id>]          running jobs stop and go back to pending (resume with run)
 *   vp queue rm <id>
 *   vp make --all [--approve]     = queue add --all --steps validate,voice,stills[,render] --run
 * Paid jobs (--final-voice) are held unless `run --confirm`; they run one at a time and each still passes the voice
 * gates (approvals, credit + money caps). Files: <out>/queue/<id>/ (see src/queue/types.ts).
 * Library use (the studio): planChannelQueue, queueStore, startQueue, channelQueueSummary.
 */
import {spawn} from 'node:child_process';
import {createWriteStream, existsSync, readdirSync, readFileSync} from 'node:fs';
import {hostname} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {OUT, PUBLIC, loadChannel, storyboardPath} from './channel';
import {channelPricing, readLedger} from './ledger';
import {Storyboard} from '../src/schema/storyboard';
import type {VoiceManifest} from '../src/engine/voice-types';
import {costOf, fmtBoth, spendCheck} from '../src/ledger';
import {FREE_PROVIDERS, capsFromEnv, usedThisMonth} from '../src/engine/gates';
import {
  DEFAULT_LIMITS, QueueStore, STEP_ORDER, estimateSeconds, fmtDuration, learnRates, newQueueId, planJobs, runQueue, summarizeQueue,
  type Executor, type JobSpec, type QueueSpec, type RunEvent, type Step,
} from '../src/queue';

export const queueStore = () => new QueueStore(resolve(OUT(), 'queue'));

/** Every video folder with a storyboard.json, sorted. */
export const channelVideos = () => {
  const dir = loadChannel().paths.videos;
  return existsSync(dir) ? readdirSync(dir).filter((d) => existsSync(join(dir, d, 'storyboard.json'))).sort() : [];
};

const MARK = /\{#[\w-]+\}/g;
/** Scenes and spoken length per language: voice manifest when there is one, else words / target wpm. */
const videoSize = (sb: Storyboard, lang: string) => {
  const mf = join(PUBLIC(), 'voice', sb.meta.slug, lang, 'manifest.json');
  if (existsSync(mf)) {
    const m = JSON.parse(readFileSync(mf, 'utf8')) as VoiceManifest;
    const s = Object.values(m.scenes).reduce((a, x) => a + x.durationSec, 0);
    if (s > 0) return {scenes: sb.scenes.length, videoS: s};
  }
  const words = sb.scenes.reduce((a, s) => a + (s.narration?.[lang] ?? s.narration?.[sb.meta.base ?? 'en'] ?? '').replace(MARK, '').split(/\s+/).filter(Boolean).length, 0);
  return {scenes: sb.scenes.length, videoS: Math.max(sb.scenes.length * 2, (words / loadChannel().factcheck.wpm.target) * 60)};
};

export type PlanRequest = {videos?: string[]; all?: boolean; langs?: string[]; steps?: Step[]; draft?: boolean; finalVoice?: boolean; voiceProvider?: string; allowBelowStandard?: boolean; title?: string};
export type Preflight = {spec: QueueSpec; problems: string[]; notes: string[]};

/**
 * Plan a queue for this channel: jobs, time estimates (learned from history), and for paid voice the exact credit
 * and money estimate per video plus the queue-wide cap check. Nothing runs and nothing is written.
 */
export const planChannelQueue = async (req: PlanRequest): Promise<Preflight> => {
  const ch = loadChannel();
  const slugs = req.all ? channelVideos() : (req.videos ?? []);
  if (!slugs.length) throw new Error(req.all ? `no videos with storyboard.json under ${ch.paths.videos}/` : 'name at least one video, or --all');
  const steps = req.steps ?? (['validate', 'voice', 'stills'] as Step[]);
  const problems: string[] = [];
  const notes: string[] = [];
  const sbs = new Map<string, Storyboard>();
  for (const slug of slugs) {
    const f = storyboardPath(slug);
    if (!existsSync(f)) { problems.push(`${slug}: no ${f}`); continue; }
    const r = Storyboard.safeParse(JSON.parse(readFileSync(f, 'utf8')));
    if (!r.success) { problems.push(`${slug}: storyboard does not parse (vp validate ${slug})`); continue; }
    sbs.set(slug, r.data);
  }
  const videos = [...sbs.values()].map((sb) => {
    const langs = (req.langs ?? sb.meta.langs).filter((l) => sb.meta.langs.includes(l));
    if (req.langs && langs.length < req.langs.length) notes.push(`${sb.meta.slug}: skips ${req.langs.filter((l) => !sb.meta.langs.includes(l)).join(', ')} (not in meta.langs)`);
    return {slug: sb.meta.slug, langs};
  }).filter((v) => v.langs.length);

  // paid voice: exact estimate per video (cache-aware), using the same gates as `vp voice --final`
  const paid = new Map<string, {credits: number; usd: number; byLang: Record<string, {credits: number; usd: number}>}>();
  const ledger = readLedger();
  const pricing = channelPricing();
  const paidVoice = req.finalVoice || (!!req.voiceProvider && !FREE_PROVIDERS.has(req.voiceProvider));
  if (paidVoice && steps.includes('voice')) {
    const {prepareVoice, paidPlans} = await import('./voice');
    for (const v of videos) {
      const sb = sbs.get(v.slug)!;
      try {
        const plans = paidPlans(sb, await prepareVoice(sb, v.langs as never, {final: req.finalVoice, provider: req.voiceProvider}));
        for (const p of plans) {
          if (p.gate.length) problems.push(`${v.slug}: ${p.provider} paid voice blocked: ${p.gate.join('; ')}`);
          const byLang = Object.fromEntries(Object.entries(p.estimate.byLang).map(([l, b]) => [l, {credits: b.credits, usd: costOf({provider: p.provider, credits: b.credits}, pricing.prices).usd}]));
          const usd = costOf({provider: p.provider, credits: p.estimate.credits}, pricing.prices).usd;
          const prev = paid.get(v.slug);
          paid.set(v.slug, {credits: (prev?.credits ?? 0) + p.estimate.credits, usd: (prev?.usd ?? 0) + usd, byLang: {...prev?.byLang, ...byLang}});
          if (p.estimate.credits > p.caps.perRun) notes.push(`${v.slug}: ~${p.estimate.credits} credits in all, split per language by the queue (per-run cap ${p.caps.perRun} applies per job)`);
        }
      } catch (e) { problems.push(`${v.slug}: ${(e as Error).message.split('\n')[0]}`); }
    }
    const credits = [...paid.values()].reduce((a, p) => a + p.credits, 0);
    const caps = capsFromEnv(process.env, ch.budget);
    const providers = new Set(Object.values(ch.voices.default).map((v) => v.provider).filter((p) => p !== 'draft'));
    const used = Math.max(0, ...[...providers].map((p) => usedThisMonth(ledger, p)));
    if (used + credits > caps.perMonth) problems.push(`queue needs ~${credits} credits; ${used} used this month; monthly cap ${caps.perMonth} (budget.perMonth)`);
    const usd = [...paid.values()].reduce((a, p) => a + p.usd, 0);
    const spend = ch.budget.spend;
    if (spend) {
      problems.push(...spendCheck(usd, '\0queue', ledger, {...spend, perVideo: undefined}, pricing));
      for (const [slug, p] of paid) problems.push(...spendCheck(p.usd, slug, ledger, {...spend, perMonth: undefined}, pricing));
    }
    notes.push(`paid voice: ~${credits} credits, ${fmtBoth(usd, pricing.fx)} at ${pricing.fx.usdInr} ₹/$ (${pricing.fx.asOf})`);
  }

  // time estimates from history
  const store = queueStore();
  const sizes = new Map<string, ReturnType<typeof videoSize>>();
  const size = (slug: string, lang = sbs.get(slug)!.meta.langs[0]) => {
    const k = `${slug}.${lang}`;
    if (!sizes.has(k)) sizes.set(k, videoSize(sbs.get(slug)!, lang));
    return sizes.get(k)!;
  };
  const known = (slug: string) => {
    if (!sbs.has(slug) && existsSync(storyboardPath(slug))) { const r = Storyboard.safeParse(JSON.parse(readFileSync(storyboardPath(slug), 'utf8'))); if (r.success) sbs.set(slug, r.data); }
    return sbs.has(slug);
  };
  const past = store.ids().slice(-10).flatMap((id) => {
    try {
      const q = store.read(id);
      return q.jobs.filter((spec) => known(spec.slug)).map((spec) => ({spec, state: q.states[spec.id], scenes: sbs.get(spec.slug)!.scenes.length, videoS: size(spec.slug, spec.lang).videoS}));
    } catch { return []; }
  });
  const rates = learnRates(ledger, past);
  const jobs = planJobs({
    videos, steps, mode: req.draft ? 'draft' : 'final', finalVoice: req.finalVoice, voiceProvider: req.voiceProvider, allowBelowStandard: req.allowBelowStandard,
    estimate: (j) => {
      const seconds = estimateSeconds(j, size(j.slug, j.lang), rates);
      const money = j.paid && j.lang ? paid.get(j.slug)?.byLang[j.lang] : undefined;
      return {...(seconds !== undefined ? {seconds: Math.round(seconds)} : {}), ...money};
    },
  });
  if (Object.keys(rates.samples).length === 0) notes.push('time estimates use defaults until a few renders finish');
  const now = new Date();
  const title = req.title ?? `${videos.length === 1 ? videos[0].slug : `${videos.length} videos`} · ${steps.join(', ')}${req.draft ? ' (draft)' : ''}${req.finalVoice ? ' · paid voice' : ''}`;
  const spec: QueueSpec = {version: 1, id: newQueueId(now), createdAt: now.toISOString(), title, channelRoot: process.cwd(), options: {steps, mode: req.draft ? 'draft' : 'final', finalVoice: !!req.finalVoice, ...(req.voiceProvider ? {voiceProvider: req.voiceProvider} : {}), allowBelowStandard: !!req.allowBelowStandard}, jobs};
  return {spec, problems, notes};
};

/** The vp launcher a job runs: set by cli/vp.mjs; falls back to the one next to this file in a source checkout. */
const vpBin = () => process.env.VP_BIN ?? fileURLToPath(new URL('./vp.mjs', import.meta.url));

/** The useful end of a failed command's output: stack frames and Node's version banner dropped, last 8 lines. */
export const failureReason = (out: string) =>
  out.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() && !/^\s+at\s/.test(l) && !/^Node\.js v\d/.test(l) && !/^\s*\^+\s*$/.test(l)).slice(-8).join('\n');

/** Default executor: `node vp.mjs <args>` in the channel root, output to the job log. */
export const spawnExecutor: Executor = (job, {root, log, env, confirmPaid}) => {
  const out = createWriteStream(log, {flags: 'a'});
  const args = [...job.args, ...(job.paid && confirmPaid ? ['--confirm'] : [])];
  out.write(`\n=== ${new Date().toISOString()} vp ${args.join(' ')}\n`);
  const child = spawn(process.execPath, [vpBin(), ...args], {cwd: root, env: {...process.env, ...env, FORCE_COLOR: '0'}, stdio: ['ignore', 'pipe', 'pipe']});
  let tail = '';
  const keep = (b: Buffer) => { out.write(b); tail = (tail + b.toString()).slice(-4000); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  const done = new Promise<{code: number | null; tail?: string}>((res) => {
    child.on('error', (e) => { out.end(`\n${e.message}\n`); res({code: -1, tail: e.message}); });
    child.on('close', (code) => { out.end(`=== exit ${code}\n`); res({code, tail: failureReason(tail)}); });
  });
  return {pid: child.pid, done, kill: () => child.kill('SIGTERM')};
};

export type StartOptions = {concurrency?: number; limits?: Record<string, number>; confirm?: boolean; retryFailed?: boolean; retries?: number; onEvent?: (e: RunEvent) => void};
export const startQueue = (id: string, o: StartOptions = {}) =>
  runQueue(queueStore(), id, {exec: spawnExecutor, concurrency: o.concurrency, limits: o.limits, confirmPaid: o.confirm, retryFailed: o.retryFailed, retries: o.retries, onEvent: o.onEvent});

export const channelQueueSummary = (id: string, o: {concurrency?: number} = {}) => summarizeQueue(queueStore().read(id), readLedger(), channelPricing(), {concurrency: o.concurrency});

/* ---------------- CLI ---------------- */

const table = (rows: string[][]) => {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? '').length)));
  return rows.map((r) => r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(w[i]))).join('  ')).join('\n');
};
const MARKS: Record<string, string> = {pending: '·', running: '>', done: 'ok', failed: 'FAIL', blocked: 'blocked', held: 'held'};

const printPlan = (p: Preflight) => {
  console.log(`queue ${p.spec.id}: ${p.spec.title}`);
  console.log(table([['job', 'after', 'est.'], ...p.spec.jobs.map((j) => [j.id, j.after.join(',') || '-', [j.estimate?.seconds !== undefined ? fmtDuration(j.estimate.seconds) : '?', j.estimate?.credits !== undefined ? `${j.estimate.credits} cr` : ''].filter(Boolean).join(', ')])]));
  const total = p.spec.jobs.reduce((a, j) => a + (j.estimate?.seconds ?? 0), 0);
  console.log(`\n${p.spec.jobs.length} jobs, ~${fmtDuration(total)} of machine work`);
  for (const n of p.notes) console.log(`note  ${n}`);
  for (const x of p.problems) console.log(`STOP  ${x}`);
};

const printStatus = (id: string, concurrency?: number) => {
  const s = channelQueueSummary(id, {concurrency});
  const pricing = channelPricing();
  console.log(`queue ${s.id}: ${s.title}${s.running ? '  (running)' : ''}`);
  console.log(table([['job', 'status', 'time', 'est.', 'spent'], ...s.jobs.map((j) => [j.id, MARKS[j.status] ?? j.status, j.seconds !== undefined ? fmtDuration(j.seconds) : '', j.estimateS !== undefined ? fmtDuration(j.estimateS) : '', j.credits ? `${j.credits} cr ${fmtBoth(j.usd, pricing.fx)}` : ''])]));
  const c = s.counts;
  console.log(`\n${c.done}/${s.total} done, ${c.running} running, ${c.pending} pending${c.failed ? `, ${c.failed} failed` : ''}${c.blocked ? `, ${c.blocked} blocked` : ''}${c.held ? `, ${c.held} held (paid: run --confirm)` : ''}`);
  console.log(`machine time ${fmtDuration(s.spentSeconds)}; left ~${fmtDuration(s.leftSeconds)}${s.leftUnknown ? ` (+${s.leftUnknown} jobs unestimated)` : ''}; spent ${s.credits} credits = ${fmtBoth(s.usd, pricing.fx)}${s.plannedUsd ? `; paid work still planned ~${fmtBoth(s.plannedUsd, pricing.fx)}` : ''}`);
  for (const j of s.jobs.filter((j) => j.status === 'failed' || j.status === 'blocked' || j.status === 'held')) console.log(`\n${j.id} ${j.status}: ${(j.reason ?? '').split('\n').slice(-6).join('\n  ')}${j.status === 'failed' ? `\n  log: ${queueStore().logFile(s.id, j.id)}` : ''}`);
  return s;
};

const flag = (args: string[], k: string) => args.includes(`--${k}`);
const opt = (args: string[], ...ks: string[]) => { for (const k of ks) { const i = args.indexOf(k); if (i >= 0) return args[i + 1]; } return undefined; };
const positional = (args: string[]) => {
  const withValue = new Set(['--lang', '--steps', '-j', '--concurrency', '--retries', '--title', '--provider']);
  return args.filter((a, i) => !a.startsWith('-') && !withValue.has(args[i - 1]));
};

const run = async (id: string, args: string[]) => {
  const concurrency = Number(opt(args, '-j', '--concurrency') ?? 2);
  const confirm = flag(args, 'confirm');
  console.log(`running queue ${id} (${concurrency} at once; limits ${Object.entries(DEFAULT_LIMITS).map(([k, v]) => `${k} ${v}`).join(', ')}) on ${hostname()}. Ctrl-C or \`vp queue stop\` pauses; \`vp queue run\` resumes.`);
  const t0 = Date.now();
  const sum = await startQueue(id, {
    concurrency, confirm, retryFailed: flag(args, 'retry-failed'), retries: Number(opt(args, '--retries') ?? 0),
    onEvent: (e) => {
      const t = fmtDuration((Date.now() - t0) / 1000).padStart(10);
      if (e.type === 'start') console.log(`${t}  start  ${e.job}`);
      else if (e.type === 'end') console.log(`${t}  ${e.status.padEnd(6)} ${e.job}${e.seconds !== undefined ? ` (${fmtDuration(e.seconds)})` : ''}`);
      else if (e.type === 'skip') console.log(`${t}  ${e.status.padEnd(6)} ${e.job}: ${e.reason}`);
      else console.log(`${t}  stopping: ${e.reason} (running jobs go back to pending)`);
    },
  });
  console.log('');
  printStatus(id, concurrency);
  return sum.counts.failed || sum.counts.blocked ? 1 : 0;
};

export const queueMain = async (argv: string[]): Promise<number> => {
  const [sub, ...args] = argv;
  const store = queueStore();
  const idOrLatest = () => {
    const id = positional(args)[0] ?? store.latest();
    if (!id) throw new Error('no queues yet: vp queue add <video...> | --all');
    return id;
  };
  switch (sub) {
    case 'add': case 'plan': {
      const steps = (opt(args, '--steps')?.split(',') ?? undefined) as Step[] | undefined;
      const p = await planChannelQueue({videos: positional(args), all: flag(args, 'all'), langs: opt(args, '--lang')?.split(','), steps, draft: flag(args, 'draft'), finalVoice: flag(args, 'final-voice'), voiceProvider: opt(args, '--provider'), allowBelowStandard: flag(args, 'allow-below-standard'), title: opt(args, '--title')});
      printPlan(p);
      if (sub === 'plan') return p.problems.length ? 1 : 0;
      if (p.problems.length && !flag(args, 'force')) { console.log('\nnot queued: fix the STOP lines (or --force to queue anyway; those jobs will fail)'); return 1; }
      store.create(p.spec);
      console.log(`\nqueued: ${store.dir(p.spec.id)}`);
      if (!flag(args, 'run')) { console.log(`start: vp queue run ${p.spec.id}${p.spec.jobs.some((j) => j.paid) ? ' --confirm   (paid jobs are held without --confirm)' : ''}`); return 0; }
      return run(p.spec.id, args);
    }
    case 'run': return run(idOrLatest(), args);
    case 'status': {
      const id = idOrLatest();
      if (flag(args, 'json')) { console.log(JSON.stringify(channelQueueSummary(id), null, 2)); return 0; }
      printStatus(id);
      return 0;
    }
    case 'list': {
      const ids = store.ids();
      if (!ids.length) { console.log('no queues'); return 0; }
      console.log(table([['id', 'title', 'done', 'state'], ...ids.map((id) => { const q = store.read(id); const s = summarizeQueue(q, [], channelPricing()); const c = s.counts; return [id, q.title, `${c.done}/${s.total}`, s.running ? 'running' : c.failed ? `${c.failed} failed` : c.held ? `${c.held} held` : c.pending + c.blocked ? 'paused' : 'finished']; })]));
      return 0;
    }
    case 'stop': {
      const id = idOrLatest();
      console.log(store.requestStop(id) ? `asked queue ${id} to stop` : `queue ${id} is not running`);
      return 0;
    }
    case 'rm': {
      const id = positional(args)[0];
      if (!id) throw new Error('usage: vp queue rm <id>');
      store.remove(id);
      console.log(`removed ${id}`);
      return 0;
    }
    default:
      console.log('usage: vp queue add <video...>|--all [--lang en,te] [--steps validate,voice,stills,render] [--draft] [--final-voice] [--provider p] [--run]\n       vp queue run [<id>] [-j 2] [--confirm] [--retry-failed]\n       vp queue status|stop [<id>] | list | rm <id>\n(steps: ' + STEP_ORDER.join(', ') + ')');
      return sub ? 2 : 0;
  }
};

if (import.meta.url === `file://${process.argv[1]}`) {
  try { process.exitCode = await queueMain(process.argv.slice(2)); } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
}
