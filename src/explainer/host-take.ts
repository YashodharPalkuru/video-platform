/** `vp explainer host`: takes a recording in (sound to voice/, word times from whisper on this computer) and sets layouts. */
import {spawnSync} from 'node:child_process';
import {constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {extname, join, resolve} from 'node:path';
import {dictationStatus, whisperLang} from '../studio/dictation';
import type {ExplainerFiles} from './files';
import {Host, heardWords, matchTake, shiftAlignment, type Heard, type Match} from './host';
import {narrationKey} from './progress';
import type {ShotList} from './shots';
import {shotTimes} from './timing';

/** voice/voice.json `voice` for a take: a person's own recording, never a voice to buy more of. */
export const HOST_VOICE = 'host:take';
/** Seconds kept before the first word. */
const LEAD = 0.25;

export const readHost = (f: ExplainerFiles): Host | undefined => {
  if (!existsSync(f.host)) return undefined;
  const r = Host.safeParse(JSON.parse(readFileSync(f.host, 'utf8')));
  if (!r.success) throw new Error(`${f.host} is invalid: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
  return r.data;
};
export const writeHost = (f: ExplainerFiles, h: Host) => writeFileSync(f.host, JSON.stringify(Host.parse(h), null, 2) + '\n');

/** The video's host/ folder. A person's face and voice: never part of a repo. */
export const hostFolder = (f: ExplainerFiles) => {
  const dir = join(f.dir, 'host');
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, '.gitignore'), '*\n');
  return dir;
};

/** Why the host's picture and the narration would not match: another voice was made after the recording. A character follows any voice. */
export const hostVoiceProblem = (f: ExplainerFiles): string | undefined => {
  const h = readHost(f);
  if (h?.kind !== 'recording') return undefined;
  if (!h.take) return 'the host is a person, and there is no recording of them yet: vp explainer host <slug> --take <recording>';
  const voice = existsSync(f.voiceJson) ? (JSON.parse(readFileSync(f.voiceJson, 'utf8')) as {voice?: string}).voice : undefined;
  return voice === HOST_VOICE ? undefined : 'the narration is not the host\'s recording any more, so lips and words would not match: take the recording in again (vp explainer host <slug> --take), or take the host out (--off)';
};

export const must = (bin: string, args: string[], what: string) => {
  const r = spawnSync(bin, args, {encoding: 'utf8', maxBuffer: 1 << 26});
  if (r.status !== 0) throw new Error(`${what}: ${r.error?.message ?? r.stderr.trim().split('\n').at(-1)}`);
  return r.stdout;
};

/** Every word of the sound with its times, from whisper.cpp on this computer (nothing is sent anywhere). */
export const hearWords = (sound: string, lang: string): Heard[] => {
  const st = dictationStatus();
  if (!st.ready) throw new Error(`listening to the recording needs whisper: ${st.fix} ${st.command}`);
  const dir = mkdtempSync(join(tmpdir(), 'vp-take-'));
  try {
    const wav = join(dir, 'take.wav'), out = join(dir, 'words');
    must('ffmpeg', ['-v', 'error', '-y', '-i', sound, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav], 'could not read the recording\'s sound');
    must(st.bin!, ['-m', st.model, '-f', wav, '-l', whisperLang(lang), '-ml', '1', '-sow', '-oj', '-of', out, '-np'], 'whisper failed');
    return heardWords(JSON.parse(readFileSync(`${out}.json`, 'utf8')));
  } finally { rmSync(dir, {recursive: true, force: true}); }
};

/** Copies a recording into the video's host/ folder, whole or not at all. */
export const keepTake = (src: string, dest: string) => { copyFileSync(src, `${dest}.new`, constants.COPYFILE_FICLONE); renameSync(`${dest}.new`, dest); };
/** Makes a recording the video's host. A cut-out belongs to the recording it was made from, so an older one goes. */
export const seatTake = (f: ExplainerFiles, take: string, offset: number, more: Partial<Host> = {}) => {
  const h = Host.parse({...(readHost(f) ?? {}), kind: 'recording', take, offset, matte: undefined, person: undefined, ...more});
  writeHost(f, h);
  return h;
};
/** What kinds of sound and picture a recording has. */
export const streamsOf = (src: string) => (JSON.parse(must('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', src], 'could not read the recording')) as {streams: {codec_type: string; color_transfer?: string; disposition?: {attached_pic?: number}}[]}).streams;

export type TakeResult = {shots: number; seconds: number; offset: number; missing: Match['missing']; extra: Match['extra']; notes: string[]};
/** Take a recording as this video's narration and host. Throws, leaving the video as it was, when it cannot be used. */
export function useTake(f: ExplainerFiles, s: ShotList, file: string, lang: string, hear: (sound: string, lang: string) => Heard[] = hearWords): TakeResult {
  const src = resolve(file);
  if (!existsSync(src)) throw new Error(`no recording ${file}`);
  const streams = streamsOf(src), video = streams.find((x) => x.codec_type === 'video');
  if (!video) throw new Error(`${file} has no picture`);
  if (!streams.some((x) => x.codec_type === 'audio')) throw new Error(`${file} has no sound`);
  const heard = hear(src, lang);
  if (!heard.length) throw new Error(`no words heard in ${file}`);
  hostFolder(f);
  writeFileSync(join(f.dir, 'host', 'heard.json'), JSON.stringify(heard) + '\n');
  const m = matchTake(s.shots, heard);
  if (m.missing.length > s.shots.length / 3) throw new Error(`the recording does not follow the script: ${m.missing.length} of ${s.shots.length} lines were not heard. What was said is in ${f.dir}/host/heard.json: write the shot lines from it, or record again`);
  const first = m.alignment.character_start_times_seconds[0], offset = +Math.max(0, first - LEAD).toFixed(3);
  const al = shiftAlignment(m.alignment, offset), times = shotTimes(al, s.shots);
  const stop = al.character_end_times_seconds.at(-1)! + 0.6;
  const take = `host/take${extname(src).toLowerCase() || '.mp4'}`, dest = resolve(f.dir, take);
  mkdirSync(join(f.dir, 'voice'), {recursive: true});
  const mp3 = `${f.voice}.new.mp3`;
  must('ffmpeg', ['-v', 'error', '-y', '-ss', String(offset), '-t', stop.toFixed(3), '-i', src, '-vn', '-ar', '44100', '-ac', '1', '-b:a', '192k', mp3], 'could not take the sound');
  if (dest !== src) keepTake(src, dest);
  const text = s.shots.map((x) => x.line.trim()).join(' ');
  renameSync(mp3, f.voice);
  writeFileSync(f.alignment, JSON.stringify(al));
  writeFileSync(f.times, JSON.stringify(times, null, 1) + '\n');
  writeFileSync(f.voiceJson, JSON.stringify({voice: HOST_VOICE, chars: text.length, script: narrationKey(text), at: new Date().toISOString()}, null, 1) + '\n');
  seatTake(f, take, offset);
  const hdr = /arib-std-b67|smpte2084/.test(video.color_transfer ?? '');
  return {shots: times.length, seconds: times.at(-1)![2], offset, missing: m.missing, extra: m.extra.map((x) => ({...x, from: x.from - offset, to: x.to - offset})),
    notes: hdr ? ['the recording is HDR: colours may look pale. Turn HDR video off on the phone for the next one'] : []};
}
