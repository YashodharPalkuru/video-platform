/**
 * What would suit a video: the template, format, styles and host that fit its story, each with a reason
 * (`vp explainer fit <slug>`, videos/<slug>/fit.json). It only suggests: the owner takes it or leaves it. The quick model
 * reads the topic (and the story, once there is one) next to the libraries; when no model answers, the words of the topic
 * are matched to the styles (src/styles/suggest.ts). Browser-safe.
 */
import {z} from 'zod';
import type {ChoiceKey, Choices, Library} from './choices';

export const FIT_FILE = 'fit.json';
const Part = z.object({id: z.string().min(1).max(60), why: z.string().trim().max(400).default('')});
const Parts = z.object({template: Part.optional(), format: Part.optional(), style: Part.optional(), host: Part.optional(), guests: z.array(Part).max(6).default([])});
/** The next best ones, best first, for an owner who wants to choose (the picker). */
const More = z.object({templates: z.array(Part).max(4).default([]), formats: z.array(Part).max(4).default([]), styles: z.array(Part).max(4).default([])});
const Suggested = Parts.extend({more: More.optional(), /** No topic yet: the owner asked for ideas, so this is only a first guess. */ open: z.boolean().optional()});
export const Fit = Suggested.extend({at: z.string(), /** Who worked it out. */ by: z.string(), /** What it read. */ from: z.enum(['topic', 'story'])});
export type Fit = z.infer<typeof Fit>;
export type FitParts = z.infer<typeof Suggested>;

export type FitTemplate = {id: string; title: string; summary: string; choices: Choices};
type Shelf = Library & {templates: FitTemplate[]};
type Known = {id: string; title: string; summary?: string; bestFor?: string[]};
const list = (xs: Known[]) => xs.map((x) => `- ${x.id}: ${x.title}. ${x.summary ?? ''}${x.bestFor?.length ? ` Best for: ${x.bestFor.slice(0, 4).join('; ')}.` : ''}`).join('\n');

export const fitPrompt = (o: {topic: string; story?: string; viewer?: string; channel?: Choices; shelf: Shelf; bestFor?: (style: string) => string[]}) => {
  const wholeVideo = o.shelf.styles.filter((s) => s.uses?.includes('video')), guests = o.shelf.styles.filter((s) => s.uses?.some((u) => u !== 'video'));
  const withBest = (l: Known[]) => l.map((s) => ({...s, bestFor: o.bestFor?.(s.id)}));
  return `Choose how to make one explainer video. Pick only from the lists below, by id.

<topic>
${o.topic.slice(0, 3000)}
</topic>
${o.story ? `\n<story>\n${o.story.slice(0, 8000)}\n</story>\n` : ''}${o.viewer ? `\nWho watches: ${o.viewer}.\n` : ''}${o.channel?.style ? `\nThe channel usually looks like this: ${o.channel.style}. Suggest another style only when it fits this story clearly better.\n` : ''}
Templates (a template sets the format, style and host together):
${list(o.shelf.templates)}

Formats (how the story is told):
${list(o.shelf.formats)}

Styles for the whole video (how it looks):
${list(withBest(wholeVideo))}

Styles one shot may borrow:
${guests.map((s) => s.id).join(', ')}

Hosts (who the viewer meets):
${list(o.shelf.hosts)}

Answer with one JSON object and nothing else:
{"template": {"id": "", "why": ""}, "format": {"id": "", "why": ""}, "style": {"id": "", "why": ""}, "guests": [{"id": "", "why": ""}], "host": {"id": "", "why": ""},
 "more": {"templates": [{"id": "", "why": ""}], "formats": [{"id": "", "why": ""}], "styles": [{"id": "", "why": ""}]}, "open": false}
Leave "template" out when none really fits: a wrong one is worse than none. The format, style and host are your best choice for this story, whatever the template says. At most 3 guests, only where a moment in this story needs one. In "more", name up to 2 other templates, 2 other formats and 2 other styles that would also suit it, best first, each clearly different from your first choice; leave out what does not suit. "open" is true only when the topic above does not name what the video is about and asks for ideas instead. Each "why" is one plain sentence of at most 20 words about THIS story, for someone who does not know video terms.`;
};

