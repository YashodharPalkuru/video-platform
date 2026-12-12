/**
 * Text measurements for vp qa: renders a few frames per scene with inputProps.qa (src/render/qa-probe.tsx) and reads
 * the probe's `[vp-qa]` log line. Stills of the measured frames go to <dir>/frames/ so findings can show them.
 */
import {mkdirSync} from 'node:fs';
import {join, relative} from 'node:path';
import {openBrowser, renderStill} from '@remotion/renderer';
import type {Plan} from '../src/engine/plan';
import type {TextSample} from '../src/qa/types';
import {QA_LOG_PREFIX} from '../src/render/qa-probe';
import {browserExecutable, chromiumOptions, getComposition, RENDER_TIMEOUT} from './remotion';

/** Frames to measure in one scene: the settled end first, then just after each marker, then the middle. */
export const sampleFrames = (s: Plan['scenes'][number], n: number): number[] => {
  const last = s.durationInFrames - 1;
  const clamp = (f: number) => Math.max(0, Math.min(last, f));
  const markers = Object.values(s.markers).map((m) => clamp(m + 12)).sort((a, b) => a - b);
  // Spread the marker picks so a scene with 9 markers does not spend all samples at its start.
  const spread = markers.length <= n ? markers : Array.from({length: n}, (_, i) => markers[Math.round((i * (markers.length - 1)) / Math.max(1, n - 1))]);
  const picks = [clamp(last - 6), ...spread, clamp(Math.floor(s.durationInFrames * 0.45))];
  return [...new Set(picks)].slice(0, n).sort((a, b) => a - b).map((f) => s.from + f);
};

export const measureText = async (opts: {serveUrl: string; storyboard: unknown; lang: string; plan: Plan; perScene: number; dir: string; onProgress?: (done: number, total: number) => void}): Promise<TextSample[]> => {
  const {comp, inputProps: props} = await getComposition(opts.serveUrl, opts.storyboard, opts.lang, {qa: true});
  const framesDir = join(opts.dir, 'frames');
  mkdirSync(framesDir, {recursive: true});
  const jobs = opts.plan.scenes.flatMap((s) => sampleFrames(s, opts.perScene).map((frame) => ({scene: s.id, frame})));
  const browser = await openBrowser('chrome', {browserExecutable, chromiumOptions});
  const out: TextSample[] = [];
  try {
    for (const [i, j] of jobs.entries()) {
      let line: string | null = null;
      const still = join(framesDir, `${j.scene}-${j.frame}.jpg`);
      await renderStill({
        composition: comp, serveUrl: opts.serveUrl, inputProps: props, frame: j.frame, output: still, imageFormat: 'jpeg', jpegQuality: 70, scale: 0.5,
        browserExecutable, chromiumOptions, puppeteerInstance: browser, timeoutInMilliseconds: RENDER_TIMEOUT,
        onBrowserLog: (l) => { const k = l.text.indexOf(QA_LOG_PREFIX); if (k >= 0) line = l.text.slice(k + QA_LOG_PREFIX.length); },
      });
      opts.onProgress?.(i + 1, jobs.length);
      if (!line) throw new Error(`text probe gave no result at frame ${j.frame}: is the channel on a video-platform with qa-probe (createVideoRoot)?`);
      const r = JSON.parse(line) as {width: number; height: number; items: TextSample['items']; error?: string};
      if (r.error) throw new Error(`text probe failed at frame ${j.frame}: ${r.error}`);
      out.push({scene: j.scene, frame: j.frame, time: j.frame / opts.plan.fps, width: r.width, height: r.height, items: r.items, still: relative(opts.dir, still)});
    }
  } finally {
    await browser.close({silent: true}).catch(() => {});
  }
  return out;
};
