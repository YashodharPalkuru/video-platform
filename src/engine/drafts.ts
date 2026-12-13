/**
 * Render history: before `vp render` overwrites out/<slug>/<lang>/<slug>-<lang>[-draft].mp4 it moves the old file to
 * out/<slug>/<lang>/drafts/<stamp>-<mode>.mp4 (with its standard scores as <stamp>-<mode>.json), so every earlier
 * draft stays watchable. Only the newest KEEP per language are kept (VP_KEEP_DRAFTS, default 10; 0 = keep all).
 */
import {copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';

export type DraftEntry = {path: string; mode: 'draft' | 'final'; at: number; size: number; scores?: string};

export const keepDrafts = () => { const n = Number(process.env.VP_KEEP_DRAFTS ?? 10); return Number.isFinite(n) && n >= 0 ? n : 10; };

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

/** Move the current render (and a copy of its scores) into drafts/; returns a function that puts it back if the new render fails. */
export const archiveRender = (dir: string, video: string, scores: string, mode: 'draft' | 'final', keep = keepDrafts()): (() => void) => {
  if (!existsSync(video)) return () => {};
  const hist = join(dir, 'drafts');
  mkdirSync(hist, {recursive: true});
  const name = `${stamp(statSync(video).mtimeMs)}-${mode}`;
  const to = join(hist, `${name}.mp4`);
  renameSync(video, to);
  if (existsSync(scores)) copyFileSync(scores, join(hist, `${name}.json`));
  prune(hist, keep);
  return () => { if (!existsSync(video) && existsSync(to)) renameSync(to, video); };
};

/** Earlier renders of one language, newest first. */
export const listDrafts = (dir: string): DraftEntry[] => {
  const hist = join(dir, 'drafts');
  if (!existsSync(hist)) return [];
  return readdirSync(hist).filter((f) => /^\d{8}T\d{6}Z-(draft|final)\.mp4$/.test(f)).sort().reverse().map((f) => {
    const st = statSync(join(hist, f));
    const json = f.replace(/\.mp4$/, '.json');
    return {path: join(hist, f), mode: f.includes('-final') ? 'final' : 'draft', at: st.mtimeMs, size: st.size, ...(existsSync(join(hist, json)) ? {scores: join(hist, json)} : {})};
  });
};

const prune = (hist: string, keep: number) => {
  if (!keep) return;
  const vids = readdirSync(hist).filter((f) => f.endsWith('.mp4')).sort().reverse();
  for (const f of vids.slice(keep)) for (const x of [f, f.replace(/\.mp4$/, '.json')]) if (existsSync(join(hist, x))) unlinkSync(join(hist, x));
};
