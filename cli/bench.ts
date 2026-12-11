/**
 * Render-speed benchmark: renders the same composition with different settings and prints wall time per run.
 *   vp bench <props.json> [--comp Video-en] [--runs base,angle,hw,c4,c6,c8,draft]
 * Writes each output to <out>/bench/<run>.mp4 and a summary to <out>/bench/results-<runs>.json.
 */
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {renderMedia, selectComposition} from '@remotion/renderer';
import {arg, browserExecutable, getBundle, RENDER_TIMEOUT} from './remotion';
import {OUT} from './channel';

type Run = {name: string; gl: 'swangle' | 'angle'; concurrency: number; scale?: number; hw?: boolean};
const RUNS: Record<string, Run> = {
  base: {name: 'base', gl: 'swangle', concurrency: 4},
  angle: {name: 'angle', gl: 'angle', concurrency: 4},
  hw: {name: 'hw', gl: 'angle', concurrency: 4, hw: true},
  c4: {name: 'c4', gl: 'angle', concurrency: 4},
  c6: {name: 'c6', gl: 'angle', concurrency: 6},
  c8: {name: 'c8', gl: 'angle', concurrency: 8},
  c3: {name: 'c3', gl: 'angle', concurrency: 3},
  draft: {name: 'draft', gl: 'angle', concurrency: 6, scale: 2 / 3},
  draft4: {name: 'draft4', gl: 'angle', concurrency: 4, scale: 2 / 3},
  drafthw: {name: 'drafthw', gl: 'angle', concurrency: 4, scale: 2 / 3, hw: true},
};

const main = async () => {
  const propsFile = process.argv.slice(2).find((a) => a.endsWith('.json'));
  const dir = join(OUT(), 'bench');
  if (!propsFile) throw new Error('usage: vp bench <props.json> [--comp <composition id>] [--runs a,b]');
  const id = arg('comp') ?? 'Video-en';
  const names = (arg('runs') ?? 'base,angle,hw,c6,c8,draft').split(',');
  const inputProps = JSON.parse(readFileSync(propsFile, 'utf8'));
  const serveUrl = await getBundle();
  mkdirSync(dir, {recursive: true});
  const results: Record<string, unknown>[] = [];
  for (const n of names) {
    const r = RUNS[n];
    if (!r) throw new Error(`unknown run ${n}`);
    const chromiumOptions = {gl: r.gl};
    const comp = await selectComposition({serveUrl, id, inputProps, browserExecutable, chromiumOptions});
    const out = join(dir, `${n}.mp4`);
    const t0 = Date.now();
    await renderMedia({
      composition: comp, serveUrl, inputProps, codec: 'h264', outputLocation: out, audioBitrate: '192k',
      ...(r.hw ? {hardwareAcceleration: 'if-possible' as const, videoBitrate: r.scale ? '5M' : '10M'} : {crf: 18}),
      scale: r.scale ?? 1, browserExecutable, chromiumOptions, concurrency: r.concurrency, timeoutInMilliseconds: RENDER_TIMEOUT,
    });
    const s = (Date.now() - t0) / 1000;
    const row = {run: n, ...r, seconds: Math.round(s * 10) / 10, video_s: Math.round((comp.durationInFrames / comp.fps) * 10) / 10, mb: Math.round(statSync(out).size / 1e5) / 10};
    console.log(JSON.stringify(row));
    results.push(row);
    writeFileSync(join(dir, `results-${names.join('_')}.json`), JSON.stringify(results, null, 2));
  }
};
main().catch((e) => { console.error(e); process.exit(1); });
