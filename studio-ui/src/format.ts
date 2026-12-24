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
/** A length in words: "45 s", "4 min", "1 h 5 min". */
export const span = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h${Math.round((s % 3600) / 60) ? ` ${Math.round((s % 3600) / 60)} min` : ''}`);
export const bytes = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
/** How far a job is, when the end of its log says so: "4 of 9", "12/40", "63%". */
export const jobProgress = (log: string[]): {text: string; part: number} | undefined => {
  for (const l of log.slice(-6).reverse()) {
    const m = /(?:^|[\s([])(\d{1,6})\s?(?:\/|of)\s?(\d{1,6})(?![\d/.])/.exec(l), n = Number(m?.[1]), all = Number(m?.[2]);
    if (m && all > 1 && n <= all) return {text: `${n} of ${all}`, part: n / all};
    const pc = /(\d{1,3})(?:\.\d+)?\s?%/.exec(l);
    if (pc && Number(pc[1]) <= 100) return {text: `${pc[1]}%`, part: Number(pc[1]) / 100};
  }
  return undefined;
};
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
