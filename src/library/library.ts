/**
 * The libraries a template picks from: formats, styles, hosts and host plans (templates/<kind>/) and voices (the channel's own
 * and the platform's catalogue). Each stays its own folder with its own reader; this only lists them side by side.
 * Node only (fs).
 */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadCatalogue, type VoiceLibrary} from '../engine/voice-library';
import {loadFormats, loadStylesLenient} from '../styles/library';
import {KINDS} from '../explainer/host';
import {loadHosts, loadPlans, type LibraryHost} from '../explainer/host-library';
import type {HostNamed, Library} from '../templates/choices';
import type {FormatCard, LibraryVoice} from '../studio/api-types';

/** Who the viewer meets: the platform's hosts and the channel's own, only the ones a video can be made with today. */
const hostList = (platform: string, channel?: string): HostNamed[] => {
  let all: LibraryHost[];
  try { all = loadHosts(platform, channel); } catch (e) { if (!channel) throw e; all = loadHosts(platform); } // a broken file of the channel's: the platform's still list
  return all.filter((h) => !h.problems.length && (h.entry.kind === 'voice' || KINDS[h.entry.kind].drawn)).map((h) => ({id: h.name, title: h.title, summary: h.entry.summary, kind: h.entry.kind,
    ...(h.own?.voice ? {voice: h.own.voice} : {}), ...(h.entry.needs.length ? {needs: h.entry.needs} : {})}));
};

export const platformLibrary = (platform: string, channel?: string): Library => ({
  formats: loadFormats(platform).filter((x) => !x.problems.length).map(({id, spec}) => ({id, title: spec.title, summary: spec.summary})),
  styles: loadStylesLenient(platform).styles.filter((x) => !x.problems.length).map(({id, spec}) => ({id, title: spec.title, summary: spec.summary, uses: spec.uses})),
  hosts: hostList(platform, channel),
  plans: loadPlans(platform).map(({id, title, summary}) => ({id, title, summary})),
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
