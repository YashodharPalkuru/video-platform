/**
 * vp helper research|story|critic <slug> "<ask>" [--out <file in the video folder>]
 * Runs the job's helper on the agent Setup names for it and prints the answer (src/explainer/helpers.ts).
 */
import {existsSync, writeFileSync} from 'node:fs';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadChannel} from './channel';
import {adapter, parseModelRef, priceFor, tokensUsd, type AgentId, type StreamEvent} from '../src/agents';
import {agentBin, agentRunModel, agentStatus} from '../src/agents/setup';
import {helperPrompt, HELPER_JOBS, isHelperJob, type HelperJob} from '../src/explainer/helpers';
import {agentEntry, appendCostEntry, claudeEntry, readCostLedger} from '../src/ledger';
import {agentOnce} from '../src/studio/onboard';
import {claudeStatus} from '../src/studio/setup';

const die = (m: string): never => { console.error(`vp helper: ${m}`); process.exit(1); };
const [job, slug, ...rest] = process.argv.slice(2);
const usage = `usage: vp helper ${HELPER_JOBS.join('|')} <slug> "<ask>" [--out <file>]`;
if (!job || !isHelperJob(job) || !slug) die(usage);
const oi = rest.indexOf('--out');
const out = oi >= 0 ? rest[oi + 1] : undefined;
const ask = rest.filter((_, i) => oi < 0 || (i !== oi && i !== oi + 1)).join(' ').trim();
if (!ask) die(usage);

const ROOT = process.cwd();
const PLATFORM = [fileURLToPath(new URL('..', import.meta.url)), fileURLToPath(new URL('../..', import.meta.url))].find((d) => existsSync(join(d, 'cli', 'vp.mjs'))) ?? process.cwd();
const ch = loadChannel();
const e = ch.explainer as {research: string; story: string; critic: string};
const value = e[job as keyof typeof e];
const ref = parseModelRef(value);
const ws = dirname(ROOT);
const cl = claudeStatus(ws);
if (ref.agent === 'claude' && (!cl.available || !cl.signedIn)) die('Claude Code is not signed in on this computer (see Setup)');
if (ref.agent !== 'claude') { const s = agentStatus(ref.agent, ws); if (!s.available || s.signedIn === false) die(`${s.label} is not ready on this computer (${s.login}); pick another model for ${job} in Setup`); }

const vdir = join(ROOT, ch.paths.videos, slug);
if (out && relative(vdir, resolve(vdir, out)).startsWith('..')) die('--out: a file inside the video folder');
let got: StreamEvent | undefined;
console.error(`${job} helper on ${adapter(ref.agent).label}${ref.model ? ` ${ref.model}` : ''}…`);
const answer = await agentOnce({step: `helper ${job}`, slug, bin: cl.bin ?? 'claude', promptsFlag: cl.promptsFlag, model: value, binFor: (id: AgentId) => agentBin(id, ws)},
  helperPrompt({job: job as HelperJob, slug, videosDir: ch.paths.videos, platform: PLATFORM, ask}), ROOT, [PLATFORM], 15 * 60_000,
  {research: job === 'research', onResult: (x) => { got = x; }}).catch((err) => die((err as Error).message));

try {
  const lf = join(ROOT, ch.paths.ledger);
  if (ref.agent === 'claude' && got?.costUsd !== undefined && got.tokens) appendCostEntry(lf, claudeEntry({at: new Date().toISOString(), slug, step: `helper-${job}`, session: got.session, models: got.models?.length ? got.models : [ref.model ?? 'claude default'], totalUsd: got.costUsd, total: got.tokens}, readCostLedger(lf)));
  else if (ref.agent !== 'claude' && got?.tokens) {
    const m = got.model ?? got.models?.[0] ?? ref.model ?? agentRunModel(ref.agent, got.session) ?? `${ref.agent} default`;
    appendCostEntry(lf, agentEntry({at: new Date().toISOString(), agent: ref.agent, slug, step: `helper-${job}`, session: got.session, model: m, tokens: got.tokens, usd: tokensUsd(got.tokens, priceFor(m, ch.agents?.prices))}));
  }
} catch { /* the answer matters more than its ledger line */ }

if (out) { writeFileSync(resolve(vdir, out), `${answer.trim()}\n`); console.error(`wrote ${ch.paths.videos}/${slug}/${out}`); }
console.log(answer.trim());
