/**
 * Which languages one video is made in. The channel lists the languages it can ship (channel.yaml languages); the
 * owner picks the ones this video gets, when starting it and later (videos/<slug>/video.json, written by the studio).
 * A new video defaults to the base language alone: Localize, Voice, Stills, Render and the pace check then only work
 * on that one, and the others are added with one click when the video is worth translating. A video with no
 * video.json (made before this existed, or by hand) keeps what it had: storyboard meta.langs, else the channel's list.
 * Node-free of the studio server: browser-safe pure helpers + two small file functions.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

export const VIDEO_CONF = 'video.json';
export type VideoConf = {languages?: string[]};

export const readVideoConf = (vdir: string): VideoConf => {
  try { const j = JSON.parse(readFileSync(join(vdir, VIDEO_CONF), 'utf8')); return Array.isArray(j?.languages) ? {languages: j.languages.map(String)} : {}; } catch { return {}; }
};

/** The owner's choice made valid: only channel languages, the base language always in and first. */
export const chosenLanguages = (channel: {languages: string[]; baseLanguage: string}, picked: string[]): string[] => {
  const ok = new Set(picked.filter((l) => channel.languages.includes(l)));
  return [channel.baseLanguage, ...channel.languages.filter((l) => l !== channel.baseLanguage && ok.has(l))];
};

/** Languages the studio works in for this video. */
export const videoLanguages = (channel: {languages: string[]; baseLanguage: string}, conf: VideoConf, sbLangs?: string[]): string[] =>
  conf.languages ? chosenLanguages(channel, conf.languages) : sbLangs?.length ? sbLangs : channel.languages;

export const writeVideoLanguages = (vdir: string, channel: {languages: string[]; baseLanguage: string}, picked: string[]): string[] => {
  const languages = chosenLanguages(channel, picked);
  mkdirSync(vdir, {recursive: true});
  const f = join(vdir, VIDEO_CONF);
  const cur = existsSync(f) ? (() => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } })() : {};
  writeFileSync(f, JSON.stringify({...cur, languages}, null, 2) + '\n');
  return languages;
};
