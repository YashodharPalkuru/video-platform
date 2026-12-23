/** Small formatters for what the owner reads. */
export const ago = (ms: number) => {
  if (!ms) return '';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'yesterday' : d < 30 ? `${d} days ago` : new Date(ms).toLocaleDateString();
};
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const usd = (n: number) => (n < 0.005 ? '$0' : n < 10 ? `$${n.toFixed(2)}` : `$${Math.round(n).toLocaleString('en-US')}`);
export const count = (n?: number) => (n === undefined ? '—' : n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : n.toLocaleString('en-US'));
/**
 * A studio job's report to the lead (see onDone in cli/studio/jobs.ts) as the owner reads it: one short line, with the log
 * lines and the lead's instructions apart. Undefined for any other message.
 */
export const jobNote = (text: string): {title: string; detail: string} | undefined => {
  const m = /^(The studio finished|The studio's job failed|You stopped|The studio went on): ([^\n]+)(?:\n([\s\S]*))?$/.exec(text);
  if (!m) return undefined;
  const label = m[2].trim().replace(/\.$/, '');
  return {title: `${m[1] === 'The studio finished' ? 'Done' : m[1] === 'You stopped' ? 'Stopped' : m[1] === 'The studio went on' ? 'Went on' : 'Failed'}: ${label}`, detail: (m[3] ?? '').trim()};
};
/** The owner's pick with what the studio told the lead about it ("The studio is making the voice now…"): the pick shows, the rest is behind Details. */
export const pickNote = (text: string): {title: string; detail: string} | undefined => {
  const m = /^(Picked: [\s\S]+?\.) (The studio (?:is|started) [\s\S]+)$/.exec(text);
  return m ? {title: m[1], detail: m[2]} : undefined;
};
