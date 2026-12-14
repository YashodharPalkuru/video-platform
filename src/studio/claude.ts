/**
 * Claude steps: how the studio asks Claude Code to do a creative step in the workspace. Pure functions (tested);
 * the process itself is started by cli/studio-run.ts.
 *
 * Billing: `claude -p` WITHOUT --bare uses the signed-in Claude subscription (Pro/Max), not per-token API billing.
 * But an ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) in the environment wins in -p mode, so the child process gets
 * them removed unless STUDIO_CLAUDE_API_KEY=1. Source: code.claude.com/docs/en/authentication (precedence) and
 * /headless (bare mode needs a key).
 */
import {resultTokens, type Tokens} from '../ledger/claude';
import type {Comment} from './api-types';
import {PACE_RULE} from '../standard/early';
import {SCOPED_STEPS, scopedReviewNote} from './scope';

/** Tools a step may use without asking. Edits stay inside the folders Claude is given (cwd + --add-dir). */
export const CLAUDE_TOOLS = [
  'Read', 'Edit', 'Write', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill', 'TodoWrite',
  'Bash(npx vp *)', 'Bash(vp *)', 'Bash(node_modules/.bin/vp *)', 'Bash(./node_modules/.bin/vp *)', 'Bash(npm run *)', 'Bash(python3 *)', 'Bash(python *)', 'Bash(py *)', 'Bash(node *)',
  'Bash(ls *)', 'Bash(cat *)', 'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'Bash(ffprobe *)',
  // Read-only helpers a worker pipes its own checks through (`vp media check x | head`, `cd videos/x && cat ...`).
  // Without them the 13 Dec qbe-reel Visuals run was refused its own checks 9 times. Owner OK, 13 Dec 2026.
  'Bash(cd *)', 'Bash(grep *)', 'Bash(head *)', 'Bash(tail *)', 'Bash(wc *)', 'Bash(sort *)', 'Bash(uniq *)', 'Bash(echo *)',
];
/** Never: these spend money or leave the machine. */
export const CLAUDE_DENIED = ['Bash(git push*)', 'Bash(git commit*)', 'Bash(*--final*)', 'Bash(*--confirm*)', 'Bash(rm -rf*)', 'Bash(curl *)'];

export type ClaudeStepInput = {
  step: {id: string; name: string; skill?: string; gate: string};
  slug: string; videosDir: string; runId: string;
  comments: Comment[];
  /** Note from the owner's "changes" decision on this step, if any. */
  changesNote?: string;
  /** Free text the owner typed for this run. */
  instruction?: string;
  langs: string[];
  /** How this run calls vp (the studio's own vp, so new checks exist), e.g. `node /…/cli/vp.mjs --channel .`. */
  vp?: string;
  /** The channel's pace limit (standard.pace), told to the Visuals worker before it writes. */
  pace?: {maxBeatGapS: number};
  /** Names of the steps that come after this one: their work is not this step's to do. */
  later?: string[];
  /** The video lead's brief for this run (Autopilot), or its notes (a run the owner started). */
  lead?: {brief?: string; notes?: string};
  /** For an agent without the platform plugin (Codex, Antigravity, Gemini): where to read the skill (src/agents skillByPath). */
  skillRef?: string;
};

