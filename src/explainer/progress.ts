/**
 * The steps of an explainer, as the studio's left rail shows them. A step is done when its file exists, so the rail is
 * true after a restart and for a video Claude made outside the app. "you" steps stop for the owner's pick; "auto"
 * steps Claude and the tools do alone. Browser-safe: the server passes `has`.
 */
import type {ExplainerFiles} from './files';
import {auditLine} from './audit';
import {styleIdOf} from '../styles/aliases';
import {factsOf, fingerprint, freshness, type Age, type Has, type Read} from './freshness';

export type StepKind = 'you' | 'auto';
export type ChatStep = {id: string; name: string; kind: StepKind; done: (f: ExplainerFiles, has: Has) => boolean; detail: (f: ExplainerFiles, read: Read) => string | undefined};
const picked = (read: Read, step: string) => { try { return JSON.parse(read('picks') ?? '{}')[step]; } catch { return undefined; } };
const count = (s: string | undefined, re: RegExp) => (s ? (s.match(re) ?? []).length : 0);

export const CHAT_STEPS: ChatStep[] = [
  {id: 'topic', name: 'Topic', kind: 'you', done: (f, has) => has(f.brief), detail: (_f, read) => { const t = picked(read, 'topic')?.title; const title = (k: 'format' | 'style') => { try { return JSON.parse(read(k) ?? '').title as string | undefined; } catch { return undefined; } }; const fm = title('style') ?? title('format'); return t && fm ? `${t} · ${fm}` : t ?? fm; }},
  {id: 'facts', name: 'Facts', kind: 'auto', done: (f, has) => has(f.facts), detail: (_f, read) => { const n = count(read('facts'), /^\s*\d+[.)]/gm); return n ? `${n} sourced` : undefined; }},
  {id: 'hook', name: 'Hook', kind: 'you', done: (f, has) => has(f.hook) || has(f.story), detail: (_f, read) => picked(read, 'hook')?.title},
  {id: 'story', name: 'Story', kind: 'you', done: (f, has) => has(f.story), detail: (_f, read) => picked(read, 'story')?.title},
  {id: 'shots', name: 'Shots', kind: 'you', done: (f, has) => has(f.shots), detail: (_f, read) => { try { return `${JSON.parse(read('shots') ?? '').shots.length} shots`; } catch { return undefined; } }},
  {id: 'voice', name: 'Voice', kind: 'you', done: (f, has) => has(f.voice) && has(f.times), detail: (_f, read) => picked(read, 'voice')?.title},
  {id: 'look', name: 'Look', kind: 'you', done: (f, has) => has(f.look), detail: (_f, read) => picked(read, 'look')?.title},
  {id: 'music', name: 'Soundtrack', kind: 'you', done: (f, has) => has(f.music), detail: (_f, read) => { try { return JSON.parse(read('music') ?? '').title; } catch { return undefined; } }},
  {id: 'images', name: 'Images', kind: 'you', done: () => false, detail: () => undefined},
  {id: 'scenes', name: '3D', kind: 'you', done: () => false, detail: () => undefined},
  {id: 'build', name: 'Build', kind: 'auto', done: (f, has) => has(f.video) || has(f.draft), detail: () => 'Timing, motion, sound'},
  {id: 'review', name: 'Review', kind: 'you', done: () => false, detail: () => 'Watch and react'},
  {id: 'audit', name: 'Audit', kind: 'you', done: () => false, detail: (_f, read) => { let l; try { l = JSON.parse(read('auditLoop') ?? ''); } catch { /* none */ } return auditLine(l, !!picked(read, 'audit')?.skipped); }},
  {id: 'publish', name: 'Publish', kind: 'you', done: (f, has) => has(f.record), detail: () => 'Title, thumbnail, upload'},
  {id: 'shorts', name: 'Shorts', kind: 'you', done: (f, has) => has(f.cuts), detail: (_f, read) => { try { return `${JSON.parse(read('cuts') ?? '').cuts.length} cuts`; } catch { return undefined; } }},
];

/** The rail in one line, for Claude: where the video is and what has to be done again. */
export const railLine = (steps: StepView[]) => {
  const now = steps.find((s) => s.state === 'now');
  const stale = steps.filter((s) => s.stale), check = steps.filter((s) => s.check && !s.stale);
  return [now ? `Step now: ${now.name}${now.detail ? ` (${now.detail})` : ''}.` : 'Every step is done.',
    stale.length ? `Out of date, do again in order: ${stale.map((s) => s.name).join(', ')}.` : '',
    check.length ? `Look at these before going on, then fix them or keep them (vp explainer keep <slug> <step>): ${check.map((s) => `${s.name} (${s.check})`).join(', ')}.` : ''].filter(Boolean).join(' ');
};

