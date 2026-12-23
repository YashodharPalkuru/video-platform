/** One question to the agent Settings names for a job (research, story, critic, or its quick asks): checks it is ready, runs it, books the cost. */
import {dirname, join} from 'node:path';
import type {Channel} from '../src/schema/channel';
import {adapter, parseModelRef, priceFor, tokensUsd, type AgentId, type StreamEvent} from '../src/agents';
import {agentBin, agentRunModel, agentStatus} from '../src/agents/setup';
import type {HelperJob} from '../src/explainer/helpers';
import {agentEntry, appendCostEntry, claudeEntry, readCostLedger} from '../src/ledger';
import {agentOnce} from '../src/studio/onboard';
import {claudeStatus} from '../src/studio/setup';

/** `cwd`: ask outside the channel (a blind question); then it is booked in the ledger but not listed as a run. */
export type Asker = {label: string; ask: (prompt: string, o?: {cwd?: string; addDirs?: string[]; timeoutMs?: number}) => Promise<string>};
/** Throws (in words for the owner) when the job's agent is not ready. `step` names the runs in the ledger and the run list. */
export const askerFor = (o: {job: HelperJob | 'quick'; slug: string; root: string; ch: Channel; step?: string}): Asker => {
  const value = o.job === 'quick' ? o.ch.explainer.quick ?? o.ch.explainer.chat : o.ch.explainer[o.job], ref = parseModelRef(value), ws = dirname(o.root), cl = claudeStatus(ws), step = o.step ?? `helper-${o.job}`;
  if (ref.agent === 'claude' && (!cl.available || !cl.signedIn)) throw new Error('Claude Code is not signed in on this computer (see Settings)');
  if (ref.agent !== 'claude') { const s = agentStatus(ref.agent, ws); if (!s.available || s.signedIn === false) throw new Error(`${s.label} is not ready on this computer (${s.login}); pick another model for ${o.job} in Settings`); }
  const book = (got: StreamEvent | undefined) => {
    try {
      const lf = join(o.root, o.ch.paths.ledger), at = new Date().toISOString();
      if (ref.agent === 'claude' && got?.costUsd !== undefined && got.tokens) appendCostEntry(lf, claudeEntry({at, slug: o.slug, step, session: got.session, models: got.models?.length ? got.models : [ref.model ?? 'claude default'], totalUsd: got.costUsd, total: got.tokens}, readCostLedger(lf)));
      else if (ref.agent !== 'claude' && got?.tokens) {
        const m = got.model ?? got.models?.[0] ?? ref.model ?? agentRunModel(ref.agent, got.session) ?? `${ref.agent} default`;
        appendCostEntry(lf, agentEntry({at, agent: ref.agent, slug: o.slug, step, session: got.session, model: m, tokens: got.tokens, usd: tokensUsd(got.tokens, priceFor(m, o.ch.agents?.prices))}));
      }
    } catch { /* the answer matters more than its ledger line */ }
  };
  return {label: `${adapter(ref.agent).label}${ref.model ? ` ${ref.model}` : ''}`, ask: async (prompt, a = {}) => {
    let got: StreamEvent | undefined;
    const answer = await agentOnce({step: step.replace('-', ' '), slug: o.slug, ...(a.cwd ? {} : {root: o.root}), bin: cl.bin ?? 'claude', promptsFlag: cl.promptsFlag, model: value, binFor: (id: AgentId) => agentBin(id, ws)},
      prompt, a.cwd ?? o.root, a.addDirs ?? [], a.timeoutMs ?? 15 * 60_000, {research: o.job === 'research', onResult: (x) => { got = x; }});
    book(got);
    return answer;
  }};
};
