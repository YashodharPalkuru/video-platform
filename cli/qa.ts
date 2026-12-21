/**
 * Automatic QA of a rendered video against its storyboard (checks in src/qa, docs/qa.md).
 *   vp qa <video> [--lang en,te] [--draft] [--short] [--only a,b] [--skip a,b] [--json] [--info]
 *   vp qa --file any.mp4 [--short]          a bare file: spec, picture and sound checks only
 * Reads out/<slug>/<lang>/<slug>-<lang>.master.mp4 if `vp master` made it, else <slug>-<lang>[-draft].mp4 (or --file); writes out/<slug>/<lang>/qa[-draft].json
 * (or <file>.qa.json) and prints findings by scene. Exit 1 when any check finds an error.
 */
import {isMain} from '../src/host/os';
import {existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {basename, dirname, extname, join, relative} from 'node:path';
import {buildPlan, type Plan} from '../src/engine/plan';
import {LEVELS} from '../src/audio/mix';
import {CHECKS, formatReport, runChecks, type Measurements, type Need, type Profile, type QaContext, type QaReport} from '../src/qa';
import type {VoiceManifest} from '../src/engine/voice-types';
import {loadChannel, OUT, PUBLIC} from './channel';
import {explainerFiles} from '../src/explainer/files';
import {arg, fileArg, getBundle, loadStoryboard} from './remotion';
import {loudness, pixels, probe, speech} from './qa-measure';
import {motionRuns} from './score';

const list = (k: string) => arg(k)?.split(',').map((s) => s.trim()).filter(Boolean);
const flag = (k: string) => process.argv.includes(`--${k}`);
const log = (s: string) => { if (!flag('json')) process.stderr.write(s); };
const readJson = <T>(f: string): T | undefined => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as T : undefined);

type Target = {file: string; reportPath: string; dir: string; slug?: string; lang?: string; plan?: Plan; renderedPlan?: Plan; srtPath?: string; storyboard?: unknown};

/** Measure what the enabled checks need, then judge. Exported for the studio and other platform tools (Shorts cutter). */
export const qaVideo = async (t: Target, o: {profile: Profile; mode: 'draft' | 'final'; only?: string[]; skip?: string[]}): Promise<QaReport> => {
  const ch = loadChannel();
  const skipped: Record<string, string> = {};
  for (const id of ch.qa.skip) skipped[id] = 'off in channel.yaml qa.skip';
  for (const id of o.skip ?? []) skipped[id] = 'skipped (--skip)';
  const checks = CHECKS.filter((c) => !o.only || o.only.includes(c.id));
  const active = checks.filter((c) => !skipped[c.id] && !(c.storyboard && !t.plan));
  const needs = new Set<Need>(active.flatMap((c) => c.needs));
  const m: Measurements = {};
  const ms: Record<string, number> = {};
  const step = async (name: Need, f: () => unknown) => {
    if (!needs.has(name)) return;
    const t0 = Date.now();
    log(`  measuring ${name}… `);
    try { (m as Record<string, unknown>)[name] = await f(); log(`${((Date.now() - t0) / 1000).toFixed(1)} s\n`); }
    catch (e) { log('failed\n'); for (const c of active.filter((c) => c.needs.includes(name))) skipped[c.id] ??= `could not measure ${name}: ${(e as Error).message.split('\n')[0]}`; }
    ms[name] = Date.now() - t0;
  };
  const hasFile = existsSync(t.file);
  if (!hasFile) for (const c of active.filter((c) => c.needs.some((n) => n !== 'text' && n !== 'speech' && n !== 'srt'))) skipped[c.id] = `no video at ${t.file}`;
  if (hasFile) {
    await step('probe', () => probe(t.file));
    await step('pixels', () => pixels(t.file));
    await step('motion', () => motionRuns(t.file, ch.standard.pace.maxFrozenS, ch.standard.pace.maxBeatGapS));
    if (m.probe && !m.probe.audio) for (const c of active.filter((c) => c.needs.includes('loudness'))) skipped[c.id] ??= 'no audio stream (see spec)';
    else await step('loudness', () => loudness(t.file));
  }
  if (t.plan) {
    await step('srt', () => (t.srtPath && existsSync(t.srtPath) ? readFileSync(t.srtPath, 'utf8') : null));
    await step('speech', () => speech(t.plan!, PUBLIC()));
    await step('text', async () => {
      const serveUrl = await getBundle();
      rmSync(join(t.dir, 'frames'), {recursive: true, force: true});
      const {measureText} = await import('./qa-text');
      return measureText({serveUrl, storyboard: t.storyboard, lang: t.lang!, plan: t.plan!, perScene: ch.qa.textSamplesPerScene, dir: t.dir, onProgress: (d, n) => log(d === n ? `${n} frames ` : '')});
    });
  }
  const ctx: QaContext = {profile: o.profile, mode: o.mode, qa: ch.qa, standard: ch.standard, plan: t.plan, renderedPlan: t.renderedPlan, master: {lufs: LEVELS.master.lufs, truePeak: LEVELS.master.truePeak}};
  const report = runChecks(checks, m, ctx, {file: t.file, slug: t.slug, lang: t.lang, skip: skipped, timings: ms});
  // Keep only the stills a finding points at.
  const keep = new Set(report.findings.map((f) => f.frame).filter(Boolean));
  const fd = join(t.dir, 'frames');
  if (existsSync(fd)) for (const f of readdirSync(fd)) if (!keep.has(join('frames', f))) rmSync(join(fd, f));
  mkdirSync(dirname(t.reportPath), {recursive: true});
  writeFileSync(t.reportPath, JSON.stringify(report, null, 2) + '\n');
  return report;
};

