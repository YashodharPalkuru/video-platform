/**
 * Blind design audit, prepared: frames (1/s, 1280x720), an overview sheet and a filled-in brief for each auditor.
 *   vp audit <video> [--lang en] [--draft]
 * Reads the rendered MP4 (out/<slug>/<lang>/<slug>-<lang>[-draft].mp4) and its narration from the storyboard.
 * Output: out/<slug>/<lang>/audit/{frames/t001.png..., sheet.png, brief-a.md, brief-b.md, ...}.
 * Method (channel playbook, e.g. playbook/blind-design-audit.md): give each brief to a fresh agent with no other context,
 * take the median of each score across the panel, fix what at least 2 auditors name. Targets: channel.yaml standard.audit.
 */
import {isMain} from '../src/host/os';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {OUT, loadChannel} from './channel';
import {arg, fileArg, loadStoryboard} from './remotion';
import {expandNarration} from '../src/engine/quantities';

const KEYS = ['hierarchy', 'legibility', 'object scale', 'framing/cropping', 'text-object collisions', 'pacing feel', 'style consistency', 'polish'];
const clean = (t: string) => t.replace(/\{#[^}]*\}/g, '').replace(/\s+/g, ' ').trim();

export const brief = (o: {seconds: number; frames: string; sheet: string; video: string; scratch: string; narration: string; last: number}) => `You are a senior motion/editorial designer auditing a ${o.seconds}-second explainer video draft (YouTube, 1920×1080). Be blunt and truthful; do not soften. Do not be generous, and do not be harsh just to seem rigorous — score what you see.

Frames: ${o.frames}/t001.png … t${String(o.last).padStart(3, '0')}.png (one per second, 1280×720). Overview sheet (one tile per second, 6 per row): ${o.sheet}. The video file is ${o.video} (ffmpeg is available to sample more frames; write extra frames under ${o.scratch}/).

Narration: "${o.narration}"

Open every frame. Report:
1. Overall verdict (3 lines) and a score /10 for: ${KEYS.join(', ')}.
2. Every defect, as a table: frame(s) | issue | severity (high/med/low) | fix. Include text overlapping objects, anything cut by the frame edge, elements too big or too small, empty/dead frames, small-text legibility, inconsistent styles, things that don't read as what they should, narration/picture mismatch, accuracy problems.
3. Measured sizes (largest number, label text, hero objects) as % of frame height.
4. Top 5 changes that would most improve it.
Keep it under 900 words. Output only the report.
`;

export const runAudit = (file: string, lang: string, draft = false) => {
  const sb = loadStoryboard(file);
  const std = loadChannel().standard;
  const dir = resolve(OUT(), sb.meta.slug, lang);
  const video = join(dir, `${sb.meta.slug}-${lang}${draft ? '-draft' : ''}.mp4`);
  if (!existsSync(video)) throw new Error(`no render at ${video}: run vp render first`);
  const seconds = Math.round(Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], {encoding: 'utf8'})));
  const audit = join(dir, 'audit');
  rmSync(audit, {recursive: true, force: true});
  mkdirSync(join(audit, 'frames'), {recursive: true});
  execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', 'fps=1,scale=1280:720', join(audit, 'frames', 't%03d.png')]);
  execFileSync('ffmpeg', ['-v', 'error', '-i', video, '-vf', `fps=1,scale=480:270,tile=6x${Math.ceil(seconds / 6) + 1}`, '-frames:v', '1', join(audit, 'sheet.png')]);
  const narration = clean(sb.scenes.map((s) => expandNarration((s.narration as Record<string, string> | undefined)?.[lang] ?? '', lang, sb.quantities ?? {})).join(' '));
  const n = std.audit.panel;
  const files: string[] = [];
  for (let i = 0; i < n; i++) {
    const id = String.fromCharCode(97 + i);
    const f = join(audit, `brief-${id}.md`);
    writeFileSync(f, brief({seconds, frames: join(audit, 'frames'), sheet: join(audit, 'sheet.png'), video, scratch: join(audit, `extra-${id}`), narration, last: seconds}));
    files.push(f);
  }
  const t = std.audit.target;
  console.log(`${lang}: ${seconds} frames + sheet -> ${audit}`);
  console.log(`  ${n} briefs: ${files.map((f) => f.split('/').pop()).join(', ')} — one fresh agent each, no other context; take the median of each score.`);
  if (Object.keys(t).length) console.log(`  target (median, ${std.audit.reference ?? 'channel'}): ${Object.entries(t).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  return files;
};

if (isMain(import.meta.url)) {
  const f = fileArg();
  if (!f) { console.error('usage: vp audit <video> [--lang en] [--draft]'); process.exit(2); }
  for (const lang of (arg('lang') ?? 'en').split(',')) runAudit(f, lang, process.argv.includes('--draft'));
}
