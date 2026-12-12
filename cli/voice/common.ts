import {execFileSync} from 'node:child_process';

export type Token = {text: string; start: number; end: number}; // char offsets in the stripped text
export type TimedToken = Token & {t0: number; t1: number};

export type SynthInput = {text: string; lang: string; voice: string; tokens: Token[]; outWav: string; tmpDir: string};
export type SynthOutput = {times: {t0: number; t1: number}[]; timing: 'provider' | 'aligned' | 'anchored' | 'estimated'};
/** A provider writes a 48 kHz mono WAV to outWav and returns one time pair per token. */
export type VoiceInfo = {id: string; label: string; note?: string};
export type Provider = {
  name: string;
  label: string;
  /** Env vars this provider needs. The panel asks for any that are missing. */
  keys: string[];
  /** Optional non-secret settings with defaults (shown as editable in the panel). */
  settings?: Record<string, string>;
  timestamps: 'provider' | 'estimated';
  listVoices: (lang: string) => Promise<VoiceInfo[]>;
  synth: (i: SynthInput) => Promise<SynthOutput>;
  /** Settings that change the sound (speed, pitch): part of the cache key, so changing them re-makes the audio. */
  cacheTag?: (lang: string) => string;
};

/** Region used when a language code has none (voice APIs want en-US, not en). A code with a region (pt-BR) is used as is. */
export const DEFAULT_REGION: Record<string, string> = {
  en: 'en-US', hi: 'hi-IN', te: 'te-IN', ta: 'ta-IN', kn: 'kn-IN', ml: 'ml-IN', mr: 'mr-IN', bn: 'bn-IN', gu: 'gu-IN', pa: 'pa-IN',
  es: 'es-ES', pt: 'pt-BR', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', ja: 'ja-JP', ko: 'ko-KR', zh: 'cmn-CN', ar: 'ar-XA', ru: 'ru-RU',
};
export const voiceLocale = (lang: string) => (lang.includes('-') ? lang : DEFAULT_REGION[lang] ?? lang);
/** A voice locale serves a language code: exact match, or any region of a code without one (es -> es-ES, es-US). */
export const servesLang = (locale: string, lang: string) => {
  const a = locale.toLowerCase(), b = lang.toLowerCase();
  return a === b || (!b.includes('-') && a.startsWith(`${b}-`)) || a === voiceLocale(lang).toLowerCase();
};

/** Whitespace tokens with char offsets. Punctuation stays attached to the word. */
export const tokenize = (s: string): Token[] => [...s.matchAll(/\S+/g)].map((m) => ({text: m[0], start: m.index!, end: m.index! + m[0].length}));

export const probeDuration = (file: string) =>
  parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());

/** Any input audio -> 48 kHz mono 16-bit WAV, loudness-normalised for YouTube. */
export const toWav = (inFile: string, outWav: string) =>
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', inFile, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', outWav]);

/** Spread tokens over a known duration by weight (default: character count). Last resort when a provider has no timestamps. */
export const proportional = (tokens: Token[], total: number, weights?: number[], lead = 0.05, tail = 0.1): {t0: number; t1: number}[] => {
  const w = weights ?? tokens.map((t) => t.text.length + 1);
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  const span = Math.max(0.1, total - lead - tail);
  let t = lead;
  return w.map((x) => { const d = (x / sum) * span; const r = {t0: t, t1: t + d * 0.92}; t += d; return r; });
};

/** Character-level alignment (ElevenLabs style) -> per-token times. */
export const fromCharTimes = (tokens: Token[], starts: number[], ends: number[]) =>
  tokens.map((tk) => {
    const s = starts.slice(tk.start, tk.end), e = ends.slice(tk.start, tk.end);
    return {t0: Math.min(...s), t1: Math.max(...e)};
  });

export const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`missing env ${k}. Put it in .env (see .env.example)`);
  return v;
};
