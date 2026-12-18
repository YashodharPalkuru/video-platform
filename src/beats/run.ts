// Runs the beat finder (cli/beats.py, librosa) in a private Python venv that installs itself on first use, then fits
// the grid (grid.ts). Node-side so `vp beats` and `vp explainer music --use` share it.
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pythonCmd, venvPython} from '../host/os';
import {fitGrid, type BeatGrid} from './grid';

export const BEATS_VENV = process.env.VP_BEATS_VENV ?? join(homedir(), '.cache', 'video-platform', 'beats-py');
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cli', 'beats.py');
export const beatsReady = () => existsSync(venvPython(BEATS_VENV));

/** Make the venv with librosa (about 400 MB, a minute or two, once). Throws with a plain reason. */
export function setupBeats(log: (s: string) => void = console.log): string {
  const v = venvPython(BEATS_VENV);
  if (existsSync(v) && spawnSync(v, ['-c', 'import librosa'], {stdio: 'ignore'}).status === 0) return v;
  log('installing the beat finder (librosa, once; about 400 MB)...');
  const uv = spawnSync('uv', ['--version'], {stdio: 'ignore'}).status === 0;
  mkdirSync(dirname(BEATS_VENV), {recursive: true});
  if (!existsSync(v)) {
    // uv brings its own Python when the computer has none; else the system Python 3.
    const r = uv ? spawnSync('uv', ['venv', '-q', '--python', '3.12', BEATS_VENV], {stdio: 'inherit'})
      : spawnSync(pythonCmd() ?? fail('Python 3 not found: install it (python.org or Homebrew), or uv'), ['-m', 'venv', BEATS_VENV], {stdio: 'inherit'});
    if (r.status !== 0) fail('could not make the beat finder\'s Python folder');
  }
  const r = uv ? spawnSync('uv', ['pip', 'install', '-q', '-p', v, 'librosa>=0.10'], {stdio: 'inherit'}) : spawnSync(v, ['-m', 'pip', 'install', '-q', 'librosa>=0.10'], {stdio: 'inherit'});
  if (r.status !== 0) fail('could not install librosa');
  return v;
}

export type BeatReport = {file: string; tempo: number; found: number; grid: BeatGrid | null; onsets: number};

/** Beat grid of one audio file. Installs the beat finder first if needed. */
export function analyseBeats(file: string, log?: (s: string) => void): BeatReport {
  if (!existsSync(file)) fail(`no such audio file: ${file}`);
  const py = process.env.VP_BEATS_PYTHON ?? setupBeats(log);
  const r = spawnSync(py, ['-I', SCRIPT, file], {encoding: 'utf8', maxBuffer: 64 << 20, env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
  if (r.status !== 0) fail(`beat finder failed: ${(r.stderr || '').trim().split('\n').pop()}`);
  const raw = JSON.parse(r.stdout) as {duration: number; tempo: number; beats: number[]; strength: number[]; onsets: number[]};
  return {file, tempo: raw.tempo, found: raw.beats.length, grid: fitGrid(raw.beats, raw.duration, raw.strength), onsets: raw.onsets.length};
}

function fail(m: string): never { throw new Error(m); }
