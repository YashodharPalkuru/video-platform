// FREE DRAFT VOICE: macOS `say` (offline, no account, no credits). For TESTING ONLY: checking script, pacing and
// visuals before any paid voice. Never publish it: the macOS licence allows System Voices for personal,
// non-commercial use only. Timing: aligner or estimate.
// Voice: a preference list per language (clear narration voices: en Evan, hi Neel, te Geeta; no male Telugu Mac voice
// exists). Missing voices fall back down the list; a language without a list gets the first installed voice of
// that language, then English. Download them in System Settings > Accessibility > Read & Speak >
// System voice (i) > Voice.
// Per-language overrides: DRAFT_VOICE_EN / _HI / _TE (voice name), DRAFT_RATE_* (words per minute),
// DRAFT_PITCH_* (e.g. 0.72 lowers pitch ~30%; makes Geeta closer to a male Telugu narrator, but less natural).
// Rate and pitch are in the cache key (cacheTag): changing them re-makes the audio.
import {execFileSync} from 'node:child_process';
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
  label: 'Draft (macOS say, free)',
  keys: [],
  timestamps: 'estimated',
  cacheTag: (lang) => `rate ${pick(lang, RATE, 'DRAFT_RATE')} pitch ${process.env[`DRAFT_PITCH_${lang.toUpperCase()}`] ?? 1}`,
  async listVoices(lang) {
    const v = bestDraftVoice(lang);
    return [{id: v, label: `macOS ${v} (${lang})`}];
  },
  async synth({text, lang, voice, tokens, outWav, tmpDir}) {
    if (process.platform !== 'darwin') throw new Error('the free draft voice needs macOS `say`; pick a paid voice on other computers');
    const tf = join(tmpDir, 'text.txt'), aiff = join(tmpDir, 'draft.aiff');
    writeFileSync(tf, text);
    execFileSync('say', ['-v', voice || bestDraftVoice(lang), '-r', pick(lang, RATE, 'DRAFT_RATE'), '-f', tf, '-o', aiff]);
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