export const claudePrompt = (i: ClaudeStepInput) => {
  const dir = `${i.videosDir}/${i.slug}`;
  const open = i.comments.filter((c) => c.status === 'open' && (c.step === i.step.id || (!c.step && !c.scene)));
  const lines = [
    `Run the "${i.step.name}" step of the video workflow for the video "${i.slug}". You are in its channel repo; the video folder is ${dir}/.`,
    i.step.skill ? i.skillRef ?? `Use the ${i.step.skill} skill and follow it, including its "Channel context" step (channel.yaml, playbook/, lessons/).` : '',
    `Languages: ${i.langs.join(', ')}. The owner will check: ${i.step.gate}.`,
    i.changesNote ? `The owner asked for changes on this step: "${i.changesNote}"` : '',
    open.length ? `Open comments from the owner (${dir}/comments.json), address every one:\n${open.map((c) => `- [${c.id}]${c.scene ? ` scene ${c.scene}` : ''}${c.lang ? ` (${c.lang})` : ''}${c.time !== undefined ? ` at ${c.time}s` : ''}: ${c.text}`).join('\n')}` : 'There are no open comments for this step.',
    i.instruction ? `Extra instruction for this run: ${i.instruction}` : '',
    i.lead?.brief ? `Brief from the video lead (the Claude session that keeps this video's decisions; follow it):\n${i.lead.brief}`
      : i.lead?.notes ? `The video lead's notes on this video (decisions to respect):\n${i.lead.notes}` : '',
    [
      'Rules:',
      `- Write outputs in place in ${dir}/ (git keeps history). Keep file names the skill defines.`,
      `- For each comment you addressed, edit ${dir}/comments.json: set "status": "addressed", "reply": one line saying what changed and in which file, "addressedAt": the current ISO time, "run": "${i.runId}". Never set "resolved" and never delete comments.`,
      `- Do not edit ${dir}/approvals.json. Do not run paid voice (--final/--confirm), uploads, git commit or git push.`,
      i.vp ? `- Run vp as: ${i.vp} <command> (for example ${i.vp} validate ${i.slug}). Other spellings may be blocked.` : '',
      i.later?.length ? `- Do only this step. These come later and are not yours to do or wait for: ${i.later.join(', ')}.` : '',
      i.step.id === 'visuals' ? `- Shared kit code (remotion/kit/*, components, registry) renders EVERY video of the channel, and other videos may be in production. Put motion specific to this video in its own file (e.g. remotion/kit/${i.slug}.tsx) or behind new props/components; never change how an existing shared component looks or moves by default. If a shared default must change, describe it in your final message as a proposal for the owner.` : '- Do not edit code (remotion/, src/, kit components). If code needs a fix, describe it in your final message as a proposal for the owner.',
      i.step.id === 'visuals' ? `- Set "meta"."langs" in storyboard.json to exactly [${i.langs.map((l) => `"${l}"`).join(', ')}] (the languages the owner chose for this video, not the channel's whole list) and write narration only for those.` : '',
      i.step.id === 'visuals' ? `- Pace is checked by code the moment you finish, and a storyboard that fails comes straight back: at most ${i.pace?.maxBeatGapS ?? 'the standard\'s'}${i.pace ? ' s' : ' limit'} in any scene without a new visual beat. ${PACE_RULE} Plan the beats while you write each scene (a scene longer than the limit needs a beat inside it), then run ${i.vp ?? 'vp'} pace ${i.slug} and fix every scene it lists before you end. It checks every language of the video (Hindi and Telugu run longer than English), so beats must fit the longest. It is the same check, so passing it means no rerun for pace. A beat must put something new on screen; re-highlighting a label already there, or a list entry with only an \`at\`, is not a beat and is not counted.` : '',
      i.step.id === 'visuals' ? `- When to stop: once ${i.vp ?? 'vp'} pace ${i.slug} and ${i.vp ?? 'vp'} validate ${i.slug} pass, write your report and end. Do not render stills or video and do not build your own pace or render probes: the Stills step measures the picture right after you, and it comes back to you only if that fails. Do not read the platform's source to find how a check works; the checks' own messages are the contract.${i.instruction ? ' This run is a send-back: change what the instruction names and nothing else.' : ''}` : '',
      STEP_READS[i.step.id] ? `- Inputs of this step: ${STEP_READS[i.step.id]} (in ${dir}/), plus what the skill's "Channel context" names. Do not read other videos' folders, ${'out/'} renders or logs, or node_modules: they are not inputs and cost context.` : '',
      '- Files you write that keep notes from earlier rounds (review.md and the like): rewrite them to the current state; drop resolved or stale notes.',
      '- If something needs the owner (a choice, a fact you cannot verify), write it as a question in your final message instead of guessing.',
      `- End with a short report${i.lead ? ' for the video lead' : ''}: files changed, decisions you made and why, comments addressed, questions for the owner.`,
    ].filter(Boolean).join('\n'),
  ];
  return lines.filter(Boolean).join('\n\n');
};

