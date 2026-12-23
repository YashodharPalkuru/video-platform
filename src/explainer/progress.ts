/**
 * The steps of an explainer, as the studio's left rail shows them. A step is done when its file exists, so the rail is
 * true after a restart and for a video Claude made outside the app. "you" steps stop for the owner's pick; "auto"
 * steps Claude and the tools do alone. Browser-safe: the server passes `has`.
 */
import type {ExplainerFiles} from './files';
import {auditLine} from './audit';
import {styleIdOf} from '../styles/aliases';

export type StepKind = 'you' | 'auto';
export type ChatStep = {id: string; name: string; kind: StepKind; done: (f: ExplainerFiles, has: Has) => boolean; detail: (f: ExplainerFiles, read: Read) => string | undefined};
type Has = (path: string) => boolean;
/** Reads one of the video's files by its key in ExplainerFiles (picks, facts, shots, cuts). */
type Read = (key: 'picks' | 'facts' | 'shots' | 'cuts' | 'voiceJson' | 'music' | 'auditLoop' | 'format' | 'style') => string | undefined;
/** When a file last changed (ms), 0 when missing: a later step made before an earlier one changed is out of date. */
type Age = (path: string) => number;
const picked = (read: Read, step: string) => { try { return JSON.parse(read('picks') ?? '{}')[step]; } catch { return undefined; } };
const count = (s: string | undefined, re: RegExp) => (s ? (s.match(re) ?? []).length : 0);

export const CHAT_STEPS: ChatStep[] = [
  {id: 'topic', name: 'Topic', kind: 'you', done: (f, has) => has(f.brief), detail: (_f, read) => { const t = picked(read, 'topic')?.title; const title = (k: 'format' | 'style') => { try { return JSON.parse(read(k) ?? '').title as string | undefined; } catch { return undefined; } }; const fm = title('style') ?? title('format'); return t && fm ? `${t} · ${fm}` : t ?? fm; }},
  {id: 'facts', name: 'Facts', kind: 'auto', done: (f, has) => has(f.facts), detail: (_f, read) => { const n = count(read('facts'), /^\s*\d+[.)]/gm); return n ? `${n} sourced` : undefined; }},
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
  const stale = steps.filter((s) => s.stale);
  return [now ? `Step now: ${now.name}${now.detail ? ` (${now.detail})` : ''}.` : 'Every step is done.',
    stale.length ? `Out of date, do again in order: ${stale.map((s) => s.name).join(', ')}.` : ''].filter(Boolean).join(' ');
};

export type StepView = {id: string; name: string; kind: StepKind; state: 'done' | 'now' | 'later'; detail?: string; stale?: boolean; from: string[];
  /** A studio job for this step is running or queued now (its label). */
  running?: string;
  /** This video does not need the step (its style or format skips it): no tick, nothing to redo. */
  skip?: boolean};
/** Which step a studio job belongs to, from its label (the job lane names jobs; the rail shows them on their step). */
export const jobStep = (label: string): string | undefined =>
  label.match(/^(\w+) via the harness$/)?.[1].toLowerCase()
  ?? (/^Build (the video|a draft)|^Contact sheet/.test(label) ? 'build'
  : /^Render (3D )?scenes/.test(label) ? 'scenes'
  : /^(Paint (the )?images|Repaint |Shot previews)/.test(label) ? 'images'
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
  topic: [], facts: ['topic'], story: ['facts'], shots: ['story'], voice: ['shots'], look: ['topic'],
  music: ['story'], images: ['shots', 'look'], scenes: ['voice'], build: ['voice', 'images', 'music', 'scenes'], review: ['build'], audit: ['review'], publish: ['review'], shorts: ['build'],
};
/** Every step that depends on `id`, in rail order. */
export const downstreamOf = (id: string, opts?: RailOpts): string[] => {
  const out = new Set<string>();
  const walk = (x: string) => { for (const [k, from] of Object.entries(STEP_FROM)) if (from.includes(x) && !out.has(k)) { out.add(k); walk(k); } };
  walk(id);
  return CHAT_STEPS.map((s) => s.id).filter((k) => out.has(k) && (k !== 'scenes' || opts?.scenes));
};

