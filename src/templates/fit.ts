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
export const Fit = Parts.extend({at: z.string(), /** Who worked it out. */ by: z.string(), /** What it read. */ from: z.enum(['topic', 'story'])});
export type Fit = z.infer<typeof Fit>;
export type FitParts = z.infer<typeof Parts>;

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
{"template": {"id": "", "why": ""}, "format": {"id": "", "why": ""}, "style": {"id": "", "why": ""}, "guests": [{"id": "", "why": ""}], "host": {"id": "", "why": ""}}
Leave "template" out when none really fits: a wrong one is worse than none. The format, style and host are your best choice for this story, whatever the template says. At most 3 guests, only where a moment in this story needs one. Each "why" is one plain sentence of at most 20 words about THIS story, for someone who does not know video terms.`;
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
  return template || format || style || host ? {...(template ? {template} : {}), ...(format ? {format} : {}), ...(style ? {style} : {}), ...(host ? {host} : {}), guests} : undefined;
};

/** Without a model: the best style by the topic's words, and the template drawn in it. */
export const fitFromWords = (ranked: {id: string; score: number; why: string}[], guests: {id: string; why: string}[], templates: FitTemplate[]): FitParts => {
  const top = ranked.find((x) => x.score > 0), t = top && templates.find((x) => x.choices.style === top.id);
  return {...(top ? {style: {id: top.id, why: sentence(top.why)}} : {}), ...(t ? {template: {id: t.id, why: sentence(top!.why)}} : {}), guests: guests.slice(0, 3).map((g) => ({id: g.id, why: sentence(g.why)}))};
};
/** "the topic mentions \"losing\" → compare" as a plain sentence. */
const sentence = (s: string) => { const x = s.split(' → ')[0]; return x ? `${x[0].toUpperCase()}${x.slice(1)}` : x; };

/** What the suggestion would change, compared with the video as it is now: [{key: 'style', id, why}]. */
export const fitChanges = (fit: FitParts, now: Choices): {key: ChoiceKey; id: string; why: string}[] =>
  (['format', 'style', 'host'] as const).flatMap((key) => (fit[key] && fit[key]!.id !== now[key] ? [{key, ...fit[key]!}] : []));
