/**
 * Render per language + SRT captions for YouTube upload.
 *   vp render <video> [--lang en,te] [--draft]
 * Output: out/<slug>/<lang>/<slug>-<lang>.mp4 and .srt (with --draft: <slug>-<lang>-draft.mp4 at 720p)
 */
import {OUT} from './channel';
import {writeFileSync, mkdirSync} from 'node:fs';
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
 * Motion standard: nothing on screen frozen for more than 1.5 s, never more than 2.8 s between big changes.
 * Runs cli/motion_bench.py on the finished file; warns, never fails the render.
 */
export const motionCheck = (file: string, maxFrozen = 1.5, maxGap = 2.8) => {
  const bench = fileURLToPath(new URL('./motion_bench.py', import.meta.url));
  const r = spawnSync('python3', [bench, file, '--json'], {encoding: 'utf8'});
  if (r.status !== 0) { console.log(`  warn motion check did not run (${(r.stderr || '').trim().split('\n').pop()})`); return; }
  const m = JSON.parse(r.stdout);
  const gap = Math.max(0, ...m.longest_gaps.map(([, g]: [number, number]) => g));
  const ok = m.longest_frozen_s <= maxFrozen && gap <= maxGap;
  console.log(`  motion: longest frozen ${m.longest_frozen_s}s (max ${maxFrozen}s), ${m.pct_time_in_frozen_over_2s}% of time frozen > 2s, a big beat every ${m.s_per_event}s, longest gap between big beats ${gap}s (max ${maxGap}s)${ok ? '' : '  <-- below the motion standard'}`);
  if (!ok) console.log(`  warn frozen stretches over 2 s: ${m.frozen_over_2s.map(([t, g]: [number, number]) => `${t}s (+${g}s)`).join(', ')}`);
  return m;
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

export const runRender = async (file: string, langs?: Lang[], mode: Mode = 'final') => {
  const q = QUALITY[mode];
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
    motionCheck(out);
    outs.push(out);
  }
  return outs;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = fileArg();
  if (!f) { console.error('usage: vp render <video> [--lang en,te] [--draft]'); process.exit(2); }
  await runRender(f, arg('lang')?.split(',') as Lang[] | undefined, process.argv.includes('--draft') ? 'draft' : 'final');
}
