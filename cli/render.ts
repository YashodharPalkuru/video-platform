/**
 * Render per language + SRT captions for YouTube upload.
 *   vp render <video> [--lang en,te] [--draft] [--allow-below-standard]
 * Output: out/<slug>/<lang>/<slug>-<lang>.mp4 and .srt (with --draft: <slug>-<lang>-draft.mp4 at 720p)
 */
import {OUT, loadChannel} from './channel';
import {logLedger} from './ledger';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {checkScores, describeScores, standardFor, withReviewScores, type StandardScores} from '../src/standard';
import {spawnSync} from 'node:child_process';
import {availableParallelism} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderMedia} from '@remotion/renderer';
import {Lang} from '../src/schema/storyboard';
import type {Plan} from '../src/engine/plan';
import {arg, browserExecutable, chromiumOptions, fileArg, getBundle, getComposition, loadStoryboard, browserLog, RENDER_TIMEOUT} from './remotion';

const ts = (sec: number) => {
  const ms = Math.round(sec * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/**
 * Visual standard check: runs cli/motion_bench.py (pace + --framing) on the finished file, prints the scores against
 * channel.yaml `standard` and writes them to out/<slug>/<lang>/render[-draft].json (and the review manifest, if the
 * channel has paths.review). A final render that breaks the standard fails; a draft only warns.
 */
const bench = (file: string, extra: string[] = []) => {
  const py = fileURLToPath(new URL('./motion_bench.py', import.meta.url));
  const r = spawnSync('python3', [py, file, '--json', ...extra], {encoding: 'utf8', maxBuffer: 1 << 24});
  if (r.status !== 0) throw new Error(`motion_bench ${extra.join(' ')} failed: ${(r.stderr || '').trim().split('\n').pop()}`);
  return JSON.parse(r.stdout);
};
export const scoreVideo = (file: string, framing = true): StandardScores => {
  const m = bench(file);
  const s: StandardScores = {longestFrozenS: m.longest_frozen_s, longestGapS: Math.max(0, ...m.longest_gaps.map(([, g]: [number, number]) => g)), sPerBeat: m.s_per_event};
  if (!framing) return s;
  const f = bench(file, ['--framing']);
  return {...s, solidMedian: f.coverage[1], centreX: f.cx[1], centreY: f.cy[1], margins: {left: f.left[1], right: f.right[1], top: f.top[1], bottom: f.bottom[1]}};
};
export const standardCheck = (file: string, manifest: string, mode: Mode, extra: Record<string, unknown> = {}, size?: {width: number; height: number}) => {
  const std = standardFor(loadChannel().standard, size); // vertical renders use standard.vertical framing
  let scores: StandardScores;
  try { scores = scoreVideo(file); } catch (e) { console.log(`  warn standard check did not run (${(e as Error).message})`); return null; }
  const r = checkScores(scores, std);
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

/** Group words into caption lines of <= 7 words or <= 3.5 s, never across scenes. */
export const toSrt = (plan: Plan) => {
  const cues: {a: number; b: number; t: string}[] = [];
  for (const s of plan.scenes) {
    let cur: typeof s.words = [];
    const flush = () => { if (cur.length) cues.push({a: (s.from + cur[0].from) / plan.fps, b: (s.from + cur[cur.length - 1].to) / plan.fps, t: cur.map((w) => w.text).join(' ')}); cur = []; };
    for (const w of s.words) {
      if (cur.length >= 7 || (cur.length && (w.to - cur[0].from) / plan.fps > 3.5)) flush();
      cur.push(w);
      if (/[.!?।]$/.test(w.text)) flush();
    }
    flush();
  }
  return cues.map((c, i) => `${i + 1}\n${ts(c.a)} --> ${ts(c.b)}\n${c.t}\n`).join('\n');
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
  const serveUrl = await getBundle();
  const outs: string[] = [];
  for (const lang of langs ?? sb.meta.langs) {
    const {comp, inputProps, plan} = await getComposition(serveUrl, sb, lang);
    const dir = join(OUT(), sb.meta.slug, lang);
    mkdirSync(dir, {recursive: true});
    const out = join(dir, `${sb.meta.slug}-${lang}${q.suffix}.mp4`);
    const t0 = Date.now();
    let last = -1;
    await renderMedia({
      composition: comp, serveUrl, inputProps, codec: 'h264', crf: q.crf, scale: q.scale, audioBitrate: '192k', outputLocation: out,
      browserExecutable, chromiumOptions, concurrency: Number(process.env.RENDER_CONCURRENCY ?? Math.min(q.concurrency, availableParallelism())), timeoutInMilliseconds: RENDER_TIMEOUT, onBrowserLog: browserLog,
      onProgress: ({progress}) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; process.stdout.write(`${p * 10}% `); } },
    });
    writeFileSync(join(dir, `${sb.meta.slug}-${lang}.srt`), toSrt(plan));
    writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan, null, 2));
    console.log(`\n${lang} (${mode}, ${Math.round(sb.meta.height * q.scale)}p): ${(plan.durationInFrames / plan.fps).toFixed(1)}s video in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${out}`);
    for (const w of plan.warnings) console.log(`  warn ${w}`);
    const seconds = Math.round((Date.now() - t0) / 1000), videoS = plan.durationInFrames / plan.fps;
    logLedger({at: new Date().toISOString(), provider: 'render', kind: 'render', slug: sb.meta.slug, lang, scene: mode, seconds, videoS}); // machine time; learns render speed for queue estimates
    const res = standardCheck(out, join(dir, `render${q.suffix}.json`), mode, {lang, seconds, videoS}, {width: comp.width, height: comp.height});
    if (res) reviewScores(sb.meta.slug, mode, {version: res.version, ok: res.ok, fails: res.fails, scores: res.scores, checkedAt: res.checkedAt});
    if (res && !res.ok && mode === 'final') {
      if (allowBelow) console.log('  warn final render is below the visual standard (--allow-below-standard)');
      else failed.push(`${lang}: ${res.fails.join('; ')}`);
    }
    outs.push(out);
  }
  if (failed.length) throw new Error(`final render below the visual standard${loadChannel().standard.doc ? ` (${loadChannel().standard.doc})` : ''}:\n  ${failed.join('\n  ')}\nFix the video, or re-run with --allow-below-standard.`);
  return outs;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = fileArg();
  if (!f) { console.error('usage: vp render <video> [--lang en,te] [--draft] [--allow-below-standard]'); process.exit(2); }
  await runRender(f, arg('lang')?.split(',') as Lang[] | undefined, process.argv.includes('--draft') ? 'draft' : 'final', process.argv.includes('--allow-below-standard'));
}
