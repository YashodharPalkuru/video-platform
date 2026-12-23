/** Agent registry: which CLI runs a step, chosen per run by the model value ("codex:gpt-6.2-sol", plain = Claude). */
import {claude} from './claude';
import {codex} from './codex';
import {agy, gemini} from './google';
import type {Adapter, AgentId} from './types';

export * from './types';
export {planLimit} from './limit';
export {priceFor, tokensUsd, AGENT_PRICES, AGENT_PRICES_AS_OF} from './prices';
export {AGY_ALLOW} from './google';

export const ADAPTERS: Record<AgentId, Adapter> = {claude, codex, agy, gemini};
export const adapter = (id: AgentId = 'claude') => ADAPTERS[id];

/**
 * How the step's skill reaches an agent without a plugin system the platform ships to: the prompt names the
 * SKILL.md file (and its folder for any files it mentions). All the video-* skills are plain Markdown with no
 * Claude-only tools, so any agent can follow them.
 */
export const skillByPath = (platform: string, skill: string) =>
  `Read ${platform}/skills/${skill}/SKILL.md first and follow it as your instructions for this step, including its "Channel context" step (channel.yaml, playbook/, lessons/). Files it names are relative to ${platform}/skills/${skill}/.`;
