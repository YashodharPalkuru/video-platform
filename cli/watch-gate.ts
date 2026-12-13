/**
 * The Watch gate (studio step "Watch", after Stills, before Render; docs/standard.md §13): a blind panel of fresh,
 * read-only coding-agent runs watches every section of the video and scores whether the motion explains the words.
 *   vp watch-gate <video> [--lang en,es] [--panel 3] [--dry]
 * 1. A quick render: about 4 frames a second at quarter size, no audio (the reviewers cannot hear; the cues carry the words).
 * 2. Clips: one per script section, or about 20-40 s of whole scenes (standard.watch.clipS). Per clip a pack like
 *    `vp watch`: timestamped contact sheets, the narration with times, one brief per reviewer (cli/watch.ts prepare).
 * 3. standard.watch.panel reviewer runs per clip, through the queue's executor (the one studio review runs use:
 *    same agent arguments, read-only tools, stream parsing, cost ledger), on models.steps.watch or the review model.
 * 4. watch.json per language: median scores per section, pass/fail and the faults the reviewers named. The studio
 *    reads it as a gate (src/standard/early.ts watchGate); Autopilot sends failing sections back to Visuals.
 * Only the base language is watched (the motion is the same in every language); others get a skipped watch.json.
 * Exit 0 when watch.json is written, pass or fail (the gate decides); 1 when a section got no usable verdict.
 * --dry: packs only, no reviewers (look at what they would get).
 */
import {isMain} from '../src/host/os';
import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {renderFrames} from '@remotion/renderer';
import {OUT, loadChannel} from './channel';
import {arg, browserExecutable, browserLog, chromiumOptions, fileArg, getBundle, getComposition, loadStoryboard, RENDER_TIMEOUT} from './remotion';
import {prepare} from './watch';
import {createExecutor} from './queue-exec';
import {cuesFromWords, parseVerdict, watchClips, watchSection, WATCH_KEYS, type Verdict, type WatchClip, type WatchResult} from '../src/standard/watch';
import {adapter} from '../src/agents';
import {agentBin} from '../src/agents/setup';
import {claudeBin} from '../src/studio/setup';
import {watchModel, type ModelsConfig} from '../src/models/config';
import type {AgentsConfig} from '../src/agents/config';
import type {Channel} from '../src/schema/channel';
import type {Plan} from '../src/engine/plan';
import type {Lang} from '../src/schema/storyboard';

/** Frames a second the reviewers see (the contact sheets' rate). */
const FPS = 4;

/** Every ~1/FPS s of the video at quarter size, no audio -> one small mp4 (as Stills' pace probe does at 1/5). */
async function quickRender(c: {comp: any; serveUrl: string; inputProps: any; plan: Plan}, dir: string): Promise<string> {
  const tmp = join(dir, 'watch-frames');
  rmSync(tmp, {recursive: true, force: true}); mkdirSync(tmp, {recursive: true});
  try {
    const nth = Math.max(1, Math.floor(c.plan.fps / FPS));
    await renderFrames({composition: c.comp, serveUrl: c.serveUrl, inputProps: c.inputProps, outputDir: tmp, everyNthFrame: nth, scale: 0.25, imageFormat: 'jpeg', jpegQuality: 90, muted: true,
      browserExecutable, chromiumOptions, timeoutInMilliseconds: RENDER_TIMEOUT, onBrowserLog: browserLog, onStart: () => undefined, onFrameUpdate: () => undefined});
    const frames = readdirSync(tmp).filter((f) => /\.jpe?g$/.test(f)).sort();
    frames.forEach((f, i) => renameSync(join(tmp, f), join(tmp, `w${String(i + 1).padStart(6, '0')}.jpg`)));
    const video = join(dir, 'watch-probe.mp4');
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(c.plan.fps / nth), '-start_number', '1', '-i', join(tmp, 'w%06d.jpg'), '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-pix_fmt', 'yuv420p', '-crf', '18', video]);
    return video;
  } finally { rmSync(tmp, {recursive: true, force: true}); }
}

