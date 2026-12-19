/**
 * The prompt for Claude's draft reply to a YouTube comment. With `change` and `previous` it is a redraft: the owner
 * said what to change in the current draft ("shorter, warmer, mention part 2") and Claude rewrites it to that.
 * The owner always reads and edits the result before anything is sent.
 */
export type ReplyAsk = {channel: string; rules?: string; videoTitle?: string; author?: string; text: string; context?: string; previous?: string; change?: string};

const RULES = 'Rules: under 400 characters, warm and specific, answer the actual question or thank for the specific point, ' +
  'say "I\'m not sure" rather than invent facts, no links, no hashtags, no emoji unless the commenter used them, same language as the comment. ' +
  'Answer with the reply text only.';

export const replyPrompt = (a: ReplyAsk) => {
  const change = a.change?.trim().slice(0, 1000), previous = a.previous?.trim().slice(0, 9000);
  const redraft = !!(change && previous);
  return [
    `You help the owner of the YouTube channel "${a.channel}" answer a comment. ${redraft ? 'Rewrite the current draft reply the way the owner asks.' : 'Draft ONE reply in the channel\'s voice.'} ` +
      'The owner reads and edits it before anything is sent.',
    `Channel notes:\n${(a.rules ?? '').slice(0, 4000)}`,
    '',
    `Video: ${(a.videoTitle ?? '').slice(0, 200)}`,
    `Comment by ${(a.author ?? 'a viewer').slice(0, 80)}:\n${a.text.slice(0, 3000)}`,
    ...(a.context ? [`Earlier in the thread:\n${a.context.slice(0, 2000)}`] : []),
    ...(redraft ? [`Current draft:\n${previous}`, `What the owner wants changed: ${change}`,
      'Follow the owner\'s request even where it goes past the rules below (a longer reply, a link they name), but never invent facts.'] : []),
    RULES,
  ].join('\n');
};

/** Claude's answer as reply text: no wrapping quotes, capped at YouTube's limit. */
export const cleanReply = (s: string) => s.trim().replace(/^"|"$/g, '').slice(0, 9000);
