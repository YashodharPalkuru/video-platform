/**
 * Video ideas for a channel's home page. A scout (`vp ideas scout`, once a day at 8:00 by default) reads the channel, its
 * series and their cadence, its past and dropped videos, its numbers and the news, and asks Claude for ideas. They are
 * kept in <channel>/ideas/ideas.json: the owner starts one (the usual naming flow), saves it, drops it with an optional
 * reason (the same words as Drop idea on a video), or talks it through with Claude, which rewrites the idea in place.
 * Every later scout reads what was started, saved and dropped, so it does not suggest the same thing again.
 * Pure helpers here (tested); file reads in readIdeas/writeIdeas; the CLI is cli/ideas.ts, the studio routes
 * cli/studio-ideas.ts.
 */
import {z} from 'zod';

export const IDEAS_FILE = 'ideas/ideas.json';
/** Default run times, local clock of the computer that runs the studio. */
export const DEFAULT_TIMES = ['08:00'];
/** A dropped idea or video keeps its topic off the list this long. */
export const DROP_BLOCK_DAYS = 60;

const Source = z.object({label: z.string().min(1).max(200), url: z.string().url().optional(), date: z.string().max(40).optional()});
export const IdeaKind = z.enum(['series', 'news', 'season', 'comments', 'numbers', 'evergreen', 'saved']);
const Version = z.object({title: z.string(), pitch: z.string(), why: z.string(), at: z.string()});
const TalkMsg = z.object({role: z.enum(['owner', 'claude']), text: z.string(), at: z.string()});
export const Idea = z.object({
  id: z.string().regex(/^[a-z0-9-]{4,40}$/),
  title: z.string().min(1).max(140),
  pitch: z.string().max(600).default(''),
  why: z.string().max(400).default(''),
  kind: IdeaKind.default('evergreen'),
  sources: z.array(Source).max(8).default([]),
  /** A series episode: the series id and the episode number it would be. */
  series: z.object({id: z.string(), episode: z.number().int().positive().optional()}).optional(),
  effort: z.enum(['S', 'M', 'L']).default('M'),
  /** Claude's fit score, 1-10: the home page sorts by it (a due series episode first). */
  score: z.number().min(0).max(10).default(5),
  status: z.enum(['new', 'saved', 'started', 'dropped']).default('new'),
  at: z.string(),
  dropped: z.object({at: z.string(), reason: z.string().optional()}).optional(),
  /** The video it became (status started). */
  video: z.string().optional(),
  /** Earlier wordings, newest last, from talking it through. */
  versions: z.array(Version).default([]),
  talk: z.array(TalkMsg).default([]),
});
export type Idea = z.infer<typeof Idea>;
const Run = z.object({at: z.string(), ok: z.boolean(), error: z.string().optional(), model: z.string().optional(), apiUsd: z.number().optional(),
  kept: z.number().optional(), repeats: z.array(z.string()).optional(), by: z.enum(['schedule', 'owner']).optional()});
export type ScoutRun = z.infer<typeof Run>;
export const IdeasFile = z.object({version: z.literal(1).default(1), ideas: z.array(Idea).default([]), runs: z.array(Run).default([])});
export type IdeasFile = z.infer<typeof IdeasFile>;

// ---- channel.yaml `ideas:` ------------------------------------------------------------------------------------------
export type IdeasConfig = {enabled: boolean; times: string[]; count: number; model?: string; topics: string[]; sources: string[]; news: boolean};
export const ideasConfig = (raw: {enabled?: boolean; times?: string[]; count?: number; model?: string; topics?: string[]; sources?: string[]; news?: boolean} | undefined): IdeasConfig => ({
  enabled: raw?.enabled ?? true, times: raw?.times?.length ? raw.times : DEFAULT_TIMES, count: raw?.count ?? 5,
  ...(raw?.model ? {model: raw.model} : {}), topics: raw?.topics ?? [], sources: raw?.sources ?? [], news: raw?.news ?? true,
});

