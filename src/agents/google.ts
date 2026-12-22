/**
 * Google's coding agents. Since 18 Jun 2026 Gemini CLI serves only paid Gemini API keys and Code Assist
 * Standard/Enterprise; Google AI Pro/Ultra accounts use Antigravity CLI (developers.googleblog.com,
 * "Transitioning Gemini CLI to Antigravity CLI", 19 May 2026).
 *
 * agy (Antigravity CLI), headless facts from antigravity.google/docs/cli/headless + /cli/reference (13 Dec 2026):
 *   -p <prompt> --output-format stream-json; --model; --add-dir (repeat); --conversation <id>; --mode accept-edits|plan
 *   events {event: init | step_update | result}; step_update{conversation_id, state ACTIVE|DONE, step_type, tool_name, text_delta, usage}
 *   result{conversation_id, status, response, error, usage{input_tokens, output_tokens, thinking_tokens, cache_read_tokens, total_tokens}}
 *   Tools that need approval are soft-denied in headless runs (exit 0, empty response, result.denied_actions): commands
 *   must be allowed. 1.6.1 takes them per run with --settings '{"permissions":{"allow":[...]}}' (checked on the Mac,
 *   21 Dec 2026), so nothing is written to ~/.gemini/antigravity-cli/settings.json.
 *   1.6.1 nests events: {event, conversation_id, <event>: {...}}; step states ACTIVE | DONE | ERROR (error{type, message});
 *   tool inputs in tool_info.parameters (CommandLine, Path); result.status SUCCESS | ERROR; result usage is per conversation.
 *   Known bug (github.com/google-antigravity/antigravity-cli/issues/76): -p can print nothing when stdin is a pipe;
 *   the executor gives every agent a closed stdin.
 *
 * gemini (Gemini CLI), from geminicli.com/docs/cli/headless, packages/core/src/output/types.ts and `gemini --help` (0.73.0):
 *   -p <prompt> -o stream-json; -m; --approval-mode default|auto_edit|yolo|plan (plan = read-only);
 *   --skip-trust (else an untrusted folder silently drops auto_edit to default); --include-directories a,b; --resume <id>
 *   events {type: init{session_id, model} | message{role, content, delta} | tool_use{tool_name, parameters} |
 *   tool_result{status, error} | error{severity, message} | result{status, error, stats{input_tokens, output_tokens, cached, input}}}
 */
import {zeroTokens} from '../ledger/claude';
import type {Adapter, AgentRun, StreamEvent} from './types';

const hint = (x: any) => {
  const v = x?.file_path ?? x?.path ?? x?.absolute_path ?? x?.command ?? x?.pattern ?? x?.query ?? x?.url ?? x?.target
    ?? x?.CommandLine ?? x?.Path ?? x?.AbsolutePath ?? x?.TargetFile ?? x?.Query ?? x?.Url ?? x?.Pattern;
  return v ? ` ${String(v).slice(0, 160)}` : '';
};

/** agy tool names in the studio's (Claude's) words, so the chat shows "Running vp…" / "Reading a.md" for any agent. */
const AGY_TOOLS: Record<string, string> = {
  run_command: 'Bash', read_file: 'Read', view_file: 'Read', list_dir: 'Read', write_file: 'Write', write_to_file: 'Write',
  edit_file: 'Edit', replace_file_content: 'Edit', multi_replace_file_content: 'Edit', replace: 'Edit',
  search_web: 'WebSearch', web_search: 'WebSearch', google_search: 'WebSearch', read_url_content: 'WebFetch', web_fetch: 'WebFetch',
  grep_search: 'Grep', find_by_name: 'Glob', glob: 'Glob', invoke_subagent: 'Agent',
};

/**
 * Rules for agy's permissions.allow so a headless step can run vp, node and harmless shell commands. Passed per run
 * with --settings (nothing is saved on the computer); a combined command (a && b) passes only when every part matches.
 * Paid or outward vp commands are stopped by vp itself in an agent run (VP_AGENT_RUN), not by this list.
 */
export const AGY_ALLOW = [
  'command(regex:^(npx )?vp .*)', 'command(regex:^node .*vp\\.mjs.*)', 'command(regex:^npm run .*)', 'command(regex:^python3 [\\s\\S]*)',
  // A one-line node script reads or writes JSON, as python3 does; [\s\S] lets it span lines.
  'command(regex:^node (-e|-p|--eval|--print) [\\s\\S]*)',
  'command(ffprobe)', 'command(ls)', 'command(cat)', 'command(head)', 'command(tail)', 'command(wc)', 'command(grep)', 'command(find)',
  'command(rg)', 'command(jq)', 'command(sort)', 'command(uniq)', 'command(cut)', 'command(diff)',
  'command(echo)', 'command(printf)', 'command(pwd)', 'command(mkdir)', 'command(cd)', 'command(test)', 'command(stat)',
  'command(regex:^git (status|diff|log).*)', 'command(regex:^npx tsc( .*)?$)',
];

