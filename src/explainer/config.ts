/** channel.yaml `explainer:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

/** A Claude Code model alias or id, or `codex:<model>` / `agy:<model>` for another agent where a step allows it. */
/** No leading dash: the value is passed to `claude --model`, so it must never read as a flag. */
const Model = z.string().min(1).max(80).regex(/^((claude|codex|agy|gemini):)?\w[\w.\-[\]]*$/, 'a model name such as opus, sonnet or claude-opus-4-8');

/**
 * Who does what in the studio chat. `chat` drives the video (one Claude Code session per video, so Claude only);
 * research, story and critic are subagents it starts with that model; images are painted by an agent on the owner's
 * plan (codex = ChatGPT image, agy = Gemini image). The Setup screen writes this section.
 */
export const Explainer = z.object({
  chat: Model.refine((v) => (!v.includes(':') || v.startsWith('claude:')) && !['codex', 'agy', 'gemini'].includes(v), 'the chat keeps a Claude Code session: a Claude model').default('opus'),
  research: Model.default('sonnet'),
  story: Model.default('opus'),
  critic: Model.default('sonnet'),
  images: z.enum(['codex', 'agy']).default('codex'),
  /** Seconds of end card after the last shot, for YouTube's end screen (it allows 5-20 s). 0 = none. Long videos
      only: Shorts are cut from the shots and never get one. */
  endCard: z.number().refine((n) => n === 0 || (n >= 5 && n <= 20), 'endCard: 0 (none) or 5 to 20 seconds').default(12),
  /** The channel's narrator, offered first at the Voice step. */
  voice: z.object({provider: z.literal('elevenlabs').default('elevenlabs'), id: z.string().min(6), name: z.string().optional()}).optional(),
});
export type ExplainerConfig = z.infer<typeof Explainer>;
export const channelConfig = Explainer.prefault({});