// ---- when to run ----------------------------------------------------------------------------------------------------
const hm = (t: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
/** The latest run time at or before `now` (local clock), today or yesterday. */
export const lastSlot = (now: Date, times: string[]): Date => {
  const mins = times.map(hm).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!mins.length) return new Date(0);
  const cur = now.getHours() * 60 + now.getMinutes();
  const today = mins.filter((m) => m <= cur);
  const d = new Date(now); d.setSeconds(0, 0);
  if (today.length) { d.setHours(0, today.at(-1)!, 0, 0); return d; }
  d.setDate(d.getDate() - 1); d.setHours(0, mins.at(-1)!, 0, 0); return d;
};
/** The next run time after `now`. */
export const nextSlot = (now: Date, times: string[]): Date => {
  const mins = times.map(hm).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const cur = now.getHours() * 60 + now.getMinutes();
  const d = new Date(now); d.setSeconds(0, 0);
  const later = mins.find((m) => m > cur);
  if (later !== undefined) { d.setHours(0, later, 0, 0); return d; }
  d.setDate(d.getDate() + 1); d.setHours(0, mins[0] ?? 0, 0, 0); return d;
};
/**
 * A scheduled run is due when no run (good or failed) happened since the last run time. A missed time (computer off or
 * asleep, studio stopped) runs once at the next check, not once per missed time. A failure waits for the next time.
 */
export const isDue = (file: IdeasFile, now: Date, times: string[]) => {
  const last = file.runs.at(-1);
  return !last || Date.parse(last.at) < lastSlot(now, times).getTime();
};

// ---- series cadence -------------------------------------------------------------------------------------------------
export type SeriesDue = {id: string; title: string; next: number; lastAt?: string; dueAt?: string; daysLeft?: number};
/** When the next episode is due: the last episode's release + cadence days. No cadence or no release: not dated. */
export const seriesDue = (s: {id: string; title: string; cadence?: number}, episodes: {episode: number; releasedAt?: string}[], now: Date): SeriesDue => {
  const next = Math.max(0, ...episodes.map((e) => e.episode)) + 1;
  const last = episodes.filter((e) => e.releasedAt).sort((a, b) => Date.parse(b.releasedAt!) - Date.parse(a.releasedAt!))[0];
  if (!last || !s.cadence) return {id: s.id, title: s.title, next, ...(last ? {lastAt: last.releasedAt} : {})};
  const due = new Date(Date.parse(last.releasedAt!) + s.cadence * 86_400_000);
  return {id: s.id, title: s.title, next, lastAt: last.releasedAt, dueAt: due.toISOString(), daysLeft: Math.ceil((due.getTime() - now.getTime()) / 86_400_000)};
};

// ---- repeats --------------------------------------------------------------------------------------------------------
const STOP = new Set('a an and are as at be by can do does for from how i in is it its of on or the this to was what when where which who why will with you your we our vs'.split(' '));
export const words = (s: string) => new Set(s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(ies|es|s)$/, '')));
/** Word overlap of two titles, 0..1 (Jaccard on content words). */
export const overlap = (a: string, b: string) => {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return 0;
  let n = 0; for (const w of x) if (y.has(w)) n++;
  return n / (x.size + y.size - n);
};
export const REPEAT_AT = 0.5;
/** The past title this one repeats, if any. A series episode is never a repeat of its own series' earlier episodes by title alone. */
export const repeatOf = (title: string, past: string[]) => past.find((p) => overlap(title, p) >= REPEAT_AT);

// ---- merging a scout's answer -----------------------------------------------------------------------------------------
export const ideaId = (title: string, taken: Set<string>) => {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32).replace(/-$/, '') || 'idea';
  let id = base.length >= 4 ? base : `idea-${base}`, i = 2;
  while (taken.has(id)) id = `${base.slice(0, 36)}-${i++}`;
  return id;
};
/** What blocks a new idea: past videos, started and saved ideas, and drops (idea or video) from the last 60 days. */
export const blockedTitles = (file: IdeasFile, videos: {title: string; dropped?: {at: string}}[], now: Date) => {
  const fresh = (at?: string) => !at || now.getTime() - Date.parse(at) < DROP_BLOCK_DAYS * 86_400_000;
  return [
    ...videos.filter((v) => !v.dropped || fresh(v.dropped.at)).map((v) => v.title),
    ...file.ideas.filter((i) => i.status === 'started' || i.status === 'saved' || (i.status === 'dropped' && fresh(i.dropped?.at))).map((i) => i.title),
  ];
};
/**
 * A new scout result replaces the ideas still waiting (status new); saved, started and dropped ones stay. Repeats of
 * blocked titles are left out (named in `repeats`), and at most `count` new ones are kept, best first.
 */
