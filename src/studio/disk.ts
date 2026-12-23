/**
 * Disk space for renders: how much a job will write, and whether it fits, so a render never stops half way with a
 * full disk. Scene renders write one PNG per frame (30 fps); the size of a frame is measured from frames this channel
 * already rendered, else a 1080p comic/3D frame's typical 0.8 MB. Builds write the video file and short-lived parts.
 */
import {existsSync, readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {freeSpace} from '../archive/archive';

export const FPS = 30;
const FRAME = 0.8e6;
/** Kept free on top of every estimate: macOS slows and apps fail when a disk is nearly full. */
export const RESERVE = 3e9;

/** Average PNG frame size from up to 300 frames already rendered for this video (any shot). */
export const frameBytes = (vdir: string): number => {
  const d = join(vdir, 'scenes');
  if (!existsSync(d)) return FRAME;
  let n = 0, total = 0;
  for (const s of readdirSync(d)) {
    if (s.endsWith('-rendering')) continue;
    let fs: string[]; try { fs = readdirSync(join(d, s)).filter((f) => f.endsWith('.png')); } catch { continue; }
    for (const f of fs.slice(0, 20)) { try { total += statSync(join(d, s, f)).size; n++; } catch { /* gone */ } }
    if (n >= 300) break;
  }
  return n ? total / n : FRAME;
};

/** Shot lengths in seconds, from the voice's word timings (voice/shot-times.json: [id, start, end][]). */
export const shotSeconds = (vdir: string): Record<string, number> => {
  try {
    const t = JSON.parse(readFileSync(join(vdir, 'voice', 'shot-times.json'), 'utf8')) as [string, number, number][];
    return Object.fromEntries(t.map(([id, a, b]) => [id, Math.max(0, b - a)]));
  } catch { return {}; }
};

const dirBytes = (d: string): number => { let n = 0; try { for (const f of readdirSync(d, {withFileTypes: true})) n += f.isDirectory() ? dirBytes(join(d, f.name)) : statSync(join(d, f.name)).size; } catch { /* none */ } return n; };

export type Need = {bytes: number; what: string};

/** What a `vp explainer …` job will write, or null for jobs that write little. */
export const estimate = (vdir: string, args: string[]): Need | null => {
  if (args[0] !== 'explainer') return null;
  const secs = shotSeconds(vdir);
  const total = Object.values(secs).reduce((a, b) => a + b, 0) || 0;
  const i = args.indexOf('--only');
  const only = i >= 0 ? (args[i + 1] ?? '').split(',').filter(Boolean) : [];
  if (args[1] === 'scenes') {
    const ids = only.length ? only : Object.keys(secs);
    const s = ids.reduce((a, id) => a + (secs[id] ?? secs[id.replace(/^comic-/, '')] ?? 5), 0) || total || 60;
    // a re-render writes beside the old frames, then swaps: the old ones are freed only at the end
    return {bytes: s * FPS * frameBytes(vdir), what: only.length ? `rendering ${ids.length} shot${ids.length === 1 ? '' : 's'}` : 'rendering every scene'};
  }
  if (args[1] === 'build') {
    const draft = args.includes('--draft');
    return {bytes: (total || 400) * (draft ? 0.4e6 : 1.5e6), what: draft ? 'building the draft' : 'building the full video'};
  }
  if (args[1] === 'shorts') return {bytes: 1.5e9, what: 'cutting the Shorts'};
  if (args[1] === 'images') return {bytes: (only.length || Object.keys(secs).length || 40) * 4e6, what: 'painting the images'};
  return null;
};

export const gb = (n: number) => `${(n / 1e9).toFixed(n < 10e9 ? 1 : 0)} GB`;

/** Throws a plain message when the job won't fit, with what to do about it. */
export const checkSpace = (root: string, vdir: string, args: string[]) => {
  const need = estimate(vdir, args);
  if (!need) return;
  const s = freeSpace(root);
  if (!s) return;
  if (s.free - need.bytes < RESERVE) {
    throw new Error(`Not enough space on this computer: ${need.what} needs about ${gb(need.bytes)}, and only ${gb(s.free)} is free (the studio keeps ${gb(RESERVE)} spare). Move a finished video to the drive in Settings › This computer, or free some space, then try again.`);
  }
};

export const videoBytes = dirBytes;
