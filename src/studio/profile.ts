/**
 * The channel profile the studio edits: a fixed set of channel.yaml fields, read and written with the yaml Document
 * API so comments and every other key stay as the owner wrote them. A write is checked against the Channel schema
 * before it reaches disk. Secrets (provider API keys) live in the channel's .env (chmod 600, git-ignored); the
 * studio can set or clear them but never reads a value back out.
 */
import {chmodSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {isMap, parseDocument, type Document} from 'yaml';
import {Channel} from '../schema/channel';
import type {ChannelProfile, KeyStatus, Models} from './api-types';
import {Explainer} from '../explainer/config';

/** Keys the voice providers read (cli/voice/*.ts `keys`; test/studio-profile.test.ts keeps the two in step). */
export const KEY_CATALOGUE: {name: string; label: string; provider: string}[] = [
  {name: 'ELEVENLABS_API_KEY', label: 'ElevenLabs API key', provider: 'elevenlabs'},
  {name: 'GOOGLE_TTS_API_KEY', label: 'Google Text-to-Speech API key', provider: 'google'},
  {name: 'AZURE_SPEECH_KEY', label: 'Azure Speech key', provider: 'azure'},
  {name: 'AZURE_SPEECH_REGION', label: 'Azure Speech region (e.g. centralindia)', provider: 'azure'},
  {name: 'SARVAM_API_KEY', label: 'Sarvam API key', provider: 'sarvam'},
];

export const channelFile = (root: string) => (existsSync(join(root, 'channel.yaml')) ? join(root, 'channel.yaml') : join(root, 'channel.yml'));
const readDoc = (root: string) => parseDocument(readFileSync(channelFile(root), 'utf8'));
const get = (d: Document, path: string[]) => { const v = d.getIn(path); return v == null ? undefined : (typeof v === 'object' && 'toJSON' in (v as object) ? (v as {toJSON: () => unknown}).toJSON() : v); };

export const readProfile = (root: string): ChannelProfile => {
  const d = readDoc(root);
  const ch = Channel.parse(d.toJS());
  return {
    name: ch.name, handle: ch.handle, description: ch.description,
    audience: {country: ch.audience.country, niche: ch.audience.niche, level: ch.audience.level},
    languages: ch.languages, baseLanguage: ch.baseLanguage,
    voices: Object.fromEntries(Object.entries(ch.voices.default).map(([l, v]) => [l, {provider: v.provider, voice: v.voice, ...(v.model ? {model: v.model} : {})}])),
    budget: {perRun: ch.budget.perRun, perMonth: ch.budget.perMonth, ...(ch.budget.spend ? {spend: ch.budget.spend} : {})},
    youtube: {channelId: ch.youtube.channelId, privacy: ch.youtube.defaults.privacy, category: ch.youtube.defaults.category,
      madeForKids: ch.youtube.defaults.madeForKids, containsSyntheticMedia: ch.youtube.defaults.containsSyntheticMedia},
    banned: (get(d, ['factcheck', 'banned']) as string[] | undefined) ?? [],
  };
};

const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
let changed = false;
const put = (d: Document, path: string[], v: unknown) => {
  if (blank(v)) { if (d.hasIn(path)) { d.deleteIn(path); changed = true; } return; }
  if (JSON.stringify(get(d, path)) === JSON.stringify(v)) return; // untouched: keep the original formatting
  d.setIn(path, v); changed = true;
};

/** Apply a profile to channel.yaml. Returns the schema problems instead of writing when the result is invalid. */
export const writeProfile = (root: string, p: ChannelProfile): string[] => {
  if (!p.audience || typeof p.audience !== 'object') return ['audience: {country, niche, level}'];
  if (p.audience.country !== undefined && !/^[A-Za-z]{2}$/.test(String(p.audience.country).trim())) return ['audience.country: a two-letter country code like US or IN'];
  const d = readDoc(root);
  changed = false;
  put(d, ['name'], p.name?.trim());
  put(d, ['handle'], p.handle?.trim());
  put(d, ['description'], p.description?.trim());
  for (const k of ['country', 'niche', 'level'] as const) put(d, ['audience', k], k === 'country' ? p.audience[k]?.trim().toUpperCase() : p.audience[k]?.trim());
  put(d, ['languages'], p.languages);
  put(d, ['baseLanguage'], p.baseLanguage);
  // Voices: replace the per-language defaults, keep library/auditionText.
  if (!isMap(d.getIn(['voices'])) && Object.keys(p.voices).length) { d.setIn(['voices'], d.createNode({default: {}})); changed = true; }
  if (d.hasIn(['voices'])) {
    const cur = (get(d, ['voices', 'default']) ?? {}) as Record<string, unknown>;
    for (const l of Object.keys(cur)) if (!p.voices[l]?.voice) { d.deleteIn(['voices', 'default', l]); changed = true; }
    for (const [l, v] of Object.entries(p.voices)) if (v.provider && v.voice) put(d, ['voices', 'default', l], {provider: v.provider, voice: v.voice, ...(v.model ? {model: v.model} : {})});
  }
  put(d, ['budget', 'perRun'], p.budget.perRun);
  put(d, ['budget', 'perMonth'], p.budget.perMonth);
  const spend = p.budget.spend && (p.budget.spend.perMonth || p.budget.spend.perVideo) ? {currency: p.budget.spend.currency, ...(p.budget.spend.perMonth ? {perMonth: p.budget.spend.perMonth} : {}), ...(p.budget.spend.perVideo ? {perVideo: p.budget.spend.perVideo} : {})} : undefined;
  put(d, ['budget', 'spend'], spend);
  put(d, ['youtube', 'channelId'], p.youtube.channelId?.trim());
  put(d, ['youtube', 'defaults', 'privacy'], p.youtube.privacy);
  put(d, ['youtube', 'defaults', 'category'], p.youtube.category?.trim());
  put(d, ['youtube', 'defaults', 'madeForKids'], p.youtube.madeForKids);
  put(d, ['youtube', 'defaults', 'containsSyntheticMedia'], p.youtube.containsSyntheticMedia);
  put(d, ['factcheck', 'banned'], p.banned.map((b) => b.trim()).filter(Boolean));
  const r = Channel.safeParse(d.toJS());
  if (!r.success) return r.error.issues.map((i) => `${i.path.join('.') || 'channel'}: ${i.message}`);
  if (changed) writeFileSync(channelFile(root), d.toString({flowCollectionPadding: false}));
  return [];
};

/** The channel's .env as a map (same parsing as cli/env.ts). */
export const readEnvFile = (root: string): Record<string, string> => {
  const f = join(root, '.env');
  if (!existsSync(f)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*([^#]*?)\s*(#.*)?$/.exec(line);
    if (m && m[2]) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
};

/** Set (or with an empty value, remove) one known key in <root>/.env, chmod 600. */
export const setChannelKey = (root: string, name: string, value: string) => {
  if (!KEY_CATALOGUE.some((k) => k.name === name)) throw new Error(`unknown key ${name}`);
  const clean = value.replace(/[\r\n]/g, '').trim();
  const f = join(root, '.env');
  const lines = existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l, i, a) => l || i < a.length - 1) : [];
  const i = lines.findIndex((l) => l.startsWith(`${name}=`));
  if (!clean) { if (i >= 0) lines.splice(i, 1); }
  else if (i >= 0) lines[i] = `${name}=${clean}`;
  else lines.push(`${name}=${clean}`);
  writeFileSync(f, lines.length ? lines.join('\n') + '\n' : '');
  chmodSync(f, 0o600);
};

/** Which keys are set, and which the channel needs (a voice provider its profile uses). */
export const keyStatus = (root: string, profile: ChannelProfile, env = process.env): KeyStatus[] => {
  const file = readEnvFile(root);
  const used = new Set(Object.values(profile.voices).map((v) => v.provider));
  return KEY_CATALOGUE.map((k) => ({...k, set: !!(file[k.name] || env[k.name]), from: file[k.name] ? 'channel' as const : env[k.name] ? 'shell' as const : undefined, needed: used.has(k.provider)}));
};

/** Who does what in the studio chat: channel.yaml `explainer:` with its defaults filled in. */
export const readModels = (root: string): Models => {
  const d = parseDocument(readFileSync(channelFile(root), 'utf8'));
  const e = Explainer.parse(get(d, ['explainer']) ?? {});
  return {chat: e.chat, research: e.research, story: e.story, critic: e.critic, ...(e.quick ? {quick: e.quick} : {}), images: e.images, ...(e.voice ? {voice: {id: e.voice.id, name: e.voice.name}} : {}), ...(e.harness ? {harness: e.harness} : {}), ...(e.style ? {style: e.style} : {})};
};
/** Save the Setup screen's model choices (only `explainer:` changes; the rest of channel.yaml keeps its formatting). */
export const writeModels = (root: string, m: Models): string[] => {
  const r = Explainer.safeParse({...m, ...(m.voice?.id ? {voice: {provider: 'elevenlabs', ...m.voice}} : {voice: undefined}), harness: m.harness ?? undefined, style: m.style ?? undefined});
  if (!r.success) return r.error.issues.map((i) => `explainer.${i.path.join('.')}: ${i.message}`);
  const d = parseDocument(readFileSync(channelFile(root), 'utf8'));
  changed = false;
  for (const k of ['chat', 'research', 'story', 'critic', 'images'] as const) put(d, ['explainer', k], r.data[k]);
  if (r.data.quick) put(d, ['explainer', 'quick'], r.data.quick); else if (d.hasIn(['explainer', 'quick'])) { d.deleteIn(['explainer', 'quick']); changed = true; }
  if (r.data.voice) { put(d, ['explainer', 'voice', 'id'], r.data.voice.id); put(d, ['explainer', 'voice', 'name'], r.data.voice.name); } else if (d.hasIn(['explainer', 'voice'])) { d.deleteIn(['explainer', 'voice']); changed = true; }
  // The channel's styles, like the harness below: an object saves them, null clears them, absent keeps them.
  if (m.style) { d.deleteIn(['explainer', 'style']); d.setIn(['explainer', 'style'], r.data.style); changed = true; } else if (m.style === null && d.hasIn(['explainer', 'style'])) { d.deleteIn(['explainer', 'style']); changed = true; }
  // The harness changes only when the save names it: an object turns it on, null turns it off.
  if (r.data.harness) { put(d, ['explainer', 'harness'], r.data.harness); if (!r.data.harness.cmd && d.hasIn(['explainer', 'harness', 'cmd'])) { d.deleteIn(['explainer', 'harness', 'cmd']); changed = true; } } else if (m.harness === null && d.hasIn(['explainer', 'harness'])) { d.deleteIn(['explainer', 'harness']); changed = true; }
  const ok = Channel.safeParse(d.toJS());
  if (!ok.success) return ok.error.issues.map((i) => `${i.path.join('.') || 'channel'}: ${i.message}`);
  if (changed) writeFileSync(channelFile(root), d.toString({flowCollectionPadding: false}));
  return [];
};
