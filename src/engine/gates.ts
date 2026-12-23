/**
 * Credit gates: nothing reaches a paid voice provider until the script and the free draft are approved,
 * the cost is shown, and the run fits the per-run and monthly caps.
 *
 *   draft (free, local)  ->  vp approve <sb> script  ->  draft voice + stills/render reviewed
 *   ->  vp approve <sb> draft  ->  vp voice <sb> --final            (prints the estimate, stops)
 *   ->  vp voice <sb> --final --confirm                                       (spends, logs to the ledger)
 *
 * Pure functions here (tested in gates.test.ts); file and network work stays in scripts/.
 */
import {createHash} from 'node:crypto';
import {parseCostLedger} from '../ledger/entry';

/** Providers that cost nothing. Everything else is paid and gated. */
export const FREE_PROVIDERS = new Set(['draft', 'sapi', 'espeak']);
export const isPaid = (provider: string) => !FREE_PROVIDERS.has(provider);

export const DEFAULT_CAPS = {perRun: 8000, perMonth: 25000, auditionChars: 200};
/** Caps: env vars win, then the channel's budget (channel.yaml), then the defaults. */
export const capsFromEnv = (env: Record<string, string | undefined> = process.env, budget: Partial<typeof DEFAULT_CAPS> = {}) => ({
  perRun: Number(env.VOICE_MAX_CREDITS_PER_RUN ?? env.ELEVENLABS_MAX_CREDITS_PER_RUN ?? budget.perRun ?? DEFAULT_CAPS.perRun),
  perMonth: Number(env.VOICE_MAX_CREDITS_PER_MONTH ?? env.ELEVENLABS_MAX_CREDITS_PER_MONTH ?? budget.perMonth ?? DEFAULT_CAPS.perMonth),
  auditionChars: Number(env.VOICE_AUDITION_MAX_CHARS ?? env.AUDITION_MAX_CHARS ?? budget.auditionChars ?? DEFAULT_CAPS.auditionChars),
});

type Sb = {
  scenes: {id: string; narration?: Record<string, string | undefined>; text?: Record<string, Record<string, string | undefined>>}[];
  quantities?: Record<string, unknown>;
  approved?: Approved;
};
export type Approval = {hash: string; at: string};
export type Approved = {script?: Approval; draft?: Approval};

/** Fingerprint of everything that changes what is spoken: narration in every language plus the quantities table. */
export const narrationHash = (sb: Sb): string =>
  createHash('sha1')
    .update(JSON.stringify({n: sb.scenes.map((s) => [s.id, s.narration ?? null]), q: sb.quantities ?? {}}))
    .digest('hex')
    .slice(0, 16);

/** "[VERIFY]" (any case, with or without a note after it) left by the research/script skills. */
export const VERIFY_RE = /\[VERIFY[^\]]*\]/i;
export const verifyLeft = (sb: Sb): string[] => {
  const out: string[] = [];
  for (const s of sb.scenes) {
    for (const [l, v] of Object.entries(s.narration ?? {})) if (v && VERIFY_RE.test(v)) out.push(`${s.id} narration.${l}`);
    for (const [k, t] of Object.entries(s.text ?? {})) for (const [l, v] of Object.entries(t)) if (v && VERIFY_RE.test(v)) out.push(`${s.id} text.${k}.${l}`);
  }
  return out;
};

/** Approve a stage. Draft approval needs a current script approval first. Returns the new `approved` block or an error. */
export const approve = (sb: Sb, stage: 'script' | 'draft', now = new Date()): {approved: Approved} | {error: string} => {
  const hash = narrationHash(sb);
  const v = verifyLeft(sb);
  if (v.length) return {error: `[VERIFY] still in ${v.slice(0, 5).join(', ')}${v.length > 5 ? ` (+${v.length - 5})` : ''}: resolve before approving`};
  if (stage === 'draft' && sb.approved?.script?.hash !== hash) return {error: 'approve the script first (or again: narration changed since the script approval)'};
  return {approved: {...sb.approved, [stage]: {hash, at: now.toISOString()}}};
};

