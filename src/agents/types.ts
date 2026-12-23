/**
 * Coding agents the studio can hand a step to. Each is a CLI that runs one prompt headless in the channel repo,
 * edits files, and streams JSON lines; an adapter turns a run request into that CLI's arguments and its stream
 * into the studio's StreamEvent (log line, session, final message, tokens). Browser-safe: no node imports.
 *
 *   claude  Claude Code        `claude -p`            Pro/Max login or API key
 *   codex   OpenAI Codex CLI   `codex exec --json`    ChatGPT plan login or API key
 *   agy     Antigravity CLI    `agy -p`               Google account (AI Pro/Ultra); Google's successor of Gemini CLI
 *   gemini  Gemini CLI         `gemini -p`            paid Gemini API key only since 18 Jun 2026
 */
import type {Tokens} from '../ledger/claude';

/** Process environment (kept browser-safe: no NodeJS types). */
export type Env = Record<string, string | undefined>;

export const AGENT_IDS = ['claude', 'codex', 'agy', 'gemini'] as const;
export type AgentId = typeof AGENT_IDS[number];
export const isAgentId = (x: string): x is AgentId => (AGENT_IDS as readonly string[]).includes(x);

/** One headless run, agent-neutral. */
export type AgentRun = {
  prompt: string;
  /** Extra folders the run may read (and, when not read-only, write). The channel repo is the working directory. */
  addDirs: string[];
  /** Model for this agent (alias or id), or undefined for the agent's own default. */
  model?: string;
  /** Judge only: no edits, no commands that change anything. */
  readOnly?: boolean;
  /** Continue this agent session (the id the agent reported on an earlier run). */
  resume?: string;
  /** Load only what the platform gives the run: no user-level plugins, skills, MCP servers or config. */
  isolate?: boolean;
  /** Claude only: the platform's plugin folder (video-* skills). Other agents get the skill by path in the prompt. */
  pluginDir?: string;
  /** Claude only: messages come on stdin (stream-json), so more can be added while it works; the prompt is not an argument. */
  stdin?: boolean;
  /** Claude only: the CLI has --permission-prompts. */
  promptsFlag?: boolean;
  /** The step needs live web search (research). */
  web?: boolean;
  /** Read-only plus the web: a run that researches and answers (video ideas), never edits. */
  research?: boolean;
  /** Commands may reach the network (package installs for scenes): Codex's sandbox blocks it unless asked. */
  network?: boolean;
  /** Extra tools from an MCP server (packages/harness, `harness attach`): flags placed before the prompt, Claude's extra
      allowed tools, agy's extra allow rules. The run keeps its own tools. */
  mcp?: McpAttach;
};
/** What `harness attach` prints for one engine. */
export type McpAttach = {args: string[]; allowedTools: string[]; allow: string[]};

/** One line of an agent's JSON stream, in the studio's terms. */
export type StreamEvent = {replayed?: string; log?: string; model?: string; session?: string; result?: string; costUsd?: number; tokens?: Tokens; models?: string[]; error?: boolean; contextTokens?: number;
  /** The run ended because these commands are not on the agent's allow list (headless runs cannot ask): it can go on without them. */
  denied?: string[]};

export type Adapter = {
  id: AgentId;
  /** Name shown in the studio. */
  label: string;
  /** Binary when nothing overrides it (STUDIO_<ID>_BIN or <workspace>/.bin/<bin>). */
  bin: string;
  args: (r: AgentRun) => string[];
  /** Environment for the child: subscription login wins over an inherited API key unless opted in. */
  env: (env: Env) => Env;
  /** A fresh parser per run (some streams need state: deltas, token sums over turns). */
  parser: () => (line: string) => StreamEvent;
  /** Does this agent report a cost itself (Claude Code), or does the ledger price its tokens? */
  reportsCost: boolean;
  /** How the step's skill reaches the agent: by name (plugin loaded) or by path (the prompt names SKILL.md). */
  skills: 'plugin' | 'path';
  /** Sign-in command shown by Settings. */
  login: string;
  /** Command that prints sign-in state, and how to read it. Undefined: version check only. */
  authStatus?: {args: string[]; signedOut: RegExp};
};

 /**
 * What each agent can do beyond one headless run. The studio works the same on all of them and uses these only to
 * adapt: Claude takes the owner's messages while it works (stdin) and has subagents; the others answer one message at
 * a time (later messages wait in the chat's queue) and do helper jobs in turn.
 */
export type AgentCaps = {liveMessages: boolean; subagents: boolean; resume: boolean};
export const AGENT_CAPS: Record<AgentId, AgentCaps> = {
  claude: {liveMessages: true, subagents: true, resume: true},
  codex: {liveMessages: false, subagents: false, resume: true},
  agy: {liveMessages: false, subagents: false, resume: true},
  gemini: {liveMessages: false, subagents: false, resume: true},
};
/** @deprecated every agent resumes its own session now (AGENT_CAPS). */
export const SESSION_AGENTS: readonly AgentId[] = ['claude', 'codex', 'agy', 'gemini'];

/** "codex:gpt-6.2-sol" -> {agent: codex, model: gpt-6.2-sol}; "opus" -> {agent: claude, model: opus}. */
export type ModelRef = {agent: AgentId; model?: string};
export const parseModelRef = (v: string | undefined): ModelRef => {
  if (!v || v === 'account' || v === 'default') return {agent: 'claude'};
  const i = v.indexOf(':');
  // A bare agent name ("codex", "agy") is that agent on its own default model.
  if (i < 0) return isAgentId(v) ? {agent: v} : {agent: 'claude', model: v};
  const a = v.slice(0, i), m = v.slice(i + 1);
  if (!isAgentId(a)) throw new Error(`unknown agent "${a}" in model "${v}": use ${AGENT_IDS.join(', ')}`);
  return {agent: a, ...(m && m !== 'default' && m !== 'account' ? {model: m} : {})};
};
export const modelRefText = (r: ModelRef) => (r.agent === 'claude' ? r.model ?? 'default' : `${r.agent}:${r.model ?? 'default'}`);
