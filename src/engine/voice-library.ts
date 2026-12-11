/**
 * Narrator defaults (channel.yaml voices.default, then the channel's library, then the platform's voices/library.json): the default provider and voice per language
 * when a storyboard does not pick one. First voice per language is the default; the rest are alternates.
 * Other providers (google, azure, sarvam, espeak) stay available via storyboard.voice or --provider.
 */
import {existsSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export type LibraryVoice = {name: string; voice_id: string; tagline?: string; note?: string; provider?: string};
export type VoiceLibrary = {provider: string; voices: Record<string, LibraryVoice[]>};

/** The platform's own library (voices/library.json in the package): the fallback for languages a channel does not list. */
export const PLATFORM_LIBRARY = (() => {
  let d = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++, d = dirname(d)) if (existsSync(join(d, 'voices', 'library.json'))) return join(d, 'voices', 'library.json');
  return undefined;
})();
const readLib = (path: string | undefined): VoiceLibrary | null =>
  path && existsSync(join(process.cwd(), path)) ? (JSON.parse(readFileSync(join(process.cwd(), path), 'utf8')) as VoiceLibrary) : path && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as VoiceLibrary) : null;

/**
 * Channel library over the platform default: a language the channel lists uses only the channel's voices; any other
 * language uses the platform's (each voice keeps its provider). VOICE_LIBRARY_DEFAULT=off turns the fallback off.
 */
export const mergeLibraries = (channel: VoiceLibrary | null, platform: VoiceLibrary | null): VoiceLibrary | null => {
  if (!platform) return channel;
  if (!channel) return platform;
  const voices = {...channel.voices};
  for (const [lang, list] of Object.entries(platform.voices)) if (!voices[lang]?.length) voices[lang] = list.map((v) => ({...v, provider: v.provider ?? platform.provider}));
  return {provider: channel.provider, voices};
};

/** Library path: VOICE_LIBRARY env, else channel.yaml voices.library (relative to the channel root). */
export const loadLibrary = (path = process.env.VOICE_LIBRARY, platform: string | null | undefined = process.env.VOICE_LIBRARY_DEFAULT === 'off' ? null : PLATFORM_LIBRARY): VoiceLibrary | null =>
  mergeLibraries(readLib(path), readLib(platform ?? undefined));

export type VoiceDefaults = Record<string, {provider: string; voice: string; name?: string}>;

/** Default {provider, voice} for a language: channel.yaml voices.default wins, then the library's first voice. */
export const libraryDefault = (lang: string, defaults: VoiceDefaults = {}, lib = loadLibrary()): {provider: string; voice: string; name: string} | null => {
  const d = defaults[lang];
  if (d) return {provider: d.provider, voice: d.voice, name: d.name ?? d.voice};
  const v = lib?.voices[lang]?.[0];
  return lib && v ? {provider: v.provider ?? lib.provider, voice: v.voice_id, name: v.name} : null;
};
