/**
 * How a queue job runs (the Executor for src/queue/runner.ts), shared by `vp queue` and `vp studio`:
 *   kind vp      node <vp> <args>   in the channel root (the caller picks which vp: its own or the channel's pinned copy)
 *   kind claude  claude <args>      in the channel root; stream-json output turned into readable log lines, and
 *                                   the session, final message and API-price estimate returned as job meta
 * Output goes to the job's log file (<out>/queue/<id>/logs/<job>.log), which the CLI and the studio both read.
 */
import {spawn} from 'node:child_process';
import {createWriteStream, existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {parse} from 'yaml';
import {Channel} from '../src/schema/channel';
import {agentEntry, appendCostEntry, claudeEntry, readCostLedger, zeroTokens} from '../src/ledger';
import {adapter, priceFor, tokensUsd, type AgentId} from '../src/agents';
import {fileURLToPath} from 'node:url';
import type {Executor, JobMeta} from '../src/queue';
import {resolveLeadArgs} from '../src/studio/lead';
import {stopTree} from '../src/host/os';

/** The vp launcher a job runs: set by cli/vp.mjs; falls back to the one next to this file in a source checkout. */
export const defaultVpBin = () => process.env.VP_BIN ?? fileURLToPath(new URL('./vp.mjs', import.meta.url));

/** The useful end of a failed command's output: stack frames and Node's version banner dropped, last 8 lines. */
export const failureReason = (out: string) =>
  out.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() && !/^\s+at\s/.test(l) && !/^Node\.js v\d/.test(l) && !/^\s*\^+\s*$/.test(l)).slice(-8).join('\n');

export type ExecutorOptions = {
  /** Command line for `vp <args>` in a channel root. Default: this platform's own vp. */
  vpCommand?: (root: string, args: string[]) => string[];
  /** Claude Code binary. Default `claude` on PATH. */
  claudeBin?: string;
  /** Binary of another agent (codex, agy, gemini). Default: its name on PATH. */
  agentBin?: (id: AgentId) => string;
  /** Channel's own model prices for agent runs (channel.yaml agents.prices). */
  agentPrices?: (root: string) => Record<string, {input: number; cachedInput: number; output: number}> | undefined;
  /** Cost ledger for Claude runs' tokens. Default: the channel's (channel.yaml paths.ledger; VOICE_LEDGER overrides). */
  ledgerFile?: (root: string) => string | undefined;
};

/** The channel's ledger file at root, without loading the whole channel module. */
export const channelLedgerAt = (root: string): string | undefined => {
  if (process.env.VOICE_LEDGER) return process.env.VOICE_LEDGER;
  const f = ['channel.yaml', 'channel.yml'].map((x) => join(root, x)).find(existsSync);
  if (!f) return undefined;
  const r = Channel.safeParse(parse(readFileSync(f, 'utf8')));
  return r.success ? join(root, r.data.paths.ledger) : undefined;
};

/** The --model / -m value in an agent's arguments (for pricing when the stream does not name the model). */
const modelArg = (args: string[]) => { const i = args.findIndex((a) => a === '--model' || a === '-m'); return i >= 0 ? args[i + 1] : undefined; };

