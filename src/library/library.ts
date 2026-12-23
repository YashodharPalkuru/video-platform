/**
 * The libraries a template picks from: formats, styles and hosts (templates/<kind>/<id>/) and voices (the channel's own
 * and the platform's catalogue). Each stays its own folder with its own reader; this only lists them side by side.
 * Node only (fs).
 */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadCatalogue, type VoiceLibrary} from '../engine/voice-library';
import {loadFormats, loadStylesLenient} from '../styles/library';
import type {Library, Named} from '../templates/choices';
import type {FormatCard, LibraryVoice} from '../studio/api-types';

/** Who the viewer sees. Only the narrator's voice today; the others come with `vp explainer host`. */
export const HOSTS: Named[] = [{id: 'voice-only', title: 'Voice only', summary: 'The narrator is heard and never seen.'}];

export const platformLibrary = (platform: string): Library => ({
  formats: loadFormats(platform).filter((x) => !x.problems.length).map(({id, spec}) => ({id, title: spec.title, summary: spec.summary})),
  styles: loadStylesLenient(platform).styles.filter((x) => !x.problems.length).map(({id, spec}) => ({id, title: spec.title, summary: spec.summary, uses: spec.uses})),
  hosts: HOSTS,
});

export const formatCards = (platform: string): FormatCard[] => loadFormats(platform).filter((x) => !x.problems.length).map(({id, spec: f}) =>
  ({id, title: f.title, summary: f.summary, length: f.length, wpm: f.pace.wpm, sections: f.sections.map((s) => ({name: s.name, share: s.share}))}));

type VoiceChannel = {explainer?: {voice?: {id: string; name?: string}}; voices?: {library?: string}};
/** The channel's narrator, then its own voices, then the platform's catalogue; each voice once. */
export const libraryVoices = (root: string, ch: VoiceChannel): LibraryVoice[] => {
  const out = new Map<string, LibraryVoice>();
  const add = (v: LibraryVoice) => { const was = out.get(v.id); out.set(v.id, was ? {...v, ...was} : v); };
  const from = (lib: VoiceLibrary | null, where: LibraryVoice['from']) => {
    for (const [lang, list] of Object.entries(lib?.voices ?? {})) for (const v of list) if ((v.provider ?? lib!.provider) === 'elevenlabs') add({id: v.voice_id, name: v.name, lang, from: where, ...(v.tagline ? {about: v.tagline} : {})});
  };
  const n = ch.explainer?.voice;
  if (n) add({id: n.id, name: n.name ?? n.id, from: 'narrator'});
  const own = ch.voices?.library && join(root, ch.voices.library);
  if (own && existsSync(own)) try { from(JSON.parse(readFileSync(own, 'utf8')) as VoiceLibrary, 'channel'); } catch { /* a broken file: the catalogue still lists */ }
  from(loadCatalogue(), 'catalogue');
  return [...out.values()];
};
