/**
 * Python tools that install themselves: one private folder (venv) per tool, made on first use with uv, or with the
 * computer's own Python 3. A tool says which packages it needs and what to try importing to know it is ready.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {pythonCmd, venvPython} from './os';

export type PyTool = {/** For messages: "the beat finder". */ name: string; /** Its folder under ~/.cache/video-platform, or an absolute path. */ dir: string; packages: string[]; probe: string; /** "about 400 MB". */ size: string};
export const toolDir = (t: PyTool) => (t.dir.includes('/') || t.dir.includes('\\') ? t.dir : join(homedir(), '.cache', 'video-platform', t.dir));
export const toolReady = (t: PyTool) => existsSync(venvPython(toolDir(t)));

/** The tool's Python, installed first when it is not there yet. Throws with a plain reason. */
export function setupTool(t: PyTool, log: (s: string) => void = console.log): string {
  const dir = toolDir(t), v = venvPython(dir), fail = (m: string): never => { throw new Error(m); };
  if (existsSync(v) && spawnSync(v, ['-c', `import ${t.probe}`], {stdio: 'ignore'}).status === 0) return v;
  log(`installing ${t.name} (once; ${t.size})...`);
  const uv = spawnSync('uv', ['--version'], {stdio: 'ignore'}).status === 0;
  mkdirSync(dirname(dir), {recursive: true});
  if (!existsSync(v)) {
    // uv brings its own Python when the computer has none; else the system Python 3.
    const r = uv ? spawnSync('uv', ['venv', '-q', '--python', '3.12', dir], {stdio: 'inherit'})
      : spawnSync(pythonCmd() ?? fail('Python 3 not found: install it (python.org or Homebrew), or uv'), ['-m', 'venv', dir], {stdio: 'inherit'});
    if (r.status !== 0) fail(`could not make the Python folder of ${t.name}`);
  }
  const r = uv ? spawnSync('uv', ['pip', 'install', '-q', '-p', v, ...t.packages], {stdio: 'inherit'}) : spawnSync(v, ['-m', 'pip', 'install', '-q', ...t.packages], {stdio: 'inherit'});
  if (r.status !== 0) fail(`could not install ${t.name} (${t.packages.join(', ')})`);
  return v;
}

/** Runs a tool's script and gives back the JSON it prints. */
export function runTool<T>(python: string, name: string, args: string[]): T {
  const r = spawnSync(python, ['-I', ...args], {encoding: 'utf8', maxBuffer: 256 << 20, env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
  if (r.status !== 0) throw new Error(`${name} failed: ${r.error?.message ?? (r.stderr || '').trim().split('\n').pop()}`);
  return JSON.parse(r.stdout) as T;
}