export const mergeScout = (file: IdeasFile, fresh: Partial<Idea>[], blocked: string[], count: number, at: string): {file: IdeasFile; kept: number; repeats: string[]} => {
  const keep = file.ideas.filter((i) => i.status !== 'new');
  const taken = new Set(keep.map((i) => i.id));
  const repeats: string[] = [];
  const out: Idea[] = [];
  const seen: string[] = [...blocked];
  for (const raw of [...fresh].sort((a, b) => (b.kind === 'series' ? 1 : 0) - (a.kind === 'series' ? 1 : 0) || (b.score ?? 0) - (a.score ?? 0))) {
    if (!raw.title) continue;
    const r = repeatOf(raw.title, seen);
    if (r && raw.kind !== 'series') { repeats.push(`${raw.title} (like "${r}")`); continue; }
    const p = Idea.safeParse({...raw, id: ideaId(raw.title, taken), status: 'new', at, versions: [], talk: []});
    if (!p.success) continue;
    taken.add(p.data.id); seen.push(p.data.title); out.push(p.data);
    if (out.length >= count) break;
  }
  return {file: {...file, ideas: [...out, ...keep]}, kept: out.length, repeats};
};

/** The home page's order: due series episode first, then by score; saved after new. */
export const ranked = (ideas: Idea[]) => [...ideas].sort((a, b) => (a.status === 'saved' ? 1 : 0) - (b.status === 'saved' ? 1 : 0)
  || (b.kind === 'series' ? 1 : 0) - (a.kind === 'series' ? 1 : 0) || b.score - a.score);

