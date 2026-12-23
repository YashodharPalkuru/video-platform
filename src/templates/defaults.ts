/**
 * Where a video's choices come from, first one that says something wins: the owner's change for this video, its
 * template, the channel (channel.yaml explainer.style / voice / defaults), the platform. So a video always starts with a
 * full set and nobody has to be asked; only the voice stays open when no channel or template names one, because it costs
 * money. A template in prose only decides nothing here: the lead reads it and asks, as before. Browser-safe.
 */
import {CHOICE_KEYS, decides, VOICE_ONLY, type ChoiceKey, type Choices, type Library} from './choices';

export type Source = 'template' | 'channel' | 'platform' | 'you';
export type Sources = Partial<Record<ChoiceKey, Source>>;

/** What a video starts with when neither its template nor its channel says anything. */
export const PLATFORM_DEFAULTS: Choices = {format: 'explainer', style: 'comic', guests: [], host: VOICE_ONLY, music: 'an instrumental that fits the story, quiet under the voice'};

/** The channel's part of channel.yaml `explainer:` that a video starts from. */
export type ChannelDefaults = {template?: string; format?: string; host?: string; plan?: string; music?: string};
type ChannelConfig = {style?: {main?: string; guests: string[]}; voice?: {id: string; name?: string}; defaults?: ChannelDefaults};
export const channelChoices = ({style, voice, defaults: d = {}}: ChannelConfig): Choices => ({
  ...(d.format ? {format: d.format} : {}), ...(style?.main ? {style: style.main} : {}), ...(style?.guests.length ? {guests: style.guests} : {}),
  ...(d.host ? {host: d.host} : {}), ...(d.plan ? {plan: d.plan} : {}), ...(voice ? {voice: {id: voice.id, ...(voice.name ? {name: voice.name} : {})}} : {}), ...(d.music ? {music: d.music} : {}),
});

/** One full set of choices, and who made each. `changes`: the owner's, for this video; a key set to undefined = ask me. */
export const layered = (o: {template?: Choices; channel?: Choices; changes?: Partial<Record<ChoiceKey, unknown>>; lib?: Pick<Library, 'hosts'>}): {choices: Choices; from: Sources} => {
  const {template, channel = {}, changes = {}} = o;
  // No guest styles named by a template = every style, even when the channel lists some.
  const layers: [Source, Choices][] = template && !decides(template) ? []
    : [...(template ? [['template', {guests: [], ...template}] as [Source, Choices]] : []), ['channel', channel], ['platform', PLATFORM_DEFAULTS]];
  const out: Record<string, unknown> = {}, from: Sources = {};
  for (const k of CHOICE_KEYS) {
    const [by, c] = k in changes ? ['you' as const, changes as Choices] : layers.find(([, x]) => x[k] !== undefined) ?? [undefined, {} as Choices];
    if (by && c[k] !== undefined) { out[k] = c[k]; from[k] = by; }
  }
  // A host of the channel's own speaks in its own voice, unless the owner or the template named another.
  const who = o.lib?.hosts.find((h) => h.id === out.host);
  if (who?.voice && !('voice' in changes) && from.voice !== 'template') { out.voice = {id: who.voice, name: who.title}; from.voice = from.host; }
  return {choices: out as Choices, from};
};
