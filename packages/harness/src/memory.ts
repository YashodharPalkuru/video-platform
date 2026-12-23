/**
 * The channel's memory in the shared store: lessons that every engine reads before it works.
 *
 * A lesson has a source (which video, run or person it came from), a date, optional tags and an optional expiry, so
 * old taste rules fade instead of piling up. Agents may only PROPOSE a lesson: it waits in the approvals inbox and
 * counts once the owner approves it. The channel's own files (CLAUDE.md, playbook/, lessons/) stay the base; store
 * lessons come on top of them.
 *
 * A lesson holds at one of three levels: one video, one channel, or every channel (the platform). Where two disagree
 * the video's wins, then the channel's, then the platform's. A video's lesson is the owner's word about that video
 * only, so it counts at once; the other two wait for the owner.
 */
import {newId, update, type DocStore, type Item} from './store';

export type LessonStatus = 'proposed' | 'active' | 'retired';
/** Highest first: the order they win in. */
export const LEVELS = ['video', 'channel', 'platform'] as const;
export type Level = (typeof LEVELS)[number];
/** No level: a channel lesson, as every one was before levels. `video`: the video a video lesson is about. */
export type Lesson = {level?: Level; video?: string; id: string; text: string; status: LessonStatus; at: string; source: string; by: string; tags: string[]; expires?: string; why?: string};

const pk = (channel: string) => `MEM#${channel}`;
const of = (i: Item): Lesson => { const {pk: _p, sk: _s, _v, ...rest} = i; return rest as unknown as Lesson; };

export const addLesson = async (s: DocStore, channel: string, l: {text: string; source: string; by: string; tags?: string[]; expiresDays?: number; why?: string; active?: boolean; level?: Level; video?: string}): Promise<Lesson> => {
  const text = l.text.trim();
  if (text.length < 8) throw new Error('a lesson needs a full sentence');
  const same = (t: string) => norm(t).replace(/ /g, '');
  const dup = (await listLessons(s, channel)).find((x) => same(x.text) === same(text) && x.video === l.video);
  if (dup) return dup; // a retired or declined one stays retired: the owner already said no
  const lesson: Lesson = {id: newId(), text, status: l.active ? 'active' : 'proposed', at: new Date().toISOString(), source: l.source, by: l.by,
    tags: (l.tags ?? []).map((t) => t.toLowerCase()), ...(l.expiresDays ? {expires: new Date(Date.now() + l.expiresDays * 864e5).toISOString()} : {}), ...(l.why ? {why: l.why} : {}), ...(l.level ? {level: l.level} : {}), ...(l.video ? {video: l.video} : {})};
  await s.put({pk: pk(channel), sk: lesson.id, ...lesson}, {ifVersion: 0});
  return lesson;
};

export const listLessons = async (s: DocStore, channel: string, status?: LessonStatus) =>
  (await s.query(pk(channel))).map(of).filter((l) => !status || l.status === status);

export const setLessonStatus = async (s: DocStore, channel: string, id: string, status: LessonStatus) => {
  const r = await update(s, pk(channel), id, (cur) => (cur ? {...cur, pk: pk(channel), sk: id, status} : undefined));
  if (!r) throw new Error(`no lesson ${id}`);
  return of(r);
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0900-\u0dff]+/g, ' ').trim();
const words = (s: string) => new Set(norm(s).split(' ').filter((w) => w.length > 2));

/** Lessons that count now, best match for the query first (word overlap, then newest). */
const rank = (ls: Lesson[], q: {query?: string; tags?: string[]; limit?: number}, now: number): Lesson[] => {
  const qw = words(q.query ?? ''), tags = (q.tags ?? []).map((t) => t.toLowerCase());
  return ls
    .filter((l) => l.status === 'active' && (!l.expires || Date.parse(l.expires) > now))
    .filter((l) => !tags.length || tags.some((t) => l.tags.includes(t)))
    .map((l) => { const w = words(`${l.text} ${l.tags.join(' ')}`); let hit = 0; for (const x of qw) if (w.has(x)) hit++; return {l, hit}; })
    .filter((x) => !qw.size || x.hit > 0)
    .sort((a, b) => b.hit - a.hit || (a.l.at < b.l.at ? 1 : -1))
    .slice(0, q.limit ?? 20)
    .map((x) => x.l);
};

