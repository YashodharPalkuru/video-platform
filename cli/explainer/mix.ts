/** What the build plays under the voice, and the cuts that land on its beat. */
import {existsSync, rmSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {PUBLIC} from '../channel';
import {type BeatGrid, onBeatShare, snapCuts} from '../../src/beats/grid';
import {die, readJson} from './command';
import type {VideoContext} from './video';

/** The soundtrack and whoosh the build mixes in. */
export const sounds = ({ch, f, slug}: VideoContext) => {
  // Sounds from channel.yaml `sounds` (files under public/): a bed named music, bed or focus, and a whoosh.
  const sound = (id: string) => { const e = ch.sounds[id]; const file = typeof e === 'string' ? e : e?.file; return file && existsSync(resolve(PUBLIC(), file)) ? resolve(PUBLIC(), file) : undefined; };
  // The video's own soundtrack (the Soundtrack step) first; else a channel bed from channel.yaml sounds.
  const pick = existsSync(f.music) ? readJson(f.music) as {file?: string | null} : undefined;
  if (pick && !pick.file) return {music: undefined, whoosh: sound('whoosh')}; // the owner wants no music: no channel bed either
  const own = pick ? resolve(pick.file!) : undefined;
  if (own && !existsSync(own)) die(`the soundtrack ${own} is missing (music.json): put it back or pick another (vp explainer music ${slug})`);
  return {music: own ?? sound('music') ?? sound('bed') ?? sound('focus'), whoosh: sound('whoosh')};
};
/**
 * Cuts on the beat: when the video's own soundtrack has a beat grid (music.json, made at the pick) and the shot list
 * does not say `beatSnap: false`, each cut moves to the nearest beat within 150 ms (never past a neighbour; the voice is
 * untouched). Writes voice/beat-cuts.json {shotId: start} for the engine and returns its path; else undefined.
 */
export function beatCuts({f}: VideoContext, s: {beatSnap?: boolean; shots: {id: string | number}[]}): string | undefined {
  const out = join(f.dir, 'voice', 'beat-cuts.json');
  rmSync(out, {force: true});
  if (s.beatSnap === false || !existsSync(f.music)) return undefined;
  const grid = readJson(f.music).beats as BeatGrid | null | undefined;
  if (!grid?.period || !existsSync(f.times)) return undefined;
  const times = new Map((readJson(f.times) as [string, number, number][]).map((r) => [String(r[0]), r[1]]));
  const ids = s.shots.slice(1).map((x) => String(x.id)).filter((id) => times.has(id));
  const before = ids.map((id) => times.get(id)!);
  const after = snapCuts(before, grid);
  writeFileSync(out, JSON.stringify(Object.fromEntries(ids.map((id, i) => [id, after[i]])), null, 1) + '\n');
  const moved = after.filter((t, i) => t !== before[i]).length;
  console.log(`cuts on the beat: ${Math.round(onBeatShare(after, grid) * 100)}% (${moved} of ${ids.length} moved, at most 150 ms; was ${Math.round(onBeatShare(before, grid) * 100)}%)`);
  return out;
}
