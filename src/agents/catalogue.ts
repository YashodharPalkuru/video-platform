/**
 * The models Settings offers per provider, with a plain note and the API price where one is known (src/agents/prices.ts).
 * A saved value is "<agent>:<id>" ("opus" alone for Claude); "default" lets the provider pick (your plan's default).
 * Browser-safe. Checked 21 Dec 2026:
 *   Claude      Claude Code aliases, Claude Code 2.1.354 or later (opus = Opus 5.6, sonnet = Sonnet 5.6, haiku = Haiku 5.5,
 *               fable = Fable 5.2; an older Claude Code still runs 5.5)
 *   ChatGPT     learn.chatgpt.com/docs/models (Codex `-m` ids; availability depends on plan and rollout)
 *   Gemini      agy's own model list on the owner's Mac (21 Dec 2026): gemini-helium and gemini-4-hydrogen, each with
 *               -low/-medium/-high/-xhigh effort. gemini-4-neon and gemini-4-carbon (antigravity.google/docs/models, paid
 *               Pro and Ultra) answered "not recognized" there, so they are left out; Test checks any id on this computer.
 */
import {priceFor, type TokenPrice} from './prices';

export type Provider = 'claude' | 'codex' | 'agy';
export const PROVIDERS: {id: Provider; label: string; company: string; cli: string; plan: string; keyId: 'anthropic' | 'openai' | 'google'}[] = [
  {id: 'claude', label: 'Claude', company: 'Anthropic', cli: 'Claude Code', plan: 'Claude Pro or Max', keyId: 'anthropic'},
  {id: 'codex', label: 'ChatGPT', company: 'OpenAI', cli: 'Codex', plan: 'ChatGPT Plus or Pro', keyId: 'openai'},
  {id: 'agy', label: 'Gemini', company: 'Google', cli: 'Antigravity', plan: 'Google AI Pro or Ultra', keyId: 'google'},
];

export type Speed = 'deep' | 'balanced' | 'fast';
export type CatalogueModel = {provider: Provider; id: string; label: string; speed: Speed; note: string; price?: TokenPrice};
const m = (provider: Provider, id: string, label: string, speed: Speed, note: string): CatalogueModel =>
  ({provider, id, label, speed, note, ...(priceFor(id) ? {price: priceFor(id)} : {})});

export const CATALOGUE: CatalogueModel[] = [
  m('claude', 'opus', 'Opus 5.6', 'deep', 'Strongest Claude: long, careful work (lead, story)'),
  m('claude', 'sonnet', 'Sonnet 5.6', 'balanced', 'Everyday work at lower use of your plan (research, checks)'),
  m('claude', 'haiku', 'Haiku 5.5', 'fast', 'Quick, small asks (names, short drafts)'),
  m('claude', 'fable', 'Fable 5.2', 'deep', 'Claude\'s writing-focused model'),
  m('claude', 'account', 'Your default', 'balanced', 'Whatever your Claude Code is set to'),
  m('codex', 'gpt-6.3-astra', 'GPT-6.3 Astra', 'deep', 'Hardest work; only if your plan lists it'),
  m('codex', 'gpt-6.2-sol', 'GPT-6.2 Sol', 'balanced', 'Everyday coding and writing; OpenAI\'s recommended pick'),
  m('codex', 'gpt-6.1-terra', 'GPT-6.1 Terra', 'fast', 'Fast and efficient (Codex CLI 0.159 or later)'),
  m('codex', 'gpt-6-luna', 'GPT-6 Luna', 'fast', 'Most efficient, high-volume small tasks'),
  m('codex', 'default', 'Your default', 'balanced', 'The model Codex picks for your plan'),
  m('agy', 'gemini-4-hydrogen-high', 'Gemini Hydrogen (high effort)', 'deep', 'Hydrogen thinking longer: lead, story'),
  m('agy', 'gemini-4-hydrogen', 'Gemini Hydrogen', 'balanced', 'Google\'s all-round model; every plan'),
  m('agy', 'gemini-helium', 'Gemini Helium', 'fast', 'Fast, efficient; every plan'),
  m('agy', 'default', 'Your default', 'balanced', 'The model Antigravity picks for your plan'),
];

/** The model Settings picks first when a job moves to a company: the one each company recommends for this work. */
export const FIRST_PICK: Record<Provider, string> = {claude: 'opus', codex: 'gpt-6.2-sol', agy: 'gemini-4-hydrogen'};

/** "codex:gpt-6.2-sol" -> provider + model id; "opus" -> claude/opus; "codex" -> codex/default. */
export const splitValue = (v: string | undefined): {provider: Provider; id: string} => {
  const x = (v ?? 'account').replace(/^claude:/, '');
  const i = x.indexOf(':');
  const head = i < 0 ? x : x.slice(0, i);
  if (head === 'codex' || head === 'agy') return {provider: head, id: i < 0 ? 'default' : x.slice(i + 1) || 'default'};
  if (head === 'gemini') return {provider: 'agy', id: i < 0 ? 'default' : x.slice(i + 1)};
  return {provider: 'claude', id: x || 'account'};
};
/** The saved value for a provider + model: Claude plain, others "<agent>" for the default or "<agent>:<id>". */
export const joinValue = (provider: Provider, id: string) =>
  provider === 'claude' ? id : id === 'default' ? provider : `${provider}:${id}`;
export const modelsOf = (p: Provider) => CATALOGUE.filter((x) => x.provider === p);
export const catalogueEntry = (v: string) => { const s = splitValue(v); return CATALOGUE.find((x) => x.provider === s.provider && x.id === s.id); };