/** Where one channel's lessons live: its own store, and the store every channel shares (none: no platform level). */
export type Memory = {store: DocStore; channel: string; platform?: DocStore};
/** The platform's place in a store: no channel id has spaces. The local store makes it a folder name, so nothing Windows refuses. */
const EVERY = 'every channel';
export const levelOf = (l: Pick<Lesson, 'level'>): Level => l.level ?? 'channel';
const place = (m: Memory, level: Level): [DocStore, string] => {
  if (level !== 'platform') return [m.store, m.channel];
  if (!m.platform) throw new Error('this run has no memory shared by every channel');
  return [m.platform, EVERY];
};

export const allLessons = async (m: Memory): Promise<Lesson[]> =>
  [...await listLessons(m.store, m.channel), ...(m.platform ? await listLessons(m.platform, EVERY) : [])];

type NewLesson = Parameters<typeof addLesson>[2];
/** Add a lesson at its level. A lesson the owner already has, or already declined, for the channel or for all of them is returned instead. */
export const remember = async (m: Memory, l: NewLesson & {level?: Level}): Promise<Lesson> => {
  const level = l.level ?? 'channel';
  if (level === 'video' && !l.video) throw new Error('a lesson for one video needs the video\'s slug');
  const known = level === 'video' ? undefined : (await allLessons(m)).find((x) => !x.video && norm(x.text) === norm(l.text));
  if (known) return known;
  const [s, ch] = place(m, level);
  return addLesson(s, ch, {...l, level, video: level === 'video' ? l.video : undefined, active: l.active || level === 'video'});
};

const find = async (m: Memory, id: string): Promise<Lesson> => {
  const l = (await allLessons(m)).find((x) => x.id === id);
  if (!l) throw new Error(`no lesson ${id}`);
  return l;
};
export const setLesson = async (m: Memory, id: string, status: LessonStatus): Promise<Lesson> => {
  const [s, ch] = place(m, levelOf(await find(m, id)));
  return setLessonStatus(s, ch, id, status);
};
/** The owner takes a proposed lesson, at the level they choose: at another level than proposed, it moves there. */
export const acceptLesson = async (m: Memory, id: string, level?: Level, video?: string): Promise<Lesson> => {
  const l = await find(m, id);
  if (!level || level === levelOf(l)) return setLesson(m, id, 'active');
  if (level === 'video' && !video) throw new Error('this lesson did not come from a video, so it cannot be for one video only');
  const [s, ch] = place(m, level), {id: _i, at: _a, status: _s, expires: _e, video: _v, ...rest} = l;
  const moved = await addLesson(s, ch, {...rest, level, ...(level === 'video' ? {video} : {}), active: true,
    ...(l.expires ? {expiresDays: Math.max(1, Math.ceil((Date.parse(l.expires) - Date.now()) / 864e5))} : {})});
  if (moved.status !== 'active') await setLessonStatus(s, ch, moved.id, 'active');
  await setLesson(m, id, 'retired'); // last: a failure above leaves the proposal as it was
  return {...moved, status: 'active'};
};

/** The lessons that count for a video (or for the channel, without one), the level that wins first. The limit is per level. */
export const lessonsFor = async (m: Memory, q: {video?: string; query?: string; tags?: string[]; limit?: number} = {}, now = Date.now()): Promise<Lesson[]> => {
  const all = (await allLessons(m)).filter((l) => levelOf(l) !== 'video' || (q.video && l.video === q.video));
  return LEVELS.flatMap((level) => rank(all.filter((l) => levelOf(l) === level), q, now));
};

/** Active lessons of other videos that say much the same: the sign that it is the owner's taste, not one video's. */
export const saidBefore = async (m: Memory, l: Lesson): Promise<Lesson[]> => {
  const w = words(l.text);
  const share = (x: Lesson) => { const o = words(x.text); return [...w].filter((y) => o.has(y)).length / Math.max(1, Math.min(w.size, o.size)); };
  return (await allLessons(m)).filter((x) => x.status === 'active' && levelOf(x) === 'video' && x.video !== l.video && share(x) >= 0.6);
};

const HEAD: Record<Level, string> = {video: 'This video only (wins over everything below)', channel: 'Every video of this channel', platform: 'Every channel (the channel and the video win over these)'};
const line = (l: Lesson) => `- ${l.text} (${l.source}, ${l.at.slice(0, 10)}${l.tags.length ? `, ${l.tags.join(' ')}` : ''})`;
export const formatLessons = (ls: Lesson[]) => LEVELS.flatMap((level) => {
  const xs = ls.filter((l) => levelOf(l) === level);
  return xs.length ? [`### ${HEAD[level]}\n${xs.map(line).join('\n')}`] : [];
}).join('\n\n');
