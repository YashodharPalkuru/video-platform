/**
 * The upload gates of an explainer (a video with shots.json and no storyboard.json), in one table: add a gate to
 * UPLOAD_GATES and `vp publish` and the studio's upload button both hold to it. They block only on what makes an upload
 * wrong: no sources, a shot list that is not valid, no approval of this very build, a failed render check, the draft
 * voice. Taste (a still picture, the pace) stays the owner's call. Node-only (reads files).
 */
import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import type {QaReport} from '../qa/report';
import {reviewIsOld} from './freshness';
import {ShotList, shotProblems} from './shots';

export const isExplainer = (videoDir: string) => existsSync(join(videoDir, 'shots.json')) && !existsSync(join(videoDir, 'storyboard.json'));

export type GateContext = {
  dir: string;
  /** The long video to upload and its render check (qa.json). Left out for a Short, which has its own file. */
  video?: string; qa?: string;
};
export type UploadGate = {id: string; check: (c: GateContext) => string[]};
const mtime = (p?: string) => (p && existsSync(p) ? statSync(p).mtimeMs : 0);
const json = <T>(p: string): T | undefined => { try { return JSON.parse(readFileSync(p, 'utf8')) as T; } catch { return undefined; } };
/** Checks whose errors are about taste, not about a broken file: shown, never a block. */
const TASTE = new Set(['frozen']);

export const UPLOAD_GATES: UploadGate[] = [
  {id: 'facts', check: ({dir}) => {
    const facts = join(dir, 'facts.md');
    if (!existsSync(facts)) return ['no facts.md (every number in the script needs a source)'];
    return /https?:\/\/|\bsource\b/i.test(readFileSync(facts, 'utf8')) ? [] : ['facts.md lists no sources'];
  }},
  {id: 'shots', check: ({dir}) => {
    try { return shotProblems(ShotList.parse(JSON.parse(readFileSync(join(dir, 'shots.json'), 'utf8'))), (rel) => existsSync(join(dir, rel))); }
    catch (e) { return [`shots.json is invalid (${(e as Error).message.split('\n')[0]})`]; }
  }},
  {id: 'review', check: ({dir, video}) => {
    const picks = json<Record<string, {at?: string}>>(join(dir, 'picks.json')) ?? {};
    if (!picks.review) return ['the owner has not approved the review yet (pick "approve" at the Review step in the studio)'];
    return reviewIsOld({picks, final: mtime(video)}) ? ['the video was built again after the owner approved it: watch it and approve it once more at the Review step'] : [];
  }},
  {id: 'render-check', check: ({video, qa}) => {
    if (!mtime(video) || !qa) return [];
    const r = json<QaReport>(qa);
    if (!r) return ['the final video has not been checked: vp qa <slug>'];
    if (mtime(qa) < mtime(video)) return ['the video was built again after its render check: vp qa <slug>'];
    return r.findings.filter((x) => x.severity === 'error' && !TASTE.has(x.check)).map((x) => `render check: ${x.msg}${x.fix ? ` (${x.fix})` : ''}`);
  }},
];
export const explainerGate = (dir: string, files: Omit<GateContext, 'dir'> = {}, gates: UploadGate[] = UPLOAD_GATES): string[] =>
  gates.flatMap((g) => g.check({dir, ...files}).map((x) => `explainer: ${x}`));

/**
 * The voice an upload carries, checked even with --skip-facts: never the free Mac draft voice (its licence is
 * personal, non-commercial), and never a render older than the voice (a draft-voiced build left after a real voice).
 */
export const voiceGate = (videoDir: string, videoFile?: string, short?: string): string[] => {
  const out: string[] = [];
  // A Short with its own words has its own voice.
  if (short && json<{draft?: boolean}>(join(videoDir, 'shorts', short, 'voice.json'))?.draft) out.push(`explainer: Short ${short} is read by the free Mac draft voice (testing only; its licence is non-commercial): make it with the real voice before uploading`);
  if (short && mtime(videoFile) && mtime(videoFile) < mtime(join(videoDir, 'shorts', short, 'voice.mp3'))) out.push(`explainer: the voice of Short ${short} changed after it was cut: cut it again before uploading`);
  if (json<{draft?: boolean}>(join(videoDir, 'voice', 'voice.json'))?.draft) out.push('explainer: the voice is the free Mac draft voice (testing only; its licence is non-commercial): pick a real voice at the Voice step, then build again');
  const mp3 = join(videoDir, 'voice', 'voice.mp3');
  if (mtime(videoFile) && mtime(videoFile) < mtime(mp3)) out.push('explainer: the voice changed after the last build: build again before uploading');
  return out;
};