/** The answer's JSON, with every name no library has taken out; undefined = nothing usable in it. */
export const readFit = (answer: string, shelf: Shelf): FitParts | undefined => {
  let raw: unknown;
  try { raw = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)); } catch { return undefined; }
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const one = (x: unknown, ids: {id: string}[]) => { const p = Part.safeParse(x); return p.success && ids.some((y) => y.id === p.data.id) ? p.data : undefined; };
  const template = one(o.template, shelf.templates), format = one(o.format, shelf.formats), host = one(o.host, shelf.hosts);
  const style = one(o.style, shelf.styles.filter((s) => s.uses?.includes('video')));
  const guests = (Array.isArray(o.guests) ? o.guests : []).map((g) => one(g, shelf.styles.filter((s) => s.id !== style?.id && s.uses?.some((u) => u !== 'video')))).filter((g) => !!g).slice(0, 3);
  const more = (o.more && typeof o.more === 'object' ? o.more : {}) as Record<string, unknown>;
  const others = (x: unknown, ids: {id: string}[], first?: {id: string}) => (Array.isArray(x) ? x : []).map((y) => one(y, ids)).filter((y, i, l) => !!y && y.id !== first?.id && l.findIndex((z) => z?.id === y.id) === i).slice(0, 2) as z.infer<typeof Part>[];
  const next = {templates: others(more.templates, shelf.templates, template), formats: others(more.formats, shelf.formats, format), styles: others(more.styles, shelf.styles.filter((s) => s.uses?.includes('video')), style)};
  return template || format || style || host ? {more: next, ...(o.open === true ? {open: true} : {}), ...(template ? {template} : {}), ...(format ? {format} : {}), ...(style ? {style} : {}), ...(host ? {host} : {}), guests} : undefined;
};

/** Without a model: the best style by the topic's words, and the template drawn in it. */
export const fitFromWords = (ranked: {id: string; score: number; why: string}[], guests: {id: string; why: string}[], templates: FitTemplate[]): FitParts => {
  const fits = ranked.filter((x) => x.score > 0).slice(0, 3), top = fits[0], t = top && templates.find((x) => x.choices.style === top.id);
  const part = (x: {id: string; why: string}) => ({id: x.id, why: sentence(x.why)});
  const more = {formats: [], styles: fits.slice(1).map(part), templates: fits.slice(1).flatMap((x) => templates.filter((y) => y.choices.style === x.id).slice(0, 1).map((y) => part({id: y.id, why: x.why})))};
  return {more, ...(top ? {style: {id: top.id, why: sentence(top.why)}} : {}), ...(t ? {template: {id: t.id, why: sentence(top!.why)}} : {}), guests: guests.slice(0, 3).map((g) => ({id: g.id, why: sentence(g.why)}))};
};
/** "the topic mentions \"losing\" → compare" as a plain sentence. */
const sentence = (s: string) => { const x = s.split(' → ')[0]; return x ? `${x[0].toUpperCase()}${x.slice(1)}` : x; };

/** Everything suggested of one kind, best first. */
export const suggested = (fit: FitParts, kind: 'template' | 'format' | 'style') => [...(fit[kind] ? [fit[kind]!] : []), ...(fit.more?.[`${kind}s`] ?? [])];

/** What the suggestion would change, compared with the video as it is now: [{key: 'style', id, why}]. */
export const fitChanges = (fit: FitParts, now: Choices): {key: ChoiceKey; id: string; why: string}[] =>
  (['format', 'style', 'host'] as const).flatMap((key) => (fit[key] && fit[key]!.id !== now[key] ? [{key, ...fit[key]!}] : []));
