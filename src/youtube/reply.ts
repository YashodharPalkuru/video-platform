/**
 * The prompt for Claude's draft reply to a YouTube comment. With `change` and `previous` it is a redraft: the owner
 * said what to change in the current draft ("shorter, warmer, mention part 2") and Claude rewrites it to that.
 * The owner always reads and edits the result before anything is sent.
 */
/** A published video the reply may link to. */
export type ReplyLink = {title: string; videoId: string; kind?: 'video' | 'short'};
export type ReplyAsk = {channel: string; rules?: string; videoTitle?: string; videoId?: string;
  /** The full video when the comment is on a Short. */ full?: ReplyLink; /** The channel's published videos. */ videos?: ReplyLink[]; author?: string; text: string; context?: string; previous?: string; change?: string};

const RULES = 'Rules: under 400 characters, warm and specific, answer the actual question or thank for the specific point, ' +
  'say "I\'m not sure" rather than invent facts, no links, no hashtags, no emoji unless the commenter used them, same language as the comment. ' +
  'Answer with the reply text only.';

export const replyPrompt = (a: ReplyAsk) => {
  const change = a.change?.trim().slice(0, 1000), previous = a.previous?.trim().slice(0, 9000);
  const redraft = !!(change && previous);
  const link = (id?: string) => id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : '';
  const url = link(a.videoId);
  const others = (a.videos ?? []).filter((v) => link(v.videoId) && v.videoId !== a.videoId && v.videoId !== a.full?.videoId).slice(0, 30);
  return [
    `You help the owner of the YouTube channel "${a.channel}" answer a comment. ${redraft ? 'Rewrite the current draft reply the way the owner asks.' : 'Draft ONE reply in the channel\'s voice.'} ` +
      'The owner reads and edits it before anything is sent.',
    `Channel notes:\n${(a.rules ?? '').slice(0, 4000)}`,
    '',
    `Video: ${(a.videoTitle ?? '').slice(0, 200)}${url ? ` (link: ${url})` : ''}`,
    ...(a.full && link(a.full.videoId) ? [`This is a Short. The full video: "${a.full.title.slice(0, 200)}" ${link(a.full.videoId)}`] : []),
    ...(others.length ? [`Other videos on the channel:\n${others.map((v) => `- ${v.title.slice(0, 120)}${v.kind === 'short' ? ' (Short)' : ''}: ${link(v.videoId)}`).join('\n')}`] : []),
    `Comment by ${(a.author ?? 'a viewer').slice(0, 80)}:\n${a.text.slice(0, 3000)}`,
    ...(a.context ? [`Earlier in the thread:\n${a.context.slice(0, 2000)}`] : []),
    ...(redraft ? [`Current draft:\n${previous}`, `What the owner wants changed: ${change}`,
      'Follow the owner\'s request even where it goes past the rules below (a longer reply, a link they ask for), but never invent facts or links: use only the links listed above or one the owner wrote. If the link asked for is not listed, say so in the reply text as [link?] for the owner to fill.'] : []),
    ...(!redraft && change ? [`What the owner wants in the reply: ${change}`,
      'Follow the owner\'s request even where it goes past the rules below (a longer reply, a link they ask for), but never invent facts or links: use only the links listed above or one the owner wrote. If the link asked for is not listed, say so in the reply text as [link?] for the owner to fill.'] : []),
    RULES,
  ].join('\n');
};

/** Claude's answer as reply text: no wrapping quotes, capped at YouTube's limit. */
export const cleanReply = (s: string) => s.trim().replace(/^"|"$/g, '').slice(0, 9000);