export type StepView = {id: string; name: string; kind: StepKind; state: 'done' | 'now' | 'later'; detail?: string; stale?: boolean; from: string[];
  /** Something it was made from changed after it: it may still be fine, someone has to look (why). */
  check?: string;
  /** A studio job for this step is running or queued now (its label). */
  running?: string;
  /** This video does not need the step (its style or format skips it): no tick, nothing to redo. */
  skip?: boolean};
/** Which step a studio job belongs to, from its label (the job lane names jobs; the rail shows them on their step). */
export const jobStep = (label: string): string | undefined =>
  label.match(/^(\w+) via the harness$/)?.[1].toLowerCase()
  ?? (/^Build (the video|a draft)|^Contact sheet/.test(label) ? 'build'
  : /^Render (3D )?scenes/.test(label) ? 'scenes'
  : /^(Paint (the )?images|Repaint |Shot previews|Preview the opening)/.test(label) ? 'images'
  : /^Full voice/.test(label) ? 'voice'
  : /^Make music/.test(label) ? 'music'
  : /^Audit round/.test(label) ? 'audit'
  : /^Set up the .* (format|style)$/.test(label) ? 'topic'
  : /^Cut the Shorts/.test(label) ? 'shorts'
  : /^Publish|^Upload/.test(label) ? 'publish'
  : undefined);
/** Marks each step that has a job running or queued, so the rail and the step panel say so instead of only "build again". */
export const withRunning = (steps: StepView[], jobs: {label: string; status: string}[]): StepView[] => steps.map((s) => {
  const j = jobs.find((x) => (x.status === 'running' || x.status === 'queued') && jobStep(x.label) === s.id);
  return j ? {...s, running: j.status === 'queued' ? `${j.label} (queued)` : j.label} : s;
});

/**
 * The files say a step is finished, but the chat may still be on it: Claude asked about it (a card not picked yet),
 * or is still working on the answer to that card. Then that step is the one going on, not the next one.
 * Done steps stay done (only the label moves), so going back is still told apart from this.
 */
export const holdAt = (steps: StepView[], chatStep: string | undefined): StepView[] => {
  const i = steps.findIndex((s) => s.id === chatStep), now = steps.findIndex((s) => s.state === 'now');
  if (i < 0 || (now >= 0 && now <= i)) return steps;
  return steps.map((s, k) => k === i ? {...s, state: 'now', detail: 'In the chat now'} : k === now ? {...s, state: 'later'} : s);
};
/** The step the chat is on: the latest card's step while it waits for a pick or Claude is still answering it. */
export const chatStepOf = (messages: {role: string; status?: string; round?: number; blocks?: {kind: string; step?: string; picked?: string}[]}[]): string | undefined => {
  for (let k = messages.length - 1; k >= 0; k--) {
    const m = messages[k];
    if (m.round) return undefined;
    const b = m.role === 'claude' ? [...(m.blocks ?? [])].reverse().find((x) => x.kind === 'pick' && x.step) : undefined;
    if (!b) continue;
    if (!b.picked) return b.step;
    return messages.slice(k + 1).some((x) => x.role === 'claude' && x.status === 'thinking') && !messages.slice(k + 1).some((x) => x.role === 'claude' && x.status !== 'thinking') ? b.step : undefined;
  }
  return undefined;
};

/** What each step is made from. A step redone makes every step after it in this graph out of date. */
export const STEP_FROM: Record<string, string[]> = {
  topic: [], facts: ['topic'], hook: ['facts'], story: ['hook'], shots: ['story'], voice: ['shots'], look: ['topic'],
  music: ['story'], images: ['shots', 'look'], scenes: ['voice'], build: ['voice', 'images', 'music', 'scenes'], review: ['build'], audit: ['review'], publish: ['review'], shorts: ['build'],
};
/** Every step that depends on `id`, in rail order. */
export const downstreamOf = (id: string, opts?: RailOpts): string[] => {
  const out = new Set<string>();
  const walk = (x: string) => { for (const [k, from] of Object.entries(STEP_FROM)) if (from.includes(x) && !out.has(k)) { out.add(k); walk(k); } };
  walk(id);
  return CHAT_STEPS.map((s) => s.id).filter((k) => out.has(k) && (k !== 'scenes' || opts?.scenes));
};

/** The narration's fingerprint, stored with the voice so a changed script shows it is out of date. */
export const narrationKey = fingerprint;

/**
 * The rail: done steps, then the first not-done one is "now". Images is done when every shot's image exists; Review
 * when the owner approved it (picks.json review). A step the video's format skips (format.json skip) is done.
 */
