/**
 * The eval suite: the same step on the same topics, on every engine, scored the same way, kept in the store so the
 * scoreboard can compare engines, models and platform versions over time, and a drop can stop a change.
 *
 * suite.json:
 *   {"name": "shots", "step": "shots", "engines": ["claude", "codex"], "models": {"claude": "sonnet"},
 *    "topics": [{"slug": "gps-clocks"}, {"slug": "jet", "from": "jet-blades"}], // suites/topics/<slug>, or this video of the channel
 *    "keep": ["brief.md", "facts.md", "story.md"],                     // files copied (the step's inputs)
 *    "scorer": {"vp": ["helper", "critic", "{slug}", "Score shots.json 0-10 ... end with SCORE: n"], "pattern": "SCORE:\\s*(\\d+(?:\\.\\d+)?)"},
 *    "dropLimit": 1.0}                                                 // a mean this much below the last run fails
 * Each run gets its own copy of the channel (.harness/bench/<batch>/<engine>-<topic>/) with only the topic's video
 * (bench-<suite>-<slug>-<engine>), a fresh ledger, and a channel.yaml whose research and story helpers run on the
 * engine under test: otherwise every engine hands its research to the same helper model and the bench compares
 * write-ups, not engines. The critic stays the channel's, so one judge scores every engine.
 */
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {isAbsolute, join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseDocument} from 'yaml';
import {z} from 'zod';
import {channelInfo} from './channel';
import {ENGINES, type EngineId} from './engines';
import {runStep, type StepRun} from './runner';
import {STEPS, type StepId} from './steps';
import {newId, type DocStore, type Item} from './store';
import {runVp} from './vprun';

export const Suite = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  step: z.string().refine((s) => s in STEPS, 'a harness step'),
  engines: z.array(z.enum(ENGINES as [EngineId, ...EngineId[]])).min(1),
  models: z.record(z.string(), z.string()).default({}),
  topics: z.array(z.object({slug: z.string().regex(/^[a-z0-9][a-z0-9-]*$/), from: z.string().optional()})).min(1),
  keep: z.array(z.string()).default(['brief.md']),
  scorer: z.object({vp: z.array(z.string()).min(1), pattern: z.string().default('SCORE:\\s*(\\d+(?:\\.\\d+)?)')}),
  dropLimit: z.number().nonnegative().default(1),
});
export type Suite = z.infer<typeof Suite>;

export type Score = {id: string; batch: string; suite: string; step: string; engine: EngineId; model?: string; slug: string; at: string; ok: boolean;
  score?: number; usd?: number;
  /** API-equivalent USD of the vp helpers the engine called (research, story), and of the critic, from the copy's ledger. */
  helperUsd?: number; criticUsd?: number; ms: number; tokens: number; run: string; platform?: string; note?: string;
  /** What was asked for (engine or engine:model), and who judged. */
  asked?: string; judge?: string};

const pk = (channel: string) => `SCORE#${channel}`;
const of = (i: Item): Score => { const {pk: _p, sk: _s, _v, ...rest} = i; return rest as unknown as Score; };

