/** vp agents: which coding agents this computer can run studio steps with, and what each needs. */
import {AGENT_IDS, AGENT_PRICES, AGENT_PRICES_AS_OF, AGY_ALLOW} from '../src/agents';
import {agentStatus} from '../src/agents/setup';

const workspace = process.env.VP_WORKSPACE;
const list = AGENT_IDS.map((id) => agentStatus(id, workspace));
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({agents: list, agyAllow: AGY_ALLOW, prices: AGENT_PRICES.map(([re, p]) => ({model: re.source, ...p})), pricesAsOf: AGENT_PRICES_AS_OF}, null, 2));
} else {
  for (const s of list) console.log(`${s.available ? (s.signedIn === false ? '!' : '✓') : '✗'} ${s.label.padEnd(24)} ${s.available ? `${s.version} · ${s.bin}${s.signedIn === false ? ` · not signed in: ${s.login}` : ''}` : `not installed (STUDIO_${s.id.toUpperCase()}_BIN or <workspace>/.bin/)`}`);
  console.log('\nUse one for a step in channel.yaml, e.g.\n  models:\n    steps: {research: "codex:gpt-6.2-sol", localize: "agy:gemini-3.8-flash"}\n    review: "gemini:gemini-3.8-flash"\nThe video lead and the studio chat stay on Claude.');
  console.log(`\nAntigravity runs headless without asking, so commands are skipped unless allowed. The studio passes these rules to each run (--settings):\n${JSON.stringify({permissions: {allow: AGY_ALLOW}}, null, 2)}`);
  console.log(`\nAPI prices used for API-equivalent cost (USD per 1M tokens, as of ${AGENT_PRICES_AS_OF}; channel.yaml agents.prices overrides):`);
  for (const [re, p] of AGENT_PRICES) console.log(`  ${re.source.replace(/\\/g, '').padEnd(26)} in ${p.input}  cached ${p.cachedInput}  out ${p.output}`);
}
