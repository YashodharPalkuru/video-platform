/**
 * What vp refuses inside an agent's run (VP_AGENT_RUN=1, set by the studio for every agent it starts): spending money
 * and anything that leaves this computer. Those happen on the owner's click in the studio, whichever agent leads.
 * Claude also has CLAUDE_DENIED; Codex and Antigravity have no such rule list, so vp itself is the gate. Browser-safe.
 */
const PAID_OR_OUTWARD_FLAGS = ['--confirm', '--final', '--upload'];
/** Whole commands that publish, push or spend (status-only subcommands are fine). */
const OUTWARD: Record<string, (args: string[]) => boolean> = {
  push: () => true,
  // The whole studio (and `vp studio test`, which starts agents of its own): never from inside an agent's run.
  studio: () => true,
  store: (a) => a[0] === 'push',
  audition: () => true,
  youtube: (a) => !['status', undefined].includes(a[0]),
};

/** Commands only the studio starts (as jobs): an agent running one would start another agent inside its own run. */
const STUDIO_ONLY = ['harness-step'];
/** The owner's side of the harness (approve, run jobs, add lessons): an agent uses the harness tools, never this. */
const OWNER_ONLY = ['harness'];

/** Why vp refuses this command in an agent run, or undefined when it may run. */
export const agentRunRefusal = (cmd: string, args: string[], env: Record<string, string | undefined>): string | undefined => {
  if (env.VP_AGENT_RUN !== '1') return undefined;
  const flag = args.find((a) => PAID_OR_OUTWARD_FLAGS.some((f) => a === f || a.startsWith(`${f}=`)));
  if (flag) return `${flag} spends money or publishes: the owner does that with a click in the studio. Stop here and tell the owner it is ready.`;
  if (STUDIO_ONLY.includes(cmd)) return `vp ${cmd} is started by the studio: end your message with a run block instead.`;
  if (OWNER_ONLY.includes(cmd)) return `vp ${cmd} is the owner's: use the harness tools you have, or stop and tell the owner.`;
  if (OUTWARD[cmd]?.(args)) return `vp ${cmd}${args[0] ? ` ${args[0]}` : ''} reaches outside this computer: the owner does that in the studio. Stop here and tell the owner it is ready.`;
  return undefined;
};
