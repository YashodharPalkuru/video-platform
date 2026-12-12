/**
 * Setup checks the studio shows before (and while) a channel is used: is this computer ready to make videos?
 * Each check says what was found and, when it fails, the exact fix. Nothing here changes the machine.
 * Claude Code: `claude` on PATH, or STUDIO_CLAUDE_BIN, or <workspace>/.bin/claude (a link to any copy, e.g. the one
 * the desktop app ships). Signed in = subscription login; an API key is never needed (see src/studio/claude.ts).
 */
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {claudeEnv} from './claude';
import type {SetupCheck} from './api-types';

const run = (cmd: string, args: string[], env: NodeJS.ProcessEnv = process.env) => {
  const r = spawnSync(cmd, args, {encoding: 'utf8', timeout: 10000, env});
  return {ok: r.status === 0 && !r.error, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim()};
};

/** Which claude binary the studio uses. */
export const claudeBin = (workspace?: string, env = process.env) => {
  if (env.STUDIO_CLAUDE_BIN) return env.STUDIO_CLAUDE_BIN;
  const local = workspace && join(workspace, '.bin', 'claude');
  if (local && existsSync(local)) return local;
  return 'claude';
};

export type ClaudeStatus = {available: boolean; bin: string; version?: string; signedIn: boolean; auth?: string; promptsFlag: boolean; note?: string};

export const claudeStatus = (workspace?: string, env = process.env): ClaudeStatus => {
  const bin = claudeBin(workspace, env);
  const v = run(bin, ['--version'], env);
  if (!v.ok) return {available: false, bin, signedIn: false, promptsFlag: false, note: 'Claude Code not found'};
  const promptsFlag = run(bin, ['--help'], env).out.includes('--permission-prompts');
  const st = run(bin, ['auth', 'status', '--text'], claudeEnv(env));
  const notIn = /not (logged|signed) in/i.test(st.out) || !st.ok;
  const sub = /subscription|claude\.ai|pro|max/i.test(st.out);
  return {
    available: true, bin, version: v.out.split('\n')[0], promptsFlag,
    signedIn: !notIn,
    auth: notIn ? 'not signed in' : sub ? 'signed in (subscription)' : st.out.split('\n').find((l) => l.trim())?.trim().slice(0, 80),
    note: env.ANTHROPIC_API_KEY && env.STUDIO_CLAUDE_API_KEY !== '1' ? 'ANTHROPIC_API_KEY is set in this shell; studio runs ignore it and use your login' : undefined,
  };
};

const major = (v: string) => Number(/v?(\d+)/.exec(v)?.[1] ?? 0);

/** Machine checks. `claude` is passed in so the caller can cache it (it takes a second). */
export const machineChecks = (claude: ClaudeStatus, env = process.env): SetupCheck[] => {
  const git = run('git', ['--version']);
  const ffmpeg = run('ffmpeg', ['-version']);
  const node = process.versions.node;
  const token = !!(env.GITHUB_PACKAGES_TOKEN || env.NODE_AUTH_TOKEN);
  return [
    {id: 'claude', label: 'Claude Code installed', required: true, ok: claude.available,
      detail: claude.available ? `${claude.version} (${claude.bin})` : 'not found',
      fix: claude.available ? undefined : 'Install Claude Code (code.claude.com), or link an existing copy: ln -s <path to claude> <workspace>/.bin/claude. Then Check again.'},
    {id: 'claude-login', label: 'Claude signed in', required: true, ok: claude.available && claude.signedIn,
      detail: claude.available ? `${claude.auth}${claude.note ? `. ${claude.note}` : ''}` : 'needs Claude Code first',
      fix: claude.available && !claude.signedIn ? 'Run this once in a terminal and sign in with your Claude subscription (no API key needed). Then Check again.' : undefined,
      command: claude.available && !claude.signedIn ? `${claude.bin === 'claude' ? 'claude' : `"${claude.bin}"`} auth login` : undefined},
    {id: 'node', label: 'Node.js 20 or newer', required: true, ok: major(node) >= 20, detail: `v${node}`, fix: major(node) >= 20 ? undefined : 'Install Node.js 22 LTS (nodejs.org).'},
    {id: 'git', label: 'git', required: true, ok: git.ok, detail: git.ok ? git.out.split('\n')[0] : 'not found', fix: git.ok ? undefined : 'Install git (xcode-select --install on macOS).'},
    {id: 'ffmpeg', label: 'ffmpeg (audio mixing, QA, Shorts)', required: false, ok: ffmpeg.ok, detail: ffmpeg.ok ? ffmpeg.out.split('\n')[0].slice(0, 60) : 'not found', fix: ffmpeg.ok ? undefined : 'Install it (macOS):', command: ffmpeg.ok ? undefined : 'brew install ffmpeg'},
    {id: 'packages-token', label: 'GitHub Packages token (installs the platform into a channel)', required: false, ok: token,
      detail: token ? 'GITHUB_PACKAGES_TOKEN is set' : 'not set in the shell that started the studio',
      fix: token ? undefined : 'Create a classic GitHub token with read:packages, add this line to ~/.zshrc, then restart vp studio.',
      command: token ? undefined : 'export GITHUB_PACKAGES_TOKEN=<your token>'},
  ];
};