/** The narration of a clip as cues, times from the clip's start. */
const clipCues = (plan: Plan, c: WatchClip) => plan.scenes.filter((s) => c.scenes.includes(s.id))
  .flatMap((s) => cuesFromWords(s.words.map((w) => ({text: w.text, start: (s.from + w.from) / plan.fps - c.from, end: (s.from + w.to) / plan.fps - c.from}))));

/** What a reviewer is told on top of the brief: it is one of several, blind, and must not touch anything. */
export const reviewerPrompt = (brief: string) => `${brief}\n\nYou are one of several independent reviewers; you see nothing of the others. Read the sheet images with the Read tool. Do not edit or create any file.`;

type Job = {clip: WatchClip; dir: string; letter: string; brief: string};

/** Runs every reviewer (a few at a time) and returns the verdicts per clip id. Each answer is saved as verdict-<x>.json. */
async function runPanel(jobs: Job[], o: {root: string; slug: string; lang: string; ch: Channel}): Promise<{verdicts: Record<string, Verdict[]>; costUsd: number; model?: string}> {
  const models = (o.ch as Channel & {models?: ModelsConfig}).models;
  const on = watchModel(models, process.env);
  const ag = adapter(on.agent);
  const bin = on.agent === 'claude' ? claudeBin(process.env.STUDIO_WORKSPACE ?? dirname(o.root)) : agentBin(on.agent, process.env.STUDIO_WORKSPACE ?? dirname(o.root));
  const promptsFlag = on.agent === 'claude' && `${spawnSync(bin, ['--help'], {encoding: 'utf8', timeout: 10000}).stdout ?? ''}`.includes('--permission-prompts');
  const isolate = !!(o.ch as Channel & {agents?: AgentsConfig}).agents?.isolate;
  const exec = createExecutor({claudeBin: on.agent === 'claude' ? bin : undefined, agentBin: () => bin});
  const verdicts: Record<string, Verdict[]> = {};
  let costUsd = 0;
  const one = async (j: Job) => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const args = ag.args({prompt: reviewerPrompt(j.brief), addDirs: [], promptsFlag, model: on.model, readOnly: true, isolate});
      const log = join(j.dir, `reviewer-${j.letter}.log`);
      const r = await exec({id: `${o.slug}.${o.lang}.watch.${j.clip.id}.${j.letter}`, slug: o.slug, lang: o.lang, step: 'watch', kind: 'claude', ...(on.agent !== 'claude' ? {agent: on.agent} : {}), args, after: [], slot: 'claude'},
        {root: o.root, log, env: {}, confirmPaid: false}).done;
      costUsd += r.meta?.costUsd ?? 0;
      try {
        const v = parseVerdict(r.meta?.result ?? '');
        writeFileSync(join(j.dir, `verdict-${j.letter}.json`), JSON.stringify(v, null, 2));
        (verdicts[j.clip.id] ??= []).push(v);
        return;
      } catch (e) {
        console.log(`  ${j.clip.id} reviewer ${j.letter}: no usable verdict (${(e as Error).message}${r.code ? `, exit ${r.code}${r.tail ? `: ${r.tail.split('\n').at(-1)}` : ''}` : ''})${attempt === 1 ? ', asking again' : ''}`);
      }
    }
  };
  const width = Math.max(1, Number(process.env.VP_WATCH_CONCURRENCY ?? 3));
  const queue = [...jobs];
  await Promise.all(Array.from({length: Math.min(width, queue.length)}, async () => { for (let j = queue.shift(); j; j = queue.shift()) await one(j); }));
  return {verdicts, costUsd: +costUsd.toFixed(4), model: on.model ?? (on.agent !== 'claude' ? on.agent : undefined)};
}

