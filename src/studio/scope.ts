/**
 * Scoped fixes: a rerun that edits only the scenes a gate (or the review) named, instead of making the whole
 * storyboard again. Three parts, all pure (tested in test/studio-scope.test.ts):
 *   scopeFor      should this send-back be scoped? (named scenes, and few enough of them)
 *   scopedPrompt  what the worker is told: the scenes, the failures, the files to read; no skill run
 *   verifyScope   after the run, in code: which scenes changed, did any narration change
 * A scoped fix of a step Claude's review already passed needs no second review when code can prove the rest is
 * untouched: the gates that failed are measured again, the other scenes and every narration line are byte-identical.
 */
import {createHash} from 'node:crypto';

/** Steps whose work is scenes of storyboard.json (the only ones a scene scope means anything for). */
export const SCOPED_STEPS = ['visuals', 'localize'];
/** Above this share of the video's scenes a "scoped" fix is the whole job: run the step normally. */
export const MAX_SCOPE_SHARE = 0.5;

/** by: what asked for the fix. A gate's failures are measured again by code; a review's need a (scoped) re-check. */
export type Scope = {scenes: string[]; by?: 'gate' | 'review'};
export const scopeFor = (step: string, scenes: string[] | undefined, totalScenes: number): Scope | undefined => {
  if (!SCOPED_STEPS.includes(step) || !scenes?.length || !totalScenes) return undefined;
  const ids = [...new Set(scenes)];
  return ids.length <= Math.max(1, Math.floor(totalScenes * MAX_SCOPE_SHARE)) ? {scenes: ids} : undefined;
};

/** Scene ids a reviewer's "scenes" answer names, kept only when they exist. */
export const knownScenes = (ids: unknown, all: string[]): string[] =>
  Array.isArray(ids) ? [...new Set(ids.map(String))].filter((x) => all.includes(x)) : [];

const h = (v: unknown) => createHash('sha1').update(JSON.stringify(v) ?? '').digest('hex').slice(0, 16);
export type SceneHashes = Record<string, {all: string; narration: string}>;
/** One hash per scene of storyboard.json, and one of its words alone (narration and on-screen text, every language). */
export const sceneHashes = (sb: {scenes?: {id: string; narration?: unknown; text?: unknown}[]} | null | undefined): SceneHashes =>
  Object.fromEntries((sb?.scenes ?? []).map((s) => [s.id, {all: h(s), narration: h([s.narration ?? null, s.text ?? null])}]));

export type ScopeResult = {
  /** Scenes that changed, were added or were removed. */
  changed: string[];
  /** Changed scenes the fix did not name. */
  outside: string[];
  /** Scenes whose words changed: narration or on-screen text, in any language (a Visuals gate fix must not touch them). */
  narration: string[];
  /** Nothing outside the scope changed. */
  kept: boolean;
};
export const verifyScope = (before: SceneHashes, after: SceneHashes, scope: string[]): ScopeResult => {
  const ids = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const changed = ids.filter((id) => before[id]?.all !== after[id]?.all);
  const outside = changed.filter((id) => !scope.includes(id));
  const narration = ids.filter((id) => before[id]?.narration !== after[id]?.narration);
  return {changed, outside, narration, kept: outside.length === 0};
};

export type ScopedPromptInput = {
  step: {id: string; name: string}; slug: string; videosDir: string; scenes: string[]; instruction: string;
  langs: string[]; vp?: string; runId: string;
};
/** The worker's prompt for a scoped fix. Short on purpose: no skill, no channel context pass, named files only. */
export const scopedPrompt = (i: ScopedPromptInput) => {
  const dir = `${i.videosDir}/${i.slug}`;
  const visuals = i.step.id === 'visuals';
  return [
    `Fix ${i.scenes.length} scene${i.scenes.length > 1 ? 's' : ''} of the video "${i.slug}" (${i.step.name} step). This is a scoped fix, not a new run of the step: the rest of the video is done and checked. You are in its channel repo; the video folder is ${dir}/.`,
    `Scenes to change: ${i.scenes.join(', ')}.`,
    `What failed:\n${i.instruction}`,
    [
      'Rules:',
      `- Change only those scenes in ${dir}/storyboard.json, with Edit, in place. Never rewrite the file, reorder scenes or touch another scene: a code check compares every other scene byte for byte after you finish.`,
      visuals ? '- Do not change any narration text.' : `- Change only the ${i.langs.join('/')} narration and text of those scenes; never the base language.`,
      `- Do not run the ${i.step.name} skill, and do not redo ${visuals ? 'the visual plan or the style frames' : 'the review notes for other scenes'}. Do not read other videos.`,
      `- Read only what the fix needs: the named scenes in storyboard.json (search for "id": "<scene>")${visuals ? ', and the props of the components they use (the channel\'s component list or kit source) when you need a prop name' : ', and the base-language lines of those scenes'}.`,
      visuals ? `- If a scene needs motion no existing component gives, put it in this video's own kit file (remotion/kit/${i.slug}.tsx); never change a shared component's default.` : '- Do not edit code.',
      i.vp ? `- Check your work with: ${i.vp} validate ${i.slug}${visuals ? `, ${i.vp} pace ${i.slug} and ${i.vp} variety ${i.slug}` : ''}. Run vp only this way.` : '',
      visuals ? '- When those pass, end. Do not render stills or video, do not build your own probes, and do not read the platform\'s source: the next step measures the picture.' : '',
      `- Do not edit ${dir}/approvals.json. No paid voice (--final/--confirm), uploads, git commit or git push.`,
      `- End with a short report: per scene, what you changed (run ${i.runId}). If a named scene cannot be fixed without changing others, say so instead of doing it.`,
    ].filter(Boolean).join('\n'),
  ].join('\n\n');
};

/** Added to a review of a step after a scoped fix: judge the named scenes, the rest already passed. */
export const scopedReviewNote = (scenes: string[]) =>
  `This is a re-check after a scoped fix. Only these scenes of storyboard.json changed (verified in code): ${scenes.join(', ')}. Everything else already passed this check: read and judge only those scenes, and approve unless one of them breaks the bar.`;
