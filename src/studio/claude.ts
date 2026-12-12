/**
 * Claude steps: how the studio asks Claude Code to do a creative step in the workspace. Pure functions (tested);
 * the process itself is started by cli/studio-run.ts.
 *
 * Billing: `claude -p` WITHOUT --bare uses the signed-in Claude subscription (Pro/Max), not per-token API billing.
 * But an ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN) in the environment wins in -p mode, so the child process gets
 * them removed unless STUDIO_CLAUDE_API_KEY=1. Source: code.claude.com/docs/en/authentication (precedence) and
 * /headless (bare mode needs a key).
 */
import type {Comment} from './api-types';

/** Tools a step may use without asking. Edits stay inside the folders Claude is given (cwd + --add-dir). */
export const CLAUDE_TOOLS = [
  'Read', 'Edit', 'Write', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill', 'TodoWrite',
  'Bash(npx vp *)', 'Bash(vp *)', 'Bash(npm run *)', 'Bash(python3 *)', 'Bash(node *)',
  'Bash(ls *)', 'Bash(cat *)', 'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'Bash(ffprobe *)',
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
};

export const claudePrompt = (i: ClaudeStepInput) => {
  const dir = `${i.videosDir}/${i.slug}`;
  const open = i.comments.filter((c) => c.status === 'open' && (c.step === i.step.id || (!c.step && !c.scene)));
  const lines = [
    `Run the "${i.step.name}" step of the video workflow for the video "${i.slug}". You are in its channel repo; the video folder is ${dir}/.`,
    i.step.skill ? `Use the ${i.step.skill} skill and follow it, including its "Channel context" step (channel.yaml, playbook/, lessons/).` : '',
    `Languages: ${i.langs.join(', ')}. The owner will check: ${i.step.gate}.`,
    i.changesNote ? `The owner asked for changes on this step: "${i.changesNote}"` : '',
    open.length ? `Open comments from the owner (${dir}/comments.json), address every one:\n${open.map((c) => `- [${c.id}]${c.scene ? ` scene ${c.scene}` : ''}${c.lang ? ` (${c.lang})` : ''}${c.time !== undefined ? ` at ${c.time}s` : ''}: ${c.text}`).join('\n')}` : 'There are no open comments for this step.',
    i.instruction ? `Extra instruction for this run: ${i.instruction}` : '',
    [
      'Rules:',
      `- Write outputs in place in ${dir}/ (git keeps history). Keep file names the skill defines.`,
      `- For each comment you addressed, edit ${dir}/comments.json: set "status": "addressed", "reply": one line saying what changed and in which file, "addressedAt": the current ISO time, "run": "${i.runId}". Never set "resolved" and never delete comments.`,
      `- Do not edit ${dir}/approvals.json. Do not run paid voice (--final/--confirm), uploads, git commit or git push.`,
      '- If something needs the owner (a choice, a fact you cannot verify), write it as a question in your final message instead of guessing.',
      '- End with a short summary: files changed, comments addressed, questions for the owner.',
    ].join('\n'),
  ];
  return lines.filter(Boolean).join('\n\n');
};

export type ClaudeArgsInput = {prompt: string; addDirs: string[]; pluginDir?: string; resume?: string; model?: string; promptsFlag: boolean};
export const claudeArgs = (i: ClaudeArgsInput) => [
  '-p', i.prompt,
  '--output-format', 'stream-json', '--verbose',
  '--permission-mode', 'acceptEdits',
  '--allowedTools', CLAUDE_TOOLS.join(','),
  '--disallowedTools', CLAUDE_DENIED.join(','),
  ...(i.promptsFlag ? ['--permission-prompts', 'none'] : []),
  ...i.addDirs.flatMap((d) => ['--add-dir', d]),
  ...(i.pluginDir ? ['--plugin-dir', i.pluginDir] : []),
  ...(i.resume ? ['--resume', i.resume] : []),
  ...(i.model ? ['--model', i.model] : []),
];

/** Environment for the claude process: subscription login, never an inherited API key (unless opted in). */
export const claudeEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
  if (env.STUDIO_CLAUDE_API_KEY === '1') return env;
  const {ANTHROPIC_API_KEY: _a, ANTHROPIC_AUTH_TOKEN: _b, ...rest} = env;
  return rest;
};

/** One line of `--output-format stream-json` -> what the run log shows, plus session/result facts. */
export type StreamEvent = {log?: string; session?: string; result?: string; costUsd?: number; error?: boolean};
export const readStreamLine = (line: string): StreamEvent => {
  let m: any;
  try { m = JSON.parse(line); } catch { return line.trim() ? {log: line} : {}; }
  if (m.type === 'system' && m.subtype === 'init') return {session: m.session_id, log: `claude ${m.model ?? ''} · session ${String(m.session_id).slice(0, 8)}${m.plugins?.length ? ` · plugins ${m.plugins.map((p: any) => p.name).join(', ')}` : ''}`};
  if (m.type === 'system' && m.subtype === 'api_retry') return {log: `retrying (${m.error ?? m.error_status}) attempt ${m.attempt}`};
  if (m.type === 'assistant' && m.parent_tool_use_id == null) {
    const out: string[] = [];
    for (const b of m.message?.content ?? []) {
      if (b.type === 'text' && b.text.trim()) out.push(b.text.trim());
      if (b.type === 'tool_use') out.push(`→ ${b.name}${toolHint(b.name, b.input)}`);
    }
    return out.length ? {log: out.join('\n')} : {};
  }
  if (m.type === 'result') return {result: m.result, costUsd: m.total_cost_usd, session: m.session_id, error: !!m.is_error, log: m.is_error ? `✗ ${m.result ?? m.subtype}` : undefined};
  return {};
};
const toolHint = (name: string, input: any) => {
  const v = input?.file_path ?? input?.path ?? input?.command ?? input?.pattern ?? input?.skill ?? input?.query ?? input?.url;
  return v ? ` ${String(v).slice(0, 160)}` : '';
};
