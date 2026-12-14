import {copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {bundle} from '@remotion/bundler';
import {selectComposition} from '@remotion/renderer';
import {Lang, Storyboard} from '../src/schema/storyboard';
import type {VideoProps} from '../src/render/createVideo';
import type {Plan} from '../src/engine/plan';
import {makeWebpackOverride} from './webpack-override';
import {PUBLIC, loadChannel, storyboardPath} from './channel';

/** Use a system Chrome when Remotion cannot download its own (e.g. locked-down networks). */
export const browserExecutable = process.env.REMOTION_BROWSER ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : null);
/**
 * WebGL backend. ANGLE (GPU, Metal on macOS) renders 3D and map scenes about 7x faster than swangle (software)
 * with the same picture (2026-12-11: 288 s -> 40 s, PSNR 52 dB). Linux/CI keep swangle. Override with RENDER_GL.
 */
export const chromiumOptions = {gl: (process.env.RENDER_GL ?? (process.platform === 'darwin' ? 'angle' : 'swangle')) as 'angle' | 'swangle'};
/** Map tiles and the Earth texture load over the network on first use: allow 2 minutes per frame. */
export const RENDER_TIMEOUT = Number(process.env.RENDER_TIMEOUT_MS ?? 120000);
/** Surface page errors (map/WebGL) in the terminal; ignore chatter. */
export const browserLog = (l: {type: string; text: string}) => { if (l.type === 'error' || /^\[(map|earth)\]/.test(l.text)) console.warn(`  [browser] ${l.text.slice(0, 300)}`); };

let cached: string | null = null;
/** MapLibre's module worker (and the chunk it imports) must be served as files: copy them into public/vendor (git-ignored). */
export const ensureVendor = () => {
  if (!existsSync('node_modules/maplibre-gl/dist')) return; // only channels that use MapLibre maps
  const dir = `${PUBLIC()}/vendor/maplibre`;
  mkdirSync(dir, {recursive: true});
  for (const f of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `${dir}/${f}`);
};
/**
 * Bundles go to the temp folder with a copy of public/ (about 450 MB for a channel with media) and Remotion leaves them
 * there. A night of studio runs (stills, watch, render: one bundle each) filled a 228 GB disk on 14 Dec. So each
 * process removes its own bundle when it exits, and bundles older than STALE_BUNDLE_H (from crashed runs) go first.
 */
const STALE_BUNDLE_H = 6;
export const sweepBundles = (dir = tmpdir(), now = Date.now(), maxAgeH = STALE_BUNDLE_H) => {
  let removed = 0;
  try {
    for (const f of readdirSync(dir)) {
      if (!f.startsWith('remotion-webpack-bundle-')) continue;
      const p = join(dir, f);
      try { if (now - statSync(p).mtimeMs > maxAgeH * 3600e3) { rmSync(p, {recursive: true, force: true}); removed++; } } catch { /* another process removed it */ }
    }
  } catch { /* no temp folder listing: nothing to sweep */ }
  return removed;
};
const dropBundle = () => { if (cached) try { rmSync(cached, {recursive: true, force: true}); } catch { /* already gone */ } };
export const getBundle = async () => {
  ensureVendor();
  const ch = loadChannel();
  if (!cached) {
    sweepBundles();
    cached = await bundle({entryPoint: resolve(ch.remotion.entry), publicDir: resolve(ch.remotion.publicDir), webpackOverride: makeWebpackOverride(ch.remotion.shared)});
    process.once('exit', dropBundle);
    for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => { dropBundle(); process.exit(sig === 'SIGINT' ? 130 : 143); });
  }
  return cached;
};

/** The storyboard, with the channel's defaults it leaves unset (meta.screenText from channel.yaml screenText). */
export const loadStoryboard = (file: string) => {
  const sb = Storyboard.parse(JSON.parse(readFileSync(file, 'utf8')));
  if (!sb.meta.screenText) { try { const c = loadChannel(); if (c.screenText === 'base') sb.meta.screenText = 'base'; } catch { /* no channel.yaml: storyboard alone */ } }
  return sb;
};

/** `extra` props reach the composition (e.g. {qa: true}); render calls must use the returned comp, which carries them. */
export const getComposition = async (serveUrl: string, storyboard: unknown, lang: Lang, extra: Partial<VideoProps> = {}) => {
  const inputProps: VideoProps = {storyboard: storyboard as VideoProps['storyboard'], lang, sounds: loadChannel().sounds, ...extra};
  const comp = await selectComposition({serveUrl, id: `Video-${lang}`, inputProps, browserExecutable, chromiumOptions});
  return {comp, inputProps, plan: (comp.props as VideoProps).plan as Plan};
};

export const arg = (k: string) => { const a = process.argv.slice(2); const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : undefined; };
/** The storyboard argument: `vp <cmd> <video-slug | path/storyboard.json> [--flags]`. */
export const fileArg = () => { const a = process.argv[2]; return a && !a.startsWith('--') ? storyboardPath(a) : undefined; };
