/**
 * Render per language + SRT captions for YouTube upload.
 *   vp render <video> [--lang en,te] [--draft] [--allow-below-standard]
 * Output: out/<slug>/<lang>/<slug>-<lang>.mp4 and .srt (with --draft: <slug>-<lang>-draft.mp4 at 720p).
 * The render it replaces moves to out/<slug>/<lang>/drafts/ (src/engine/drafts.ts).
 */
import {isMain} from '../src/host/os';
import {OUT, PUBLIC, loadChannel} from './channel';
import {isPaid} from '../src/engine/gates';
import {stripMarkers} from '../src/schema/storyboard';
import {logLedger} from './ledger';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {checkScores, describeScores, standardFor, withReviewScores, type StandardScores, speechWpm} from '../src/standard';
import {motionRuns, scoreVideo} from './score';
import {availableParallelism} from 'node:os';
import {join} from 'node:path';
import {renderMedia} from '@remotion/renderer';
import {Lang} from '../src/schema/storyboard';
import {toSrt} from '../src/engine/captions';
import {archiveRender} from '../src/engine/drafts';
import {arg, browserExecutable, chromiumOptions, fileArg, getBundle, getComposition, loadStoryboard, browserLog, RENDER_TIMEOUT} from './remotion';

/**
 * Visual standard check: runs cli/motion_bench.py (pace + --framing) on the finished file, prints the scores against
 * channel.yaml `standard` and writes them to out/<slug>/<lang>/render[-draft].json (and the review manifest, if the
 * channel has paths.review). A final render that breaks the standard fails; a draft only warns.
 */
export const standardCheck = (file: string, manifest: string, mode: Mode, extra: Record<string, unknown> = {}, size?: {width: number; height: number}, wpm?: number, plan?: {fps: number; scenes: {id: string; from: number; durationInFrames: number}[]}) => {
  const std = standardFor(loadChannel().standard, size); // vertical renders use standard.vertical framing
  let scores: StandardScores;
  try { scores = {...scoreVideo(file), speechWpm: wpm}; } catch (e) { console.log(`  warn standard check did not run (${(e as Error).message})`); return null; }
  const r = checkScores(scores, std);
  // Name the scene behind a pace failure, so the fix can go to the right place ("still 9.8s … in mech-03 at 2:14").
  if (plan && r.fails.some((f) => /^(still|gap) /.test(f))) {
    try {
      const runs = motionRuns(file, std.pace.maxFrozenS, std.pace.maxBeatGapS);
      const sceneAt = (t: number) => plan.scenes.find((x) => t * plan.fps >= x.from && t * plan.fps < x.from + x.durationInFrames)?.id ?? '?';
      const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
      const top = (list: [number, number][]) => [...list].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, len]) => `${sceneAt(t)} at ${clock(t)} (${len}s)`).join(', ');
      r.fails = r.fails.map((f) => (f.startsWith('still ') && runs.frozen.length ? `${f}: ${top(runs.frozen)}` : f.startsWith('gap ') && runs.gaps.length ? `${f}: ${top(runs.gaps)}` : f));
    } catch { /* the totals stand without places */ }
  }
  console.log(`  ${describeScores(scores, std, r)}`);
  const checkedAt = new Date().toISOString();
  const profile = size && size.height > size.width ? 'vertical' : 'landscape';
  writeFileSync(manifest, JSON.stringify({file, mode, standard: std.version, profile, checkedAt, ...r, scores, ...extra}, null, 2));
  return {...r, scores, checkedAt, version: std.version};
};
const reviewScores = (slug: string, mode: Mode, entry: Parameters<typeof withReviewScores>[2]) => {
  const dir = loadChannel().paths.review;
  const f = dir && join(dir, `${slug}.json`);
  if (!f || !existsSync(f)) return;
  const man = withReviewScores(JSON.parse(readFileSync(f, 'utf8')), mode, entry);
  if (man) writeFileSync(f, JSON.stringify(man, null, 2) + '\n');
};

/**
 * Render modes (benchmark 2026-12-11 on a 74 s video, M-series Mac, ANGLE):
 *   draft  720p, crf 23, 6 workers: ~30 s. For reviewing cuts and timing.
 *   final 1080p, crf 18, 4 workers: ~40 s. For upload.
 */
export type Mode = 'draft' | 'final';
const QUALITY: Record<Mode, {scale: number; crf: number; concurrency: number; suffix: string}> = {
  draft: {scale: 2 / 3, crf: 23, concurrency: 6, suffix: '-draft'},
  final: {scale: 1, crf: 18, concurrency: 4, suffix: ''},
};

