/**
 * The harness (channel.yaml explainer.harness): the steps below run through the harness (packages/harness) on the video's
 * lead instead of inside the lead's chat. Pure parts here (tested); the command is cli/harness-step.ts.
 */
import {parseModelRef} from '../agents/types';

export const HARNESS_STEPS = ['facts', 'story', 'shots', 'publish', 'shorts'] as const;
export type HarnessStep = (typeof HARNESS_STEPS)[number];
export const isHarnessStep = (x: unknown): x is HarnessStep => HARNESS_STEPS.includes(x as HarnessStep);
/** What each step leaves for the lead to show: the harness writes options, never the picked file. */
export const HARNESS_OUTPUT: Record<HarnessStep, string> = {
  facts: 'facts.md',
  story: 'story-drafts.md and notes.md',
  shots: 'shots-drafts.json and notes.md',
  publish: 'publish-drafts.md and notes.md',
  shorts: 'shorts-drafts.json and notes.md',
};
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
export const harnessArgv = (o: {cmd: string | string[]; step: HarnessStep; slug: string; lead: string; channel: string; vp: string}) => {
  const e = leadEngine(o.lead);
  return [...harnessCmd(o.cmd), 'run', o.step, o.slug, '--engine', e.engine, ...(e.model ? ['--model', e.model] : []), '--picks', 'owner', '--channel', o.channel, '--vp', o.vp];
};

/** The lead's rule when the trial is on: it hands these steps to the studio and then shows what came back. */
export const harnessRule = (steps: readonly string[]) => {
  const on = HARNESS_STEPS.filter((s) => steps.includes(s));
  if (!on.length) return '';
  return `The ${on.join(', ')} step${on.length > 1 ? 's run' : ' runs'} through the harness, not in this chat. When the skill reaches ${on.length > 1 ? 'one of them' : 'it'}, do not do it yourself: end your message with a run block {"tool": "harness", "only": "<step>"} (${on.join(' | ')}). When the studio says it ended, read what it wrote (${on.map((s) => `${s}: ${HARNESS_OUTPUT[s]}`).join('; ')}), check it, and carry on as the skill says: for story and shots show the options as a pick with the recommended one marked; write story.md or shots.json only from the owner's pick, then run the shot check on shots.json; for publish offer its titles, paint its thumbnail prompts, write publish/pack.md from the pick and show the publish card; for shorts write shorts/cuts.json from its cuts (set each focus or frame from the pictures) and cut them with a run block shorts. If the run failed, say so in one line and do the step yourself.`;
};

/** The lead's rule when it has the harness tools (explainer.harness.lead). */
export const HARNESS_TOOLS_RULE = 'You also have the harness tools (MCP server "vp"): use them for vp work where one fits, instead of running vp in a shell: video_status, video_read and video_write, video_check, shot_cards and shot_card, style_list and style_suggest, library_scenes, voices_list, helper, qa, and vp_run for any other vp command. Read the video files with video_read rather than shell commands. Read channel_lessons at the start, memory_recall before a pick, and memory_propose a lesson when the owner teaches one. Every call is traced. Long steps stay run blocks to the studio, and paid or outward steps stay the owner\'s click.';

/** The harness's environment for this channel: its store (local = the harness's own default in the channel folder). */
export const harnessEnv = (h: {store?: string}): Record<string, string> => (h.store && h.store !== 'local' ? {HARNESS_STORE: h.store} : {});