/** Targets for `vp qa <video>`: one per language. */
const storyboardTargets = (sbFile: string, langs: string[] | undefined, draft: boolean, file?: string): Target[] => {
  const sb = loadStoryboard(sbFile);
  const slug = sb.meta.slug;
  return (langs ?? sb.meta.langs).map((lang) => {
    const dir = join(OUT(), slug, lang);
    const manifest = readJson<VoiceManifest>(join(PUBLIC(), 'voice', slug, lang, 'manifest.json')) ?? null;
    const suffix = draft ? '-draft' : '';
    // The upload file: the mastered render when `vp master` made one, else the render itself.
    const mastered = join(dir, `${slug}-${lang}.master.mp4`);
    const video = file ?? (!draft && existsSync(mastered) ? mastered : join(dir, `${slug}-${lang}${suffix}.mp4`));
    return {
      file: video, dir, slug, lang, storyboard: sb,
      reportPath: join(dir, `qa${suffix}.json`), srtPath: join(dir, `${slug}-${lang}.srt`),
      plan: buildPlan(sb, lang, manifest), renderedPlan: readJson<Plan>(join(dir, 'plan.json')),
    };
  });
};

/** An explainer video (videos/<slug>/shots.json): the final render, or the draft with --draft or when no final exists. */
export const explainerTarget = (slug: string, lang?: string, draft?: boolean, file?: string): Target | undefined => {
  const ch = loadChannel();
  if (!existsSync(join(ch.paths.videos, slug, 'shots.json'))) return undefined;
  const f = explainerFiles(ch.paths.videos, ch.paths.out, slug, lang ?? ch.baseLanguage);
  const useDraft = draft || (!existsSync(f.video) && existsSync(f.draft));
  const video = file ?? (useDraft ? f.draft : f.video), dir = dirname(video);
  return {file: video, dir, slug, lang: lang ?? ch.baseLanguage, reportPath: join(dir, `qa${useDraft ? '-draft' : ''}.json`)};
};

if (isMain(import.meta.url)) {
  const sbFile = fileArg();
  const file = arg('file');
  if (!sbFile && !file) { console.error('usage: vp qa <video> [--lang en,te] [--draft] [--short] [--only a,b] [--skip a,b] [--json] [--info]\n       vp qa --file <video.mp4> [--short]'); process.exit(2); }
  const draft = flag('draft');
  const profile: Profile = flag('short') ? 'short' : 'long';
  // An explainer (studio chat: shots.json, no storyboard): its draft or final render, with the file checks.
  const ex = sbFile && !existsSync(sbFile) ? explainerTarget(basename(dirname(sbFile)), list('lang')?.[0], draft, file) : undefined;
  const targets: Target[] = ex ? [ex] : sbFile ? storyboardTargets(sbFile, list('lang'), draft, file) : [{file: file!, dir: dirname(file!), reportPath: join(dirname(file!), `${basename(file!, extname(file!))}.qa.json`)}];
  if (sbFile && file && targets.length > 1) { console.error('--file goes with one --lang'); process.exit(2); }
  const unknown = [...(list('only') ?? []), ...(list('skip') ?? [])].filter((id) => !CHECKS.some((c) => c.id === id));
  if (unknown.length) { console.error(`unknown check(s): ${unknown.join(', ')}. Checks: ${CHECKS.map((c) => c.id).join(', ')}`); process.exit(2); }
  const reports: QaReport[] = [];
  for (const t of targets) {
    log(`${t.slug ?? t.file}${t.lang ? ` [${t.lang}]` : ''}: ${relative(process.cwd(), t.file)}\n`);
    const r = await qaVideo(t, {profile, mode: draft ? 'draft' : 'final', only: list('only'), skip: list('skip')});
    reports.push(r);
    if (!flag('json')) console.log(`${formatReport(r, {info: flag('info')})}\n  report: ${t.reportPath}\n`);
  }
  if (flag('json')) console.log(JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2));
  process.exit(reports.every((r) => r.ok) ? 0 : 1);
}
