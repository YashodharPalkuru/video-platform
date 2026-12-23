/** One picture on the owner's plan. */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readdirSync, renameSync, statSync} from 'node:fs';
import {basename, dirname, join, relative, resolve} from 'node:path';
import {markSelf} from '../../src/agents/lineage';
import {agentBin} from '../../src/agents/setup';
import {appendCostEntry} from '../../src/ledger/store';
import type {VideoContext} from './video';

let painting = false;
/**
 * One image on the owner's plan: Codex's built-in image tool (ChatGPT plan, default) or Antigravity's Nano Banana
 * (Google plan) when channel.yaml explainer.images is agy. The prompt goes in on stdin (codex) or -p (agy).
 */
export function paint(c: VideoContext, rel: string, subject: string, refs: string[]) {
  const {ch, f, slug, ledger} = c;
  if (!painting) { painting = true; markSelf(); }
  // Absolute: the agent runs in the image's folder, so a relative "videos/<slug>/images/x.png" landed one folder tree too deep.
  const out = resolve(f.dir, rel);
  mkdirSync(dirname(out), {recursive: true});
  const refPaths = refs.map((r) => resolve(f.dir, r)).filter((r) => { if (!existsSync(r)) console.log(`  (reference ${r} missing, skipped)`); return existsSync(r); });
  const gemini = (ch as {explainer?: {images?: string}}).explainer?.images === 'agy';
  const refNote = refPaths.length ? (gemini ? `Use these files as references: ${refPaths.join(', ')}. The first sets the visual STYLE to match exactly; a second sets the exact SHAPE of the main object. ` : 'Attached images are references: the first sets the visual STYLE to match exactly; a second sets the exact SHAPE of the main object. ') : '';
  const prompt = `Use your built-in image generation tool to generate ONE image. ${refNote}${subject} Absolutely no text, letters, numbers, logos or labels. Wide 16:9 landscape. Save the result as ${out} and report the path.`;
  const bin = agentBin(gemini ? 'agy' : 'codex');
  const before = existsSync(out) ? statSync(out).mtimeMs : 0;
  const t0 = Date.now();
  const r = gemini
    ? spawnSync(bin, ['-p', prompt, '--mode', 'accept-edits', '--add-dir', dirname(out), ...refPaths.flatMap((p) => ['--add-dir', dirname(p)])], {cwd: dirname(out), encoding: 'utf8', timeout: 8 * 60_000, maxBuffer: 1 << 26})
    : spawnSync(bin, ['exec', '--skip-git-repo-check', '--sandbox', 'workspace-write', '-c', 'approval_policy="never"', '--add-dir', dirname(out), ...refPaths.flatMap((p) => ['-i', p]), '-'],
      {input: prompt, cwd: dirname(out), encoding: 'utf8', timeout: 8 * 60_000, maxBuffer: 1 << 26});
  const who = gemini ? 'Antigravity and sign in with Google' : 'Codex and sign in with ChatGPT';
  if (r.error) throw new Error(`could not run ${bin}: ${r.error.message} (install ${who})`);
  // An agent that still saved under its own folder: move the new file into place.
  if (!existsSync(out) || statSync(out).mtimeMs <= before) {
    const stray = findNewer(dirname(out), basename(out), t0);
    if (stray) { renameSync(stray, out); console.log(`  (moved ${relative(dirname(out), stray)} into place)`); }
  }
  // agy exits 0 even when the image quota is spent: the file is the only proof.
  if (!existsSync(out) || statSync(out).mtimeMs <= before) {
    const tail = (r.stderr || r.stdout || '').trim().split('\n').slice(-2).join(' ');
    throw new Error(`no image came back (${gemini ? 'agy' : 'codex'} exit ${r.status})${/RESOURCE_EXHAUSTED|429/.test(tail) ? ': the Google image quota is used up for now (it resets in a few hours); switch Images to ChatGPT in Settings' : `: ${tail}`}`);
  }
  appendCostEntry(ledger, {at: new Date().toISOString(), provider: gemini ? 'google-plan' : 'chatgpt-plan', kind: 'image', slug, scene: rel, usd: 0, seconds: Math.round((Date.now() - t0) / 1000), note: gemini ? 'Google plan via Antigravity' : 'ChatGPT plan via Codex'});
  console.log(`✓ ${rel} (${Math.round((Date.now() - t0) / 1000)} s)`);
}
/** A file named `name` somewhere under `dir`, written after `since` (the newest one). */
function findNewer(dir: string, name: string, since: number): string | null {
  let best: {p: string; t: number} | null = null;
  const walk = (d: string, depth: number) => {
    if (depth > 6) return;
    for (const e of readdirSync(d, {withFileTypes: true})) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === name && dirname(p) !== dir) { const t = statSync(p).mtimeMs; if (t >= since && (!best || t > best.t)) best = {p, t}; }
    }
  };
  try { walk(dir, 0); } catch { /* unreadable: nothing found */ }
  return best ? (best as {p: string}).p : null;
}