export async function runWatchGate(file: string, langs?: Lang[], o: {panel?: number; dry?: boolean} = {}): Promise<boolean> {
  const ch = loadChannel();
  const sb = loadStoryboard(file);
  const std = ch.standard.watch;
  const panel = o.panel ?? std.panel;
  const target = {panel, explains: std.explains, overall: std.overall};
  const base = sb.meta.base ?? ch.baseLanguage;
  const root = process.cwd();
  let ok = true;
  let serveUrl: string | undefined;
  for (const lang of langs ?? sb.meta.langs) {
    const dir = resolve(OUT(), sb.meta.slug, lang);
    mkdirSync(dir, {recursive: true});
    const write = (r: WatchResult) => writeFileSync(join(dir, 'watch.json'), JSON.stringify(r, null, 2) + '\n');
    const now = () => new Date().toISOString();
    if (!std.gate) { write({ok: true, lang, checkedAt: now(), target, skipped: 'standard.watch.gate is off in channel.yaml', sections: []}); console.log(`${lang}: not watched (standard.watch.gate off)`); continue; }
    if (lang !== base) { write({ok: true, lang, checkedAt: now(), target, skipped: `only the base language (${base}) is watched: the motion is the same in every language`, sections: []}); console.log(`${lang}: not watched (base language ${base} only)`); continue; }
    serveUrl ??= await getBundle();
    const c = await getComposition(serveUrl, sb, lang);
    const sections = Object.fromEntries(sb.scenes.map((s) => [s.id, s.section]));
    const clips = watchClips(c.plan, sections, {min: std.clipS[0], max: std.clipS[1]});
    const t0 = Date.now();
    const video = await quickRender({...c, serveUrl}, dir);
    console.log(`${lang}: quick render ${((Date.now() - t0) / 1000).toFixed(0)}s · ${clips.length} section${clips.length === 1 ? '' : 's'} · ${panel} reviewer${panel === 1 ? '' : 's'} each`);
    const jobs: Job[] = [];
    rmSync(join(dir, 'watch'), {recursive: true, force: true});
    for (const clip of clips) {
      const cdir = join(dir, 'watch', clip.id);
      const pack = prepare({video, dir: cdir, from: clip.from, to: clip.to, cues: clipCues(c.plan, clip), panel, fps: FPS});
      writeFileSync(join(cdir, 'clip.json'), JSON.stringify(clip, null, 2));
      pack.briefs.forEach((b, i) => jobs.push({clip, dir: cdir, letter: String.fromCharCode(97 + i), brief: readFileSync(b, 'utf8')}));
    }
    if (o.dry) { console.log(`  packs only (--dry): ${join(dir, 'watch')}`); continue; }
    const r = await runPanel(jobs, {root, slug: sb.meta.slug, lang, ch});
    const missing = clips.filter((x) => !r.verdicts[x.id]?.length);
    if (missing.length) {
      console.error(`${lang}: no reviewer gave a usable verdict for ${missing.map((x) => x.scenes.join(', ')).join(' · ')} (logs in ${join(dir, 'watch')})`);
      rmSync(join(dir, 'watch.json'), {force: true});
      process.exitCode = 1;
      ok = false;
      continue;
    }
    const out = clips.map((x) => watchSection(x, r.verdicts[x.id], target));
    const res: WatchResult = {ok: out.every((x) => x.pass), lang, checkedAt: now(), target, ...(r.model ? {model: r.model} : {}), sections: out, costUsd: r.costUsd};
    write(res);
    for (const x of out) console.log(`  ${x.pass ? 'ok  ' : 'FAIL'} ${x.scenes.join(', ')} · ${WATCH_KEYS.map((k) => `${k} ${x.scores[k]}`).join(' · ')} · overall ${x.overall} (${x.reviewers} reviewers)${x.pass ? '' : `\n       ${x.faults.slice(0, 3).join('; ')}`}`);
    console.log(`  ${res.ok ? 'every section explains itself' : `${out.filter((x) => !x.pass).length} section(s) below target (explains ${target.explains}, overall ${target.overall})`} · ${jobs.length} reviewer runs${r.costUsd ? ` · $${r.costUsd.toFixed(2)} API-equivalent` : ''}`);
    ok &&= res.ok;
  }
  return ok;
}

if (isMain(import.meta.url)) {
  const f = fileArg();
  if (!f || !existsSync(f)) { console.error('usage: vp watch-gate <video> [--lang en,es] [--panel 3] [--dry]'); process.exit(2); }
  await runWatchGate(f, arg('lang')?.split(',') as Lang[] | undefined, {panel: arg('panel') ? Number(arg('panel')) : undefined, dry: process.argv.includes('--dry')});
}
