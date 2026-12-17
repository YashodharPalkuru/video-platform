/**
 * Programs inside the workspace: everything the studio runs is installed under <workspace>/.studio/, at user level,
 * so nothing touches the system and nothing asks for an admin password. Deleting the folder removes it all.
 *
 *   .studio/node/        Node.js (put there by the start command, scripts/start.sh)
 *   .studio/tools/       npm packages: git (dugite, GitHub Desktop's portable git), ffmpeg and ffprobe (static builds),
 *                        Claude Code
 *   .studio/uv/          uv (Python's installer), and .studio/python/ the Python it installs
 *   .studio/py/          a venv with Pillow (the render engine)
 *   .studio/bin/         one small launcher script per program; the studio puts this folder first on its PATH
 *
 * Tailscale is the one thing that can't live here: it is a system app by design, so it stays an optional step.
 */
import {chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {arch, platform} from 'node:os';
import {delimiter, dirname, join} from 'node:path';

export const studioDir = (ws: string) => join(ws, '.studio');
export const binDir = (ws: string) => join(studioDir(ws), 'bin');
const tools = (ws: string) => join(studioDir(ws), 'tools');
const uvDir = (ws: string) => join(studioDir(ws), 'uv');
const pyDir = (ws: string) => join(studioDir(ws), 'python');
export const venvDir = (ws: string) => join(studioDir(ws), 'py');

/** The npm packages installed into .studio/tools (pinned by major so a reinstall stays compatible). */
export const PACKAGES = {dugite: '^2', 'ffmpeg-static': '^5', 'ffprobe-static': '^3', '@anthropic-ai/claude-code': 'latest'};

/** uv's standalone build for this computer (GitHub releases of astral-sh/uv). */
export const uvAsset = (os = platform(), cpu = arch()) => {
  const a = cpu === 'arm64' ? 'aarch64' : cpu === 'x64' ? 'x86_64' : null;
  const t = os === 'darwin' ? 'apple-darwin' : os === 'linux' ? 'unknown-linux-gnu' : null;
  return a && t ? `uv-${a}-${t}` : null;
};

/** The env the studio and its jobs run with: this workspace's programs first. */
export const toolsEnv = (ws: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv => {
  const bin = binDir(ws);
  if (!existsSync(bin)) return env;
  const node = join(studioDir(ws), 'node', 'bin');
  return {...env, PATH: [bin, ...(existsSync(node) ? [node] : []), env.PATH ?? ''].join(delimiter),
    ...(existsSync(join(venvDir(ws), 'bin', 'python')) ? {VP_EXPLAINER_VENV: venvDir(ws)} : {})};
};

export const PLATFORM_REPO = 'https://github.com/YashodharPalkuru/video-platform.git';

export type Step = {label: string; cmd: string; args: string[]; cwd?: string; env?: NodeJS.ProcessEnv};

/** What "Install everything" runs, in order. Each step is safe to run again. */
export const installSteps = (ws: string, node = process.execPath, platformDir?: string): Step[] => {
  const npm = join(dirname(node), 'npm');
  const asset = uvAsset();
  if (!asset) throw new Error(`no portable Python for ${platform()} ${arch()} yet`);
  for (const d of [tools(ws), uvDir(ws), binDir(ws)]) mkdirSync(d, {recursive: true});
  const pkg = join(tools(ws), 'package.json');
  if (!existsSync(pkg)) writeFileSync(pkg, `${JSON.stringify({name: 'studio-tools', private: true, description: 'Programs this studio workspace runs (see .studio/bin).'}, null, 2)}\n`);
  const uvEnv = {UV_PYTHON_INSTALL_DIR: pyDir(ws), UV_CACHE_DIR: join(studioDir(ws), 'cache', 'uv'), UV_NO_MODIFY_PATH: '1', UV_PYTHON_BIN_DIR: join(uvDir(ws), 'bin'), UV_TOOL_DIR: join(uvDir(ws), 'tools'), UV_TOOL_BIN_DIR: join(uvDir(ws), 'bin')};
  const uv = join(uvDir(ws), 'uv');
  return [
    {label: 'git, FFmpeg and Claude Code', cmd: npm, args: ['install', '--no-audit', '--no-fund', ...Object.entries(PACKAGES).map(([k, v]) => `${k}@${v}`)], cwd: tools(ws),
      env: {npm_config_cache: join(studioDir(ws), 'cache', 'npm')}},
    {label: 'Python installer (uv)', cmd: '/bin/sh', args: ['-c', `curl -fsSL "https://github.com/astral-sh/uv/releases/latest/download/${asset}.tar.gz" | tar -xz -C "${uvDir(ws)}" --strip-components 1`]},
    {label: 'Python 3.12', cmd: uv, args: ['python', 'install', '--no-bin', '3.12'], env: uvEnv},
    {label: 'Render engine (Pillow)', cmd: uv, args: ['venv', '--python', '3.12', '--allow-existing', venvDir(ws)], env: uvEnv},
    {label: 'Render engine (Pillow)', cmd: uv, args: ['pip', 'install', '--python', join(venvDir(ws), 'bin', 'python'), 'pillow>=10'], env: uvEnv},
    // The start command downloads the studio without git: with git here now, make it a clone so Update can pull.
    ...(platformDir && !existsSync(join(platformDir, '.git')) ? [{label: 'Studio updates (git)', cmd: '/bin/sh', args: ['-c', [
      'set -e', `G="${join(tools(ws), 'node_modules', 'dugite', 'git')}"`, 'export GIT_EXEC_PATH="$G/libexec/git-core" GIT_TEMPLATE_DIR="$G/share/git-core/templates"', 'g() { "$G/bin/git" -C "$P" "$@"; }',
      `P="${platformDir}"`, 'g init -q', `g remote add origin ${PLATFORM_REPO} 2>/dev/null || true`, 'g fetch -q --depth 50 origin main', 'g reset -q origin/main', 'g branch -q -M main', 'g branch -q -u origin/main'].join('\n')]}] : []),
  ];
};

const script = (f: string, body: string) => { writeFileSync(f, `#!/bin/sh\n# Made by the studio's setup: runs this workspace's own copy.\n${body}\n`); chmodSync(f, 0o755); };

/** After the steps: one launcher script per program in .studio/bin. */
export const linkTools = (ws: string, node = process.execPath) => {
  const b = binDir(ws), t = join(tools(ws), 'node_modules');
  // Keep only this computer's ffprobe (the package ships every platform's, ~300 MB) and drop the download caches.
  const fpb = join(t, 'ffprobe-static', 'bin');
  if (existsSync(fpb)) for (const o of readdirSync(fpb)) { if (o !== platform()) rmSync(join(fpb, o), {recursive: true, force: true}); else for (const a of readdirSync(join(fpb, o))) if (a !== arch()) rmSync(join(fpb, o, a), {recursive: true, force: true}); }
  rmSync(join(studioDir(ws), 'cache'), {recursive: true, force: true});
  mkdirSync(b, {recursive: true});
  const nodeBin = dirname(node);
  for (const n of ['node', 'npm', 'npx']) if (existsSync(join(nodeBin, n))) script(join(b, n), `exec "${join(nodeBin, n)}" "$@"`);
  const g = join(t, 'dugite', 'git');
  if (existsSync(g)) script(join(b, 'git'), `export GIT_EXEC_PATH="${join(g, 'libexec', 'git-core')}"\nexport GIT_TEMPLATE_DIR="${join(g, 'share', 'git-core', 'templates')}"\nexec "${join(g, 'bin', 'git')}" "$@"`);
  const ff = join(t, 'ffmpeg-static', 'ffmpeg');
  if (existsSync(ff)) script(join(b, 'ffmpeg'), `exec "${ff}" "$@"`);
  const fp = (() => { try { return JSON.parse(readFileSync(join(t, 'ffprobe-static', 'package.json'), 'utf8')) && join(t, 'ffprobe-static', 'bin', platform(), arch(), 'ffprobe'); } catch { return null; } })();
  if (fp && existsSync(fp)) script(join(b, 'ffprobe'), `exec "${fp}" "$@"`);
  const cl = join(t, '.bin', 'claude');
  if (existsSync(cl)) script(join(b, 'claude'), `exec "${cl}" "$@"`);
  const py = join(venvDir(ws), 'bin', 'python');
  if (existsSync(py)) { script(join(b, 'python3'), `exec "${py}" "$@"`); script(join(b, 'python'), `exec "${py}" "$@"`); }
  const uv = join(uvDir(ws), 'uv');
  if (existsSync(uv)) script(join(b, 'uv'), `export UV_PYTHON_INSTALL_DIR="${pyDir(ws)}"\nexec "${uv}" "$@"`);
};

/** Which programs this workspace has of its own (shown on the setup page). */
export const localState = (ws: string) => {
  const b = binDir(ws);
  const has = (n: string) => existsSync(join(b, n));
  return {dir: studioDir(ws), node: existsSync(join(studioDir(ws), 'node', 'bin', 'node')) || has('node'), git: has('git'), ffmpeg: has('ffmpeg'), claude: has('claude'), python: has('python3')};
};
