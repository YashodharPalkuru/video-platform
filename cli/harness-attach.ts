/**
 * The harness tools for a video's lead: asks the harness (packages/harness, `harness attach`)
 * for the flags that add its MCP server to this engine's run, and places the files the engine reads from the channel
 * folder (agy: .agents/mcp_config.json, kept out of git through .git/info/exclude). Any failure returns a reason, and the
 * lead runs without the harness tools and the chat says why.
 */
import {spawnSync} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {McpAttach} from '../src/agents';
import {harnessEnv} from '../src/explainer/harness-step';

/** env: for the engine process (agy hands it to the server it starts: the video's own trace). */
export type AttachResult = {ok: true; mcp: McpAttach; env: Record<string, string>} | {ok: false; why: string};
const ENGINES = ['claude', 'codex', 'agy'];

/** This platform's folder, from cli/ in a checkout or dist/cli/ in a build. */
const platformDir = () => [fileURLToPath(new URL('..', import.meta.url)), fileURLToPath(new URL('../..', import.meta.url))].find((d) => existsSync(join(d, 'cli', 'vp.mjs')));

/** The harness that comes with this platform (packages/harness) as argv; undefined in an install without it. */
export const builtinHarness = (dir = platformDir()): string[] | undefined => {
  const cli = dir && join(dir, 'packages', 'harness', 'cli', 'harness.mjs');
  return cli && existsSync(cli) ? [process.execPath, cli] : undefined;
};
/** The harness as argv: the one that comes with vp, or the command VP_HARNESS names (tests, trying another copy). */
export const harnessCmd = (env: NodeJS.ProcessEnv = process.env): string[] | undefined => (env.VP_HARNESS?.trim() ? env.VP_HARNESS.trim().split(/\s+/) : builtinHarness());

/** vp as the harness runs it (it splits the command on spaces): this node and this platform's launcher. */
export const harnessVp = () => {
  const platform = platformDir();
  if (!platform) return {why: 'cannot find cli/vp.mjs'};
  if (/\s/.test(process.execPath) || /\s/.test(platform)) return {why: `the harness cannot run vp from a path with spaces (${process.execPath}, ${platform})`};
  return {vp: `${process.execPath} ${join(platform, 'cli', 'vp.mjs')}`};
};

export const harnessAttach = (o: {cmd?: string[]; engine: string; slug: string; root: string; vp?: string; store?: string; spawn?: typeof spawnSync}): AttachResult => {
  const v = o.vp ? {vp: o.vp} : harnessVp();
  if (!v.vp) return {ok: false, why: v.why ?? 'no vp'};
  if (!ENGINES.includes(o.engine)) return {ok: false, why: `the harness tools work with Claude, Codex and Antigravity, not ${o.engine}`};
  const [bin, ...pre] = o.cmd ?? harnessCmd() ?? [];
  if (!bin) return {ok: false, why: 'the harness is not part of this install of vp'};
  const r = (o.spawn ?? spawnSync)(bin, [...pre, 'attach', '--engine', o.engine, '--slug', o.slug, '--channel', o.root, '--vp', v.vp], {cwd: o.root, encoding: 'utf8', timeout: 30_000, env: {...process.env, ...harnessEnv({store: o.store})}});
  if (r.error) return {ok: false, why: `could not start the harness (${bin}): ${r.error.message}`};
  if (r.status !== 0) return {ok: false, why: `harness attach failed: ${String(r.stderr ?? '').trim().split('\n').pop() || `exit ${r.status}`}`};
  let j: {args?: unknown; allowedTools?: unknown; allow?: unknown; workspaceFiles?: unknown; env?: unknown};
  try { j = JSON.parse(String(r.stdout)); } catch { return {ok: false, why: 'harness attach printed no JSON (an older harness?)'}; }
  const strs = (x: unknown) => (Array.isArray(x) && x.every((y) => typeof y === 'string') ? x as string[] : null);
  const args = strs(j.args), allowedTools = strs(j.allowedTools), allow = strs(j.allow);
  if (!args || !allowedTools || !allow) return {ok: false, why: 'harness attach printed an unexpected answer'};
  const files = j.workspaceFiles && typeof j.workspaceFiles === 'object' ? j.workspaceFiles as Record<string, unknown> : {};
  for (const [rel, body] of Object.entries(files)) {
    const abs = resolve(o.root, rel);
    if (typeof body !== 'string' || relative(o.root, abs).startsWith('..') || rel.startsWith('/')) return {ok: false, why: `harness attach named a file outside the channel: ${rel}`};
    mkdirSync(dirname(abs), {recursive: true});
    // The same for every video of the channel: the video's own values come through the engine's environment.
    if (!existsSync(abs) || readFileSync(abs, 'utf8') !== body) writeFileSync(abs, body);
    excludeFromGit(o.root, rel);
  }
  const env = Object.fromEntries(Object.entries(j.env && typeof j.env === 'object' ? j.env as Record<string, unknown> : {}).filter(([k, v]) => /^HARNESS_[A-Z_]+$/.test(k) && typeof v === 'string')) as Record<string, string>;
  return {ok: true, mcp: {args, allowedTools, allow}, env};
};

/** Keep a harness file out of `git status` without touching the channel's own .gitignore. */
const excludeFromGit = (root: string, rel: string) => {
  const f = join(root, '.git', 'info', 'exclude');
  if (!existsSync(join(root, '.git'))) return;
  try {
    const have = existsSync(f) ? readFileSync(f, 'utf8') : '';
    if (!have.split('\n').includes(`/${rel}`)) { mkdirSync(dirname(f), {recursive: true}); appendFileSync(f, `${have && !have.endsWith('\n') ? '\n' : ''}/${rel}\n`); }
  } catch { /* a read-only .git: the file shows in git status, harmless */ }
};
