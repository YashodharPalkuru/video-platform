/** A studio run's log starts with the prompt it was given. Readers that show progress cut the prompt off. */
export const PROMPT_END = '--- end of prompt ---';

/**
 * The log without its prompt block. Logs written before the marker existed have no end: their prompt is skipped up to
 * the first progress line (→ tool use, ✓ ✗ ■ result), which is what the owner wants to see.
 */
export const withoutPrompt = (log: string[]): string[] => {
  if (log[0] !== 'prompt:') return log;
  const end = log.indexOf(PROMPT_END);
  if (end >= 0) return log.slice(end + 1);
  const first = log.findIndex((l, i) => i > 0 && /^(→|✓|✗|■)/.test(l));
  return first >= 0 ? log.slice(first) : [];
};
