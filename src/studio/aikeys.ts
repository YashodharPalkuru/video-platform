/**
 * Plan or API key, for each AI company the studio uses. By default every tool runs on the owner's plan (Claude Code,
 * Codex and Antigravity signed in) and the studio strips any API key it inherits, so nothing is billed per use by
 * accident. Choosing "API key" for a company stores the key for the whole studio in <workspace>/.studio/keys.env
 * (owner-only) and lets that company's tools use it: the key's variable plus the switch its adapter already honours
 * (STUDIO_CLAUDE_API_KEY, STUDIO_CODEX_API_KEY, STUDIO_AGY_API_KEY).
 */
import {chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';

export const AI_PROVIDERS = {
  anthropic: {label: 'Claude', plan: 'Your Claude plan (Claude Code)', keys: ['ANTHROPIC_API_KEY'], flag: 'STUDIO_CLAUDE_API_KEY', prefix: 'sk-ant-', console: 'https://console.anthropic.com/settings/keys'},
  openai: {label: 'ChatGPT', plan: 'Your ChatGPT plan (Codex)', keys: ['OPENAI_API_KEY', 'CODEX_API_KEY'], flag: 'STUDIO_CODEX_API_KEY', prefix: 'sk-', console: 'https://platform.openai.com/api-keys'},
  google: {label: 'Gemini', plan: 'Your Google AI plan (Antigravity)', keys: ['GEMINI_API_KEY'], flag: 'STUDIO_AGY_API_KEY', prefix: '', console: 'https://aistudio.google.com/apikey'},
} as const;
export type AiProvider = keyof typeof AI_PROVIDERS;
export type AiMode = 'plan' | 'key';
export type AiKeyStatus = {id: AiProvider; label: string; plan: string; console: string; mode: AiMode; keySet: boolean};

export const keysFile = (ws: string) => join(ws, '.studio', 'keys.env');

const read = (ws: string): Record<string, string> => {
  const f = keysFile(ws);
  if (!existsSync(f)) return {};
  const out: Record<string, string> = {};
  for (const l of readFileSync(f, 'utf8').split(/\r?\n/)) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()); if (m) out[m[1]] = m[2]; }
  return out;
};
const write = (ws: string, v: Record<string, string>) => {
  const f = keysFile(ws);
  mkdirSync(dirname(f), {recursive: true});
  // .studio holds this computer's programs and keys: never part of a repo, even if the workspace is one.
  const ign = join(dirname(f), '.gitignore'); if (!existsSync(ign)) writeFileSync(ign, '*\n');
  writeFileSync(f, `# The studio's AI keys (Settings › Accounts and keys). Owner-only; never committed.\n${Object.entries(v).map(([k, x]) => `${k}=${x}`).join('\n')}\n`, {mode: 0o600});
  chmodSync(f, 0o600);
};

/** For Settings: each company's mode and whether a key is stored. Never the key itself. */
export const aiKeyStatus = (ws: string): AiKeyStatus[] => {
  const v = read(ws);
  return (Object.keys(AI_PROVIDERS) as AiProvider[]).map((id) => {
    const p = AI_PROVIDERS[id];
    return {id, label: p.label, plan: p.plan, console: p.console, mode: v[p.flag] === '1' ? 'key' : 'plan', keySet: !!v[p.keys[0]]};
  });
};

/** Change one company's mode, and its key when given. A key mode without a key is refused. */
export const setAiKey = (ws: string, id: AiProvider, mode: AiMode, key?: string) => {
  const p = AI_PROVIDERS[id];
  if (!p) throw new Error(`unknown provider ${id}`);
  const v = read(ws);
  const k = key?.trim();
  if (k !== undefined && k !== '') {
    if (/\s/.test(k) || k.length < 20 || k.length > 400) throw new Error('that does not look like an API key');
    if (p.prefix && !k.startsWith(p.prefix)) throw new Error(`${p.label} keys start with ${p.prefix}`);
    for (const n of p.keys) v[n] = k;
  }
  if (mode === 'key' && !v[p.keys[0]]) throw new Error(`paste a ${p.label} API key first`);
  if (mode === 'key') v[p.flag] = '1'; else delete v[p.flag];
  write(ws, v);
};

/** Forget a company's key (and go back to the plan). */
export const removeAiKey = (ws: string, id: AiProvider) => {
  const p = AI_PROVIDERS[id];
  const v = read(ws);
  for (const n of [...p.keys, p.flag]) delete v[n];
  write(ws, v);
};

/** Put the chosen keys into an environment (the studio's own, so every tool it starts inherits them). Companies on
    their plan get their switch removed, so the adapters strip any key as before. */
export const applyAiKeys = (ws: string, env: NodeJS.ProcessEnv = process.env) => {
  const v = read(ws);
  for (const id of Object.keys(AI_PROVIDERS) as AiProvider[]) {
    const p = AI_PROVIDERS[id];
    if (v[p.flag] === '1' && v[p.keys[0]]) { for (const n of p.keys) env[n] = v[n] ?? v[p.keys[0]]; env[p.flag] = '1'; }
    else if (v[p.keys[0]]) delete env[p.flag]; // a key stored here but set to the plan: the plan wins
  }
  return env;
};

/** Is this company billed per use right now? */
export const onKey = (id: AiProvider, env: NodeJS.ProcessEnv = process.env) => env[AI_PROVIDERS[id].flag] === '1';