/** scenes: the channel has a Remotion project (scenes/ with remotion in package.json); without it the 3D step is hidden. */
export type RailOpts = {scenes?: boolean};
export const stepViews = (f: ExplainerFiles, has: Has, read: Read, age?: Age, opts?: RailOpts): StepView[] => {
  const fresh = freshness(factsOf(f, has, read, age)), stale = {has: (id: string) => fresh.get(id)?.level === 'redo'};
  let shots: {image?: string; reveal?: {image: string}; scene?: string; style?: string}[] = [];
  try { shots = JSON.parse(read('shots') ?? '').shots ?? []; } catch { /* none yet */ }
  const allScenes = shots.length > 0 && shots.every((s) => s.scene);
  const picks = (() => { try { return JSON.parse(read('picks') ?? '{}'); } catch { return {}; } })();
  // The video's style (style.json, `vp explainer style --use`) and format (format.json): a code-drawn style like comic
  // has no Look or Images. Videos made before styles existed carry the style's skip in format.json.
  const json = (k: 'format' | 'style') => { try { return JSON.parse(read(k) ?? '{}') as {id?: string; title?: string; skip?: string[]; scenes?: boolean}; } catch { return {}; } };
  const fmt = json('format'), sty = json('style');
  const skips = (id: string) => !!sty.skip?.includes(id) || !!fmt.skip?.includes(id);
  // A shot that is a 3D or comic scene draws its own picture: its painted image is only an optional backdrop.
  // In a style with no Images step (comic), only a guest shot in another style is painted, and then reviewed as usual.
  const isGuest = (s: {style?: string}) => !!s.style && styleIdOf(s.style) !== (sty.id ?? fmt.id);
  const imgs = shots.filter((s) => !s.scene && (!skips('images') || isGuest(s))).flatMap((s) => [s.image, s.reveal?.image]).filter((x): x is string => !!x && x !== 'grid' && !x.startsWith('#'));
  const skipped = (id: string) => skips(id) && (id !== 'images' || !imgs.length);
  const skipper = (id: string) => (sty.skip?.includes(id) ? `${sty.title ?? 'this'} style` : `${fmt.title ?? 'this'} format`);
  // 3D: the shots with a scene each have frames (rendered after the voice last changed), and the owner said yes or none.
  const scenes = [...new Set(shots.map((s) => s.scene).filter((x): x is string => !!x))];
  const rendered = scenes.filter((x) => has(`${f.dir}/scenes/${x}`));
  let now = false;
  return CHAT_STEPS.filter((s) => s.id !== 'scenes' || opts?.scenes || !!sty.scenes || !!fmt.scenes).map((s) => {
    const allImgs = imgs.length > 0 && imgs.every((i) => has(`${f.dir}/${i}`));
    // Images: every one painted, then the owner looked through them on the board and said they are good.
    const done = skipped(s.id) ? true
      : s.id === 'images' ? allScenes || (allImgs && !!picks.images)
      : s.id === 'review' ? !!picks.review && !stale.has('review')
      : s.id === 'audit' ? !!picks.audit || has(f.record)
      : s.id === 'scenes' ? !!picks.scenes && rendered.length === scenes.length && !stale.has('scenes')
      : s.done(f, has) && !stale.has(s.id);
    const uniq = [...new Set(imgs)];
    const detail = skipped(s.id) ? `Not needed: ${skipper(s.id)}`
      : stale.has(s.id) ? fresh.get(s.id)!.why
      : s.id === 'scenes' ? (scenes.length ? `${rendered.length} of ${scenes.length} scene${scenes.length === 1 ? '' : 's'} rendered` : picks.scenes ? picks.scenes.title : 'Optional: shots in 3D')
      : s.id === 'images' ? (allScenes ? 'Not needed: every shot is a scene' : allImgs ? `${uniq.length} image${uniq.length === 1 ? '' : 's'}${picks.images ? ', approved' : ': review them'}` : uniq.length ? `${uniq.filter((i) => has(`${f.dir}/${i}`)).length} of ${uniq.length} images` : undefined) : s.detail(f, read);
    // A step this video skips waits for its turn like the others: a tick on it before the story exists reads as a mistake.
    const early = now && (skipped(s.id) || (s.id === 'images' && allScenes));
    const state = done && !early ? 'done' : now ? 'later' : ((now = true), 'now');
    const skip = skipped(s.id) || (s.id === 'images' && allScenes);
    // A code-drawn style (comic) draws its scenes flat: only a channel's own 3D shots are "3D".
    const name = s.id === 'scenes' && (sty.scenes || fmt.scenes) ? 'Scenes' : s.name;
    return {id: s.id, name, kind: s.kind, state, from: STEP_FROM[s.id] ?? [], ...(detail ? {detail} : {}), ...(stale.has(s.id) ? {stale: true} : !skip && fresh.has(s.id) ? {check: fresh.get(s.id)!.why} : {}), ...(skip ? {skip} : {})};
  });
};

/** Steps made in an earlier round whose source is open again: they are redone after it. A step that needs nothing from the open ones stays done. */
export const redoAfter = (steps: StepView[], i: number): StepView | undefined => {
  const s = steps[i];
  if (s.state !== 'done' || s.stale || s.skip) return undefined;
  return steps.slice(0, i).find((x) => (x.state !== 'done' || x.stale) && downstreamOf(x.id, {scenes: true}).includes(s.id));
};
