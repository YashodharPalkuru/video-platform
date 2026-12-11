/**
 * Channel narrator defaults (channel.yaml voices.default, or a library file): the default provider and voice per language
 * when a storyboard does not pick one. First voice per language is the default; the rest are alternates.
 * Other providers (google, azure, sarvam, espeak) stay available via storyboard.voice or --provider.
 */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

export type LibraryVoice = {name: string; voice_id: string; tagline?: string; note?: string};
export type VoiceLibrary = {provider: string; voices: Record<string, LibraryVoice[]>};

/** Library path: VOICE_LIBRARY env, else channel.yaml voices.library (relative to the channel root). */
export const loadLibrary = (path = process.env.VOICE_LIBRARY): VoiceLibrary | null =>
  path && existsSync(join(process.cwd(), path)) ? (JSON.parse(readFileSync(join(process.cwd(), path), 'utf8')) as VoiceLibrary) : path && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as VoiceLibrary) : null;

export type VoiceDefaults = Record<string, {provider: string; voice: string; name?: string}>;

/** Default {provider, voice} for a language: channel.yaml voices.default wins, then the library's first voice. */
export const libraryDefault = (lang: string, defaults: VoiceDefaults = {}, lib = loadLibrary()): {provider: string; voice: string; name: string} | null => {
  const d = defaults[lang];
  if (d) return {provider: d.provider, voice: d.voice, name: d.name ?? d.voice};
  const v = lib?.voices[lang]?.[0];
  return lib && v ? {provider: lib.provider, voice: v.voice_id, name: v.name} : null;
};