export const parseScore = (text: string, pattern: string): number | undefined => {
  const all = [...text.matchAll(new RegExp(pattern, 'gi'))];
  const m = all.at(-1); // the last one: a critic may quote the format first
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** The suites and topics that come with the harness: the same input for every channel and every run. */
const SUITES = fileURLToPath(new URL('../suites/', import.meta.url));
export const suiteNames = (dir = SUITES) => readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
/** A suite by name (the ones above) or by file. */
export const loadSuite = (x: string): Suite => {
  const own = join(SUITES, `${x}.json`), file = /^[a-z0-9-]+$/.test(x) && existsSync(own) ? own : x;
  if (!existsSync(file)) throw new Error(`no suite "${x}": ${suiteNames().join(', ')}, or a file`);
  return Suite.parse(JSON.parse(readFileSync(file, 'utf8')));
};
/** A topic's input folder: a video of the channel when the suite names one or has no topic of its own, else the suite's. */
const topicDir = (videos: string, t: Suite['topics'][number]) => {
  const own = join(SUITES, 'topics', t.slug);
  return !t.from && existsSync(own) ? own : join(videos, t.from ?? t.slug);
};

/** The instructions a score was made with: a hash of the video skill and the step prompts, so an edit to either shows. */
export const platformVersion = (vp: string[]): string | undefined => {
  const cli = vp.find((a) => a.endsWith('vp.mjs'));
  const skill = cli && join(cli, '..', '..', 'skills', 'video-explainer');
  if (!skill || !existsSync(skill)) return undefined;
  const h = createHash('sha256');
  const walk = (d: string) => { for (const f of readdirSync(d, {withFileTypes: true}).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = join(d, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.md')) h.update(f.name).update(readFileSync(p)); } };
  walk(skill);
  h.update(readFileSync(fileURLToPath(new URL('./steps.ts', import.meta.url))));
  return h.digest('hex').slice(0, 8);
};

/** The model that judges: the channel's critic. Scores from two judges are not compared. */
export const judgeOf = (channel: string): string => String(parseDocument(readFileSync(join(channel, 'channel.yaml'), 'utf8')).getIn(['explainer', 'critic']) ?? 'default');

/** The helper model value for channel.yaml explainer.research/story: the engine under test, on the suite's model. */
export const helperRef = (engine: EngineId, model?: string) => (engine === 'claude' ? model ?? 'default' : model ? `${engine}:${model}` : engine);

/** A channel copy for one bench run: everything but videos, outputs, ledger and harness state; node_modules linked. */
export const benchChannel = (src: string, dest: string, o: {engine: EngineId; model?: string; slug: string; /** The topic's input folder. */ from: string; keep: string[]}) => {
  const info = channelInfo(src), doc = parseDocument(readFileSync(join(src, 'channel.yaml'), 'utf8'));
  const first = (p: string) => p.split(/[\\/]/)[0];
  const ledger = String(doc.getIn(['paths', 'ledger']) ?? 'ledger/voice-credits.jsonl'), outDir = String(doc.getIn(['paths', 'out']) ?? 'out');
  if (isAbsolute(ledger) || ledger.split(/[\\/]/).includes('..')) throw new Error(`paths.ledger "${ledger}" is outside the channel: a bench copy could not keep its own ledger`);
  const skip = new Set([first(relative(src, info.videos)), first(ledger), first(outDir), '.harness', '.git', '.agents', 'node_modules']);
  rmSync(dest, {recursive: true, force: true}); mkdirSync(dest, {recursive: true});
  for (const e of readdirSync(src)) if (!skip.has(e)) cpSync(join(src, e), join(dest, e), {recursive: true});
  if (existsSync(join(src, 'node_modules'))) symlinkSync(join(src, 'node_modules'), join(dest, 'node_modules'), 'dir');
  const ref = helperRef(o.engine, o.model);
  doc.setIn(['explainer', 'research'], ref); doc.setIn(['explainer', 'story'], ref);
  writeFileSync(join(dest, 'channel.yaml'), doc.toString());
  const dir = join(channelInfo(dest).videos, o.slug);
  mkdirSync(dir, {recursive: true});
  for (const f of o.keep) if (existsSync(join(o.from, f))) cpSync(join(o.from, f), join(dir, f), {recursive: true});
  // vp reads VOICE_LEDGER before paths.ledger: point it inside the copy so helpers never write the owner's ledger
  return {dir: dest, video: dir, env: {VOICE_LEDGER: join(dest, ledger)}};
};

/** API-equivalent USD in a channel's vp ledger (helpers and critic are vp's own agent runs). */
const ledgerUsd = async (vp: string[], channel: string, env: Record<string, string>): Promise<number | undefined> => {
  const r = await runVp(['ledger', '--all', '--json'], {vp, cwd: channel, env, agentRun: true, timeoutMs: 60_000});
  try { const t = (JSON.parse(r.out.slice(r.out.indexOf('{'))) as {total: {usd: number; claudeUsd: number}}).total; return t.usd + t.claudeUsd; } catch { return undefined; }
};

export type BenchOptions = {store: DocStore; channel: string; vp: string[]; suite: Suite; log?: (m: string) => void;
  run?: (o: Parameters<typeof runStep>[0]) => Promise<StepRun>};

export const runBench = async (o: BenchOptions): Promise<Score[]> => {
  const ch = channelInfo(o.channel), log = o.log ?? (() => undefined), out: Score[] = [];
  const platform = platformVersion(o.vp), judge = judgeOf(o.channel), run = o.run ?? runStep, batch = newId();
  // every topic's inputs must exist before anything runs: a typo must not become a scoreboard baseline
  for (const t of o.suite.topics) {
    const src = topicDir(ch.videos, t);
    if (!existsSync(src)) throw new Error(`suite ${o.suite.name}: no video "${t.from ?? t.slug}" in ${ch.videos}`);
    if (!existsSync(join(src, 'brief.md'))) throw new Error(`suite ${o.suite.name}: ${t.from ?? t.slug} has no brief.md`);
  }
  // the agents' jobs, approvals and lessons during a bench go to a store of the batch's own, never the owner's inboxes
  const storeSpec = join(o.channel, '.harness', 'bench', batch, 'store');
  for (const t of o.suite.topics) for (const engine of o.suite.engines) {
    const slug = `bench-${o.suite.name}-${t.slug}-${engine}`, model = o.suite.models[engine];
    const home = join(o.channel, '.harness', 'bench', batch);
    const {dir: copy, video, env} = benchChannel(o.channel, join(home, `${engine}-${t.slug}`), {engine, model, slug, from: topicDir(ch.videos, t), keep: o.suite.keep});
    log(`${engine} ${o.suite.step} ${t.slug} (helpers on ${helperRef(engine, model)})…`);
    const r = await run({engine, step: o.suite.step as StepId, slug, channel: copy, model, vp: o.vp.join(' '), storeSpec, env: {...env, HARNESS_PLATFORM_STORE: storeSpec},
      runsDir: join(o.channel, '.harness', 'runs'), pricesFrom: o.channel});
    const helperUsd = await ledgerUsd(o.vp, copy, env);
    let score: number | undefined, note: string | undefined, criticUsd: number | undefined;
    if (r.ok) {
      const sr = await runVp(o.suite.scorer.vp.map((a) => a.replaceAll('{slug}', slug)), {vp: o.vp, cwd: copy, env, agentRun: true, timeoutMs: 20 * 60_000});
      score = sr.code === 0 ? parseScore(sr.out, o.suite.scorer.pattern) : undefined;
      if (score === undefined) note = `scorer gave no score (exit ${sr.code}): ${sr.out.trim().slice(-300)}`;
      const all = await ledgerUsd(o.vp, copy, env);
      if (all !== undefined && helperUsd !== undefined) criticUsd = all - helperUsd;
    } else note = r.usage.error ?? `engine exit ${r.code}`;
    // keep what the engine made (for review), drop the rest of the copy so batches don't pile up channel copies
    cpSync(video, join(home, 'videos', slug), {recursive: true});
    rmSync(copy, {recursive: true, force: true});
    const s: Score = {id: newId(), batch, suite: o.suite.name, step: o.suite.step, engine, ...(r.model ? {model: r.model} : {}), slug: t.slug, at: new Date().toISOString(),
      ok: r.ok, ...(score !== undefined ? {score} : {}), ...(r.usd !== undefined ? {usd: r.usd} : {}), ...(helperUsd ? {helperUsd} : {}), ...(criticUsd ? {criticUsd} : {}), ms: r.ms, tokens: r.usage.input + r.usage.output, run: r.run,
      asked: helperRef(engine, model), judge, ...(platform ? {platform} : {}), ...(note ? {note} : {})};
    await o.store.put({pk: pk(ch.id), sk: `${o.suite.name}#${s.id}`, ...s}, {ifVersion: 0});
    log(`  ${r.ok ? 'ok' : 'failed'}${score !== undefined ? `, score ${score}` : ''}${note ? ` (${note.slice(0, 120)})` : ''}`);
    out.push(s);
  }
  return out;
};

export const listScores = async (s: DocStore, channel: string, suite?: string) =>
  (await s.query(pk(channel), suite ? {skPrefix: `${suite}#`} : {})).filter((i) => i.kind !== 'verdict').map(of);

export type Row = {suite: string; engine: string; model: string; platform: string; n: number; ok: number; mean?: number; min?: number; usd?: number;
  /** Mean API-equivalent USD of the vp helpers the engine called (research, story); the critic's cost is left out. */
  helperUsd?: number; sec: number; last: string};

/** One row per suite x engine x model x platform version, newest batch last within each. */
export const scoreboard = (scores: Score[]): Row[] => {
  const g = new Map<string, Score[]>();
  for (const s of scores) { const k = [s.suite, s.engine, s.model ?? '', s.platform ?? ''].join('\u0000'); g.set(k, [...(g.get(k) ?? []), s]); }
  return [...g.entries()].map(([k, xs]) => {
    const [suite, engine, model, platform] = k.split('\u0000');
    const sc = xs.map((x) => x.score).filter((x): x is number => x !== undefined), usd = xs.map((x) => x.usd).filter((x): x is number => x !== undefined);
    return {suite, engine, model, platform, n: xs.length, ok: xs.filter((x) => x.ok).length,
      ...(sc.length ? {mean: sc.reduce((a, b) => a + b, 0) / sc.length, min: Math.min(...sc)} : {}),
      ...(usd.length ? {usd: usd.reduce((a, b) => a + b, 0) / usd.length} : {}),
      ...(xs.some((x) => x.helperUsd) ? {helperUsd: xs.reduce((a, x) => a + (x.helperUsd ?? 0), 0) / xs.length} : {}),
      sec: xs.reduce((a, x) => a + x.ms, 0) / xs.length / 1000, last: xs.map((x) => x.at).sort().at(-1)!};
  }).sort((a, b) => (a.suite + a.engine + a.last < b.suite + b.engine + b.last ? -1 : 1));
};

/** A batch's verdict, kept so the next gate compares against the last ACCEPTED batch, never a regressed one. */
export type BatchVerdict = {batch: string; suite: string; at: string; accepted: string[]; dropped: string[]; by: 'gate' | 'owner'};
const verdictSk = (suite: string, batch: string) => `${suite}#~batch#${batch}`;

export const saveVerdict = async (s: DocStore, channel: string, v: BatchVerdict) =>
  s.put({pk: pk(channel), sk: verdictSk(v.suite, v.batch), kind: 'verdict', ...v});
export const listVerdicts = async (s: DocStore, channel: string, suite: string): Promise<BatchVerdict[]> =>
  (await s.query(pk(channel), {skPrefix: `${suite}#~batch#`})).map((i) => { const {pk: _p, sk: _s, _v, kind: _k, ...rest} = i; return rest as unknown as BatchVerdict; });

/** The owner accepts a batch's drop on purpose (a model change that is worth it): it becomes the baseline. */
export const acceptBatch = async (s: DocStore, channel: string, suite: string, batch: string) => {
  const v = (await listVerdicts(s, channel, suite)).find((x) => x.batch === batch);
  if (!v) throw new Error(`no batch ${batch} in suite ${suite}`);
  return saveVerdict(s, channel, {...v, accepted: [...new Set([...v.accepted, ...v.dropped])], dropped: [], by: 'owner'});
};

/**
 * The regression gate: for each engine, this batch's mean against that engine's last accepted batch of the suite.
 * Another judge means no comparison. A failed run counts as 0, so an engine that stops working fails the gate too.
 */
export const gate = (batch: Score[], history: Score[], verdicts: BatchVerdict[], dropLimit: number): {engine: string; now: number; before?: number; pass: boolean}[] => {
  const mean = (xs: Score[]) => xs.reduce((a, x) => a + (x.ok ? x.score ?? 0 : 0), 0) / xs.length;
  const id = batch[0]?.batch;
  return [...new Set(batch.map((b) => b.engine))].map((engine) => {
    const now = mean(batch.filter((b) => b.engine === engine));
    const base = verdicts.filter((v) => v.batch !== id && v.accepted.includes(engine)).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
    const judge = batch.find((b) => b.engine === engine)?.judge;
    const prev = base ? history.filter((h) => h.batch === base.batch && h.engine === engine && (h.judge ?? judge) === judge) : [];
    const before = prev.length ? mean(prev) : undefined;
    return {engine, now, ...(before !== undefined ? {before} : {}), pass: before === undefined || now >= before - dropLimit};
  });
};

/** Why a suite should run again: it never ran on this engine, or what it measured has changed since. */
export type Due = 'never run' | 'the instructions changed' | 'the model changed' | 'the judge changed' | 'the last run did not finish';
export type SuiteStatus = {suite: string; step: string; topics: number; due: Due[]; at?: string; batch?: string; mean?: number; before?: number; dropped?: boolean; failed?: number};

/** Each suite's last batch on this engine, against what a run would use now. */
export const suiteStatus = (suites: Suite[], scores: Score[], verdicts: BatchVerdict[], now: {engine: EngineId; asked: string; judge: string; platform?: string}): SuiteStatus[] => suites.map((s) => {
  const base = {suite: s.name, step: s.step, topics: s.topics.length};
  const mine = scores.filter((x) => x.suite === s.name && x.engine === now.engine).sort((a, b) => (a.at < b.at ? 1 : -1));
  const last = mine.filter((x) => x.batch === mine[0]?.batch);
  if (!last.length) return {...base, due: ['never run']};
  const [x] = last, verdict = verdicts.find((v) => v.suite === s.name && v.batch === x.batch);
  const [g] = gate(last, scores, verdicts.filter((v) => v.suite === s.name && v.at < x.at), s.dropLimit);
  const due: Due[] = [...(x.platform !== now.platform ? ['the instructions changed' as const] : []), ...(x.asked !== now.asked ? ['the model changed' as const] : []),
    ...(x.judge !== now.judge ? ['the judge changed' as const] : []), ...(!verdict || last.length < s.topics.length ? ['the last run did not finish' as const] : [])];
  return {...base, due, at: x.at, batch: x.batch, mean: g.now, ...(g.before !== undefined ? {before: g.before} : {}), dropped: !!verdict?.dropped.includes(now.engine), failed: last.filter((y) => !y.ok || y.score === undefined).length};
});
