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

/** Tools a step may use without asking. Edits stay inside the folders Claude is given (cwd + --add-dir). */
export const CLAUDE_TOOLS = [
  'Read', 'Edit', 'Write', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill', 'TodoWrite',
  'Bash(npx vp *)', 'Bash(vp *)', 'Bash(node_modules/.bin/vp *)', 'Bash(./node_modules/.bin/vp *)', 'Bash(npm run *)', 'Bash(python3 *)', 'Bash(python *)', 'Bash(py *)', 'Bash(node *)',
  'Bash(ls *)', 'Bash(cat *)', 'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'Bash(ffprobe *)',
  // Read-only helpers a worker pipes its own checks through (`vp media check x | head`, `cd videos/x && cat ...`).
  // Without them the 13 Dec qbe-reel Visuals run was refused its own checks 9 times. Owner OK, 13 Dec 2026.
  'Bash(cd *)', 'Bash(grep *)', 'Bash(head *)', 'Bash(tail *)', 'Bash(wc *)', 'Bash(sort *)', 'Bash(uniq *)', 'Bash(echo *)',
  // The studio chat's own work (chat-first, 15 Dec 2026): subagents for research and critics, files it arranges, frames it checks.
  'Agent', 'Task', 'Bash(mkdir *)', 'Bash(cp *)', 'Bash(mv *)', 'Bash(ffmpeg *)',
  // Type-check scene code before a render that takes minutes (writes nothing).
  'Bash(npx tsc --noEmit*)',
];
/** Never: these spend money or leave the machine. */
export const CLAUDE_DENIED = ['Bash(git push*)', 'Bash(git commit*)', 'Bash(*--final*)', 'Bash(*--confirm*)', 'Bash(rm -rf*)', 'Bash(curl *)'];

/** Read-only tools for a run that judges and never edits. */
export const REVIEW_TOOLS = ['Read', 'Glob', 'Grep', 'Bash(ls *)', 'Bash(cat *)', 'Bash(ffprobe *)'];
export const REVIEW_DENIED = ['Edit', 'Write', 'NotebookEdit', 'Bash(git *)', ...CLAUDE_DENIED];
/** Read-only plus the web: a run that researches and answers (video ideas), never edits. */
export const RESEARCH_TOOLS = [...REVIEW_TOOLS, 'WebSearch', 'WebFetch'];

export type ClaudeArgsInput = {prompt: string; stdin?: boolean; addDirs: string[]; pluginDir?: string; resume?: string; model?: string; promptsFlag: boolean; readOnly?: boolean;
  /** With readOnly: the web too (WebSearch, WebFetch). */
  research?: boolean;
  /** Only what the studio passes: no user settings (their plugins, hooks), no MCP servers from config files (channel.yaml agents.isolate). */
  isolate?: boolean;
  /** Extra MCP tools (the harness): its flags, and its tools joined to --allowedTools. */
  mcp?: {args: string[]; allowedTools: string[]}};
export const claudeArgs = (i: ClaudeArgsInput) => [
  // stdin: the owner's messages arrive as stream-json lines, so a message sent while Claude works joins the same answer.
  ...(i.stdin ? ['-p', '--input-format', 'stream-json', '--replay-user-messages'] : ['-p', i.prompt]),
  '--output-format', 'stream-json', '--verbose',
  '--permission-mode', i.readOnly ? 'default' : 'acceptEdits',
  '--allowedTools', [...(i.readOnly ? (i.research ? RESEARCH_TOOLS : REVIEW_TOOLS) : CLAUDE_TOOLS), ...(i.mcp?.allowedTools ?? [])].join(','),
  '--disallowedTools', (i.readOnly ? REVIEW_DENIED : CLAUDE_DENIED).join(','),
  ...(i.promptsFlag ? ['--permission-prompts', 'none'] : []),
  ...i.addDirs.flatMap((d) => ['--add-dir', d]),
  ...(i.pluginDir ? ['--plugin-dir', i.pluginDir] : []),
  ...(i.resume ? ['--resume', i.resume] : []),
  ...(i.model ? ['--model', i.model] : []),
  ...(i.isolate ? ['--setting-sources', 'project,local', '--strict-mcp-config'] : []),
  ...(i.mcp?.args ?? []),
];

/** Environment for the claude process: subscription login, never an inherited API key (unless opted in). */
export const claudeEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
  if (env.STUDIO_CLAUDE_API_KEY === '1') return env;
  const {ANTHROPIC_API_KEY: _a, ANTHROPIC_AUTH_TOKEN: _b, ...rest} = env;
  return rest;
};

/** One line of `--output-format stream-json` -> what the run log shows, plus session/result facts. */
export type StreamEvent = {replayed?: string; log?: string; model?: string; session?: string; result?: string; costUsd?: number; tokens?: Tokens; models?: string[]; error?: boolean; contextTokens?: number};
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
  // A message from stdin that Claude has taken in (it answers it in this turn).
  if (m.type === 'user' && m.isReplay && typeof m.uuid === 'string') return {replayed: m.uuid};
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
