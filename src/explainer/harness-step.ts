/**
 * The harness (channel.yaml explainer.harness): the steps below run through the harness (packages/harness) on the video's
 * lead instead of inside the lead's chat. Pure parts here (tested); the command is cli/harness-step.ts.
 */
import {parseModelRef} from '../agents/types';
import type {ExplainerFiles} from './files';

export const HARNESS_STEPS = ['topic', 'facts', 'story', 'shots', 'look', 'scenes', 'review', 'publish', 'shorts'] as const;
export type HarnessStep = (typeof HARNESS_STEPS)[number];
export const isHarnessStep = (x: unknown): x is HarnessStep => HARNESS_STEPS.includes(x as HarnessStep);
/** What each step leaves for the lead, and what the lead does with it: the harness writes options, never the picked file. */
export const HARNESS_OUTPUT: Record<HarnessStep, {files: string; then: string; when?: string}> = {
  topic: {files: 'topic-drafts.md and notes.md', then: 'offer the 3 topics; write brief.md only from the pick', when: 'only when the owner wants topic ideas, not when they gave the topic'},
  facts: {files: 'facts.md', then: 'check it'},
  story: {files: 'story-drafts.md and notes.md', then: 'offer the scripts; write story.md only from the pick'},
  shots: {files: 'shots-drafts.json and notes.md', then: 'offer the shot lists; write shots.json only from the pick, then run the shot check'},
  look: {files: 'look-drafts.json and notes.md', then: 'paint each look\'s prompt and offer the pictures', when: 'only when the rail has the Look step for this video'},
  scenes: {files: 'scenes-drafts.md', then: 'build the scenes from the plan', when: 'before you write or change scene code for this video, once'},
  review: {files: 'review-drafts.md', then: 'show the video and offer its fixes and "approve as is"', when: 'after each final build, before the review card'},
  publish: {files: 'publish-drafts.md and notes.md', then: 'offer its titles, paint its thumbnail prompts, write publish/pack.md from the pick and show the publish card'},
  shorts: {files: 'shorts-drafts.json and notes.md', then: 'write shorts/cuts.json from its cuts (set each focus or frame from the pictures) and cut them with a run block shorts'},
};
/** What a step works from, in the order the pipeline makes it. A list inside means any one of them will do. */
const HARNESS_NEEDS: Record<HarnessStep, [step: string, files: (keyof ExplainerFiles)[]][]> = {
  topic: [],
  facts: [['topic', ['brief']]],
  story: [['topic', ['brief']], ['facts', ['facts']]],
  shots: [['story', ['story']]],
  look: [['shots', ['shots']]],
  scenes: [['shots', ['shots']], ['voice', ['times']]],
  review: [['shots', ['shots']], ['build', ['video', 'draft']]],
  publish: [['story', ['story']], ['build', ['video', 'draft']]],
  shorts: [['shots', ['shots']], ['voice', ['times']], ['build', ['video', 'draft']]],
};
/** The earlier steps a harness step still waits for (rail ids); skip: steps this video's style or format leaves out. */
export const missingBefore = (step: HarnessStep, f: ExplainerFiles, has: (p: string) => boolean, skip: readonly string[] = []) =>
  HARNESS_NEEDS[step].filter(([id, files]) => !skip.includes(id) && !files.some((k) => has(f[k] as string)))
    .map(([id, files]) => ({step: id, file: f[files[0]] as string}));

const ENGINES = ['claude', 'codex', 'agy'] as const;

/** The harness command as argv: a list as given, a string split on spaces. */
export const harnessCmd = (cmd: string | string[]) => (Array.isArray(cmd) ? cmd : cmd.trim().split(/\s+/));

/** The video's lead (a model ref such as opus, codex:gpt-6.2, agy) → the harness engine and model. */
export const leadEngine = (lead: string): {engine: (typeof ENGINES)[number]; model?: string} => {
  const r = parseModelRef(lead);
  if (!(ENGINES as readonly string[]).includes(r.agent)) throw new Error(`the harness runs claude, codex or agy; this video's lead is ${lead}`);
  return {engine: r.agent as (typeof ENGINES)[number], ...(r.model ? {model: r.model} : {})};
};

/** argv for `harness run`: the owner picks (the harness writes the options and stops). */
export const harnessArgv = (o: {cmd: string | string[]; step: HarnessStep; slug: string; lead: string; channel: string; vp: string; note?: string}) => {
  const e = leadEngine(o.lead);
  return [...harnessCmd(o.cmd), 'run', o.step, o.slug, '--engine', e.engine, ...(e.model ? ['--model', e.model] : []), '--picks', 'owner', '--channel', o.channel, '--vp', o.vp, ...(o.note ? ['--note', o.note] : [])];
};

/** The lead's rule when the trial is on: it hands these steps to the studio and then shows what came back. */
export const harnessRule = (steps: readonly string[]) => {
  const on = HARNESS_STEPS.filter((s) => steps.includes(s));
  if (!on.length) return '';
  return `The ${on.join(', ')} step${on.length > 1 ? 's run' : ' runs'} through the harness, not in this chat. When the skill reaches ${on.length > 1 ? 'one of them' : 'it'}, do not do it yourself: end your message with a run block {"tool": "harness", "only": "<step>"} (${on.join(' | ')}). When the owner asked for something in particular, or for a redo with changes, add their words as "note" in the block: the step sees nothing else of this chat. When the studio says it ended, read what it wrote, check it, and carry on as the skill says, options as a pick with the recommended one marked:\n${on.map((s) => { const o = HARNESS_OUTPUT[s]; return `- ${s}${o.when ? ` (${o.when})` : ''}: ${o.files}; ${o.then}.`; }).join('\n')}\nIf the run failed, say so in one line and do the step yourself.`;
};

/** The lead's rule when it has the harness tools (explainer.harness.lead). */
export const HARNESS_TOOLS_RULE = 'You also have the harness tools (MCP server "vp"): use them for vp work where one fits, instead of running vp in a shell: video_status, video_read and video_write, video_check, shot_cards and shot_card, style_list and style_suggest, library_scenes, voices_list, helper, qa, and vp_run for any other vp command. Read the video files with video_read rather than shell commands. Read channel_lessons at the start, memory_recall before a pick, and memory_propose a lesson when the owner teaches one. Every call is traced. Long steps stay run blocks to the studio; a long command no run block covers (vp master, a build with --no-end-card) goes through job_start, which the studio runs when your message ends (not in the same message as a run block). Paid or outward steps stay the owner\'s click.';
/** The studio job that runs what the lead queued with job_start: only this video's jobs, only on this computer. */
export const QUEUED_LABEL = 'Queued jobs';
export const queuedArgs = (slug: string) => ['harness', 'jobs', 'work', '--once', '--machine', 'mac', '--slug', slug];
/** Did the lead queue a job after the last time its queue ran? trace: the lead's trace.jsonl. */
export const hasQueued = (trace: string, lastRun?: string) => trace.split('\n').some((l) => {
  if (!l.includes('"job_start"')) return false;
  try { const e = JSON.parse(l); return e.t === 'tool' && e.tool === 'job_start' && e.ok === true && e.args?.where !== 'cloud' && (!lastRun || e.at > lastRun); } catch { return false; }
});

/** The harness's environment for this channel: its store (local = the harness's own default in the channel folder). */
export const harnessEnv = (h: {store?: string}): Record<string, string> => (h.store && h.store !== 'local' ? {HARNESS_STORE: h.store} : {});