/** A short fingerprint of the narration (FNV-1a), stored with the voice so a changed script shows it is out of date. */
export const narrationKey = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${text.length}-${h.toString(16)}`;
};
const narration = (shotsJson: string | undefined) => { try { return (JSON.parse(shotsJson ?? '').shots as {line: string}[]).map((x) => x.line.trim()).join(' '); } catch { return undefined; } };

/**
 * Steps whose result no longer matches what came before: the shot list is older than the story, or the voice was made
 * from other words than the shot list now has. They show as the step to do again.
 */
const staleSteps = (f: ExplainerFiles, has: Has, read: Read, age?: Age) => {
  const out = new Set<string>();
  if (age && has(f.story) && has(f.shots) && age(f.story) > age(f.shots) + 1000) out.add('shots');
  if (has(f.voice)) {
    const text = narration(read('shots'));
    let made: {script?: string; chars?: number} = {};
    try { made = JSON.parse(read('voiceJson') ?? '{}'); } catch { /* none */ }
    if (text !== undefined && (made.script ? made.script !== narrationKey(text) : made.chars !== undefined && made.chars !== text.length)) out.add('voice');
    if (out.has('shots')) out.add('voice');
  }
  // A video built before the voice, the shots or the look last changed is out of date too.
  const built = Math.max(has(f.video) && age ? age(f.video) : 0, has(f.draft) && age ? age(f.draft) : 0);
  if (age && built && (out.has('voice') || [f.voice, f.shots, f.look, f.music].some((p) => has(p) && age(p) > built + 1000))) out.add('build');
  return out;
};

/**
 * The rail: done steps, then the first not-done one is "now". Images is done when every shot's image exists; Review
 * when the owner approved it (picks.json review). A step the video's format skips (format.json skip) is done.
 */
/** scenes: the channel has a Remotion project (scenes/ with remotion in package.json); without it the 3D step is hidden. */
export type RailOpts = {scenes?: boolean};
export const stepViews = (f: ExplainerFiles, has: Has, read: Read, age?: Age, opts?: RailOpts): StepView[] => {
  const stale = staleSteps(f, has, read, age);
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
  const skipper = sty.skip?.length ? `${sty.title ?? 'this'} style` : `${fmt.title ?? 'this'} format`;
  // 3D: the shots with a scene each have frames (rendered after the voice last changed), and the owner said yes or none.
  const scenes = [...new Set(shots.map((s) => s.scene).filter((x): x is string => !!x))];
  const rendered = scenes.filter((x) => has(`${f.dir}/scenes/${x}`));
  if (age && has(f.times) && rendered.some((x) => age(`${f.dir}/scenes/${x}`) + 1000 < age(f.times))) stale.add('scenes');
  const built = age ? Math.max(has(f.video) ? age(f.video) : 0, has(f.draft) ? age(f.draft) : 0) : 0;
  if (age && built && rendered.some((x) => age(`${f.dir}/scenes/${x}`) > built + 1000)) stale.add('build');
  let now = false;
  return CHAT_STEPS.filter((s) => s.id !== 'scenes' || opts?.scenes || !!sty.scenes || !!fmt.scenes).map((s) => {
    const allImgs = imgs.length > 0 && imgs.every((i) => has(`${f.dir}/${i}`));
    // Images: every one painted, then the owner looked through them on the board and said they are good.
    const done = skipped(s.id) ? true
      : s.id === 'images' ? allScenes || (allImgs && !!picks.images)
      : s.id === 'review' ? !!picks.review
      : s.id === 'audit' ? !!picks.audit || has(f.record)
      : s.id === 'scenes' ? !!picks.scenes && rendered.length === scenes.length && !stale.has('scenes')
      : s.done(f, has) && !stale.has(s.id);
    const uniq = [...new Set(imgs)];
    const detail = skipped(s.id) ? `Not needed: ${skipper}`
      : stale.has(s.id) ? (s.id === 'voice' ? 'The script changed: make the voice again' : s.id === 'build' ? 'Changed since the last build: build again' : s.id === 'scenes' ? 'The voice changed: render the scenes again' : 'The story changed: redo the shots')
      : s.id === 'scenes' ? (scenes.length ? `${rendered.length} of ${scenes.length} scene${scenes.length === 1 ? '' : 's'} rendered` : picks.scenes ? picks.scenes.title : 'Optional: shots in 3D')
      : s.id === 'images' ? (allScenes ? 'Not needed: every shot is a scene' : allImgs ? `${uniq.length} image${uniq.length === 1 ? '' : 's'}${picks.images ? ', approved' : ': review them'}` : uniq.length ? `${uniq.filter((i) => has(`${f.dir}/${i}`)).length} of ${uniq.length} images` : undefined) : s.detail(f, read);
    // A step this video skips waits for its turn like the others: a tick on it before the story exists reads as a mistake.
    const early = now && (skipped(s.id) || (s.id === 'images' && allScenes));
    const state = done && !early ? 'done' : now ? 'later' : ((now = true), 'now');
    const skip = skipped(s.id) || (s.id === 'images' && allScenes);
    // A code-drawn style (comic) draws its scenes flat: only a channel's own 3D shots are "3D".
    const name = s.id === 'scenes' && (sty.scenes || fmt.scenes) ? 'Scenes' : s.name;
    return {id: s.id, name, kind: s.kind, state, from: STEP_FROM[s.id] ?? [], ...(detail ? {detail} : {}), ...(stale.has(s.id) ? {stale: true} : {}), ...(skip ? {skip} : {})};
  });
};

/** Steps made in an earlier round whose source is open again: they are redone after it. A step that needs nothing from the open ones stays done. */
export const redoAfter = (steps: StepView[], i: number): StepView | undefined => {
  const s = steps[i];
  if (s.state !== 'done' || s.stale || s.skip) return undefined;
  return steps.slice(0, i).find((x) => (x.state !== 'done' || x.stale) && downstreamOf(x.id, {scenes: true}).includes(s.id));
};
