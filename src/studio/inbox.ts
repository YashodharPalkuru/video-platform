/** The owner's inbox as the studio shows it, from what `vp harness inbox --json` prints. Pure. */
import type {InboxView, LessonLevel} from './api-types';

/** The parts of the harness's records the studio reads: this output is the contract between the two. */
export type HarnessInbox = {
  approvals: {id: string; kind: 'vp' | 'lesson'; status: string; at: string; reason: string; risk: string; argv?: string[]; lessonId?: string; run?: string; quote?: string; note?: string; result?: {code: number | null; tail: string}}[];
  lessons: {id: string; text: string; status: string; at: string; source: string; why?: string; expires?: string; level?: LessonLevel; video?: string}[];
};

/** The video whose lead filed it (its run is lead-<slug>). */
export const slugOf = (a: {run?: string}) => /^lead-([a-z0-9][a-z0-9-]*)$/.exec(a.run ?? '')?.[1];

export const inboxView = (h: HarnessInbox, now = Date.now()): InboxView => ({
  waiting: h.approvals.filter((a) => a.status === 'pending' || a.status === 'failed').map((a) => {
    const l = a.kind === 'lesson' ? h.lessons.find((x) => x.id === a.lessonId) : undefined;
    const slug = slugOf(a);
    const failed = a.status === 'failed' ? a.note ?? a.result?.tail.trim().split('\n').at(-1) ?? 'it failed' : undefined;
    return {id: a.id, kind: a.kind === 'lesson' ? 'lesson' as const : 'command' as const, at: a.at,
      text: l?.text ?? a.reason, paid: a.risk === 'paid', outward: a.risk === 'outward',
      ...(a.kind === 'lesson' ? {level: l?.level ?? 'channel'} : {}), ...(l?.why ? {why: l.why} : {}), ...(a.argv ? {command: `vp ${a.argv.join(' ')}`} : {}), ...(a.quote ? {quote: a.quote} : {}), ...(slug ? {slug} : {}), ...(failed !== undefined ? {failed} : {})};
  }),
  lessons: h.lessons.filter((l) => l.status === 'active' && !(l.expires && Date.parse(l.expires) <= now)).map(({id, text, source, at, level = 'channel', video}) => ({id, text, source, at, level, ...(video ? {video} : {})})),
});