// ---- Claude's answers -----------------------------------------------------------------------------------------------
const firstJson = (text: string) => {
  const m = text.match(/```json\s*([\s\S]*?)```/) ?? text.match(/(\{[\s\S]*\})/);
  if (!m) throw new Error('Claude did not answer with JSON');
  return JSON.parse(m[1]);
};
/** The scout's answer: {"ideas": [...]}. Unknown series ids are dropped from the idea (it becomes a single video). */
export const parseScout = (answer: string, seriesIds: string[]): Partial<Idea>[] => {
  const j = firstJson(answer);
  const list = Array.isArray(j) ? j : j?.ideas;
  if (!Array.isArray(list)) throw new Error('Claude answered without an "ideas" list');
  return list.filter((x: any) => x && typeof x.title === 'string').map((x: any) => {
    const sources = (Array.isArray(x.sources) ? x.sources : []).filter((s: any) => s && typeof s.label === 'string')
      .map((s: any) => ({label: String(s.label).slice(0, 200), ...(typeof s.url === 'string' && /^https?:\/\//.test(s.url) ? {url: s.url} : {}), ...(typeof s.date === 'string' ? {date: s.date.slice(0, 40)} : {})})).slice(0, 8);
    const series = x.series && typeof x.series.id === 'string' && seriesIds.includes(x.series.id) ? {id: x.series.id, ...(Number.isInteger(x.series.episode) && x.series.episode > 0 ? {episode: x.series.episode} : {})} : undefined;
    const kind = IdeaKind.safeParse(x.kind).success ? x.kind : 'evergreen';
    return {title: String(x.title).slice(0, 140), pitch: String(x.pitch ?? '').slice(0, 600), why: String(x.why ?? '').slice(0, 400),
      kind: series ? 'series' : kind === 'series' ? 'evergreen' : kind, sources, ...(series ? {series} : {}),
      effort: ['S', 'M', 'L'].includes(x.effort) ? x.effort : 'M', score: Math.max(0, Math.min(10, Number(x.score) || 5))};
  });
};

export type ScoutMaterial = {
  channel: {name: string; audience?: string; about?: string; language: string; topics: string[]; sources: string[]; news: boolean};
  playbook?: string;
  series: (SeriesDue & {about?: string; bible?: string})[];
  videos: {title: string; slug: string; series?: string; episode?: number; published?: boolean; dropped?: {at: string; reason?: string}}[];
  numbers?: string;
  lessons?: string;
  ideas: {title: string; status: string; reason?: string}[];
  now: string;
  count: number;
};
export const scoutPrompt = (m: ScoutMaterial) => [
  `You scout ideas for the next videos of the YouTube channel "${m.channel.name}". Today is ${m.now}.`,
  m.channel.audience ? `Audience: ${m.channel.audience}.` : '', m.channel.about ? `About: ${m.channel.about}` : '',
  m.channel.topics.length ? `Topics the owner wants: ${m.channel.topics.join(', ')}.` : '',
  '',
  `Suggest about ${m.count * 2} ideas; the best ${m.count} are kept. Each is one video this channel would make well, for its audience, in its style.`,
  'Where ideas come from:',
  '- series: for each series below, propose its next episode (2 options when it is due within 7 days). Continue its story so far; set "series": {"id", "episode"}.',
  m.channel.news ? `- news: search the web for news from the last 7 days in the channel's topics${m.channel.sources.length ? ` (start with: ${m.channel.sources.join(', ')})` : ''}. A news idea needs at least 2 independent sources with dates; with one, say "single source" in "why".` : '- news: this channel does not want news ideas.',
  '- season: dates, seasons, festivals, anniversaries coming up for the audience.',
  '- numbers and comments: what the channel\'s numbers say works, and questions viewers asked.',
  '- evergreen: questions this audience keeps asking.',
  'Rules:',
  '- Never repeat a past video, a started or saved idea, or anything dropped (their reasons say why). A real sequel to a past video must say so in "why".',
  '- Write for the owner: plain words. "title" is the video\'s question or promise, under 80 characters. "pitch" is 1-2 sentences: the angle and what the viewer sees. "why" says why now, quoting the fact behind it.',
  '- "sources": [{"label", "url", "date"}] for every news or numbers claim; never invent a source, a number or a date. No source: no claim.',
  '- "effort": S (short, simple), M (usual), L (new scenes, 3D, much research). "score": 1-10 for fit with this channel now.',
  '- "kind": one of series, news, season, comments, numbers, evergreen.',
  'Answer with JSON only: {"ideas": [{"title", "pitch", "why", "kind", "series"?, "sources", "effort", "score"}]}.',
  '',
  m.playbook ? `How this channel explains (playbook, start):\n${m.playbook.slice(0, 3000)}\n` : '',
  `Series:\n${m.series.length ? m.series.map((s) => `- ${s.id}: "${s.title}"${s.about ? ` (${s.about})` : ''}; next episode ${s.next}${s.dueAt ? `, due ${s.dueAt.slice(0, 10)} (${s.daysLeft} days)` : s.lastAt ? `, last released ${s.lastAt.slice(0, 10)}` : ''}${s.bible ? `\n  bible: ${s.bible.slice(0, 1500).replace(/\n+/g, ' ')}` : ''}`).join('\n') : 'none'}\n`,
  `Videos so far:\n${m.videos.length ? m.videos.map((v) => `- ${v.title}${v.series ? ` [${v.series}${v.episode ? ` ep ${v.episode}` : ''}]` : ''}${v.published ? ' (published)' : ''}${v.dropped ? ` (DROPPED${v.dropped.reason ? `: ${v.dropped.reason}` : ''})` : ''}`).join('\n') : 'none yet'}\n`,
  `Earlier ideas:\n${m.ideas.length ? m.ideas.map((i) => `- ${i.title} (${i.status}${i.reason ? `: ${i.reason}` : ''})`).join('\n') : 'none'}\n`,
  m.numbers ? `Numbers (performance/history.csv, latest):\n${m.numbers.slice(0, 4000)}\n` : '',
  m.lessons ? `Lessons the owner kept:\n${m.lessons.slice(-2500)}\n` : '',
].filter((l) => l !== '').join('\n');

/** Talking one idea through: Claude answers and returns the idea rewritten (only what the owner asked to change). */
export const talkPrompt = (idea: Idea, message: string, channel: string, seriesIds: string[]) => [
  `You help the owner of the YouTube channel "${channel}" shape one video idea before it starts. Today is ${new Date().toISOString().slice(0, 10)}.`,
  'The idea now:', JSON.stringify({title: idea.title, pitch: idea.pitch, why: idea.why, kind: idea.kind, series: idea.series, sources: idea.sources, effort: idea.effort}, null, 1),
  idea.talk.length ? `Talk so far:\n${idea.talk.slice(-10).map((t) => `${t.role === 'owner' ? 'Owner' : 'You'}: ${t.text}`).join('\n')}` : '',
  `Owner: ${message}`,
  '',
  'Change only what the owner asks; keep the rest. You may search the web for facts and sources (never invent one).',
  `"series" must be one of ${seriesIds.length ? seriesIds.join(', ') : '(no series)'} or left out.`,
  'Answer with JSON only: {"reply": "<what you changed or your answer, plain words, short>", "idea": {"title", "pitch", "why", "kind", "series"?, "sources", "effort"}}.',
].filter(Boolean).join('\n');
export const parseTalk = (answer: string, seriesIds: string[]): {reply: string; idea?: Partial<Idea>} => {
  const j = firstJson(answer);
  const reply = typeof j?.reply === 'string' ? j.reply : 'Done.';
  if (!j?.idea || typeof j.idea.title !== 'string') return {reply};
  const [idea] = parseScout(JSON.stringify({ideas: [j.idea]}), seriesIds);
  return {reply, idea};
};
/** Apply a talked-through rewrite: the old wording goes to versions. */
export const reword = (idea: Idea, next: Partial<Idea>, at: string): Idea => {
  const changed = next.title !== idea.title || next.pitch !== idea.pitch || next.why !== idea.why;
  return {...idea, ...(changed ? {versions: [...idea.versions, {title: idea.title, pitch: idea.pitch, why: idea.why, at: idea.at}]} : {}),
    title: next.title ?? idea.title, pitch: next.pitch ?? idea.pitch, why: next.why ?? idea.why, kind: next.kind ?? idea.kind,
    sources: next.sources ?? idea.sources, effort: next.effort ?? idea.effort, ...(next.series ? {series: next.series} : {}), at};
};

// ---- the owner's clicks ---------------------------------------------------------------------------------------------
export type IdeaAction = 'save' | 'unsave' | 'drop' | 'restore';
/** Save, unsave, drop (with an optional reason, the same as dropping a video) or restore one idea. */
export const actOn = (file: IdeasFile, id: string, action: IdeaAction, at: string, reason?: string): IdeasFile => {
  const i = file.ideas.find((x) => x.id === id);
  if (!i) throw new Error(`no idea ${id}`);
  if (i.status === 'started') throw new Error('this idea is a video already');
  const next: Idea = action === 'save' ? {...i, status: 'saved'}
    : action === 'unsave' ? {...i, status: 'new'}
    : action === 'drop' ? {...i, status: 'dropped', dropped: {at, ...(reason?.trim() ? {reason: reason.trim().slice(0, 300)} : {})}}
    : (() => { const {dropped: _d, ...rest} = i; return {...rest, status: 'new'} as Idea; })();
  return {...file, ideas: file.ideas.map((x) => (x.id === id ? next : x))};
};
/** The idea became a video: it leaves the home page and blocks repeats. */
export const markStarted = (file: IdeasFile, id: string, slug: string): IdeasFile =>
  ({...file, ideas: file.ideas.map((x) => (x.id === id ? {...x, status: 'started' as const, video: slug} : x))});
/** What starting a video from an idea sends to the naming step: the owner's first message and the series pick. */
export const startText = (i: Idea) => [i.title, i.pitch, i.why ? `Why now: ${i.why}` : '', ...i.sources.map((s) => `Source: ${s.label}${s.date ? ` (${s.date})` : ''}${s.url ? ` ${s.url}` : ''}`)].filter(Boolean).join('\n');