export const agyArgs = (r: AgentRun) => [
  '-p', r.prompt, '--output-format', 'stream-json',
  '--mode', r.readOnly ? 'plan' : 'accept-edits',
  ...(r.model ? ['--model', r.model] : []),
  ...r.addDirs.flatMap((d) => ['--add-dir', d]),
  ...(r.resume ? ['--conversation', r.resume] : []),
  ...(r.mcp?.args ?? []),
  '--settings', JSON.stringify({permissions: {allow: [...AGY_ALLOW, ...(r.mcp?.allow ?? [])]}}),
];

/** agy usage -> Tokens. Whether input_tokens includes the cached part is not documented: total_tokens tells. */
export const agyTokens = (u: any) => {
  const t = zeroTokens();
  if (!u) return t;
  const inp = u.input_tokens ?? 0, out = (u.output_tokens ?? 0) + (u.thinking_tokens ?? 0), cache = u.cache_read_tokens ?? 0;
  const inclusive = u.total_tokens !== undefined && u.total_tokens < inp + out + cache;
  t.input = inclusive ? Math.max(0, inp - cache) : inp; t.cacheRead = cache; t.output = out;
  return t;
};

/**
 * agy 1.6.1 nests each event under a key named after it ({"event":"result","result":{...}}); earlier builds put the
 * fields at the top. Both read the same.
 */
const agyEvent = (m: any) => {
  const inner = m && typeof m.event === 'string' ? m[m.event] : undefined;
  return inner && typeof inner === 'object' && !Array.isArray(inner) ? {...m, ...inner, event: m.event} : m;
};

export const agyParser = () => {
  let text = '';
  // The result's usage counts the whole conversation on a resumed run: this run's tokens are its steps' usage.
  const own = zeroTokens(); let stepsCounted = false;
  // The last command a tool step tried: named when agy says a command was auto-denied but lists no denied_actions.
  let lastCommand = '';
  return (line: string): StreamEvent => {
    let m: any;
    try { m = agyEvent(JSON.parse(line)); } catch { return line.trim() ? {log: line} : {}; }
    const session = m.conversation_id ? {session: m.conversation_id as string} : {};
    if (m.event === 'init') return {...session, ...(typeof m.model === 'string' ? {model: m.model} : {}), log: `antigravity${m.model ? ` ${m.model}` : ''}${m.permission_mode ? ` · ${m.permission_mode}` : ''}`};
    if (m.event === 'step_update') {
      if (m.text_delta) text += m.text_delta;
      if (m.usage && m.state !== 'ACTIVE') { const t = agyTokens(m.usage); own.input += t.input; own.cacheRead += t.cacheRead; own.output += t.output; stepsCounted = true; }
      if (m.state === 'ACTIVE') {
        // A tool starts: show it now (the owner sees what runs, not only what finished).
        if (m.step_type === 'tool' && m.tool_name) {
          const params = m.tool_info?.parameters ?? m.tool_info?.input ?? {};
          if (m.tool_name === 'run_command' && typeof params.CommandLine === 'string') lastCommand = params.CommandLine.slice(0, 160);
          const t = text.trim(); text = '';
          return {...session, log: [t, `→ ${AGY_TOOLS[m.tool_name] ?? m.tool_name}${hint(m.tool_info?.parameters ?? m.tool_info?.input ?? m.tool_info)}`].filter(Boolean).join('\n')};
        }
        return session;
      }
      const out: string[] = [];
      if (text.trim()) { out.push(text.trim()); text = ''; }
      if (m.state === 'ERROR') out.push(`✗ ${m.tool_name ? `${AGY_TOOLS[m.tool_name] ?? m.tool_name}: ` : ''}${errText(m.error) || 'step failed'}`);
      return {...session, ...(out.length ? {log: out.join('\n')} : {})};
    }
    if (m.event === 'result') {
      const response = typeof m.response === 'string' ? m.response : '';
      // 1.6.1 may name only the kind of action ("command"): the last command tried says which one.
      const denied: string[] = (m.denied_actions ?? []).map((d: any) => d?.display_name ?? (d?.action === 'command' && lastCommand ? lastCommand : d?.action)).filter(Boolean);
      if (!denied.length && lastCommand && /permission|auto-denied/i.test(errText(m.error))) denied.push(lastCommand);
      const bad = (m.status && !/^(success|ok|done|completed)$/i.test(String(m.status))) || !!m.error;
      // An empty answer is a failure, never a silent "done": most often a command needed a permission headless agy can't ask for.
      const deniedNote = denied.length ? ` (denied: ${[...new Set(denied)].join(', ')})` : '';
      const why = m.error ? `${errText(m.error)}${deniedNote}`
        : !response.trim() ? (denied.length ? `Antigravity stopped: it needed permission for ${[...new Set(denied)].join(', ')} (a command not on the studio's allow list), so it gave no answer` : 'Antigravity gave no answer')
        : '';
      return {...session, result: response, tokens: stepsCounted ? {...own} : agyTokens(m.usage), error: bad || !response.trim(), ...(denied.length ? {denied: [...new Set(denied)]} : {}),
        log: [text.trim(), why ? `✗ ${why}` : ''].filter(Boolean).join('\n') || undefined};
    }
    return {};
  };
};

