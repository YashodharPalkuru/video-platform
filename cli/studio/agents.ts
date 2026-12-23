/** The agents on this computer (Claude, Codex, Antigravity): which are ready, and which one runs a small ask. */
import {type AgentId, parseModelRef} from '../../src/agents';
import {agentBin, agentStatus} from '../../src/agents/setup';
import {readModels} from '../../src/studio/profile';
import {claudeBin, type ClaudeStatus, claudeStatus} from '../../src/studio/setup';
import {HttpError} from './http';
import {channels, WS_DIR} from './workspace';

let claude: ClaudeStatus | undefined;
export const claudeNow = (fresh = false) => (claude && !fresh ? claude : (claude = claudeStatus(WS_DIR)));
/** A lead value as Settings writes it (no leading dash: it becomes a --model argument). */
export const LEAD_RE = /^((claude|codex|agy|gemini):)?\w[\w.\-[\]]*$/;
/** Is this agent installed and signed in? Checked at most once a minute (the check runs the CLI). */
const agentSeen = new Map<AgentId, {at: number; ok: boolean; label: string; login: string}>();

export const agentReady = (id: AgentId) => {
  if (id === 'claude') { const st = claudeNow(); return {ok: !!(st.available && st.signedIn), label: 'Claude', login: 'Settings › Accounts and keys › Sign in to Claude'}; }
  const was = agentSeen.get(id);
  if (was && Date.now() - was.at < 60_000) return was;
  const st = agentStatus(id, WS_DIR);
  const now = {at: Date.now(), ok: st.available && st.signedIn !== false, label: st.label, login: st.available ? st.login : `install ${st.label}`};
  agentSeen.set(id, now);
  return now;
};

/** The agent for a job's model value, ready to run, or a 409 the owner can act on. */
export const runnerFor = (value: string) => {
  const ref = parseModelRef(value);
  const r = agentReady(ref.agent);
  if (!r.ok) throw new HttpError(409, `${r.label} is not ready on this computer (${r.login}), or pick another model in Settings`);
  const cl = claudeNow();
  const model = ref.agent === 'claude' ? process.env.STUDIO_CLAUDE_MODEL || ref.model : value;
  return {bin: cl.bin ?? claudeBin(WS_DIR), promptsFlag: cl.promptsFlag, binFor: (id: AgentId) => agentBin(id, WS_DIR), ...(model ? {model} : {})};
};

/** The agent for one-off asks (new channel, instructions, names, idea talk): Settings' quick job, else the chat's; read-only. */
export const claudeRun = (root?: string) => {
  // An ask that belongs to no channel yet (a new channel, a template by talking) follows the first channel's Settings.
  const at = root ?? channels()[0]?.root;
  const m = at ? (() => { try { return readModels(at); } catch { return undefined; } })() : undefined;
  return runnerFor(m ? m.quick ?? m.chat : 'account');
};
