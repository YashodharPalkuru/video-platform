/** The models any studio job can run on (Settings, New video). A plain value is Claude; codex / agy are those agents' own defaults. */
export type ModelOption = {v: string; l: string};
export const CLAUDE_MODELS: ModelOption[] = [{v: 'opus', l: 'Claude Opus'}, {v: 'sonnet', l: 'Claude Sonnet'}, {v: 'haiku', l: 'Claude Haiku'}, {v: 'account', l: 'Claude (your default)'}];
export const OTHER_MODELS: ModelOption[] = [{v: 'codex', l: 'ChatGPT (Codex)'}, {v: 'agy', l: 'Gemini (Antigravity)'}];
export const MODEL_OPTIONS = [...CLAUDE_MODELS, ...OTHER_MODELS];
export const modelLabel = (v: string) => MODEL_OPTIONS.find((o) => o.v === v)?.l ?? v.replace(/^codex:/, 'ChatGPT · ').replace(/^agy:/, 'Gemini · ');
export type AgentKey = 'claude' | 'codex' | 'agy' | 'gemini';
export const agentOf = (v: string): AgentKey => (/^(codex|agy|gemini)(:|$)/.exec(v)?.[1] as AgentKey | undefined) ?? 'claude';
/** What changes when the lead is not Claude: said once, under the choice. */
export const leadNote = (v: string) => (agentOf(v) === 'claude' ? '' : 'Messages you send while it works wait, and go when it finishes.');
