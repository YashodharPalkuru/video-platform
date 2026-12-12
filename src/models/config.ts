/** channel.yaml `models:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

/**
 * Which Claude model each kind of studio run uses. A value is a Claude Code `--model` value: an alias (`haiku`,
 * `sonnet`, `opus`, `fable`) or a full model id (`claude-opus-5-5`). Unset = the signed-in account's default model.
 * Aliases follow the newest model of that family (code.claude.com/docs/en/model-config, checked 12 Dec 2026), so
 * a channel.yaml written today does not pin an old model. A mistyped name fails at the run's first request.
 * `STUDIO_CLAUDE_MODEL` in the environment overrides everything here (one model for every run).
 */
const Model = z.string().min(1).regex(/^[\w.\-[\]]+$/, 'a model alias or id, e.g. sonnet or claude-opus-5-5');
const STEP = z.enum(['topic', 'research', 'script', 'visuals', 'thumbnail', 'localize', 'publish']);
export const Models = z.object({
  /** Every Claude run without its own entry below. Unset: the account default. */
  default: Model.optional(),
  /** Per step worker (the run that writes the step's files), e.g. {script: opus, visuals: opus}. */
  steps: z.partialRecord(STEP, Model).default({}),
  /** Autopilot's read-only check of a step (lead off). Reads a few files and answers one JSON line: a small model does it. */
  review: Model.default('haiku'),
  /** The video lead's session (briefs, and its checks when the lead is on). One model: switching inside a session loses the prompt cache. */
  lead: Model.optional(),
  /** Scoped fixes (a rerun that edits only named scenes). Unset: the step's own model. */
  fix: Model.optional(),
});
export type ModelsConfig = z.infer<typeof Models>;
export type ModelRole = {kind: 'step'; step: string; scoped?: boolean} | {kind: 'review'} | {kind: 'lead'};

/** The --model value for a run, or undefined for the account default. */
export const modelFor = (m: ModelsConfig | undefined, role: ModelRole, env: {STUDIO_CLAUDE_MODEL?: string} = {}): string | undefined => {
  if (env.STUDIO_CLAUDE_MODEL) return env.STUDIO_CLAUDE_MODEL;
  if (!m) return role.kind === 'review' ? 'haiku' : undefined;
  if (role.kind === 'review') return m.review;
  if (role.kind === 'lead') return m.lead ?? m.default;
  const own = (m.steps as Record<string, string | undefined>)[role.step];
  return (role.scoped ? m.fix : undefined) ?? own ?? m.default;
};

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = Models.prefault({});
