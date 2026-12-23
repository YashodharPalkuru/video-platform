// Runs the beat finder (cli/beats.py, librosa) in a private Python folder that installs itself on first use, then fits
// the grid (grid.ts). Node-side so `vp beats` and `vp explainer music --use` share it.
import {existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runTool, setupTool, toolDir, toolReady, type PyTool} from '../host/pyenv';
import {fitGrid, type BeatGrid} from './grid';

const TOOL: PyTool = {name: 'the beat finder', dir: process.env.VP_BEATS_VENV ?? 'beats-py', packages: ['librosa>=0.10'], probe: 'librosa', size: 'about 400 MB'};
export const BEATS_VENV = toolDir(TOOL);
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cli', 'beats.py');
export const beatsReady = () => toolReady(TOOL);
export const setupBeats = (log?: (s: string) => void) => setupTool(TOOL, log);

export type BeatReport = {file: string; tempo: number; found: number; grid: BeatGrid | null; onsets: number};

/** Beat grid of one audio file. Installs the beat finder first if needed. */
export function analyseBeats(file: string, log?: (s: string) => void): BeatReport {
  if (!existsSync(file)) throw new Error(`no such audio file: ${file}`);
  const raw = runTool<{duration: number; tempo: number; beats: number[]; strength: number[]; onsets: number[]}>(process.env.VP_BEATS_PYTHON ?? setupBeats(log), 'beat finder', [SCRIPT, file]);
  return {file, tempo: raw.tempo, found: raw.beats.length, grid: fitGrid(raw.beats, raw.duration, raw.strength), onsets: raw.onsets.length};
}
