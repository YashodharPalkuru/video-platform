/** Claude Code: the studio's first agent. Arguments and stream parsing live in src/studio/claude.ts. */
import {claudeArgs, claudeEnv, readStreamLine} from '../studio/claude';
import type {Adapter} from './types';

export const claude: Adapter = {
  id: 'claude', label: 'Claude Code', bin: 'claude',
  args: (r) => claudeArgs({prompt: r.prompt, addDirs: r.addDirs, pluginDir: r.pluginDir, resume: r.resume, model: r.model, promptsFlag: !!r.promptsFlag, readOnly: r.readOnly, ...(r.research ? {research: true} : {}), isolate: r.isolate, stdin: r.stdin, mcp: r.mcp}),
  env: claudeEnv,
  parser: () => readStreamLine,
  reportsCost: true,
  skills: 'plugin',
  login: 'claude auth login',
  authStatus: {args: ['auth', 'status', '--text'], signedOut: /not (logged|signed) in/i},
};
