/**
 * A new video's name. Claude reads the owner's first message and proposes a short title; the folder name (slug) comes
 * from that title, not from the raw message ("okay-i-want-to-create-a-series" was the old result). The owner can edit
 * both before the video starts. In a series the slug starts with the series code and episode: ai-e02-what-a-neuron-is.
 * Pure helpers (tested); the Claude call is in cli/studio/routes/new-video.ts.
 */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** Lowercase ASCII words joined by dashes, at most `words` words and `max` characters, whole words only. */
export const slugify = (s: string, words = 7, max = 60) => {
  const parts = s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').filter(Boolean).slice(0, words);
  let out = '';
  for (const p of parts) { const next = out ? `${out}-${p}` : p; if (next.length > max) break; out = next; }
  return out || parts[0]?.slice(0, max) || '';
};

/** `ai` + 2 + "What a neuron is" → ai-e02-what-a-neuron-is. */
export const seriesSlug = (code: string, episode: number, title: string) => {
  const head = `${slugify(code, 3, 16)}-e${String(episode).padStart(2, '0')}`;
  const rest = slugify(title, 6, 60 - head.length - 1);
  return rest ? `${head}-${rest}` : head;
};

/** First free slug: `x`, then `x-2`, `x-3`... */
export const uniqueSlug = (base: string, taken: (s: string) => boolean) => {
  let s = base;
  for (let n = 2; taken(s); n++) s = `${base.replace(/-\d+$/, '')}-${n}`;
  return s;
};

export type NameAsk = {text: string; instructions?: string; channel: string; series?: {title: string; code: string; episode: number}};

export const namePrompt = (a: NameAsk) => [
  'VIDEO_NAME',
  `A YouTube channel ("${a.channel}") is starting a new video. Name it.`,
  `The owner's first message: """${a.text.slice(0, 2000)}"""`,
  a.instructions ? `Their notes for the video: """${a.instructions.slice(0, 1000)}"""` : '',
  a.series ? `It is episode ${a.series.episode} of the series "${a.series.title}". Name this episode, not the series.` : '',
  'Give a working title: what the video explains, in plain words, at most 60 characters, no clickbait, no "Episode N", no emoji.',
  'If the message is about something other than a topic (a request, a question to you), name the topic it leads to.',
  'Answer with JSON only: {"title": "...", "slug": "..."}. slug: 2 to 6 lowercase English words from the title, joined by dashes.',
].filter(Boolean).join('\n');

/** Claude's answer → {title, slug}; anything unusable falls back to the owner's words. */
export const readName = (answer: string, a: NameAsk): {title: string; slug: string; fromClaude: boolean} => {
  let j: {title?: unknown; slug?: unknown} = {};
  try { j = JSON.parse((answer.match(/\{[\s\S]*\}/) ?? [''])[0]); } catch { /* fallback below */ }
  const title = typeof j.title === 'string' ? j.title.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  const fromClaude = !!title;
  const t = title || a.text.replace(/\s+/g, ' ').trim().slice(0, 80);
  const base = typeof j.slug === 'string' && slugify(j.slug, 6) ? j.slug : t;
  const slug = a.series ? seriesSlug(a.series.code, a.series.episode, slugify(base, 6).replace(/-/g, ' ')) : slugify(base, fromClaude ? 6 : 7);
  return {title: t, slug: slug || 'video', fromClaude};
};
