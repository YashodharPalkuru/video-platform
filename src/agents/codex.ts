/**
 * OpenAI Codex CLI, headless: `codex exec --json`. Facts checked 13 Dec 2026 against the source
 * (github.com/openai/codex codex-rs/exec/src/cli.rs, exec_events.rs) and developers.openai.com/codex/noninteractive:
 *   - flags go BEFORE the `resume <id>` subcommand; the prompt is the last positional
 *   - `-s read-only | workspace-write` sandbox (exec defaults to read-only); `--add-dir` = extra writable roots
 *   - `-c approval_policy="never"`: exec cannot ask, so a command the sandbox refuses fails instead of hanging
 *   - `--skip-git-repo-check`: a channel folder need not be a git repo
 *   - `--ignore-user-config`: skip ~/.codex/config.toml (auth still used): the isolation switch
 *   - `-c web_search="live"`: live search (default "cached")
 *   - `-c sandbox_workspace_write.network_access=true`: commands may use the network (npm install for scenes; the lead
 *     check on 21 Dec 2026 saw installs fail without it)
 *   - events: thread.started{thread_id}, item.completed{item{type: agent_message|command_execution|file_change|web_search|...}},
 *     turn.completed{usage{input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens}},
 *     turn.failed{error{message}}, error{message}
 * Auth: `codex login` (ChatGPT plan) or CODEX_API_KEY. An OPENAI_API_KEY/CODEX_API_KEY in the shell is removed from
 * the child unless STUDIO_CODEX_API_KEY=1, like Claude's key (plan login, not per-token billing).
 */
import {zeroTokens} from '../ledger/claude';
import type {Adapter, StreamEvent} from './types';

export const codexArgs = (r: Parameters<Adapter['args']>[0]) => [
  'exec', '--json', '--skip-git-repo-check',
  '-s', r.readOnly ? 'read-only' : 'workspace-write',
  '-c', 'approval_policy="never"',
  ...(r.web ? ['-c', 'web_search="live"'] : []),
  ...(r.network && !r.readOnly ? ['-c', 'sandbox_workspace_write.network_access=true'] : []),
  ...(r.isolate ? ['--ignore-user-config'] : []),
  ...(r.mcp?.args ?? []),
  ...(r.model ? ['-m', r.model] : []),
  ...(r.readOnly ? [] : r.addDirs.flatMap((d) => ['--add-dir', d])),
  ...(r.resume ? ['resume', r.resume] : []),
  r.prompt,
];

/** Codex runs each command as `/bin/zsh -lc '<cmd>'`: the owner (and the chat's step names) see the command itself. */
export const unwrap = (c: string) => {
  const m = /^(?:\S*\/)?(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1\s*$/.exec(c.trim());
  if (!m) return c;
  return m[1] === '"' ? m[2].replace(/\\(["\\$`])/g, '$1') : m[2].replace(/'\\''/g, "'");
};

export const codexParser = () => {
  const tokens = zeroTokens();
  let last: string | undefined;
  const started = new Set<string>();
  return (line: string): StreamEvent => {
    let m: any;
    try { m = JSON.parse(line); } catch { return line.trim() ? {log: line} : {}; }
    if (m.type === 'thread.started') return {session: m.thread_id, log: `codex · thread ${String(m.thread_id).slice(0, 8)}`};
    // A command shows when it starts (a helper or a check can take minutes); its end only when it went wrong.
    if (m.type === 'item.started' && m.item?.type === 'command_execution') started.add(m.item.id);
    if (m.type === 'item.started' && m.item?.type === 'command_execution') return {log: `→ Bash ${unwrap(String(m.item.command)).slice(0, 160)}`};
    if (m.type === 'item.completed' && m.item) {
      const it = m.item;
      if (it.type === 'agent_message') { last = it.text; return it.text?.trim() ? {log: it.text.trim()} : {}; }
      if (it.type === 'command_execution') {
        if (started.has(it.id)) return it.status === 'declined' || it.exit_code ? {log: `✗ ${unwrap(String(it.command)).slice(0, 120)}${it.status === 'declined' ? ' (declined)' : ` (exit ${it.exit_code})`}`} : {};
        return {log: `→ Bash ${unwrap(String(it.command)).slice(0, 160)}${it.status === 'declined' ? ' (declined)' : it.exit_code ? ` (exit ${it.exit_code})` : ''}`};
      }
      if (it.type === 'file_change') return {log: `→ Edit ${(it.changes ?? []).map((c: any) => c.path).join(', ').slice(0, 160)}`};
      if (it.type === 'web_search') return {log: `→ WebSearch ${String(it.query ?? '').slice(0, 160)}`};
      if (it.type === 'mcp_tool_call') return {log: `→ ${it.server ?? 'mcp'}.${it.tool ?? ''}`};
      if (it.type === 'error') return {log: `✗ ${it.message}`};
      return {};
    }
    if (m.type === 'turn.completed' && m.usage) {
      const u = m.usage;
      // input_tokens includes the cached part (OpenAI usage convention): keep them apart like Claude's.
      const cached = u.cached_input_tokens ?? 0;
      tokens.input += Math.max(0, (u.input_tokens ?? 0) - cached);
      tokens.cacheRead += cached;
      tokens.cacheWrite += u.cache_write_input_tokens ?? 0;
      tokens.output += u.output_tokens ?? 0; // reasoning tokens are part of output_tokens
      return {result: last, tokens: {...tokens}, contextTokens: (u.input_tokens ?? 0) + (u.output_tokens ?? 0)};
    }
    if (m.type === 'turn.failed') return {error: true, result: last, log: `✗ ${m.error?.message ?? 'turn failed'}`};
    if (m.type === 'error') return {error: true, log: `✗ ${m.message}`};
    return {};
  };
};

const stripKeys = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
  if (env.STUDIO_CODEX_API_KEY === '1') return env;
  const {OPENAI_API_KEY: _a, CODEX_API_KEY: _b, ...rest} = env;
  return rest;
};

export const codex: Adapter = {
  id: 'codex', label: 'OpenAI Codex', bin: 'codex',
  args: codexArgs, env: stripKeys, parser: codexParser,
  reportsCost: false, skills: 'path',
  login: 'codex login',
  authStatus: {args: ['login', 'status'], signedOut: /not logged in/i},
};
