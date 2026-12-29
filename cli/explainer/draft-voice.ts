/** The free draft voice (macOS say, or espeak-ng on Linux), for testing without credits. Never published: licence is personal, non-commercial use. */
import {spawnSync} from 'node:child_process';
import {mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {type Alignment, scriptLanguage, spanAlignment} from '../../src/explainer/timing';
import {draftSpeaker, speak} from '../voice/draft';
import {die} from './command';

/** Speaks each line on its own into one file, so every line starts exactly where it is cut. `lang`: for a script in Latin letters. */
export function draftVoice(said: {id: string; line: string}[], o: {out: string; lang: string; voice?: string}): {voice: string; alignment: Alignment; seconds: number} {
  const sp = draftSpeaker() ?? die('the free draft voice needs a Mac or Linux; pick a paid voice on this computer');
  // The script's own language: a Telugu or Hindi script in an English channel gets that language's Mac voice.
  const lang = scriptLanguage(said.map((x) => x.line).join(' ')) ?? o.lang;
  const v = o.voice ?? sp.voice(lang), rate = process.env[`DRAFT_RATE_${lang.toUpperCase()}`] ?? '160';
  const tmp = join(dirname(o.out), '.draft');
  rmSync(tmp, {recursive: true, force: true}); mkdirSync(tmp, {recursive: true});
  const spans: [number, number][] = [], parts: string[] = [];
  let t = 0;
  // The text as shotTimes reads it (one space between words), from a file: a line may start with "-".
  const lines = said.map((x) => x.line.replace(/\s+/g, ' ').trim());
  said.forEach((x, i) => {
    const aiff = join(tmp, `${String(i).padStart(3, '0')}${sp.ext}`), txt = join(tmp, `${String(i).padStart(3, '0')}.txt`);
    writeFileSync(txt, lines[i]);
    try { speak({voice: v, rate, text: txt, out: aiff}, sp); } catch (e) { die(`${x.id}: ${(e as Error).message}`); }
    const d = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', aiff], {encoding: 'utf8'}).stdout.trim());
    if (!(d > 0)) die(`no audio for ${x.id}`);
    spans.push([+t.toFixed(3), +(t + d).toFixed(3)]); parts.push(resolve(aiff)); t += d;
  });
  // A voice that cannot read the script says it in a blur (or not at all): about 15 characters a second is speech.
  const chars = lines.join(' ').length;
  if (chars / t > 40) die(`the draft voice ${v} read ${chars} characters in ${t.toFixed(1)} s: it cannot read this script's language (${lang}); ${sp.bin === 'say' ? `install a ${lang} voice in System Settings > Accessibility > Spoken Content` : 'check the script and the language'}, or pass --voice <name>`);
  const list = join(tmp, 'list.txt');
  writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
  const enc = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-ar', '44100', '-ac', '1', '-b:a', '128k', o.out], {encoding: 'utf8'});
  if (enc.status !== 0) die(`ffmpeg: ${enc.stderr}`);
  rmSync(tmp, {recursive: true, force: true});
  return {voice: v, alignment: spanAlignment(lines, spans), seconds: t};
}
