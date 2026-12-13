/** channel.yaml `models:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';
import {parseModelRef, SESSION_AGENTS, type ModelRef} from '../agents/types';

/**
 * Which Claude model each kind of studio run uses. A value is a Claude Code `--model` value: an alias (`haiku`,
 * `sonnet`, `opus`, `fable`) or a full model id (`claude-opus-5-5`). Unset = the platform default below (DEFAULT_MODELS); `account` = the signed-in account's own default model.
 * Aliases follow the newest model of that family (code.claude.com/docs/en/model-config, checked 12 Dec 2026), so
 * a channel.yaml written today does not pin an old model. A mistyped name fails at the run's first request.
 * `STUDIO_CLAUDE_MODEL` in the environment overrides everything here (one model for every run).
 */
/** `agent:model` runs another coding agent (src/agents): codex:gpt-6.2-sol, agy:gemini-4-carbon, gemini:flash. */
const Model = z.string().min(1).regex(/^((claude|codex|agy|gemini):)?[\w.\-[\]]+$/, 'a model alias or id, e.g. sonnet, claude-opus-5-5 or codex:gpt-6.2-sol');
/** `watch`: the Watch gate's reviewers (vp watch-gate). Unset: opus (see watchModel), not `default`. */
const STEP = z.enum(['topic', 'research', 'script', 'media', 'visuals', 'thumbnail', 'localize', 'publish', 'watch']);
/**
 * Platform defaults: what a channel gets when its channel.yaml says nothing. Chosen from measurement (12 Dec 2026):
 * the same Script brief on three models, two topics, three blind judges. Overall Sonnet 5.8, Opus 8.3, Fable 8.0
 * of 10; Opus and Fable tie, Opus costs half and had no wrong numbers. So the steps that decide what the video says
 * and shows (Topic, Script, Visuals) get Opus, the rest Sonnet, and the read-only check a small model.
 * A channel overrides any single entry; the others keep these values.
 */
export const DEFAULT_MODELS = {
  default: 'sonnet',
  steps: {topic: 'opus', script: 'opus', visuals: 'opus'} as Record<string, string>,
  review: 'haiku',
} as const;
/** "account": no --model flag, so the signed-in Claude account's own default model runs. */
export const ACCOUNT_DEFAULT = 'account';

export const MODEL_STEPS = ['topic', 'research', 'script', 'media', 'visuals', 'thumbnail', 'localize', 'publish'] as const;
export const Models = z.object({
  /** One model for every Claude run of this channel (steps, scene fixes, lead, review). The entries below are kept but not used while this is set. */
  all: Model.optional(),
  /** Every Claude run without its own entry below. Platform default: sonnet. */
  default: Model.optional(),
  /** Per step worker (the run that writes the step's files). Platform default: topic, script, visuals = opus. */
  steps: z.partialRecord(STEP, Model).default({}),
  /** Autopilot's read-only check of a step (lead off). Platform default: haiku. */
  review: Model.optional(),
  /** The video lead's session (briefs, and its checks when the lead is on). One model: switching inside a session loses the prompt cache. Claude only. */
  lead: Model.refine((v) => !v.includes(':') || v.startsWith('claude:'), 'the video lead runs on Claude (it keeps a Claude Code session): a Claude model').optional(),
  /** Scoped fixes (a rerun that edits only named scenes). Unset: the `default` model, not the step's (a fix is small work). */
  fix: Model.optional(),
});
export type ModelsConfig = z.infer<typeof Models>;
export type ModelRole = {kind: 'step'; step: string; scoped?: boolean} | {kind: 'review'} | {kind: 'lead'};

/** Every model the studio would use, after the channel's entries are laid over the platform defaults. */
export type ResolvedModels = {all?: string; default: string; steps: Record<string, string>; review: string; lead: string; fix: string};
export const resolveModels = (m?: ModelsConfig): ResolvedModels => {
  const def = m?.default ?? DEFAULT_MODELS.default;
  const own = (m?.steps ?? {}) as Record<string, string | undefined>;
  const base = DEFAULT_MODELS.steps;
  return {
    ...(m?.all ? {all: m.all} : {}),
    default: def,
    steps: Object.fromEntries(MODEL_STEPS.map((s) => [s, own[s] ?? base[s] ?? def])),
    review: m?.review ?? DEFAULT_MODELS.review,
    lead: m?.lead ?? def,
    fix: m?.fix ?? def,
  };
};

/** The --model value for a run, or undefined for the account default. */
export const modelFor = (m: ModelsConfig | undefined, role: ModelRole, env: {STUDIO_CLAUDE_MODEL?: string} = {}): string | undefined => {
  if (env.STUDIO_CLAUDE_MODEL) return env.STUDIO_CLAUDE_MODEL;
  const r = resolveModels(m);
  const v = r.all ?? (role.kind === 'review' ? r.review : role.kind === 'lead' ? r.lead : role.scoped ? r.fix : r.steps[role.step] ?? r.default);
  return v === ACCOUNT_DEFAULT ? undefined : v;
};

/**
 * Agent + model for a run (src/agents): `codex:gpt-6.2-sol` -> Codex. The video lead and the chat keep Claude
 * sessions, so a lead run whose value names another agent (e.g. through `all`) uses the Claude account default.
 */
export const runModel = (m: ModelsConfig | undefined, role: ModelRole, env: {STUDIO_CLAUDE_MODEL?: string} = {}): ModelRef => {
  const r = parseModelRef(modelFor(m, role, env));
  return role.kind === 'lead' && !SESSION_AGENTS.includes(r.agent) ? {agent: 'claude'} : r;
};

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = Models.prefault({});

/** The smallest channel.yaml `models:` that gives these resolved values: only what differs from the platform. */
export const modelOverrides = (r: ResolvedModels): ModelsConfig | undefined => {
  const steps = Object.fromEntries(MODEL_STEPS.filter((s) => r.steps[s] && r.steps[s] !== (DEFAULT_MODELS.steps[s] ?? r.default)).map((s) => [s, r.steps[s]]));
  const out = {
    ...(r.all ? {all: r.all} : {}),
    ...(r.default !== DEFAULT_MODELS.default ? {default: r.default} : {}),
    ...(Object.keys(steps).length ? {steps} : {}),
    ...(r.review !== DEFAULT_MODELS.review ? {review: r.review} : {}),
    ...(r.lead !== r.default ? {lead: r.lead} : {}),
    ...(r.fix !== r.default ? {fix: r.fix} : {}),
  };
  return Object.keys(out).length ? (out as ModelsConfig) : undefined;
};

/**
 * Agent + model for the Watch gate's reviewers: `models.steps.watch`, else opus (the model the blind tests were
 * calibrated with, 13 Dec 2026: haiku reviewers are untested; quality over cost). `all` and STUDIO_CLAUDE_MODEL still win.
 */
export const watchModel = (m: ModelsConfig | undefined, env: {STUDIO_CLAUDE_MODEL?: string} = {}): ModelRef => {
  const own = (m?.steps as Record<string, string | undefined> | undefined)?.watch;
  if (env.STUDIO_CLAUDE_MODEL || m?.all) return runModel(m, {kind: 'review'}, env);
  return parseModelRef(own === ACCOUNT_DEFAULT ? undefined : own ?? 'opus');
};
