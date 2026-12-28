// Reads the notes of a singing recording: ffmpeg takes the sound, cli/notes.py (SwiftF0, MIT) reads its pitch in a
// private Python folder that installs itself on first use, and read.ts turns that into notes. All on this computer.
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runTool, setupTool, type PyTool} from '../host/pyenv';
import {readSong, type Heard, type Song} from './read';

const TOOL: PyTool = {name: 'the note reader', dir: process.env.VP_NOTES_VENV ?? 'notes-py', packages: ['swift-f0==0.3.0', 'numpy'], probe: 'swift_f0', size: 'about 150 MB'};
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'cli', 'notes.py');
export const setupNotes = (log?: (s: string) => void) => setupTool(TOOL, log);

/** The pitch and loudness of a recording (sound or video), every 16 ms. */
export function hear(file: string, log?: (s: string) => void): Heard {
  if (!existsSync(file)) throw new Error(`no recording ${file}`);
  const python = process.env.VP_NOTES_PYTHON ?? setupNotes(log), dir = mkdtempSync(join(tmpdir(), 'vp-notes-'));
  try {
    const wav = join(dir, 'voice.wav');
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], {encoding: 'utf8'});
    if (r.status !== 0) throw new Error(`could not read the sound of ${file}: ${r.error?.message ?? r.stderr.trim().split('\n').at(-1)}`);
    return runTool<Heard>(python, 'note reader', [SCRIPT, wav]);
  } finally { rmSync(dir, {recursive: true, force: true}); }
}
/** The song of a recording. `sa` (Hz), when a person gave it, is taken as it is. */
export const songOf = (file: string, given: {sa?: number} = {}, log?: (s: string) => void): Song => readSong(hear(file, log), given);
