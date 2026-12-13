/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'agents',
  title: 'Coding agents',
  where: '`src/agents`, `vp agents`',
  order: 85,
  docs: 'docs/agents.md',
  summary: 'studio steps on Claude Code, OpenAI Codex, Antigravity (Gemini) or Gemini CLI: choose per step in channel.yaml `models` (`codex:gpt-6.2-sol`); tokens priced per agent in the ledger; `agents.isolate` loads only the platform',
  commands: [
    {name: 'agents', file: 'agents', usage: ['vp agents [--json]   which coding agents are installed and signed in, model prices, Antigravity allow rules']},
  ],
});
