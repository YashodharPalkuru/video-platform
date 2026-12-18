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
import {gitBash, hostOs, INSTALL, persistEnvLine, pythonCmd, shQuote, type Os} from '../host/os';
import type {ScenesState} from '../scaffold/scenes';

const run = (cmd: string, args: string[], env: NodeJS.ProcessEnv = process.env) => {
  const r = spawnSync(cmd, args, {encoding: 'utf8', timeout: 10000, env});
  return {ok: r.status === 0 && !r.error, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim()};
};

/** Which claude binary the studio uses. */
export const claudeBin = (workspace?: string, env = process.env) => {
  if (env.STUDIO_CLAUDE_BIN) return env.STUDIO_CLAUDE_BIN;
  // Windows: the native installer makes claude.exe; spawn finds .exe on PATH by itself, but a local link needs its name.
  for (const name of hostOs() === 'win32' ? ['claude.exe', 'claude'] : ['claude']) {
    // the workspace's own copy (.studio/bin, from setup's Install everything), or one linked into .bin by hand
    for (const d of ['.studio/bin', '.bin']) { const local = workspace && join(workspace, d, name); if (local && existsSync(local)) return local; }
  }
  // The native installer puts claude in ~/.local/bin, which a studio started from a launcher may not have on PATH.
  const home = env.HOME ?? env.USERPROFILE;
  const native = home && join(home, '.local', 'bin', hostOs() === 'win32' ? 'claude.exe' : 'claude');
  if (native && existsSync(native) && !(env.PATH ?? '').split(/[:;]/).some((d) => existsSync(join(d, 'claude')))) return native;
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

/** Free draft voice per computer: macOS `say`, Windows SAPI voices (built in), else espeak-ng. */
const draftVoiceCheck = (os: Os, env: NodeJS.ProcessEnv): SetupCheck => {
  if (os === 'darwin') return {id: 'voice', label: 'Free draft voice (macOS say)', required: false, ok: run('say', ['-v', '?']).ok, detail: 'built in'};
  if (os === 'win32') {
    const r = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | % { $_.VoiceInfo.Culture.Name } | Sort-Object -Unique']);
    const langs = r.ok ? r.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
    return {id: 'voice', label: 'Free draft voice (Windows voices)', required: false, ok: langs.length > 0,
      detail: langs.length ? `voices for ${langs.join(', ')}` : 'no Windows voices found',
      fix: langs.length ? undefined : 'Add a voice in Settings > Time & language > Speech > Manage voices (Hindi and Telugu come with those language packs).'};
  }
  const e = run(env.ESPEAK_BIN ?? 'espeak-ng', ['--version']);
  return {id: 'voice', label: 'Free draft voice (espeak-ng)', required: false, ok: e.ok, detail: e.ok ? e.out.split('\n')[0] : 'not found', fix: e.ok ? undefined : 'Install it:', command: e.ok ? undefined : INSTALL.espeak.linux};
};

/** Machine checks. `claude` is passed in so the caller can cache it (it takes a second). */
export const machineChecks = (claude: ClaudeStatus, env = process.env, os: Os = hostOs()): SetupCheck[] => {
  const git = run('git', ['--version'], env);
  const ffmpeg = run('ffmpeg', ['-version'], env);
  const python = pythonCmd(env);
  const node = process.versions.node;
  const token = !!(env.GITHUB_PACKAGES_TOKEN || env.NODE_AUTH_TOKEN);
  const bash = os === 'win32' ? gitBash(env) : 'n/a';
  return [
    {id: 'claude', label: 'Claude Code installed', required: true, ok: claude.available,
      detail: claude.available ? `${claude.version} (${claude.bin})` : 'not found',
      fix: claude.available ? undefined : os === 'win32' ? 'Install Claude Code in PowerShell (native installer; not WSL, the studio starts claude.exe directly). Open a new terminal, restart vp studio, then Check again.'
        : 'Install Claude Code, or link an existing copy: ln -s <path to claude> <workspace>/.bin/claude. Then Check again.',
      command: claude.available ? undefined : INSTALL.claude[os]},
    {id: 'claude-login', label: 'Claude signed in', required: true, ok: claude.available && claude.signedIn,
      detail: claude.available ? `${claude.auth}${claude.note ? `. ${claude.note}` : ''}` : 'needs Claude Code first',
      fix: claude.available && !claude.signedIn ? 'Run this once in a terminal and sign in with your Claude subscription (no API key needed). Then Check again.' : undefined,
      command: claude.available && !claude.signedIn ? `${claude.bin === 'claude' ? 'claude' : `"${claude.bin}"`} auth login` : undefined},
    {id: 'node', label: 'Node.js 20 or newer', required: true, ok: major(node) >= 20, detail: `v${node}`, fix: major(node) >= 20 ? undefined : 'Install Node.js 22 LTS:', command: major(node) >= 20 ? undefined : INSTALL.node[os]},
    {id: 'git', label: os === 'win32' ? 'Git for Windows (git + Git Bash)' : 'git', required: true, ok: git.ok, detail: git.ok ? git.out.split('\n')[0] : 'not found', fix: git.ok ? undefined : 'Install it:', command: git.ok ? undefined : INSTALL.git[os]},
    ...(os === 'win32' ? [{id: 'git-bash', label: "Git Bash (Claude's shell)", required: true, ok: !!bash,
      detail: bash ?? 'not found',
      fix: bash ? undefined : 'Claude Code runs vp through Git Bash on Windows (without it, the studio\'s tool permissions don\'t apply). Install Git for Windows, or set CLAUDE_CODE_GIT_BASH_PATH to bash.exe.',
      command: bash ? undefined : INSTALL.git.win32}] : []),
    {id: 'ffmpeg', label: 'ffmpeg (audio mixing, QA, Shorts)', required: false, ok: ffmpeg.ok, detail: ffmpeg.ok ? ffmpeg.out.split('\n')[0].slice(0, 60) : 'not found', fix: ffmpeg.ok ? undefined : 'Install it, then open a new terminal and restart vp studio:', command: ffmpeg.ok ? undefined : INSTALL.ffmpeg[os]},
    {id: 'python', label: 'Python 3 (framing and pace checks)', required: false, ok: !!python, detail: python ?? 'not found', fix: python ? undefined : 'Install it (the checks are skipped without it):', command: python ? undefined : INSTALL.python[os]},
    draftVoiceCheck(os, env),
    {id: 'packages-token', label: 'GitHub Packages token (installs the platform into a channel)', required: false, ok: token,
      detail: token ? 'GITHUB_PACKAGES_TOKEN is set' : 'not set in the shell that started the studio',
      fix: token ? undefined : `Create a classic GitHub token with read:packages, run this once, then open a new terminal and restart vp studio.`,
      command: token ? undefined : persistEnvLine('GITHUB_PACKAGES_TOKEN', '<your token>', os)},
  ];
};

/**
 * One row per channel that has a scenes project (Remotion code for comic or 3D shots): packages installed and
 * Remotion's browser downloaded, so a render never stops to fetch them. Channels without one get no row: the project
 * is made when a format with scenes is picked, or by `vp scenes setup`.
 */
export const scenesChecks = (channels: {name: string; root: string; scenes: ScenesState}[], os: Os = hostOs()): SetupCheck[] =>
  channels.filter((c) => c.scenes.project).map(({name, root, scenes: s}) => {
    const ok = s.installed && s.browser;
    const detail = ok ? `ready${s.threeD ? ', with 3D' : ''}${s.kit ? ', video kit' : ''}` : [!s.installed && `${s.missing.length} package${s.missing.length === 1 ? '' : 's'} missing`, !s.browser && "Remotion's browser not downloaded"].filter(Boolean).join(', ');
    return {id: `scenes:${name}`, label: `${name}: scenes project (Remotion${s.threeD ? ' + 3D' : ''})`, required: false, ok, detail,
      ...(ok ? {} : {fix: 'Run once in a terminal (a few minutes; the browser is about 460 MB):', command: `${os === 'win32' ? `cd /d "${root}"` : `cd ${shQuote(root)}`} && npx vp scenes setup`})};
  });