export const createExecutor = (o: ExecutorOptions = {}): Executor => (job, {root, log, env, confirmPaid}) => {
  const out = createWriteStream(log, {flags: 'a'});
  // kind claude = a coding-agent run; job.agent says which CLI (Claude Code unless set).
  const claude = job.kind === 'claude';
  const ag = adapter(claude ? job.agent ?? 'claude' : 'claude');
  // A video lead's run: --session-id the first time, --resume once its session exists (src/studio/lead.ts).
  const lead = claude && ag.id === 'claude' ? resolveLeadArgs(job.args, existsSync) : {args: job.args};
  const args = [...lead.args, ...(job.paid && confirmPaid ? ['--confirm'] : [])];
  const bin = ag.id === 'claude' ? o.claudeBin ?? 'claude' : o.agentBin?.(ag.id) ?? ag.bin;
  // '@studio-vp' (a studio step that runs with the studio's own vp): without the studio, this process's vp is that vp.
  const cmd = claude ? [bin, ...args] : (o.vpCommand?.(root, args) ?? [process.execPath, defaultVpBin(), ...(args[0] === '@studio-vp' ? args.slice(1) : args)]);
  out.write(`\n=== ${new Date().toISOString()} ${claude ? `${ag.id === 'claude' ? 'claude -p' : `${ag.bin} (${ag.label})`}` : `vp ${args.join(' ')}`}\n`);
  // No __pycache__ in the platform's skill folders when a run calls their Python helpers.
  // A vp step that runs Claude itself (the Watch gate's reviewers) uses the studio's Claude, not a bare `claude` on PATH:
  // the studio finds Claude in the workspace (.bin/claude), which a vp child cannot see from the channel folder.
  const childEnv = {...process.env, ...(!claude && o.claudeBin && !process.env.STUDIO_CLAUDE_BIN ? {STUDIO_CLAUDE_BIN: o.claudeBin} : {}), ...env, FORCE_COLOR: '0', PYTHONDONTWRITEBYTECODE: '1'};
  // stdin closed for every agent: Antigravity's -p can print nothing with an open stdin pipe (src/agents/google.ts).
  const child = spawn(cmd[0], cmd.slice(1), {cwd: root, env: claude ? ag.env(childEnv) : childEnv, stdio: ['ignore', 'pipe', 'pipe']});
  const readLine = ag.parser();
  let tail = '';
  const keep = (s: string) => { out.write(s); tail = (tail + s).slice(-4000); };
  const meta: JobMeta = ag.id === 'claude' ? {} : {agent: ag.id};
  let buf = '';
  child.stdout.on('data', (b: Buffer) => {
    if (!claude) return keep(b.toString());
    buf += b.toString();
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const e = readLine(line);
      if (e.session) meta.session = e.session;
      if (e.model) meta.model = e.model;
      if (e.result !== undefined) meta.result = e.result;
      if (e.costUsd !== undefined) meta.costUsd = e.costUsd;
      if (e.tokens) { meta.tokens = e.tokens; meta.models = e.models; }
      if (e.contextTokens) meta.contextTokens = e.contextTokens;
      if (e.log) keep(`${e.log}\n`);
    }
  });
  child.stderr.on('data', (b: Buffer) => keep(b.toString()));
  const done = new Promise<{code: number | null; tail?: string; meta?: JobMeta}>((res) => {
    // A spawn error (ENOENT) is followed by 'close': end the log once, or the second end throws and kills the process.
    child.on('error', (e) => { if (!out.writableEnded) out.end(`\n${e.message}\n`); res({code: -1, tail: e.message}); });
    child.on('close', (code) => {
      // The lead's session now exists (or a crashed first run left it half made: "already in use"): resume from here on.
      if (lead.marker && (meta.session || /already in use|already exists/i.test(tail))) { try { writeFileSync(lead.marker, `${new Date().toISOString()}\n`); } catch { /* next run retries */ } }
      // Tokens + API-equivalent cost into the channel's cost ledger; the run keeps its own share (not the session's total).
      if (claude && ag.id !== 'claude' && meta.tokens) {
        try {
          const file = o.ledgerFile ? o.ledgerFile(root) : channelLedgerAt(root);
          const model = meta.model ?? meta.models?.[0] ?? modelArg(job.args);
          if (file) {
            const usd = tokensUsd(meta.tokens, priceFor(model, o.agentPrices?.(root)));
            appendCostEntry(file, agentEntry({at: new Date().toISOString(), agent: ag.id, slug: job.slug, step: job.step, lang: job.lang, session: meta.session, model, tokens: meta.tokens, usd, job: job.id}));
            if (usd !== undefined) meta.costUsd = usd;
          }
        } catch { /* the run's result matters more than its ledger line */ }
      }
      if (claude && ag.id === 'claude' && meta.costUsd !== undefined) {
        try {
          const file = o.ledgerFile ? o.ledgerFile(root) : channelLedgerAt(root);
          if (file) {
            const e = claudeEntry({at: new Date().toISOString(), slug: job.slug, step: job.step, lang: job.lang, session: meta.session, models: meta.models, totalUsd: meta.costUsd, total: meta.tokens ?? zeroTokens(), job: job.id}, readCostLedger(file));
            appendCostEntry(file, e);
            meta.costUsd = e.apiEquivalentUsd; meta.tokens = e.tokens;
          }
        } catch { /* the run's result matters more than its ledger line */ }
      }
      if (!out.writableEnded) out.end(`=== exit ${code}\n`); res({code, tail: failureReason(tail), ...(claude ? {meta} : {})}); });
  });
  return {pid: child.pid, done, kill: () => { stopTree(child, claude ? 'SIGINT' : 'SIGTERM'); }};
};
