/**
 * The upload gate for an explainer (a video with shots.json and no storyboard.json). The storyboard pipeline's fact
 * check and visual standard do not apply; instead: the facts file has sources, the shot list is valid, and the owner
 * approved the review in the studio (picks.json review). Node-only (reads files).
 */
import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {ShotList, shotProblems} from './shots';

export const isExplainer = (videoDir: string) => existsSync(join(videoDir, 'shots.json')) && !existsSync(join(videoDir, 'storyboard.json'));

export const explainerGate = (videoDir: string): string[] => {
  const out: string[] = [];
  const facts = join(videoDir, 'facts.md');
  if (!existsSync(facts)) out.push('explainer: no facts.md (every number in the script needs a source)');
  else if (!/https?:\/\/|\bsource\b/i.test(readFileSync(facts, 'utf8'))) out.push('explainer: facts.md lists no sources');
  try {
    const s = ShotList.parse(JSON.parse(readFileSync(join(videoDir, 'shots.json'), 'utf8')));
    for (const p of shotProblems(s, (rel) => existsSync(join(videoDir, rel)))) out.push(`explainer: ${p}`);
  } catch (e) { out.push(`explainer: shots.json is invalid (${(e as Error).message.split('\n')[0]})`); }
  let review: unknown;
  try { review = JSON.parse(readFileSync(join(videoDir, 'picks.json'), 'utf8')).review; } catch { /* no picks */ }
  if (!review) out.push('explainer: the owner has not approved the review yet (pick "approve" at the Review step in the studio)');
  return out;
};

/**
 * The voice an upload carries, checked even with --skip-facts: never the free Mac draft voice (its licence is
 * personal, non-commercial), and never a render older than the voice (a draft-voiced build left after a real voice).
 */
export const voiceGate = (videoDir: string, videoFile?: string): string[] => {
  const out: string[] = [];
  const vj = join(videoDir, 'voice', 'voice.json'), mp3 = join(videoDir, 'voice', 'voice.mp3');
  try { if (JSON.parse(readFileSync(vj, 'utf8')).draft) out.push('explainer: the voice is the free Mac draft voice (testing only; its licence is non-commercial): pick a real voice at the Voice step, then build again'); } catch { /* no voice yet */ }
  if (videoFile && existsSync(videoFile) && existsSync(mp3) && statSync(videoFile).mtimeMs < statSync(mp3).mtimeMs) out.push('explainer: the voice changed after the last build: build again before uploading');
  return out;
};
