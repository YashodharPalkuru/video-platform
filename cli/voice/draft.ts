// FREE DRAFT VOICE: macOS `say`, or espeak-ng on Linux (offline, no account, no credits; espeak-ng sounds robotic). For
// TESTING ONLY: checking script, pacing and visuals before any paid voice. Never publish it: the macOS licence allows System Voices for personal,
// non-commercial use only. Timing: aligner or estimate.
// Voice: a preference list per language (clear narration voices: en Evan, hi Neel, te Geeta; no male Telugu Mac voice
// exists). Missing voices fall back down the list; a language without a list gets the first installed voice of
// that language, then English. Download them in System Settings > Accessibility > Read & Speak >
// System voice (i) > Voice.
// Per-language overrides: DRAFT_VOICE_EN / _HI / _TE (voice name), DRAFT_RATE_* (words per minute),
// DRAFT_PITCH_* (e.g. 0.72 lowers pitch ~30%; makes Geeta closer to a male Telugu narrator, but less natural).
// Rate and pitch are in the cache key (cacheTag): changing them re-makes the audio.
import {execFileSync, spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Provider, probeDuration, proportional, toWav} from './common';

/** Preferred first. */
export const DRAFT_PREFS: Record<string, string[]> = {
  en: ['Evan (Enhanced)', 'Tom (Enhanced)', 'Nathan (Enhanced)', 'Ava (Premium)', 'Samantha'],
  hi: ['Neel (Enhanced)', 'Kiyara (Premium)', 'Lekha (Enhanced)', 'Lekha'],
  te: ['Geeta (Enhanced)', 'Geeta'],
};
export const DRAFT_VOICES: Record<string, string> = {en: 'Samantha', hi: 'Lekha', te: 'Geeta'}; // always installed
// Below the standard's 160 wpm: measured speech runs ~12% faster than the nominal rate (pauses are not counted;
// 145 measured 162 wpm on a real script).
const RATE: Record<string, string> = {en: '135', hi: '130', te: '125'};
const pick = (lang: string, table: Record<string, string>, prefix: string) => process.env[`${prefix}_${lang.toUpperCase()}`] ?? table[lang] ?? table.en;

/** One program that reads a text file aloud into an audio file, per system. A new system is one entry here. */
type Speaker = {bin: string; ext: string; install: string; args: (o: {voice: string; rate: string; text: string; out: string}) => string[]; voice: (lang: string) => string};
const SPEAKERS: Partial<Record<NodeJS.Platform, Speaker>> = {
  darwin: {bin: 'say', ext: '.aiff', install: 'built in', voice: (lang) => bestDraftVoice(lang),
    args: (o) => ['-v', o.voice, '-r', o.rate, '-o', o.out, '-f', o.text]},
  linux: {bin: 'espeak-ng', ext: '.wav', install: 'sudo apt install espeak-ng', voice: (lang) => process.env[`DRAFT_VOICE_${lang.toUpperCase()}`] ?? (lang === 'en' ? 'en-us' : lang.toLowerCase()),
    args: (o) => ['-v', o.voice, '-s', o.rate, '-w', o.out, '-f', o.text]},
};
export const draftSpeaker = (os: NodeJS.Platform = process.platform) => SPEAKERS[os];
/** Reads the file `text` aloud into `out`. Throws with what to do when this computer cannot. */
export const speak = (o: {voice: string; rate: string; text: string; out: string}, sp: Speaker | undefined) => {
  if (!sp) throw new Error('the free draft voice needs a Mac or Linux; pick a paid voice on this computer');
  const r = spawnSync(sp.bin, sp.args(o), {encoding: 'utf8'});
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') throw new Error(`the free draft voice needs ${sp.bin}: ${sp.install}`);
  if (r.status !== 0) throw new Error(`${sp.bin} failed: ${r.stderr || r.error?.message}`);
};

/** Installed `say` voices: [name, locale]. */
export const installedVoices = (): [string, string][] => {
  if (process.platform !== 'darwin') return [];
  return execFileSync('say', ['-v', '?'], {encoding: 'utf8'}).split('\n').map((l) => l.match(/^(.+?)\s{2,}([a-z]{2}_[A-Z]{2})\s/)).filter(Boolean).map((m) => [m![1].trim(), m![2]]);
};

/** Draft voice for a language: env override, else the first installed voice in DRAFT_PREFS. */
export const bestDraftVoice = (lang: string, voices = installedVoices()) => {
  const env = process.env[`DRAFT_VOICE_${lang.toUpperCase()}`];
  if (env) return env;
  const have = new Set(voices.map(([n]) => n));
  const pref = DRAFT_PREFS[lang]?.find((v) => have.has(v));
  if (pref) return pref;
  const base = lang.split('-')[0].toLowerCase();
  const own = voices.find(([, loc]) => loc.toLowerCase() === lang.replace('-', '_').toLowerCase()) ?? voices.find(([, loc]) => loc.toLowerCase().startsWith(`${base}_`));
  if (own) return own[0];
  return DRAFT_VOICES[lang] ?? (DRAFT_PREFS.en.find((v) => have.has(v)) ?? DRAFT_VOICES.en);
};

export const draft: Provider = {
  name: 'draft',
  label: 'Draft (this computer, free)',
  keys: [],
  timestamps: 'estimated',
  cacheTag: (lang) => `rate ${pick(lang, RATE, 'DRAFT_RATE')} pitch ${process.env[`DRAFT_PITCH_${lang.toUpperCase()}`] ?? 1}`,
  async listVoices(lang) {
    const sp = draftSpeaker();
    if (!sp) return [];
    const v = sp.voice(lang);
    return [{id: v, label: `${sp.bin} ${v} (${lang})`}];
  },
  async synth({text, lang, voice, tokens, outWav, tmpDir}) {
    const sp = draftSpeaker();
    const tf = join(tmpDir, 'text.txt'), aiff = join(tmpDir, `draft${sp?.ext ?? ''}`);
    writeFileSync(tf, text);
    speak({voice: voice || (sp?.voice(lang) ?? ''), rate: pick(lang, RATE, 'DRAFT_RATE'), text: tf, out: aiff}, sp);
    const k = Number(process.env[`DRAFT_PITCH_${lang.toUpperCase()}`] ?? 1);
    if (k > 0 && k !== 1) { // lower/raise pitch, keep speed
      const shifted = join(tmpDir, 'draft-pitch.wav');
      const sr = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', aiff], {encoding: 'utf8'}).trim()) || 22050;
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', aiff, '-af', `asetrate=${sr}*${k},aresample=${sr},atempo=${(1 / k).toFixed(4)}`, shifted]);
      toWav(shifted, outWav);
    } else toWav(aiff, outWav);
    return {times: proportional(tokens, probeDuration(outWav)), timing: 'estimated'};
  },
};
