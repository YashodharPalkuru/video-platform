/**
 * What differs between the computers the studio server runs on (macOS, Windows, Linux), in one place.
 * Phones and tablets never run this: they open the studio in a browser (docs/devices.md).
 * Pure where it can be (the platform is a parameter, so tests cover Windows on any machine).
 */
import {spawnSync, type ChildProcess} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export type Os = 'darwin' | 'win32' | 'linux';
export const hostOs = (p: NodeJS.Platform = process.platform): Os => (p === 'darwin' || p === 'win32' ? p : 'linux');
export const IS_WIN = process.platform === 'win32';

/** Is `p` strictly inside `root`? Separator-agnostic (the old `startsWith(root + '/')` refused every file on Windows). */
export const isInside = (root: string, p: string, os: Os = hostOs()) => {
  const P = os === 'win32' ? path.win32 : path.posix;
  const r = P.relative(P.resolve(root), P.resolve(p));
  return !!r && !r.startsWith('..') && !P.isAbsolute(r);
};

/** `<base>/<file>` shown with forward slashes (labels, logs), whatever the separator. */
export const slashed = (p: string) => p.split('\\').join('/');

let py: string | null | undefined;
/**
 * The Python 3 to run helper scripts with: VP_PYTHON, else the first of python3 / python / py that answers
 * `--version` with Python 3 (Windows has no python3 unless installed from the Store; `py` is the python.org launcher).
 * null when none: callers skip the Python-only checks with a warning.
 */
export const pythonCmd = (env = process.env): string | null => {
  if (env.VP_PYTHON) return env.VP_PYTHON;
  const own = env === process.env;
  if (own && py !== undefined) return py;
  for (const c of hostOs() === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python']) {
    const r = spawnSync(c, ['--version'], {encoding: 'utf8', timeout: 8000, env});
    if (r.status === 0 && /Python 3/.test(`${r.stdout}${r.stderr}`)) return own ? (py = c) : c;
  }
  return null; // not cached: Settings "Check again" finds a Python installed meanwhile
};

/** A virtualenv's python: bin/python on macOS/Linux, Scripts\python.exe on Windows. */
export const venvPython = (venv: string, os: Os = hostOs()) => (os === 'win32' ? path.win32.join(venv, 'Scripts', 'python.exe') : path.posix.join(venv, 'bin', 'python'));

/**
 * Stop a child and everything it started. On Windows there are no signals: kill() ends only the process itself and its
 * children (Claude's shells, ffmpeg, Chrome for Remotion) live on, so the whole tree goes with taskkill /T.
 */
export const stopTree = (child: Pick<ChildProcess, 'pid' | 'kill'>, signal: NodeJS.Signals = 'SIGTERM', os: Os = hostOs()) => {
  if (os === 'win32' && child.pid) {
    const r = spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {stdio: 'ignore'});
    if (r.status === 0) return true;
  }
  return child.kill(signal);
};

const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;
export const shQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/**
 * How to open a new terminal window on this computer running `bin args` in `cwd`: [command, args], or null where we
 * don't know the user's terminal (Linux: the UI offers the command to copy).
 *   macOS    Terminal.app via osascript
 *   Windows  PowerShell Start-Process: a new console window (Windows Terminal when it is the default terminal)
 */
export const terminalCommand = (cwd: string, bin: string, args: string[], os: Os = hostOs()): [string, string[]] | null => {
  if (os === 'darwin') {
    const cmd = `cd ${shQuote(cwd)} && ${[bin, ...args].map(shQuote).join(' ')}`;
    return ['osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(cmd)}`, '-e', 'tell application "Terminal" to activate']];
  }
  if (os === 'win32') {
    const script = `Start-Process -FilePath ${psQuote(bin)} -WorkingDirectory ${psQuote(cwd)}${args.length ? ` -ArgumentList ${args.map(psQuote).join(',')}` : ''}`;
    return ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]];
  }
  return null;
};

/** The command a person types to run `bin args` in `cwd`, for copying (their shell's quoting). */
export const shellLine = (cwd: string, bin: string, args: string[], os: Os = hostOs()) =>
  os === 'win32' ? `cd /d "${cwd}" && "${bin}" ${args.join(' ')}` : `cd ${shQuote(cwd)} && ${[bin, ...args].map(shQuote).join(' ')}`;

/** Install commands the Setup page shows, per computer. */
export const INSTALL: Record<'ffmpeg' | 'git' | 'python' | 'claude' | 'node' | 'tailscale', Record<Os, string>> = {
  ffmpeg: {darwin: 'brew install ffmpeg', win32: 'winget install --id Gyan.FFmpeg -e', linux: 'sudo apt install ffmpeg'},
  git: {darwin: 'xcode-select --install', win32: 'winget install --id Git.Git -e', linux: 'sudo apt install git'},
  python: {darwin: 'brew install python', win32: 'winget install --id Python.Python.3.12 -e', linux: 'sudo apt install python3'},
  claude: {darwin: 'curl -fsSL https://claude.ai/install.sh | bash', win32: 'irm https://claude.ai/install.ps1 | iex', linux: 'curl -fsSL https://claude.ai/install.sh | bash'},
  node: {darwin: 'brew install node@22', win32: 'winget install --id OpenJS.NodeJS.LTS -e', linux: 'see nodejs.org (Node.js 22 LTS)'},
  tailscale: {darwin: 'brew install --cask tailscale', win32: 'winget install --id Tailscale.Tailscale -e', linux: 'curl -fsSL https://tailscale.com/install.sh | sh'},
};

/** How to set an environment variable for every new shell, per computer. */
export const persistEnvLine = (name: string, value: string, os: Os = hostOs()) =>
  os === 'win32' ? `setx ${name} ${value}` : `echo 'export ${name}=${value}' >> ${os === 'darwin' ? '~/.zshrc' : '~/.bashrc'}`;

/** Git Bash on Windows: Claude Code runs its Bash tool there (without it, Claude falls back to PowerShell and the studio's `Bash(vp …)` permissions don't apply). */
export const gitBash = (env = process.env): string | null => {
  if (env.CLAUDE_CODE_GIT_BASH_PATH && existsSync(env.CLAUDE_CODE_GIT_BASH_PATH)) return env.CLAUDE_CODE_GIT_BASH_PATH;
  for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs')]) {
    const f = base && path.win32.join(base, 'Git', 'bin', 'bash.exe');
    if (f && existsSync(f)) return f;
  }
  return null; // not `bash` on PATH: on Windows that is often WSL's bash.exe, which Claude Code can't use
};

/**
 * Is this module the command being run (`node x.ts`, or `vp <cmd>`, which sets argv[1] to it)? Compares paths, not
 * `file://${argv[1]}`, which never matched on Windows (file:///D:/...) or with a space in the path (%20).
 */
export const isMain = (moduleUrl: string, argv1 = process.argv[1], os: Os = hostOs()) => {
  if (!argv1) return false;
  const P = os === 'win32' ? path.win32 : path.posix;
  let a: string;
  try { a = fileURLToPath(moduleUrl, {windows: os === 'win32'}); } catch { return false; }
  const b = P.resolve(argv1);
  return os === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
};

/** Is a process alive on this machine? (EPERM = alive, owned by someone else.) */
export const pidAlive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
};
