/** Does a video wait for its owner? Read from its chat: the last word is the lead's, and nothing goes on without you. Pure. */
import type {ChatMessage, VideoNeed} from './api-types';

const plain = (t: string) => t.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>|]+/g, '').replace(/\s+/g, ' ').trim();
const short = (t: string, n = 140) => { const x = plain(t); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x; };

/** What the chat waits for, or undefined: the lead has more to do, or the owner spoke last. Ask only while the lead is not answering. */
export const needOf = (messages: ChatMessage[]): VideoNeed | undefined => {
  for (const m of [...messages].reverse()) {
    if (m.limit) return m.limit.taken ? undefined : {id: m.id, kind: 'stopped', text: short(m.text)};
    if (m.queued || m.role === 'studio') continue; // a divider, or a note about a job: what the lead said before it still stands
    if (m.role === 'you') return undefined;
    if (m.status === 'thinking') return {id: m.id, kind: 'stopped', text: 'The lead was interrupted. Say "go on" to continue.'};
    if (m.status === 'failed') return m.text === 'Stopped.' ? undefined : {id: m.id, kind: 'stopped', text: short(`Stopped: ${m.text.replace(/^Stopped: /, '')}`)};
    const blocks = m.blocks ?? [];
    const pick = blocks.find((b) => b.kind === 'pick' && !b.picked);
    if (pick?.kind === 'pick') return {id: m.id, kind: 'pick', text: short(`Your pick: ${pick.question || pick.options.map((o) => o.title).join(', ')}`)};
    if (blocks.some((b) => b.kind === 'publish' && !b.sent)) return {id: m.id, kind: 'publish', text: 'Ready to publish: check the title and thumbnail.'};
    if (blocks.some((b) => b.kind === 'run' && !b.error)) return undefined; // the studio runs a step, then the lead carries on
    return {id: m.id, kind: 'answer', text: short(m.text) || 'The lead answered.'};
  }
  return undefined;
};
