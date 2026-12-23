/**
 * Voice credit caps: what a paid voice, sample or audition may cost per run and per month, and what is already used.
 * Money caps are in src/ledger/budget.ts; both are checked before any paid call (src/ledger/paid.ts, cli/audition.ts).
 * Pure functions, tested in gates.test.ts.
 */

export const DEFAULT_CAPS = {perRun: 8000, perMonth: 25000, auditionChars: 200};
/** Caps: env vars win, then the channel's budget (channel.yaml), then the defaults. */
export const capsFromEnv = (env: Record<string, string | undefined> = process.env, budget: Partial<typeof DEFAULT_CAPS> = {}) => ({
  perRun: Number(env.VOICE_MAX_CREDITS_PER_RUN ?? env.ELEVENLABS_MAX_CREDITS_PER_RUN ?? budget.perRun ?? DEFAULT_CAPS.perRun),
  perMonth: Number(env.VOICE_MAX_CREDITS_PER_MONTH ?? env.ELEVENLABS_MAX_CREDITS_PER_MONTH ?? budget.perMonth ?? DEFAULT_CAPS.perMonth),
  auditionChars: Number(env.VOICE_AUDITION_MAX_CHARS ?? env.AUDITION_MAX_CHARS ?? budget.auditionChars ?? DEFAULT_CAPS.auditionChars),
});

/** Credits per character by model. Flash/Turbo cost half. */
export const creditRate = (model: string) => (/flash|turbo/i.test(model) ? 0.5 : 1);

export type LedgerEntry = {at: string; provider: string; slug: string; lang: string; scene: string; voice: string; model: string; chars: number; credits: number; kind: 'voice' | 'audition'};
export const monthOf = (d: Date | string) => new Date(d).toISOString().slice(0, 7);
/** Credits one provider used this calendar month (UTC). Takes any ledger entries (renders etc. have no credits). */
export const usedThisMonth = (ledger: {at: string; provider: string; credits?: number}[], provider: string, now = new Date()) =>
  ledger.filter((e) => e.provider === provider && monthOf(e.at) === monthOf(now)).reduce((a, e) => a + (e.credits ?? 0), 0);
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
