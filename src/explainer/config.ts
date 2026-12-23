/** channel.yaml `explainer:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

/** A Claude Code model alias or id, or `codex:<model>` / `agy:<model>` for another agent where a step allows it. */
/** No leading dash: the value is passed to `claude --model`, so it must never read as a flag. */
const Model = z.string().min(1).max(80).regex(/^((claude|codex|agy|gemini):)?\w[\w.\-[\]]*$/, 'a model name such as opus, sonnet or claude-opus-4-8');

/** A style's id (templates/styles/<id>). */
const StyleId = z.string().regex(/^[a-z][a-z0-9-]{0,30}$/, 'a style id such as painted or tiny-world');

/**
 * Who does what in the studio. Every job takes any agent: a plain model (opus, sonnet) is Claude Code, `codex:<model>`
 * is Codex, `agy:<model>` Antigravity, a bare `codex` / `agy` that agent's own default. `chat` leads the video (one
 * session per video; the channel's value is the default, picked when a video starts and then kept for that video);
 * research, story and critic are its helpers (`vp helper`); `quick` answers one-off asks (channel drafts, names, idea
 * talk; default: the chat's); images are painted by an agent on the owner's plan (codex = ChatGPT image, agy = Gemini
 * image). The Settings screen writes this section.
 */
export const Explainer = z.object({
  chat: Model.default('opus'),
  research: Model.default('sonnet'),
  story: Model.default('opus'),
  critic: Model.default('sonnet'),
  quick: Model.optional(),
  images: z.enum(['codex', 'agy']).default('codex'),
  /** Seconds of end card after the last shot, for YouTube's end screen (it allows 5-20 s). 0 = none. Long videos
      only: Shorts are cut from the shots and never get one. */
  endCard: z.number().refine((n) => n === 0 || (n >= 5 && n <= 20), 'endCard: 0 (none) or 5 to 20 seconds').default(12),
  /** The channel's narrator, offered first at the Voice step. */
  voice: z.object({provider: z.literal('elevenlabs').default('elevenlabs'), id: z.string().min(6), name: z.string().optional()}).optional(),
  /** The channel's look: main = the style new videos start in (unless the owner picks another), guests = the styles its
      shots may borrow. Empty or absent = the lead suggests a style per video, any style may be a guest. */
  style: z.object({main: StyleId.optional(), guests: z.array(StyleId).max(40).default([])}).optional(),
  /** What else a new video starts with here, where its template says nothing (src/templates/defaults.ts). template: the one
      new videos start from. Absent = the platform's defaults. */
  defaults: z.object({template: z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/).optional(), format: StyleId.optional(), host: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/).optional(), plan: StyleId.optional(), music: z.string().trim().min(1).max(300).optional()}).optional(),
  /** Where the harness (packages/harness) keeps lessons, approvals and jobs: local (files in the channel's
      .harness/store) or dynamo:<table>[@region] (DynamoDB, shared by computers; needs AWS credentials here). The harness
      itself is always on; `cmd`, `steps` and `lead` in an older channel.yaml are ignored. */
  harness: z.object({
    store: z.string().regex(/^(local|dynamo:[\w.-]+(@[a-z0-9-]+)?)$/, 'store: local or dynamo:<table>[@region]').default('local'),
    /** The quality check (vp harness bench) when the instructions or a model changed: ask = the owner starts it, night = it starts by itself. */
    checks: z.enum(['ask', 'night']).default('ask'),
  }).prefault({}),
});
export type ExplainerConfig = z.infer<typeof Explainer>;
export const channelConfig = Explainer.prefault({});

/** Seconds of end card for a video whose shots last `body` seconds: the channel's, cut to YouTube's shortest end screen
 *  (5 s) on a video under a minute, where 12 s of a still card would be a third of it. */
export const endCardSeconds = (set: number | undefined, body: number) => { const s = set ?? 12; return body > 0 && body < 60 ? Math.min(s, 5) : s; };
