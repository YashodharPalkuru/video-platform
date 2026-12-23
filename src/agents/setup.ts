/** Is another coding agent installed and signed in on this computer? Node only (runs the CLI). Nothing is changed. */
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {adapter, type AgentId} from './index';

/** STUDIO_CODEX_BIN / STUDIO_AGY_BIN / STUDIO_GEMINI_BIN, else <workspace>/.bin/<name>, else the name on PATH. */
export const agentBin = (id: AgentId, workspace?: string, env = process.env) => {
  const a = adapter(id);
  const own = env[`STUDIO_${id.toUpperCase()}_BIN`];
  if (own) return own;
  const local = workspace && join(workspace, '.bin', a.bin);
  if (local && existsSync(local)) return local;
  // Installers that put the CLI in ~/.local/bin (Antigravity, Claude Code) when a launcher's PATH lacks it.
  const home = env.HOME ?? env.USERPROFILE;
  const user = home && join(home, '.local', 'bin', a.bin);
  if (user && existsSync(user) && !(env.PATH ?? '').split(/[:;]/).some((d) => d && existsSync(join(d, a.bin)))) return user;
  return a.bin;
};

export type AgentStatus = {id: AgentId; label: string; available: boolean; bin: string; version?: string; signedIn?: boolean; note?: string; login: string};

export const agentStatus = (id: AgentId, workspace?: string, env = process.env): AgentStatus => {
  const a = adapter(id);
  const bin = agentBin(id, workspace, env);
  const run = (args: string[]) => { const r = spawnSync(bin, args, {encoding: 'utf8', timeout: 10000, env: a.env(env), stdio: ['ignore', 'pipe', 'pipe']}); return {ok: r.status === 0 && !r.error, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim()}; };
  const v = run(['--version']);
  if (!v.ok) return {id, label: a.label, available: false, bin, login: a.login, note: `${a.label} not found`};
  let signedIn: boolean | undefined;
  if (a.authStatus) { const s = run(a.authStatus.args); signedIn = s.ok && !a.authStatus.signedOut.test(s.out); }
  if (id === 'gemini') signedIn = !!(env.GEMINI_API_KEY || env.GOOGLE_API_KEY);
  return {id, label: a.label, available: true, bin, version: v.out.split('\n')[0], login: a.login, ...(signedIn !== undefined ? {signedIn} : {}),
    ...(id === 'agy' ? {note: 'The studio gives each Antigravity run its allowed commands (vp, node, ls, cat...); nothing to set up.'} : {})};
};

/** Optional Settings rows for the other agents: installed? signed in? (A channel only needs the ones its models name.) */
export const agentChecks = (list: AgentStatus[]) => list.map((s) => ({
  id: `agent-${s.id}`, label: `${s.label} (optional: channel.yaml models "${s.id}:<model>")`, required: false,
  ok: s.available && s.signedIn !== false,
  detail: !s.available ? 'not installed' : `${s.version} (${s.bin})${s.signedIn === false ? ', not signed in' : ''}${s.note ? `. ${s.note}` : ''}`,
  fix: !s.available ? `Install it, or link a copy: ln -s <path> <workspace>/.bin/${adapter(s.id).bin}` : s.signedIn === false ? 'Sign in once in a terminal:' : undefined,
  command: s.available && s.signedIn === false ? s.login : undefined,
}));

/**
 * The model an agent runs when the studio names none (Settings says just "codex"), for pricing its tokens: Codex's
 * ~/.codex/config.toml `model`. Undefined when the agent keeps it to itself (the ledger line stays unpriced).
 */
export const agentDefaultModel = (id: AgentId, env = process.env): string | undefined => {
  const home = env.CODEX_HOME ?? (env.HOME ? join(env.HOME, '.codex') : undefined);
  if (id !== 'codex' || !home) return undefined;
  try { return /^\s*model\s*=\s*"([^"]+)"/m.exec(readFileSync(join(home, 'config.toml'), 'utf8'))?.[1]; } catch { return undefined; }
};

/**
 * The model a finished run used, when the agent's output did not say: for Codex its own session file
 * ($CODEX_HOME/sessions/YYYY/MM/DD/rollout-*<session>.jsonl, today's or yesterday's), else the configured default.
 */
export const agentRunModel = (id: AgentId, session: string | undefined, env = process.env): string | undefined => {
  const home = env.CODEX_HOME ?? (env.HOME ? join(env.HOME, '.codex') : undefined);
  if (id === 'codex' && home && session && /^[\w-]+$/.test(session)) {
    for (const back of [0, 1]) {
      const d = new Date(Date.now() - back * 86_400_000), two = (n: number) => String(n).padStart(2, '0');
      const dir = join(home, 'sessions', String(d.getFullYear()), two(d.getMonth() + 1), two(d.getDate()));
      try {
        const f = readdirSync(dir).find((x) => x.includes(session) && x.endsWith('.jsonl'));
        const m = f && /"model"\s*:\s*"([^"]+)"/.exec(readFileSync(join(dir, f), 'utf8').slice(0, 256 * 1024));
        if (m) return m[1];
      } catch { /* no sessions that day */ }
    }
  }
  return agentDefaultModel(id, env);
};
