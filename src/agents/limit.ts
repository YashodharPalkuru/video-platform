/**
 * "This plan is used up for now": how each agent says it, so the studio can offer another one the owner is signed in to
 * (their click; never by itself, never an agent that would bill an API key). A server that is only busy (429, 529) is
 * not a used-up plan. Words from: code.claude.com/docs/en/errors, openai/codex protocol/src/error.rs, and Antigravity's
 * forum reports (23 Dec 2026). A new agent adds its line here. Browser-safe.
 */
import type {AgentId} from './types';

const GOOGLE = /quota (?:reached|exhausted|exceeded)|baseline quota|RESOURCE_EXHAUSTED/i;
const SAYS: Record<AgentId, RegExp> = {
  claude: /you[’']ve hit (?:your|the) [^\n]{0,40}limit|usage limit reached|out of (?:extra )?usage|usage credits ran out/i,
  codex: /you[’']ve hit your usage limit|quota exceeded|workspace is out of credits|you hit your spend cap/i,
  agy: GOOGLE, gemini: GOOGLE,
};

/** What the agent said when its plan ran out (up to the end of that line), or undefined when it stopped for another reason. */
export const planLimit = (agent: AgentId, text: string): string | undefined => {
  const m = SAYS[agent].exec(text);
  return m ? text.slice(m.index).split(/\n|\); trace /)[0].trim().slice(0, 240) : undefined;
};
