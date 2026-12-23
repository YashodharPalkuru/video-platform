/** A video's files as the studio reads them, and what its voice allows. */
import {readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {explainerFiles} from '../../src/explainer/files';
import type {Channel} from '../../src/schema/channel';
import {HttpError, SLUG} from './http';

export const files = (root: string, ch: Channel, slug: string) => {
  if (!SLUG.test(slug)) throw new HttpError(400, 'bad slug');
  return explainerFiles(ch.paths.videos, ch.paths.out, slug, ch.baseLanguage);
};

export const at = (root: string, rel: string) => join(root, rel);
export const mtime = (f: string) => { try { return statSync(f).mtimeMs; } catch { return 0; } };
export const readJson = (f: string): any => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return undefined; } };
export const firstChars = (p: string, n: number) => { try { const t = readFileSync(p, 'utf8').trim(); return t.length > n ? `${t.slice(0, n).trimEnd()}…` : t; } catch { return undefined; } };

/** The channel has a Remotion project for 3D shots (scenes/, or channel.yaml explainer.scenes): only then the 3D step shows. */
export const hasScenes = (root: string, ch: Channel) => {
  try { return /"remotion"\s*:/.test(readFileSync(join(root, (ch as {explainer?: {scenes?: string}}).explainer?.scenes ?? 'scenes', 'package.json'), 'utf8')); } catch { return false; }
};

/** The Voice pick's free option: the Mac's own voice (vp explainer voice --draft), for testing only. */
export const DRAFT_VOICE = 'mac-draft';

/** The voice to make the full voice with again: the owner's pick, else the voice the last full voice used. */
export const pickedVoice = (root: string, f: ReturnType<typeof files>) => {
  const p = readJson(at(root, f.picks))?.voice, made = readJson(at(root, f.voiceJson));
  const id = p?.voice ?? made?.voice;
  if (id === DRAFT_VOICE || (typeof id === 'string' && id.startsWith('draft:'))) return {name: 'Free draft voice (this Mac)', id: DRAFT_VOICE};
  return typeof id === 'string' && /^[A-Za-z0-9]{10,40}$/.test(id) ? {name: String(p?.title ?? 'the same voice'), id} : undefined;
};

/** The free draft voice is for testing: a video or Short spoken by it must not reach YouTube by a stray click. */
export const uploadBlocked = (root: string, f: ReturnType<typeof files>, short?: string) => {
  if (short && readJson(at(root, f.shortVoiceJson(short)))?.draft) return 'This Short is spoken by the free draft voice, which is for testing. Make it with the real voice, then upload.';
  const v = readJson(at(root, f.voiceJson))?.voice;
  return v === DRAFT_VOICE || (typeof v === 'string' && v.startsWith('draft:')) ? 'Spoken by the free draft voice, which is for testing. Make the full voice and build again, then upload.' : undefined;
};
