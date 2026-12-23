/**
 * What a template decides. A template names one format, one style (and its guest styles), one host, a voice and the
 * music in the header of template.md, one line each; the text under it stays prose for the lead. What a line names is
 * taken as it is: no card asks about it again. A line left out is not decided, except guests: none named = every style
 * may be a guest. A video keeps its own copy, so a change for one video never touches the template.
 *
 * A new kind of choice = one entry in CHOICES. Browser-safe.
 */
export type Voice = {id: string; name?: string};
export type Choices = {format?: string; style?: string; guests?: string[]; host?: string; plan?: string; voice?: Voice; music?: string};
export type ChoiceKey = keyof Choices;
/** The libraries a template picks from, by id. */
export type Library = {formats: Named[]; styles: (Named & {uses?: string[]})[]; hosts: HostNamed[]; plans: Named[]};
/** `voice`: the voice that belongs to a channel's own host. `needs`: what the owner has to give before it can be used. */
export type HostNamed = Named & {kind?: string; voice?: string; needs?: string[]};
export type Named = {id: string; title: string; summary?: string};
export const NO_MUSIC = 'none';
export const VOICE_ONLY = 'voice-only';

type Kind<K extends ChoiceKey> = {
  name: string;
  read: (line: string) => Choices[K];
  write: (v: NonNullable<Choices[K]>) => string;
  /** The value as a person reads it. */
  title: (v: NonNullable<Choices[K]>, lib: Library) => string;
  problem?: (v: NonNullable<Choices[K]>, lib: Library) => string | undefined;
  /** False when another choice makes this one mean nothing; the line stays in the header for when that changes. */
  matters?: (c: Choices) => boolean;
};
const titleOf = (list: Named[], id: string) => list.find((x) => x.id === id)?.title ?? id;
const known = (what: string, list: Named[], id: string) => (list.some((x) => x.id === id) ? undefined : `no ${what} "${id}" (${list.map((x) => x.id).join(', ')})`);
const word = (l: string) => l || undefined;

export const CHOICES: {[K in ChoiceKey]-?: Kind<K>} = {
  format: {name: 'Format', read: word, write: (v) => v, title: (v, l) => titleOf(l.formats, v), problem: (v, l) => known('format', l.formats, v)},
  style: {name: 'Style', read: word, write: (v) => v, title: (v, l) => titleOf(l.styles, v),
    problem: (v, l) => known('style', l.styles, v) ?? (l.styles.find((x) => x.id === v)?.uses?.includes('video') === false ? `${titleOf(l.styles, v)} is made for single shots, not a whole video: name it under guests` : undefined)},
  guests: {name: 'Guest styles', read: (l) => (!l || l === 'all' ? [] : l.split(/[\s,[\]]+/).filter(Boolean)), write: (v) => (v.length ? v.join(', ') : 'all'),
    title: (v, l) => (v.length ? v.map((x) => titleOf(l.styles, x)).join(', ') : 'Any style'), problem: (v, l) => v.map((x) => known('style', l.styles, x)).find(Boolean)},
  host: {name: 'Host', read: word, write: (v) => v, title: (v, l) => titleOf(l.hosts, v), problem: (v, l) => known('host', l.hosts, v)},
  plan: {name: 'Host plan', read: word, write: (v) => v, title: (v, l) => titleOf(l.plans, v), problem: (v, l) => known('host plan', l.plans, v), matters: (c) => c.host !== VOICE_ONLY},
  voice: {name: 'Voice', read: (l) => { const [id, ...name] = l.split(/\s+/); return id ? {id, ...(name.length ? {name: name.join(' ')} : {})} : undefined; },
    write: (v) => [v.id, v.name].filter(Boolean).join(' '), title: (v) => v.name ?? v.id, problem: (v) => (/^[A-Za-z0-9]{10,40}$/.test(v.id) ? undefined : `voice: write the voice's id first, then its name (got "${v.id}")`)},
  music: {name: 'Music', read: word, write: (v) => v.replace(/\s+/g, ' '), title: (v) => (v === NO_MUSIC ? 'No music' : v)},
};
export const CHOICE_KEYS = Object.keys(CHOICES) as ChoiceKey[];
const kind = (k: ChoiceKey) => CHOICES[k] as Kind<ChoiceKey>;

const HEAD = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const lineOf = (k: string) => new RegExp(`^${k}:[ \\t]*(.*)$`, 'm');

/** The choices in a template's header. {} = an older template, in prose only: the lead reads it and still asks. */
export const readChoices = (text: string): Choices => {
  const head = text.match(HEAD)?.[1] ?? '';
  const out: Record<string, unknown> = {};
  for (const k of CHOICE_KEYS) {
    const m = head.match(lineOf(k));
    const v = m && kind(k).read(m[1].trim().replace(/^(["'])(.*)\1$/, '$2'));
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out as Choices;
};
/** Whether a choice means anything next to the others (a host plan does nothing for a voice alone). */
export const matters = (c: Choices, k: ChoiceKey) => CHOICES[k].matters?.(c) ?? true;
export const decides = (c: Choices) => Object.keys(c).length > 0;

/** The same text with these choices in its header: `undefined` takes a line out, a key left out stays as it was. */
export const writeChoices = (text: string, change: Partial<Record<ChoiceKey, unknown>>): string => {
  const m = text.match(HEAD);
  const lines = (m?.[1] ?? '').split(/\r?\n/).filter((l) => l && !CHOICE_KEYS.some((k) => k in change && lineOf(k).test(l)));
  for (const k of CHOICE_KEYS) if (change[k] !== undefined) lines.push(`${k}: ${kind(k).write(change[k] as never).replace(/[\r\n]+/g, ' ')}`);
  return `---\n${lines.join('\n')}\n---\n${m ? text.slice(m[0].length) : text}`;
};

/** Every name that is not in a library, in words the owner can act on. */
export const choiceProblems = (c: Choices, lib: Library): string[] =>
  CHOICE_KEYS.flatMap((k) => (c[k] === undefined ? [] : [kind(k).problem?.(c[k] as never, lib)])).filter((x): x is string => !!x);

/** What is decided, in words: [{key, name: "Style", title: "Comic book"}]. */
export const choiceTitles = (c: Choices, lib: Library) =>
  CHOICE_KEYS.flatMap((k) => (c[k] === undefined || !matters(c, k) ? [] : [{key: k, name: CHOICES[k].name, title: kind(k).title(c[k] as never, lib)}]));

/** Choices sent by a browser: known keys only; null = "not decided here, ask me". */
export const choicesFrom = (x: unknown): Partial<Record<ChoiceKey, unknown>> => {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, out: Partial<Record<ChoiceKey, unknown>> = {};
  for (const k of CHOICE_KEYS) if (k in o) out[k] = o[k] === null || o[k] === '' ? undefined : kind(k).read(String(o[k]).trim().slice(0, 300));
  return out;
};

/** The channel's styles as this video uses them: a template that decides things names its own guests, none = all. */
export const stylesFor = (channel: {main?: string; guests: string[]} | undefined, template: string | undefined) => {
  const c = template === undefined ? {} : readChoices(template);
  return decides(c) ? {main: c.style ?? channel?.main, guests: c.guests ?? []} : channel;
};
