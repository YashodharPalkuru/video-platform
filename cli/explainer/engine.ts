/** The Python render engine and the private folder it runs in. */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pythonCmd, venvPython} from '../../src/host/os';
import {die} from './command';

const VENV = process.env.VP_EXPLAINER_VENV ?? join(homedir(), '.cache', 'video-platform', 'explainer-py');
const ENGINE = fileURLToPath(new URL('./build.py', import.meta.url));
/** Python with Pillow: VP_PYTHON, else the private venv `vp explainer setup` makes. */
function enginePython(): string {
  if (process.env.VP_PYTHON) return process.env.VP_PYTHON;
  const v = venvPython(VENV);
  return existsSync(v) ? v : die('the render engine needs Python with Pillow: run vp explainer setup once');
}
/** Pillow loads FriBiDi (Telugu and Hindi letter shapes) by name; Homebrew's folder is not on macOS's own search path. */
function pyEnv() {
  return process.platform === 'darwin' ? {...process.env, DYLD_FALLBACK_LIBRARY_PATH: [process.env.DYLD_FALLBACK_LIBRARY_PATH, '/opt/homebrew/lib', '/usr/local/lib', '/usr/lib'].filter(Boolean).join(':')} : process.env;
}
/** Runs one job of the render engine (build.py). */
export function py(a: string[]) {
  const r = spawnSync(enginePython(), [ENGINE, ...a], {stdio: 'inherit', env: pyEnv()});
  if (r.status !== 0) die(`render engine stopped (exit ${r.status})`);
}
/** A private venv with Pillow (the render engine's only dependency besides ffmpeg). */
export function setup() {
  const v = venvPython(VENV);
  if (!existsSync(v)) {
    const sys = pythonCmd() ?? die('Python 3 not found: install it (python.org or Homebrew), then run this again');
    mkdirSync(dirname(VENV), {recursive: true});
    if (spawnSync(sys, ['-m', 'venv', VENV], {stdio: 'inherit'}).status !== 0) die('could not make the venv');
  }
  if (spawnSync(v, ['-m', 'pip', 'install', '-q', 'pillow>=10'], {stdio: 'inherit'}).status !== 0) die('could not install Pillow');
  const shapes = spawnSync(v, ['-c', 'from PIL import features; print(features.check("raqm"))'], {encoding: 'utf8', env: pyEnv()}).stdout?.includes('True');
  if (!shapes) console.log('note: Telugu and Hindi labels need FriBiDi (Mac: brew install fribidi); other languages are fine without it');
  const ff = spawnSync('ffmpeg', ['-version'], {encoding: 'utf8'});
  console.log(`ok: ${v} with Pillow${ff.status === 0 ? '; ffmpeg found' : '; ffmpeg NOT found: install it (brew install ffmpeg)'}`);
}
