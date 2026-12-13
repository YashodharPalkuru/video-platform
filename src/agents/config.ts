/** channel.yaml `agents:` (registered through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

const Price = z.object({input: z.number().nonnegative(), cachedInput: z.number().nonnegative(), output: z.number().nonnegative()});
export const Agents = z.object({
  /**
   * Runs load only what the platform gives them: Claude skips user settings (your plugins, hooks) and MCP servers
   * not passed by the studio (--setting-sources project,local --strict-mcp-config); Codex skips ~/.codex/config.toml.
   * Default off.
   */
  isolate: z.boolean().default(false),
  /** Extra or corrected API prices per model, USD per 1M tokens (src/agents/prices.ts has the defaults). */
  prices: z.record(z.string(), Price).default({}),
});
export type AgentsConfig = z.infer<typeof Agents>;
export const channelConfig = Agents.prefault({});