const errText = (e: any): string => (!e ? '' : typeof e === 'string' ? e : e.message ?? JSON.stringify(e));

export const geminiArgs = (r: AgentRun) => [
  '-p', r.prompt, '-o', 'stream-json', '--skip-trust',
  '--approval-mode', r.readOnly ? 'plan' : 'auto_edit',
  ...(r.model ? ['-m', r.model] : []),
  ...(r.addDirs.length ? ['--include-directories', r.addDirs.join(',')] : []),
  ...(r.resume ? ['--resume', r.resume] : []),
];

export const geminiParser = () => {
  let text = '';
  const flush = () => { const t = text.trim(); text = ''; return t; };
  return (line: string): StreamEvent => {
    let m: any;
    try { m = JSON.parse(line); } catch { return line.trim() ? {log: line} : {}; }
    if (m.type === 'init') return {session: m.session_id, model: m.model, log: `gemini ${m.model ?? ''} · session ${String(m.session_id).slice(0, 8)}`};
    if (m.type === 'message' && m.role === 'assistant') {
      if (m.delta) { text += m.content ?? ''; return {}; }
      text += m.content ?? ''; const t = flush(); return t ? {log: t, result: t} : {};
    }
    if (m.type === 'tool_use') { const t = flush(); return {log: [t, `→ ${m.tool_name}${hint(m.parameters)}`].filter(Boolean).join('\n')}; }
    if (m.type === 'tool_result' && m.status === 'error') return {log: `✗ ${m.error?.message ?? 'tool failed'}`};
    if (m.type === 'error') return {log: `${m.severity === 'error' ? '✗' : '!'} ${m.message}`, ...(m.severity === 'error' ? {error: true} : {})};
    if (m.type === 'result') {
      const t = flush(); const s = m.stats;
      const tokens = s ? {input: s.input ?? Math.max(0, (s.input_tokens ?? 0) - (s.cached ?? 0)), cacheRead: s.cached ?? 0, cacheWrite: 0, output: s.output_tokens ?? 0} : undefined;
      return {...(t ? {log: t, result: t} : {}), ...(tokens ? {tokens, models: Object.keys(s.models ?? {})} : {}), error: m.status === 'error', ...(m.error ? {log: `${t ? `${t}\n` : ''}✗ ${m.error.message}`} : {})};
    }
    return {};
  };
};

const strip = (names: string[], optIn: string) => (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => {
  if (env[optIn] === '1') return env;
  const out = {...env};
  for (const n of names) delete out[n];
  return out;
};

export const agy: Adapter = {
  id: 'agy', label: 'Antigravity (Gemini)', bin: 'agy',
  args: agyArgs, env: strip(['GEMINI_API_KEY', 'GOOGLE_API_KEY'], 'STUDIO_AGY_API_KEY'), parser: agyParser,
  reportsCost: false, skills: 'path', login: 'agy',
};

/** Gemini CLI needs a paid API key now, so the key is kept (it is the login). */
export const gemini: Adapter = {
  id: 'gemini', label: 'Gemini CLI (API key)', bin: 'gemini',
  args: geminiArgs, env: (e) => e, parser: geminiParser,
  reportsCost: false, skills: 'path', login: 'export GEMINI_API_KEY=<paid key>',
};
