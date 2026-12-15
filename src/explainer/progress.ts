/**
 * The steps of an explainer, as the studio's left rail shows them. A step is done when its file exists, so the rail is
 * true after a restart and for a video Claude made outside the app. "you" steps stop for the owner's pick; "auto"
 * steps Claude and the tools do alone. Browser-safe: the server passes `has`.
 */
import type {ExplainerFiles} from './files';

export type StepKind = 'you' | 'auto';
export type ChatStep = {id: string; name: string; kind: StepKind; done: (f: ExplainerFiles, has: Has) => boolean; detail: (f: ExplainerFiles, read: Read) => string | undefined};
type Has = (path: string) => boolean;
/** Reads one of the video's files by its key in ExplainerFiles (picks, facts, shots, cuts). */
type Read = (key: 'picks' | 'facts' | 'shots' | 'cuts') => string | undefined;
const picked = (read: Read, step: string) => { try { return JSON.parse(read('picks') ?? '{}')[step]; } catch { return undefined; } };
const count = (s: string | undefined, re: RegExp) => (s ? (s.match(re) ?? []).length : 0);

export const CHAT_STEPS: ChatStep[] = [
  {id: 'topic', name: 'Topic', kind: 'you', done: (f, has) => has(f.brief), detail: (_f, read) => picked(read, 'topic')?.title},
  {id: 'facts', name: 'Facts', kind: 'auto', done: (f, has) => has(f.facts), detail: (_f, read) => { const n = count(read('facts'), /^\s*\d+[.)]/gm); return n ? `${n} sourced` : undefined; }},
  {id: 'story', name: 'Story', kind: 'you', done: (f, has) => has(f.story), detail: (_f, read) => picked(read, 'story')?.title},
  {id: 'shots', name: 'Shots', kind: 'you', done: (f, has) => has(f.shots), detail: (_f, read) => { try { return `${JSON.parse(read('shots') ?? '').shots.length} shots`; } catch { return undefined; } }},
  {id: 'voice', name: 'Voice', kind: 'you', done: (f, has) => has(f.voice) && has(f.times), detail: (_f, read) => picked(read, 'voice')?.title},
  {id: 'look', name: 'Look', kind: 'you', done: (f, has) => has(f.look), detail: (_f, read) => picked(read, 'look')?.title},
  {id: 'images', name: 'Images', kind: 'auto', done: () => false, detail: () => undefined},
  {id: 'build', name: 'Build', kind: 'auto', done: (f, has) => has(f.video) || has(f.draft), detail: () => 'Timing, motion, sound'},
  {id: 'review', name: 'Review', kind: 'you', done: () => false, detail: () => 'Watch and react'},
  {id: 'publish', name: 'Publish', kind: 'you', done: (f, has) => has(f.record), detail: () => 'Title, thumbnail, upload'},
  {id: 'shorts', name: 'Shorts', kind: 'you', done: (f, has) => has(f.cuts), detail: (_f, read) => { try { return `${JSON.parse(read('cuts') ?? '').cuts.length} cuts`; } catch { return undefined; } }},
];

export type StepView = {id: string; name: string; kind: StepKind; state: 'done' | 'now' | 'later'; detail?: string};

/**
 * The rail: done steps, then the first not-done one is "now". Images is done when every shot's image exists; Review
 * when the owner approved it (picks.json review).
 */
export const stepViews = (f: ExplainerFiles, has: Has, read: Read): StepView[] => {
  let shots: {image?: string; reveal?: {image: string}}[] = [];
  try { shots = JSON.parse(read('shots') ?? '').shots ?? []; } catch { /* none yet */ }
  const imgs = shots.flatMap((s) => [s.image, s.reveal?.image]).filter((x): x is string => !!x && x !== 'grid' && !x.startsWith('#'));
  const picks = (() => { try { return JSON.parse(read('picks') ?? '{}'); } catch { return {}; } })();
  let now = false;
  return CHAT_STEPS.map((s) => {
    const done = s.id === 'images' ? imgs.length > 0 && imgs.every((i) => has(`${f.dir}/${i}`))
      : s.id === 'review' ? !!picks.review
      : s.done(f, has);
    const uniq = [...new Set(imgs)];
    const detail = s.id === 'images' ? (uniq.length ? `${uniq.filter((i) => has(`${f.dir}/${i}`)).length} of ${uniq.length} images` : undefined) : s.detail(f, read);
    const state = done ? 'done' : now ? 'later' : ((now = true), 'now');
    return {id: s.id, name: s.name, kind: s.kind, state, ...(detail ? {detail} : {})};
  });
};
