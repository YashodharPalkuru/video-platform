/**
 * Aligner chooser for providers without word timestamps (Sarvam, Parler, espeak).
 *   ALIGNER=mms       Meta MMS forced alignment via mms_align.py next to this file (needs the Python venv; best)
 *   ALIGNER=anchored  built-in pause-anchored spread (no model; default fallback)
 *   ALIGNER=off       keep the provider's estimate
 * Default: mms when .venv-align exists, else anchored.
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import type {Token} from '../voice/common';
import {anchoredAlign} from './anchored';
import {pythonCmd, venvPython as venvPy} from '../../src/host/os';

export type AlignResult = {times: {t0: number; t1: number}[]; timing: 'aligned' | 'anchored'} | null;

/** mms_align.py ships next to this module (cli/align in a checkout, dist/cli/align in the package). */
export const MMS_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'mms_align.py');

const venvPython = () => process.env.ALIGN_PYTHON ?? (existsSync(venvPy('.venv-align')) ? venvPy('.venv-align') : null);

export const align = (wav: string, text: string, lang: string, tokens: Token[], total: number, tmpDir: string): AlignResult => {
  const mode = process.env.ALIGNER ?? (venvPython() ? 'mms' : 'anchored');
  if (mode === 'off') return null;
  if (mode === 'mms') {
    const py = venvPython() ?? pythonCmd() ?? 'python3';
    const tf = join(tmpDir, 'align.txt'), of = join(tmpDir, 'align.json');
    writeFileSync(tf, text);
    const r = spawnSync(py, [MMS_SCRIPT, '--audio', wav, '--text-file', tf, '--lang', lang.split('-')[0], '--out', of], {encoding: 'utf8', timeout: 600_000});
    try {
      const j = JSON.parse(readFileSync(of, 'utf8'));
      if (j.ok && j.words.length === tokens.length) return {times: j.words.map((w: {start: number; end: number}) => ({t0: w.start, t1: w.end})), timing: 'aligned'};
      console.warn(`  ! mms aligner failed (${j.error ?? 'token count mismatch'}); using anchored`);
    } catch {
      console.warn(`  ! mms aligner did not run (${(r.stderr || r.error?.message || '').toString().slice(0, 200)}); using anchored`);
    }
  }
  return {times: anchoredAlign(wav, tokens, total), timing: 'anchored'};
};
