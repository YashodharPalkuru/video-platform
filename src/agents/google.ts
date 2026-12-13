/**
 * Google's coding agents. Since 18 Jun 2026 Gemini CLI serves only paid Gemini API keys and Code Assist
 * Standard/Enterprise; Google AI Pro/Ultra accounts use Antigravity CLI (developers.googleblog.com,
 * "Transitioning Gemini CLI to Antigravity CLI", 19 May 2026).
 *
 * agy (Antigravity CLI), headless facts from antigravity.google/docs/cli/headless + /cli/reference (13 Dec 2026):
 *   -p <prompt> --output-format stream-json; --model; --add-dir (repeat); --conversation <id>; --mode accept-edits|plan
 *   events {event: init | step_update | result}; step_update{conversation_id, state ACTIVE|DONE, step_type, tool_name, text_delta, usage}
 *   result{conversation_id, status, response, error, usage{input_tokens, output_tokens, thinking_tokens, cache_read_tokens, total_tokens}}
 *   Tools that need approval are soft-denied in headless runs (exit 0, notice on stderr): commands must be allowed
 *   in ~/.gemini/antigravity-cli/settings.json permissions.allow (Setup shows the lines). No per-run rule flag.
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
  const v = x?.file_path ?? x?.path ?? x?.absolute_path ?? x?.command ?? x?.pattern ?? x?.query ?? x?.url ?? x?.target;
  return v ? ` ${String(v).slice(0, 160)}` : '';
};

export const agyArgs = (r: AgentRun) => [
  '-p', r.prompt, '--output-format', 'stream-json',
  '--mode', r.readOnly ? 'plan' : 'accept-edits',
  ...(r.model ? ['--model', r.model] : []),
  ...r.addDirs.flatMap((d) => ['--add-dir', d]),
  ...(r.resume ? ['--conversation', r.resume] : []),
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

export const agyParser = () => {
  let text = '';
  return (line: string): StreamEvent => {
    let m: any;
    try { m = JSON.parse(line); } catch { return line.trim() ? {log: line} : {}; }
    if (m.event === 'init') return {log: `antigravity · ${m.permission_mode ?? ''}`.trim()};
    if (m.event === 'step_update') {
      if (m.text_delta) text += m.text_delta;
      if (m.state !== 'DONE') return m.conversation_id ? {session: m.conversation_id} : {};
      const out: string[] = [];
      if (text.trim()) { out.push(text.trim()); text = ''; }
      if (m.tool_name) out.push(`→ ${m.tool_name}${hint(m.tool_info?.input ?? m.tool_info)}`);
      return {...(m.conversation_id ? {session: m.conversation_id} : {}), ...(out.length ? {log: out.join('\n')} : {})};
    }
    if (m.event === 'result') {
      const bad = m.status && !/^(success|ok|done|completed)$/i.test(String(m.status));
      return {session: m.conversation_id, result: m.response, tokens: agyTokens(m.usage), error: !!(m.error || bad),
        log: [text.trim(), m.error ? `✗ ${typeof m.error === 'string' ? m.error : m.error.message ?? JSON.stringify(m.error)}` : ''].filter(Boolean).join('\n') || undefined};
    }
    return {};
  };
};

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

/** Rules for ~/.gemini/antigravity-cli/settings.json permissions.allow so a headless step can run vp and node. */
export const AGY_ALLOW = ['command(regex:^(npx )?vp .*)', 'command(regex:^node .*vp\\.mjs.*)', 'command(regex:^npm run .*)', 'command(regex:^python3 .*)', 'command(ffprobe)', 'command(ls)', 'command(cat)', 'command(regex:^git (status|diff|log).*)'];
