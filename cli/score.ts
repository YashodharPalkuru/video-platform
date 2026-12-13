/** Runs cli/motion_bench.py (the standard's measurement) on a video. Shared by vp render (scores) and vp qa (runs). */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import type {StandardScores} from '../src/standard';
import {pythonCmd} from '../src/host/os';

export const motionBench = (file: string, extra: string[] = []) => {
  const py = fileURLToPath(new URL('./motion_bench.py', import.meta.url));
  const python = pythonCmd();
  if (!python) throw new Error('motion_bench needs Python 3 (python3, python or py on PATH, or VP_PYTHON)');
  const r = spawnSync(python, [py, file, '--json', ...extra], {encoding: 'utf8', maxBuffer: 1 << 24});
  if (r.status !== 0) throw new Error(`motion_bench ${extra.join(' ')} failed: ${(r.stderr || '').trim().split('\n').pop()}`);
  return JSON.parse(r.stdout);
};

export const scoreVideo = (file: string, framing = true): StandardScores => {
  const m = motionBench(file);
  const s: StandardScores = {longestFrozenS: m.longest_frozen_s, longestGapS: Math.max(0, ...m.longest_gaps.map(([, g]: [number, number]) => g)), sPerBeat: m.s_per_event};
  if (!framing) return s;
  const f = motionBench(file, ['--framing']);
  const rich = motionBench(file, ['--richness']);
  return {...s, groundChangesPerMin: rich.ground_changes_per_min, longestGroundS: rich.longest_ground_s, solidMedian: f.coverage[1], centreX: f.cx[1], centreY: f.cy[1], margins: {left: f.left[1], right: f.right[1], top: f.top[1], bottom: f.bottom[1]}, ...(f.empty_panel ? {emptyPanel: f.empty_panel[1]} : {})};
};

/** Every frozen run and beat gap over the limits: [start s, length s]. */
export const motionRuns = (file: string, maxFrozenS: number, maxGapS: number): {frozen: [number, number][]; gaps: [number, number][]} => {
  const m = motionBench(file, ['--runs', String(maxFrozenS), String(maxGapS)]);
  return {frozen: m.frozen_runs, gaps: m.gap_runs};
};