/** Steps whose work is storyboard scenes: a failed review names the scenes, so the fix edits only those. */
export const SCENES_FIELD = (step: string) => (SCOPED_STEPS.includes(step) ? ', "scenes": ["if not approved and the problem is in particular scenes of storyboard.json: their ids, all of them; leave out when it is the whole video"]' : '');

/** What each step is made from: the worker is told to read these and not to wander (input tokens on every run). */
export const STEP_READS: Record<string, string> = {
  topic: 'channel.yaml, playbook/, lessons/, and this video\'s folder',
  research: 'brief.md',
  script: 'brief.md, research.md, claims.json',
  visuals: 'script.md, beats.md, claims.json, and the component list / kit docs the skill names',
  thumbnail: 'script.md (title, hook), brief.md',
  localize: 'storyboard.json, script.md',
  publish: 'script.md, storyboard.json, claims.json',
};

/** Read-only tools for Autopilot's review pass: it judges, it never edits. */
export const REVIEW_TOOLS = ['Read', 'Glob', 'Grep', 'Bash(ls *)', 'Bash(cat *)', 'Bash(ffprobe *)'];
export const REVIEW_DENIED = ['Edit', 'Write', 'NotebookEdit', 'Bash(git *)', ...CLAUDE_DENIED];

/**
 * Autopilot's check of a Claude step: a second, read-only pass that judges the outputs against the step's gate and
 * ends with one JSON line {"approve": true|false, "reason": "...", "fix": "..."} (parsed by flow.ts parseReview).
 */
/** Advisory variety findings (standard.variety.advisory): the reviewer decides whether they hurt this video. */
export const adviceNote = (advice?: string[]) => advice?.length ? `The platform's taste rules flagged these in the storyboard. They are advice, not rules: send the step back for one only if you can see it hurting this video (say where and how); otherwise ignore it and do not mention it:\n${advice.map((a) => `- ${a}`).join('\n')}` : '';

export const reviewPrompt = (i: {step: {id: string; name: string; gate: string; skill?: string}; slug: string; videosDir: string; files: string[]; langs: string[]; later?: string[]; scenes?: string[];
  /** For an agent without the platform plugin: the skill's file to read for its checklist. */
  skillFile?: string; advice?: string[]}) => [
  `You are reviewing the "${i.step.name}" step of the video "${i.slug}" before it moves on, standing in for the owner. You are in its channel repo; the video folder is ${i.videosDir}/${i.slug}/.`,
  `What the owner checks at this step: ${i.step.gate}.`,
  i.step.skill ? `The ${i.step.skill} skill made it${i.skillFile ? ` (${i.skillFile})` : ''}; its quality checklist and the channel's playbook/ and lessons/ are the bar.` : '',
  `Files to read: ${i.files.join(', ') || '(none listed: look in the video folder)'}. Languages: ${i.langs.join(', ')}. Read these and the playbook/lessons pages that apply; nothing else (no other videos, no out/ folder).`,
  i.scenes?.length ? scopedReviewNote(i.scenes) : '',
  adviceNote(i.advice),
  'Be strict about facts, clarity and the channel rules; do not ask for taste changes. Approve when an owner would reasonably approve.',
  i.later?.length ? `Judge only this step's own work. Never require what later steps do (${i.later.join(', ')}): for example a voice or render check is not this step's job.` : '',
  i.step.id === 'visuals' ? 'Visuals does not render the picture: Stills renders every scene right after it and measures framing and pace. Judge the storyboard, plan and style frames that exist; never send Visuals back only because a scene has no rendered frame yet.' : '',
  'A note in the files that only asks the owner a question is fine: do not fail the step for it.',
  'Do not edit any file. Do not ask questions.',
  'End your answer with exactly one line of JSON and nothing after it: {"approve": true or false, "reason": "one sentence the owner reads", "fix": "if not approved: the concrete changes to make, as an instruction to the step"' + SCENES_FIELD(i.step.id) + '}',
].filter(Boolean).join('\n\n');

