/**
 * Film measures of a render against the channel's reference video (channel.yaml standard.film): new pictures a minute,
 * calm between changes, dead air and a bed under the voice; on frames, text layers, text collisions and empty frames.
 * docs/standard.md §14.
 *   vp film <video> [--lang en] [--draft] [--json]
 *   vp film --clip file.mp4 [--from s --to s] [--json]
 *   vp film <video> --brief [--panel 3]   also writes frames, a sheet and one critic brief per reviewer (median decides)
 * Writes out/<slug>/<lang>/film[-draft].json. Exit 1 when a check fails.
 */
import {isMain, pythonCmd} from '../src/host/os';
import {spawnSync} from 'node:child_process';
import {existsSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';
import {OUT} from './channel';
import {arg, fileArg, loadStoryboard} from './remotion';
import {mkdirSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {FILM_DEFAULTS, filmBrief, filmTable, judgeFilm, type FilmLimits, type FilmMeasures, type FilmReference} from '../src/standard/film';
import {readFileSync} from 'node:fs';
import {loadChannel} from './channel';
import {expandNarration} from '../src/engine/quantities';
import {mkdtempSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {swiftTool} from './media-tools';
import {textStats, type FilmText} from '../src/standard/film';
import {declaredBeats, motionChecks, motionStats, type MotionStats, type MotionTrack} from '../src/standard/motion';
import {frameText, type TextFrame, type TextLine} from '../src/standard/frames';

/**
 * Text on one frame every 2 s, read by macOS Vision (cli/textread.swift), with the frame checks' measures (text layers
 * and collisions, src/standard/frames.ts). undefined off macOS.
 */
export function measureText(video: string, small: number, from = 0, to?: number, maxLayers: number | null = FILM_DEFAULTS.maxTextLayers ?? 2): FilmText | undefined {
  if (process.platform !== 'darwin') return undefined;
  const tmp = mkdtempSync(join(tmpdir(), 'vp-film-'));
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-ss', String(from), ...(to != null ? ['-t', String(to - from)] : []), '-i', video, '-vf', 'fps=0.5,scale=1280:720', join(tmp, 'f%04d.png')]);
    const files = readdirSync(tmp).filter((f) => f.endsWith('.png')).sort().map((f) => join(tmp, f));
    const out = execFileSync(swiftTool('textread'), files, {encoding: 'utf8', maxBuffer: 1 << 26});
    const frames: TextFrame[] = out.trim().split('\n').filter(Boolean).map((l, i) => ({t: from + i * 2, lines: (JSON.parse(l).lines ?? []) as TextLine[]}));
    return {...textStats(frames, small), ...frameText(frames, maxLayers ?? Infinity)};
  } finally { rmSync(tmp, {recursive: true, force: true}); }
}

export function measureFilm(video: string, from?: number, to?: number): FilmMeasures {
  const py = fileURLToPath(new URL('./film_measure.py', import.meta.url));
  const python = pythonCmd();
  if (!python) throw new Error('vp film needs Python 3');
  const extra = [...(from != null ? ['--from', String(from)] : []), ...(to != null ? ['--to', String(to)] : [])];
  const r = spawnSync(python, [py, video, ...extra], {encoding: 'utf8', maxBuffer: 1 << 26});
  if (r.status !== 0) throw new Error(`film_measure failed: ${(r.stderr || '').trim().split('\n').pop()}`);
  return JSON.parse(r.stdout);
}

const filmConf = () => {
  const f = loadChannel().standard.film ?? {};
  const limits = {...FILM_DEFAULTS, ...(f.limits ?? {})} as FilmLimits;
  let anchor = 'No description of the reference was given: judge against the best explainers you know.';
  if (f.anchor) try { anchor = readFileSync(join(process.cwd(), f.anchor), 'utf8'); } catch { /* keep the default */ }
  return {ref: f.reference as FilmReference | undefined, limits, anchor};
};

export function runFilm(video: string, o: {json?: boolean; save?: string; from?: number; to?: number; plan?: string; sb?: unknown} = {}) {
  const {ref, limits} = filmConf();
  const m: FilmMeasures & {text?: FilmText; motion?: MotionStats} = measureFilm(video, o.from, o.to);
  if (!process.argv.includes('--no-text')) m.text = measureText(video, limits.smallText, o.from ?? 0, o.to, limits.maxTextLayers);
  const j = judgeFilm(m, limits, ref);
  // Motion accuracy and variety: what the storyboard declares against what the render shows (src/standard/motion.ts).
  const track = (m.picture as {motion?: MotionTrack}).motion;
  if (track && o.plan && existsSync(o.plan)) {
    const plan = JSON.parse(readFileSync(o.plan, 'utf8'));
    m.motion = motionStats(track, declaredBeats(plan, o.sb as never), m.duration);
    const mc = motionChecks(m.motion, limits as never);
    j.checks.push(...mc); j.ok = j.ok && mc.every((c) => c.ok);
  }
  const out = {video, reference: ref?.name ?? null, ok: j.ok, measures: m, checks: j.checks};
  if (o.save) writeFileSync(o.save, JSON.stringify(out, null, 2));
  if (o.json) console.log(JSON.stringify(out));
  else {
    console.log(`${video} (${m.duration} s)${ref ? ` against ${ref.name}` : ''}\n`);
    console.log(filmTable(j.checks, ref?.name));
    for (const c of j.checks.filter((x) => !x.ok)) console.log(`\n✗ ${c.label}: ${c.fix}`);
  }
  return out;
}

if (isMain(import.meta.url)) {
  const num = (k: string) => (arg(k) != null ? Number(arg(k)) : undefined);
  const json = process.argv.includes('--json');
  const clip = arg('clip');
  let r;
  if (clip) r = runFilm(resolve(clip), {json, from: num('from'), to: num('to')});
  else {
    const f = fileArg();
    if (!f) { console.error('usage: vp film <video> [--lang en] [--draft] | vp film --clip f.mp4 [--from s --to s]'); process.exit(2); }
    const sb = loadStoryboard(f); const lang = arg('lang') ?? 'en'; const draft = process.argv.includes('--draft');
    const dir = resolve(OUT(), sb.meta.slug, lang);
    const video = join(dir, `${sb.meta.slug}-${lang}${draft ? '-draft' : ''}.mp4`);
    if (!existsSync(video)) { console.error(`no render at ${video}: build the video first`); process.exit(2); }
    r = runFilm(video, {json, save: join(dir, `film${draft ? '-draft' : ''}.json`), plan: join(dir, 'plan.json'), sb});
    if (process.argv.includes('--brief')) {
      const fd = join(dir, 'film'); rmSync(fd, {recursive: true, force: true}); mkdirSync(join(fd, 'frames'), {recursive: true});
      execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', 'fps=1,scale=1280:720', join(fd, 'frames', 't%03d.png')]);
      const seconds = Math.round(r.measures.duration);
      execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', `fps=1,scale=480:270,tile=6x${Math.ceil(seconds / 6) + 1}`, '-frames:v', '1', join(fd, 'sheet.png')]);
      const clean = (t: string) => t.replace(/\{#[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
      const narration = clean(sb.scenes.map((s) => expandNarration((s.narration as Record<string, string> | undefined)?.[lang] ?? '', lang, sb.quantities ?? {})).join(' '));
      const n = Number(arg('panel') ?? 3);
      for (let i = 0; i < n; i++) {
        const id = String.fromCharCode(97 + i);
        writeFileSync(join(fd, `brief-${id}.md`), filmBrief({seconds, frames: join(fd, 'frames'), sheet: join(fd, 'sheet.png'), video, scratch: join(fd, `extra-${id}`), narration, table: filmTable(r.checks, filmConf().ref?.name), anchor: filmConf().anchor}));
      }
      console.log(`\n${n} critic briefs in ${fd}: one fresh agent each; take the median of each area.`);
    }
  }
  process.exit(r.ok ? 0 : 1);
}
