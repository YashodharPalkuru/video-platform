/**
 * Watched motion review, prepared: timestamped contact sheets of a few scenes (or any clip), the narration with times,
 * and one brief per reviewer. Each brief goes to a fresh agent with no other context; the median of the panel decides.
 *   vp watch <video> --scenes mech-05,mech-06 [--lang en] [--draft] [--panel 3] [--fps 4]
 *   vp watch --clip file.mp4 (--srt file.srt [--from s --to s] | --words manifest.json --scene id) [--out dir]
 *   vp watch --score <dir>     read <dir>/verdict-*.json (the reviewers' answers) and print the panel result
 * Output: <dir>/sheet-01.png..., brief-a.md, brief-b.md, ... (default out/<slug>/<lang>/watch/<first-scene>/).
 * Exit of --score: 0 pass, 1 below target (channel.yaml standard.watch, default explains 7, overall 7).
 */
import {isMain} from '../src/host/os';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {OUT, loadChannel} from './channel';
import {arg, fileArg, loadStoryboard} from './remotion';
import type {Plan} from '../src/engine/plan';
import {cuesFromWords, panelScore, parseSrt, parseVerdict, watchBrief, watchPasses, WATCH_KEYS, type Cue} from '../src/standard/watch';

const probe = (f: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], {encoding: 'utf8'}));

let drawtext: boolean | undefined;
const hasDrawtext = () => (drawtext ??= (() => { try { return /\bdrawtext\b/.test(execFileSync('ffmpeg', ['-hide_banner', '-filters'], {encoding: 'utf8'})); } catch { return false; } })());

/** Contact sheets: `fps` frames a second, `per` seconds a sheet, each tile stamped with its time from `from`. */
export function sheets(video: string, dir: string, from: number, to: number, fps = 4, per = 4): string[] {
  const out: string[] = [];
  const cols = fps >= 4 ? 4 : fps * 2;
  for (let s = from, i = 1; s < to - 0.05; s += per, i++) {
    const len = Math.min(per, to - s); const f = join(dir, `sheet-${String(i).padStart(2, '0')}.png`);
    const rows = Math.ceil((len * fps) / cols);
    // Time stamps are drawn by ffmpeg (drawtext needs a font file only on some builds; boxes keep them readable).
    const stamp = `drawtext=text='%{eif\\:t+${(s - from).toFixed(3)}\\:d}.%{eif\\:mod((t+${(s - from).toFixed(3)})*10\\,10)\\:d}s':x=10:y=10:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=6`;
    // ffmpeg builds without freetype (Homebrew's default ffmpeg) have no drawtext: tiles then go unstamped, read in order
    // (left to right, top to bottom, 1/fps s apart from the sheet start).
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', s.toFixed(3), '-t', len.toFixed(3), '-i', video, '-vf', `fps=${fps},scale=480:270,setpts=PTS-STARTPTS,${hasDrawtext() ? `${stamp},` : ''}tile=${cols}x${rows}:padding=6:color=white`, '-frames:v', '1', f]);
    out.push(f);
  }
  return out;
}

export function prepare(o: {video: string; dir: string; from: number; to: number; cues: Cue[]; panel: number; fps: number}) {
  rmSync(o.dir, {recursive: true, force: true}); mkdirSync(o.dir, {recursive: true});
  const per = 4;
  const list = sheets(o.video, o.dir, o.from, o.to, o.fps, per);
  const files: string[] = [];
  for (let i = 0; i < o.panel; i++) {
    const f = join(o.dir, `brief-${String.fromCharCode(97 + i)}.md`);
    writeFileSync(f, watchBrief({seconds: o.to - o.from, sheets: list, fps: o.fps, perSheet: per, cues: o.cues}));
    files.push(f);
  }
  writeFileSync(join(o.dir, 'cues.json'), JSON.stringify(o.cues, null, 2));
  return {sheets: list, briefs: files};
}

export function score(dir: string, target?: {explains: number; overall: number}) {
  const vs = readdirSync(dir).filter((f) => /^verdict-.*\.json$/.test(f)).map((f) => parseVerdict(readFileSync(join(dir, f), 'utf8')));
  if (!vs.length) throw new Error(`no verdict-*.json in ${dir}: save each reviewer's answer there`);
  const p = panelScore(vs);
  return {...p, pass: watchPasses(p, target)};
}