/** Reasons a paid voice run must not start. Empty = allowed. */
export const paidGate = (sb: Sb): string[] => {
  const hash = narrationHash(sb);
  const why: string[] = [];
  const a = sb.approved ?? {};
  if (!a.script) why.push('script not approved: vp approve <storyboard> script');
  else if (a.script.hash !== hash) why.push('narration changed since the script was approved: review, then approve script again');
  if (!a.draft) why.push('draft not approved: voice it free (vp voice), review stills/render, then vp approve <storyboard> draft');
  else if (a.draft.hash !== hash) why.push('narration changed since the draft was approved: re-draft and approve draft again');
  const v = verifyLeft(sb);
  if (v.length) why.push(`[VERIFY] left in ${v.slice(0, 5).join(', ')}${v.length > 5 ? ` (+${v.length - 5})` : ''}`);
  return why;
};

/** Credits per character by model. Flash/Turbo cost half. */
export const creditRate = (model: string) => (/flash|turbo/i.test(model) ? 0.5 : 1);

export type Line = {lang: string; id: string; chars: number; cached: boolean};
export type Estimate = {byLang: Record<string, {lines: number; newLines: number; chars: number; newChars: number; credits: number}>; credits: number};
export const estimate = (lines: Line[], modelFor: (lang: string) => string): Estimate => {
  const byLang: Estimate['byLang'] = {};
  for (const l of lines) {
    const b = (byLang[l.lang] ??= {lines: 0, newLines: 0, chars: 0, newChars: 0, credits: 0});
    b.lines++;
    b.chars += l.chars;
    if (!l.cached) { b.newLines++; b.newChars += l.chars; b.credits += Math.ceil(l.chars * creditRate(modelFor(l.lang))); }
  }
  return {byLang, credits: Object.values(byLang).reduce((a, b) => a + b.credits, 0)};
};

export type LedgerEntry = {at: string; provider: string; slug: string; lang: string; scene: string; voice: string; model: string; chars: number; credits: number; kind: 'voice' | 'audition'};
export const monthOf = (d: Date | string) => new Date(d).toISOString().slice(0, 7);
/** Credits one provider used this calendar month (UTC). Takes any ledger entries (renders etc. have no credits). */
export const usedThisMonth = (ledger: {at: string; provider: string; credits?: number}[], provider: string, now = new Date()) =>
  ledger.filter((e) => e.provider === provider && monthOf(e.at) === monthOf(now)).reduce((a, e) => a + (e.credits ?? 0), 0);
/** Voice-credit ledger lines (the cost ledger's format; bad lines skipped, see src/ledger). */
export const parseLedger = (jsonl: string): LedgerEntry[] => parseCostLedger(jsonl).entries as LedgerEntry[];

/** Cap check for a planned spend. Empty = allowed. */
export const capCheck = (credits: number, used: number, caps: {perRun: number; perMonth: number}): string[] => {
  const why: string[] = [];
  if (credits > caps.perRun) why.push(`run needs ~${credits} credits, over the per-run cap of ${caps.perRun} (VOICE_MAX_CREDITS_PER_RUN): raise the cap (channel settings, Spending limits) or split the run`);
  if (used + credits > caps.perMonth) why.push(`month so far ${used} + this run ~${credits} = ${used + credits}, over the monthly cap of ${caps.perMonth} (VOICE_MAX_CREDITS_PER_MONTH): raise it in channel settings, Spending limits`);
  return why;
};

/** Audition text limit per voice. */
export const auditionCheck = (text: string, max = DEFAULT_CAPS.auditionChars) =>
  text.length > max ? [`audition text is ${text.length} characters; the limit is ${max} per voice`] : [];

export const fmtEstimate = (e: Estimate, provider: string, used: number, caps: {perRun: number; perMonth: number}) =>
  [
    `${provider} cost estimate:`,
    ...Object.entries(e.byLang).map(([l, b]) => `  ${l}: ${b.lines} lines, ${b.chars} chars; ${b.lines - b.newLines} cached, ${b.newLines} to generate = ${b.newChars} chars ~ ${b.credits} credits`),
    `  total ~ ${e.credits} credits (per-run cap ${caps.perRun}; this month ${used} of ${caps.perMonth} used)`,
  ].join('\n');