export type ClaudeArgsInput = {prompt: string; addDirs: string[]; pluginDir?: string; resume?: string; model?: string; promptsFlag: boolean; readOnly?: boolean;
  /** Only what the studio passes: no user settings (their plugins, hooks), no MCP servers from config files (channel.yaml agents.isolate). */
  isolate?: boolean};
export const claudeArgs = (i: ClaudeArgsInput) => [
  '-p', i.prompt,
  '--output-format', 'stream-json', '--verbose',
  '--permission-mode', i.readOnly ? 'default' : 'acceptEdits',
  '--allowedTools', (i.readOnly ? REVIEW_TOOLS : CLAUDE_TOOLS).join(','),
  '--disallowedTools', (i.readOnly ? REVIEW_DENIED : CLAUDE_DENIED).join(','),
  ...(i.promptsFlag ? ['--permission-prompts', 'none'] : []),
  ...i.addDirs.flatMap((d) => ['--add-dir', d]),
  ...(i.pluginDir ? ['--plugin-dir', i.pluginDir] : []),
  ...(i.resume ? ['--resume', i.resume] : []),
  ...(i.model ? ['--model', i.model] : []),
  ...(i.isolate ? ['--setting-sources', 'project,local', '--strict-mcp-config'] : []),
];

/** Environment for the claude process: subscription login, never an inherited API key (unless opted in). */
export const claudeEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
  if (env.STUDIO_CLAUDE_API_KEY === '1') return env;
  const {ANTHROPIC_API_KEY: _a, ANTHROPIC_AUTH_TOKEN: _b, ...rest} = env;
  return rest;
};

/** One line of `--output-format stream-json` -> what the run log shows, plus session/result facts. */
export type StreamEvent = {log?: string; model?: string; session?: string; result?: string; costUsd?: number; tokens?: Tokens; models?: string[]; error?: boolean; contextTokens?: number};
export const readStreamLine = (line: string): StreamEvent => {
  let m: any;
  try { m = JSON.parse(line); } catch { return line.trim() ? {log: line} : {}; }
  if (m.type === 'system' && m.subtype === 'init') return {session: m.session_id, ...(m.model ? {model: String(m.model)} : {}), log: `claude ${m.model ?? ''} · session ${String(m.session_id).slice(0, 8)}${m.plugins?.length ? ` · plugins ${m.plugins.map((p: any) => p.name).join(', ')}` : ''}`};
  if (m.type === 'system' && m.subtype === 'api_retry') return {log: `retrying (${m.error ?? m.error_status}) attempt ${m.attempt}`};
  if (m.type === 'assistant' && m.parent_tool_use_id == null) {
    const out: string[] = [];
    // Context size of this model call: what the next call starts from (the video lead hands over past a limit).
    const u = m.message?.usage;
    const ctx = u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0) : 0;
    for (const b of m.message?.content ?? []) {
      if (b.type === 'text' && b.text.trim()) out.push(b.text.trim());
      if (b.type === 'tool_use') out.push(`→ ${b.name}${toolHint(b.name, b.input)}`);
    }
    return {...(out.length ? {log: out.join('\n')} : {}), ...(ctx ? {contextTokens: ctx} : {})};
  }
  if (m.type === 'result') {
    // Tool calls the run was not allowed to make: shown, so a silent "it never ran the check" is visible.
    const denied = (m.permission_denials ?? []).map((d: any) => `✗ not allowed: ${d.tool_name}${toolHint(d.tool_name, d.tool_input)}`);
    const lines = [...denied, ...(m.is_error ? [`✗ ${m.result ?? m.subtype}`] : [])];
    const used = resultTokens(m);
    return {result: m.result, costUsd: m.total_cost_usd, ...(used ? {tokens: used.tokens, models: used.models} : {}), session: m.session_id, error: !!m.is_error, log: lines.length ? lines.join('\n') : undefined};
  }
  return {};
};
const toolHint = (name: string, input: any) => {
  const v = input?.file_path ?? input?.path ?? input?.command ?? input?.pattern ?? input?.skill ?? input?.query ?? input?.url;
  return v ? ` ${String(v).slice(0, 160)}` : '';
};