if (isMain(import.meta.url)) {
  let std: {panel: number; explains: number; overall: number} = {panel: 3, explains: 7, overall: 7};
  try { std = loadChannel().standard.watch; } catch { /* no channel.yaml (a loose clip): platform defaults */ }
  const panel = Number(arg('panel') ?? std.panel), fps = Number(arg('fps') ?? 4);
  const scoreDir = arg('score');
  if (scoreDir) {
    const r = score(resolve(scoreDir), std);
    console.log(`${r.reviewers} reviewers · ${WATCH_KEYS.map((k) => `${k} ${r.median[k]}`).join(' · ')} · overall ${r.overall} · spread ${r.spread}${r.linesActedOut != null ? ` · lines acted out ${Math.round(r.linesActedOut * 100)}%` : ''}`);
    console.log(r.pass ? 'PASS' : 'BELOW TARGET');
    process.exit(r.pass ? 0 : 1);
  }
  const clip = arg('clip');
  if (clip) {
    const dur = probe(clip); const from = Number(arg('from') ?? 0), to = Number(arg('to') ?? dur);
    let cues: Cue[];
    if (arg('srt')) cues = parseSrt(readFileSync(arg('srt')!, 'utf8'), from, to);
    else if (arg('words')) {
      const m = JSON.parse(readFileSync(arg('words')!, 'utf8')); const id = arg('scene');
      const sc = id ? m.scenes?.[id] : m; if (!sc?.words) throw new Error(`no words for ${id ?? 'the clip'} in ${arg('words')}`);
      cues = cuesFromWords(sc.words);
    } else throw new Error('--clip needs --srt or --words');
    const dir = resolve(arg('out') ?? join(OUT(), 'watch', clip.split('/').pop()!.replace(/\.\w+$/, '')));
    const r = prepare({video: clip, dir, from, to, cues, panel, fps});
    console.log(`${r.sheets.length} sheets + ${r.briefs.length} briefs -> ${dir}`);
    process.exit(0);
  }
  const f = fileArg(); const ids = (arg('scenes') ?? '').split(',').filter(Boolean);
  if (!f || !ids.length) { console.error('usage: vp watch <video> --scenes a,b [--lang en] [--draft]  |  vp watch --clip f.mp4 --srt f.srt  |  vp watch --score <dir>'); process.exit(2); }
  const sb = loadStoryboard(f); const lang = arg('lang') ?? 'en';
  const dir = resolve(OUT(), sb.meta.slug, lang);
  const video = join(dir, `${sb.meta.slug}-${lang}${process.argv.includes('--draft') ? '-draft' : ''}.mp4`);
  if (!existsSync(video)) throw new Error(`no render at ${video}: run vp render first`);
  const plan = JSON.parse(readFileSync(join(dir, 'plan.json'), 'utf8')) as Plan;
  // plan.json is rewritten by vp stills too: refuse a plan that does not match this render.
  if (Math.abs(plan.durationInFrames / plan.fps - probe(video)) > 0.5) throw new Error(`plan.json (${(plan.durationInFrames / plan.fps).toFixed(1)} s) is not this render (${probe(video).toFixed(1)} s): re-render, or use --clip with --from/--to`);
  const scenes = ids.map((id) => { const s = plan.scenes.find((x) => x.id === id); if (!s) throw new Error(`no scene ${id} in the render`); return s; });
  const from = Math.min(...scenes.map((s) => s.from)) / plan.fps, to = Math.max(...scenes.map((s) => s.from + s.durationInFrames)) / plan.fps;
  const cues = scenes.flatMap((s) => cuesFromWords(s.words.map((w) => ({text: w.text, start: (s.from + w.from) / plan.fps - from, end: (s.from + w.to) / plan.fps - from}))));
  const out = join(dir, 'watch', ids[0]);
  const r = prepare({video, dir: out, from, to, cues, panel, fps});
  console.log(`${ids.join(', ')}: ${(to - from).toFixed(1)} s, ${r.sheets.length} sheets + ${r.briefs.length} briefs -> ${out}`);
  console.log('  one fresh agent per brief, no other context; save each answer as verdict-<a|b|c>.json there, then vp watch --score <dir>');
}
