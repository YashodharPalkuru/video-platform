// OFFLINE PLACEHOLDER. Robotic voice, but free and runs anywhere: proves the pipeline before a paid voice is chosen.
// Timestamps: each word is synthesised alone to get its relative length, then scaled to the real sentence audio.
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {Provider, probeDuration, proportional, toWav} from './common';

// Words per minute. Below the standard's 160 wpm: measured speech runs a little faster than the nominal rate.
const speed = () => process.env.ESPEAK_SPEED ?? '145';
/** ESPEAK_BIN, else espeak-ng on PATH; the Windows installer puts it in Program Files without touching PATH. */
export const espeakBin = (env = process.env) => {
  if (env.ESPEAK_BIN) return env.ESPEAK_BIN;
  if (process.platform === 'win32') for (const base of [env.ProgramFiles, env['ProgramFiles(x86)']]) {
    const f = base && join(base, 'eSpeak NG', 'espeak-ng.exe');
    if (f && existsSync(f)) return f;
  }
  return 'espeak-ng';
};

export const espeak: Provider = {
  name: 'espeak',
  label: 'eSpeak (offline test)',
  keys: [],
  timestamps: 'estimated',
  cacheTag: () => `speed ${speed()}`,
  async listVoices(lang) {
    return [{id: {en: 'en-us', hi: 'hi', te: 'te'}[lang] ?? lang, label: `espeak ${lang}`}];
  },
  async synth({text, voice, tokens, outWav, tmpDir}) {
    const raw = join(tmpDir, 'full.wav');
    execFileSync(espeakBin(), ['-v', voice, '-s', speed(), '-w', raw, text]);
    const weights = tokens.map((t, i) => {
      const f = join(tmpDir, `w${i}.wav`);
      execFileSync(espeakBin(), ['-v', voice, '-s', speed(), '-w', f, t.text]);
      return Math.max(0.05, probeDuration(f) - 0.12); // espeak pads each clip
    });
    toWav(raw, outWav);
    return {times: proportional(tokens, probeDuration(outWav), weights, 0.08, 0.15), timing: 'estimated'};
  },
};