export const runRender = async (file: string, langs?: Lang[], mode: Mode = 'final', allowBelow = false) => {
  const q = QUALITY[mode];
  const failed: string[] = [];
  const sb = loadStoryboard(file);
  // Names the stage a render was in if Node finds nothing left to wait for (exit 13, "unsettled top-level await"):
  // seen once in CI with stills and render running at once, not reproduced. The message says where it stopped.
  let stage = 'bundle', finished = false;
  const stuck = () => { if (!finished) console.error(`render stopped in "${stage}": a Remotion promise never settled and nothing was left to wait for`); };
  process.once('beforeExit', stuck);
  // Every narrated scene needs its voice clip: a scene with none renders silent (the 14 Dec quantum draft lost its voice
  // from 0:45 when Visuals split beats into new scene ids after Voice ran). A draft on a free voice is voiced here; a
  // final render, or a paid voice, refuses with the scenes named.
  for (const lang of langs ?? sb.meta.langs) {
    const mf = join(PUBLIC(), 'voice', sb.meta.slug, lang, 'manifest.json');
    const man = existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : null;
    const missing = sb.scenes.filter((s) => { const n = s.narration?.[lang]; return !!n && !!stripMarkers(n).trim() && !man?.scenes?.[s.id]; }).map((s) => s.id);
    if (!missing.length) continue;
    if (mode === 'draft' && (!man || !isPaid(man.provider))) {
      console.log(`  ${lang}: no voice for ${missing.join(', ')}: voicing them with the free draft voice first`);
      const {runVoice} = await import('./voice');
      await runVoice(sb, [lang], man?.provider ? {provider: man.provider} : {});
      continue;
    }
    throw new Error(`${lang}: ${missing.length} narrated scene${missing.length > 1 ? 's have' : ' has'} no voice (${missing.join(', ')}): run \`vp voice ${sb.meta.slug} --lang ${lang}${mode === 'final' ? ' --final' : ''}\` first, or the video goes silent there`);
  }
  const serveUrl = await getBundle();
  const outs: string[] = [];
  for (const lang of langs ?? sb.meta.langs) {
    stage = `composition ${lang}`;
    const {comp, inputProps, plan} = await getComposition(serveUrl, sb, lang);
    stage = `renderMedia ${lang}`;
    const dir = join(OUT(), sb.meta.slug, lang);
    mkdirSync(dir, {recursive: true});
    const out = join(dir, `${sb.meta.slug}-${lang}${q.suffix}.mp4`);
    const t0 = Date.now();
    let last = -1;
    // Keep the earlier render watchable (drafts/<stamp>-<mode>.mp4); put it back if this one fails.
    const restore = archiveRender(dir, out, join(dir, `render${q.suffix}.json`), mode);
    await renderMedia({
      composition: comp, serveUrl, inputProps, codec: 'h264', crf: q.crf, scale: q.scale, audioBitrate: '192k', outputLocation: out,
      browserExecutable, chromiumOptions, concurrency: Number(process.env.RENDER_CONCURRENCY ?? Math.min(q.concurrency, availableParallelism())), timeoutInMilliseconds: RENDER_TIMEOUT, onBrowserLog: browserLog,
      onProgress: ({progress}) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; process.stdout.write(`${p * 10}% `); } },
    }).catch((e) => { restore(); throw e; });
    writeFileSync(join(dir, `${sb.meta.slug}-${lang}.srt`), toSrt(plan));
    writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan, null, 2));
    console.log(`\n${lang} (${mode}, ${Math.round(sb.meta.height * q.scale)}p): ${(plan.durationInFrames / plan.fps).toFixed(1)}s video in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${out}`);
    for (const w of plan.warnings) console.log(`  warn ${w}`);
    const seconds = Math.round((Date.now() - t0) / 1000), videoS = plan.durationInFrames / plan.fps;
    logLedger({at: new Date().toISOString(), provider: 'render', kind: 'render', slug: sb.meta.slug, lang, scene: mode, seconds, videoS}); // machine time; learns render speed for queue estimates
    const res = standardCheck(out, join(dir, `render${q.suffix}.json`), mode, {lang, seconds, videoS}, {width: comp.width, height: comp.height}, speechWpm(plan), plan);
    if (res) reviewScores(sb.meta.slug, mode, {version: res.version, ok: res.ok, fails: res.fails, scores: res.scores, checkedAt: res.checkedAt});
    if (res && !res.ok && mode === 'final') {
      if (allowBelow) console.log('  warn final render is below the visual standard (--allow-below-standard)');
      else failed.push(`${lang}: ${res.fails.join('; ')}`);
    }
    outs.push(out);
  }
  finished = true;
  process.off('beforeExit', stuck);
  if (failed.length) throw new Error(`final render below the visual standard${loadChannel().standard.doc ? ` (${loadChannel().standard.doc})` : ''}:\n  ${failed.join('\n  ')}\nFix the video, or re-run with --allow-below-standard.`);
  return outs;
};

if (isMain(import.meta.url)) {
  const f = fileArg();
  if (!f) { console.error('usage: vp render <video> [--lang en,te] [--draft] [--allow-below-standard]'); process.exit(2); }
  await runRender(f, arg('lang')?.split(',') as Lang[] | undefined, process.argv.includes('--draft') ? 'draft' : 'final', process.argv.includes('--allow-below-standard'));
}
