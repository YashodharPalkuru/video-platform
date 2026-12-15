/**
 * Narrator choice. The channel picks: channel.yaml voices.default, then the first voice of the channel's own library.
 * There is no platform default narrator. The platform's voices/library.json is a catalogue to audition and pick from
 * (`vp audition --lang <lang>`); copy the voices you choose into channel.yaml or the channel library.
 * Other providers (google, azure, sarvam, espeak) stay available via storyboard.voice or --provider.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export type LibraryVoice = {name: string; voice_id: string; tagline?: string; note?: string; provider?: string};
export type VoiceLibrary = {provider: string; voices: Record<string, LibraryVoice[]>};

/** The platform's voice catalogue (voices/library.json in the package): voices to audition, never used as a default. */
export const PLATFORM_LIBRARY = (() => {
  let d = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++, d = dirname(d)) if (existsSync(join(d, 'voices', 'library.json'))) return join(d, 'voices', 'library.json');
  return undefined;
})();
const readLib = (path: string | undefined): VoiceLibrary | null =>
  path && existsSync(join(process.cwd(), path)) ? (JSON.parse(readFileSync(join(process.cwd(), path), 'utf8')) as VoiceLibrary) : path && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as VoiceLibrary) : null;

/**
 * Channel library over the platform catalogue, for auditions: a language the channel lists uses only the channel's
 * voices; any other language lists the catalogue's (each voice keeps its provider).
 */
export const mergeLibraries = (channel: VoiceLibrary | null, platform: VoiceLibrary | null): VoiceLibrary | null => {
  if (!platform) return channel;
  if (!channel) return platform;
  const voices = {...channel.voices};
  for (const [lang, list] of Object.entries(platform.voices)) if (!voices[lang]?.length) voices[lang] = list.map((v) => ({...v, provider: v.provider ?? platform.provider}));
  return {provider: channel.provider, voices};
};

/** The channel's library: VOICE_LIBRARY env, else channel.yaml voices.library (relative to the channel root). */
export const loadLibrary = (path = process.env.VOICE_LIBRARY): VoiceLibrary | null => readLib(path);

/** The platform catalogue. */
export const loadCatalogue = (path = PLATFORM_LIBRARY): VoiceLibrary | null => readLib(path);

/** What `vp audition` offers: the channel's voices, plus catalogue voices for languages the channel has none for. */
export const auditionLibrary = (path = process.env.VOICE_LIBRARY): VoiceLibrary | null => mergeLibraries(loadLibrary(path), loadCatalogue());

export type VoiceDefaults = Record<string, {provider: string; voice: string; name?: string}>;

/** Default {provider, voice} for a language: channel.yaml voices.default wins, then the library's first voice. */
export const libraryDefault = (lang: string, defaults: VoiceDefaults = {}, lib = loadLibrary()): {provider: string; voice: string; name: string} | null => {
  const d = defaults[lang];
  if (d) return {provider: d.provider, voice: d.voice, name: d.name ?? d.voice};
  const v = lib?.voices[lang]?.[0];
  return lib && v ? {provider: v.provider ?? lib.provider, voice: v.voice_id, name: v.name} : null;
};

/**
 * What the owner's ElevenLabs plan allows, learnt from ElevenLabs itself: a 402 on a library voice means the free
 * plan (premade voices only). ELEVENLABS_PLAN=free|paid overrides; the key may not have permission to read the plan.
 */
const planFile = () => process.env.VP_ELEVENLABS_STATE ?? join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'video-platform', 'elevenlabs.json');
export const elevenPlan = (): 'free' | 'paid' | undefined => {
  const e = process.env.ELEVENLABS_PLAN;
  if (e === 'free' || e === 'paid') return e;
  try { return JSON.parse(readFileSync(planFile(), 'utf8')).plan; } catch { return undefined; }
};
export const rememberPlan = (plan: 'free' | 'paid') => {
  try { mkdirSync(dirname(planFile()), {recursive: true}); writeFileSync(planFile(), JSON.stringify({plan, learnt: new Date().toISOString()})); } catch { /* best effort */ }
};
