/**
 * The deep measures of an example video (the extractor behind `vp style add` and `vp style measure`): shot lengths,
 * camera moves with speeds, holds, palette with roles, sound sync points and loudness, candidate signatures as timed
 * recipes and reference frames (cli/style_measure.py, ffmpeg + standard-library Python), plus text sizes in px read
 * off the reference frames (macOS Vision, cli/textread.swift) and the beat grid when the beat finder is installed
 * (librosa, `vp beats setup`; never installed from here). Writes measure.json (the StudyMeasures map that
 * `vp styles new --from-study` places section by section, src/styles/scaffold.ts) and measure.md.
 * Local tools only: it never downloads anything.
 */
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pythonCmd, venvPython} from '../src/host/os';
import {BEATS_VENV, beatsReady} from '../src/beats/run';
import {studySections, type SectionKey, type StudyMeasures} from '../src/styles/scaffold';
import {swiftTool} from './media-tools';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };

/** Text line heights at 1080p from the reference frames (Vision boxes are shares of the frame height). */
function textSizes(dir: string, frames: string[]): StudyMeasures['text'] {
  if (process.platform !== 'darwin' || !frames.length) return undefined;
  try {
    const out = execFileSync(swiftTool('textread'), frames.map((f) => join(dir, f)), {encoding: 'utf8', maxBuffer: 1 << 26});
    const hs = out.trim().split('\n').filter(Boolean).flatMap((l) => ((JSON.parse(l).lines ?? []) as {h: number}[]).map((x) => Math.round(x.h * 1080)));
    if (!hs.length) return {lines: 0, display: 0, body: 0, smallest: 0, under40: 0};
    return {lines: hs.length, display: q(hs, 0.95), body: q(hs, 0.5), smallest: q(hs, 0.05), under40: Math.round((hs.filter((h) => h < 40).length / hs.length) * 100) / 100};
  } catch { return undefined; }
}

/** Tempo and cuts on the beat, only when the beat finder is already installed (no install from a study). */
function beats(video: string, cuts: number[]): StudyMeasures['beats'] {
  if (!beatsReady()) return undefined;
  const tmp = mkdtempSync(join(tmpdir(), 'vp-study-'));
  try {
    const wav = join(tmp, 'a.wav');
    if (spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-vn', '-ac', '1', '-ar', '22050', wav]).status !== 0) return undefined;
    const r = spawnSync(venvPython(BEATS_VENV), ['-I', join(HERE, 'beats.py'), wav], {encoding: 'utf8', maxBuffer: 64 << 20});
    if (r.status !== 0) return undefined;
    const j = JSON.parse(r.stdout) as {tempo: number; beats: number[]};
    const on = cuts.length ? cuts.filter((c) => j.beats.some((b) => Math.abs(b - c) <= 0.08)).length / cuts.length : null;
    return {bpm: Math.round(j.tempo), cutsOnBeat: on === null ? null : Math.round(on * 100) / 100};
  } finally { rmSync(tmp, {recursive: true, force: true}); }
}

const TITLES: Record<SectionKey, string> = {essence: 'Essence, and what it is not', look: 'The look', motion: 'Motion', camera: 'Camera', sound: 'Sound', signatures: 'Library scenes (candidate signatures)', demo: 'Demo film (reference frames)', pitfalls: 'Pitfalls'};

/** Measure `video` into `dir` (measure.json, measure.md, frames/). Throws with a plain reason. */
export function measureStudy(video: string, dir: string, log: (s: string) => void = console.log): StudyMeasures {
  const py = pythonCmd() ?? (() => { throw new Error('the study measures need Python 3'); })();
  log('measuring shots, camera, palette and sound…');
  const r = spawnSync(py, ['-I', join(HERE, 'style_measure.py'), video, dir], {encoding: 'utf8', maxBuffer: 1 << 26, timeout: 30 * 60_000});
  if (r.status !== 0) throw new Error(`style_measure failed: ${(r.stderr || '').trim().split('\n').pop()}`);
  const m = JSON.parse(r.stdout) as StudyMeasures;
  const text = textSizes(dir, m.frames);
  if (text) m.text = text;
  const b = beats(video, m.shots.cuts ?? []);
  if (b) m.beats = b;
  writeFileSync(join(dir, 'measure.json'), JSON.stringify(m, null, 1) + '\n');
  const sec = studySections(m);
  writeFileSync(join(dir, 'measure.md'), [`# Measures (${m.seconds} s)`, '',
    'Measured on this computer (estimates: check each against the frames). The sections are the ones `vp styles new --from-study` fills.', '',
    ...(Object.keys(TITLES) as SectionKey[]).filter((k) => sec[k].length).flatMap((k) => [`## ${TITLES[k]}`, ...sec[k].map((l) => `- ${l}`), '']),
    ...(b ? [] : ['(No beat grid: run `vp beats setup` once for tempo and cuts on the beat.)', ''])].join('\n'));
  return m;
}
