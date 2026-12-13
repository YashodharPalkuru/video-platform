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
import {appendCostEntry, claudeEntry, readCostLedger, zeroTokens} from '../src/ledger';
import {fileURLToPath} from 'node:url';
import type {Executor, JobMeta} from '../src/queue';
import {claudeEnv, readStreamLine} from '../src/studio/claude';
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

export const createExecutor = (o: ExecutorOptions = {}): Executor => (job, {root, log, env, confirmPaid}) => {
  const out = createWriteStream(log, {flags: 'a'});
  const claude = job.kind === 'claude';
  // A video lead's run: --session-id the first time, --resume once its session exists (src/studio/lead.ts).
  const lead = claude ? resolveLeadArgs(job.args, existsSync) : {args: job.args};
  const args = [...lead.args, ...(job.paid && confirmPaid ? ['--confirm'] : [])];
  // '@studio-vp' (a studio step that runs with the studio's own vp): without the studio, this process's vp is that vp.
  const cmd = claude ? [o.claudeBin ?? 'claude', ...args] : (o.vpCommand?.(root, args) ?? [process.execPath, defaultVpBin(), ...(args[0] === '@studio-vp' ? args.slice(1) : args)]);
  out.write(`\n=== ${new Date().toISOString()} ${claude ? 'claude -p' : `vp ${args.join(' ')}`}\n`);
  // No __pycache__ in the platform's skill folders when a run calls their Python helpers.
  const childEnv = {...process.env, ...env, FORCE_COLOR: '0', PYTHONDONTWRITEBYTECODE: '1'};
  const child = spawn(cmd[0], cmd.slice(1), {cwd: root, env: claude ? claudeEnv(childEnv) : childEnv, stdio: ['ignore', 'pipe', 'pipe']});
  let tail = '';
  const keep = (s: string) => { out.write(s); tail = (tail + s).slice(-4000); };
  const meta: JobMeta = {};
  let buf = '';
  child.stdout.on('data', (b: Buffer) => {
    if (!claude) return keep(b.toString());
    buf += b.toString();
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      const e = readStreamLine(line);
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
    child.on('error', (e) => { out.end(`\n${e.message}\n`); res({code: -1, tail: e.message}); });
    child.on('close', (code) => {
      // The lead's session now exists (or a crashed first run left it half made: "already in use"): resume from here on.
      if (lead.marker && (meta.session || /already in use|already exists/i.test(tail))) { try { writeFileSync(lead.marker, `${new Date().toISOString()}\n`); } catch { /* next run retries */ } }
      // Tokens + API-equivalent cost into the channel's cost ledger; the run keeps its own share (not the session's total).
      if (claude && meta.costUsd !== undefined) {
        try {
          const file = o.ledgerFile ? o.ledgerFile(root) : channelLedgerAt(root);
          if (file) {
            const e = claudeEntry({at: new Date().toISOString(), slug: job.slug, step: job.step, lang: job.lang, session: meta.session, models: meta.models, totalUsd: meta.costUsd, total: meta.tokens ?? zeroTokens(), job: job.id}, readCostLedger(file));
            appendCostEntry(file, e);
            meta.costUsd = e.apiEquivalentUsd; meta.tokens = e.tokens;
          }
        } catch { /* the run's result matters more than its ledger line */ }
      }
      out.end(`=== exit ${code}\n`); res({code, tail: failureReason(tail), ...(claude ? {meta} : {})}); });
  });
  return {pid: child.pid, done, kill: () => { stopTree(child, claude ? 'SIGINT' : 'SIGTERM'); }};
};
