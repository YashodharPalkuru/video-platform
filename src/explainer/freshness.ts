/**
 * What a late change does to the steps after it. One rule per line of FRESH_RULES: to teach the studio a new
 * dependency, add a rule; nothing else has to change (the rail, `vp explainer status` and the lead read the result).
 *   redo   the step's result no longer matches what it was made from: it is the step to do again
 *   check  it may still be fine, someone has to look: fix it, or keep it (`vp explainer keep <slug> <step>`)
 * Browser-safe: the caller passes `has`, `read` and `age`.
 */
import type {ExplainerFiles} from './files';
import type {Shot} from './shots';

export type Has = (path: string) => boolean;
/** The video's small files the rail reads, by their key in ExplainerFiles. */
export const RAIL_FILES = ['picks', 'facts', 'shots', 'cuts', 'voiceJson', 'music', 'auditLoop', 'format', 'style', 'look', 'checked', 'scenesMade', 'imagesMade'] as const;
export type RailFile = (typeof RAIL_FILES)[number];
export type Read = (key: RailFile) => string | undefined;
/** When a file last changed (ms), 0 when missing. */
export type Age = (path: string) => number;
export type Level = 'redo' | 'check';
export type Fresh = {level: Level; why: string};

/** A short fingerprint of a text (FNV-1a). */
export const fingerprint = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${text.length}-${h.toString(16)}`;
};
type Look = {prompt?: string; style?: string; reveal?: string};
/** What a rendered scene was made from, besides the voice timing: stored in scenes/made.json when it is rendered. */
export const sceneKey = (shot: Pick<Shot, 'style' | 'library'>, baseStyle?: string) => fingerprint(JSON.stringify([shot.style ?? baseStyle ?? '', shot.library ?? null]));
/** What a shot image was painted from: stored in images/made.json when it is painted. */
export const imageKey = (shot: Pick<Shot, 'picture' | 'refs' | 'reveal'>, image: string, look: Look) =>
  fingerprint(JSON.stringify([look.prompt ?? '', (image === shot.reveal?.image ? look.reveal ?? look.style : look.style) ?? '', shot.picture ?? '', shot.refs ?? []]));

const parse = <T>(s: string | undefined, none: T): T => { try { return (JSON.parse(s ?? '') as T) ?? none; } catch { return none; } };
/** Files written together land within a second of each other. */
const SLACK = 1000;

/** One video's files, read once, with the questions the rules ask. */
export const factsOf = (f: ExplainerFiles, has: Has, read: Read, age: Age = () => 0) => {
  const shots = parse<{shots?: Shot[]}>(read('shots'), {}).shots ?? [];
  const t = (p: string) => (has(p) ? age(p) : 0);
  const picks = parse<Record<string, {at?: string; skipped?: boolean}>>(read('picks'), {});
  const kept = parse<Record<string, string>>(read('checked'), {});
  const final = t(f.video);
  const images = [...new Set(shots.flatMap((s) => [s.image, s.reveal?.image]).filter((x): x is string => !!x && x !== 'grid' && !x.startsWith('#')))];
  const scenes = shots.filter((s) => s.scene && has(`${f.dir}/scenes/${s.scene}`));
  return {
    f, has, shots, picks, images, scenes, final,
    look: parse<Look>(read('look'), {}), style: parse<{id?: string}>(read('style'), {}).id,
    voice: parse<{script?: string; chars?: number}>(read('voiceJson'), {}),
    scenesMade: parse<Record<string, string>>(read('scenesMade'), {}), imagesMade: parse<Record<string, string>>(read('imagesMade'), {}),
    auditing: ['auditing', 'fixing'].includes(parse<{phase?: string}>(read('auditLoop'), {}).phase ?? ''),
    published: has(f.record), time: t,
    built: Math.max(final, t(f.draft)),
    /** `source` changed after `made` was written (or after someone looked and kept `step`). */
    after: (source: string, made: string, step?: string) => t(source) > 0 && t(made) > 0 && t(source) > Math.max(t(made), step ? Date.parse(kept[step] ?? '') || 0 : 0) + SLACK,
    since: (at: number, step?: string) => at > 0 && step !== undefined && at <= (Date.parse(kept[step] ?? '') || 0) + SLACK,
  };
};
export type VideoFacts = ReturnType<typeof factsOf>;

export type FreshRule = {step: string; level: Level; why: string; /** `redo`: the steps already found out of date. */ when: (v: VideoFacts, redo: ReadonlySet<string>) => boolean};
/** In rail order: a later rule sees which earlier steps are to be redone. */
export const FRESH_RULES: FreshRule[] = [
  {step: 'facts', level: 'check', why: 'The topic changed after the facts', when: (v) => v.after(v.f.brief, v.f.facts, 'facts')},
  {step: 'hook', level: 'check', why: 'The facts changed after the hook', when: (v) => !v.has(v.f.story) && v.after(v.f.facts, v.f.hook, 'hook')},
  {step: 'story', level: 'check', why: 'The hook changed after the story', when: (v) => v.after(v.f.hook, v.f.story, 'story')},
  {step: 'story', level: 'check', why: 'The facts changed after the story', when: (v) => v.after(v.f.facts, v.f.story, 'story')},
  {step: 'story', level: 'check', why: 'The format changed after the story', when: (v) => v.after(v.f.format, v.f.story, 'story')},
  {step: 'shots', level: 'redo', why: 'The story changed: redo the shots', when: (v) => v.after(v.f.story, v.f.shots)},
  {step: 'shots', level: 'check', why: 'The style changed after the shots', when: (v) => v.after(v.f.style, v.f.shots, 'shots')},
  {step: 'shots', level: 'check', why: 'The format changed after the shots', when: (v) => v.after(v.f.format, v.f.shots, 'shots')},
  {step: 'voice', level: 'redo', why: 'The script changed: make the voice again', when: (v, redo) => {
    if (!v.has(v.f.voice)) return false;
    if (redo.has('shots')) return true;
    if (!v.shots.length) return false;
    const text = v.shots.map((x) => x.line.trim()).join(' ');
    return v.voice.script ? v.voice.script !== fingerprint(text) : v.voice.chars !== undefined && v.voice.chars !== text.length;
  }},
  {step: 'look', level: 'check', why: 'The style changed after the look', when: (v) => v.after(v.f.style, v.f.look, 'look')},
  // Only images and scenes with a record of what they were made from: older videos have none, and say nothing.
  {step: 'images', level: 'check', why: 'The look or a shot changed after its image was painted', when: (v) => v.shots.some((s) => [s.image, s.reveal?.image].some((i) =>
    !!i && !!v.imagesMade[i] && v.has(`${v.f.dir}/${i}`) && !v.since(Math.max(v.time(v.f.look), v.time(v.f.shots)), 'images') && !v.shots.some((x) => [x.image, x.reveal?.image].includes(i) && v.imagesMade[i] === imageKey(x, i, v.look))))},
  {step: 'scenes', level: 'redo', why: 'The voice changed: render the scenes again', when: (v) => v.scenes.some((s) => v.after(v.f.times, `${v.f.dir}/scenes/${s.scene}`))},
  {step: 'scenes', level: 'redo', why: 'A shot or the style changed: render its scene again', when: (v) => v.scenes.some((s) => !!v.scenesMade[s.scene!] && v.scenesMade[s.scene!] !== sceneKey(s, v.style))},
  {step: 'build', level: 'redo', why: 'Changed since the last build: build again', when: (v, redo) => v.built > 0 && (redo.has('voice') || redo.has('scenes')
    || [v.f.voice, v.f.shots, v.f.look, v.f.music, v.f.overlays, v.f.host, ...v.images.map((i) => `${v.f.dir}/${i}`), ...v.scenes.map((s) => `${v.f.dir}/scenes/${s.scene}`)].some((p) => v.time(p) > v.built + SLACK))},
  {step: 'review', level: 'redo', why: 'Built again after you approved it: watch it once more', when: (v) => reviewIsOld(v) && !v.auditing && !v.published},
  {step: 'publish', level: 'check', why: 'Built again after the title and description were written', when: (v) => !v.published && v.after(v.f.video, v.f.pack, 'publish')},
  {step: 'shorts', level: 'check', why: 'Built again after the Shorts were cut', when: (v) => !v.published && v.after(v.f.video, v.f.cuts, 'shorts')},
];
/** The owner approved an earlier build than the final video there is now. */
export const reviewIsOld = (v: Pick<VideoFacts, 'picks' | 'final'>) => { const at = Date.parse(v.picks.review?.at ?? ''); return at > 0 && v.final > at + SLACK; };

/** Each step that is out of date or worth a look, and why. A redo wins over a check; the first reason is the one shown. */
export const freshness = (v: VideoFacts, rules: FreshRule[] = FRESH_RULES): Map<string, Fresh> => {
  const out = new Map<string, Fresh>(), redo = new Set<string>();
  for (const r of rules) {
    const have = out.get(r.step);
    if (have && (have.level === 'redo' || r.level === 'check')) continue;
    if (!r.when(v, redo)) continue;
    out.set(r.step, {level: r.level, why: r.why});
    if (r.level === 'redo') redo.add(r.step);
  }
  return out;
};
