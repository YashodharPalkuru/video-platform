/**
 * Templates: a reusable recipe for a kind of video, kept at the workspace level so every channel can use it:
 * <workspace>/templates/<id>/template.md (+ previews/*.png|jpg). Its header names what it decides (format, style, guests,
 * host, voice, music: choices.ts) and the text under it is the rest (pacing, structure, rules). The platform ships some
 * in templates/videos/<id>/, read-only: a workspace template with the same id wins.
 * Every video has its own videos/<slug>/template.md (so its Claude reads it, and git keeps it with the video): the
 * template's text with this video's choices in the header, or the header alone; {"template": id} is in video.json. A template can be written with Claude from the owner's words or a style
 * guide, or drafted from a finished video: its chat, picks (and what was turned down), story, shots, look, voice, music.
 */
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {extname, join} from 'node:path';

export const TEMPLATES_DIR = 'templates';
/** The platform's own templates, inside the package. */
export const SHIPPED_DIR = join('templates', 'videos');
export const TEMPLATE_FILE = 'template.md';
const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const PIC = /\.(png|jpe?g|webp)$/i;

import type {Template, TemplateSummary} from '../studio/api-types';
import {CHOICE_KEYS, choiceProblems, choiceTitles, decides, NO_MUSIC, readChoices, VOICE_ONLY, writeChoices, type ChoiceKey, type Choices, type Library} from './choices';
import {layered, type Source, type Sources} from './defaults';
export type {Template, TemplateSummary};

const front = (text: string) => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const get = (k: string) => m?.[1].match(new RegExp(`^${k}:\\s*(.*)$`, 'm'))?.[1].trim().replace(/^["']|["']$/g, '');
  return {title: get('title'), summary: get('summary'), from: get('from')};
};
export const templatesRoot = (ws: string) => join(ws, TEMPLATES_DIR);
const dirOf = (ws: string, id: string) => { if (!ID.test(id)) throw new Error('bad template id'); return join(templatesRoot(ws), id); };

const shippedRoot = (platform: string) => join(platform, SHIPPED_DIR);
/** The template's folder: the workspace's, else the platform's (when `platform` is given). */
const find = (ws: string, id: string, platform?: string): {dir: string; shipped: boolean} | null => {
  const own = dirOf(ws, id);
  if (existsSync(join(own, TEMPLATE_FILE))) return {dir: own, shipped: false};
  const d = platform && join(shippedRoot(platform), id);
  return d && existsSync(join(d, TEMPLATE_FILE)) ? {dir: d, shipped: true} : null;
};
const idsIn = (root: string) => (existsSync(root) ? readdirSync(root).filter((id) => ID.test(id) && existsSync(join(root, id, TEMPLATE_FILE))) : []);

/** The workspace's templates, newest first, then the platform's. */
export function listTemplates(ws: string, platform?: string): TemplateSummary[] {
  const own = idsIn(templatesRoot(ws)), rest = platform ? idsIn(shippedRoot(platform)).filter((id) => !own.includes(id)) : [];
  return [...own.map((id) => summarize(id, join(templatesRoot(ws), id))).sort((a, b) => b.updated - a.updated), ...rest.map((id) => summarize(id, join(shippedRoot(platform!), id), true))];
}
const summarize = (id: string, d: string, shipped = false): TemplateSummary => {
  const f = join(d, TEMPLATE_FILE), text = readFileSync(f, 'utf8'), fm = front(text);
  const pd = join(d, 'previews');
  const previews = existsSync(pd) ? readdirSync(pd).filter((x) => PIC.test(x)).sort().map((x) => `previews/${x}`) : [];
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
  const summary = fm.summary ?? body.split('\n').find((l) => l.trim() && !l.startsWith('#'))?.trim() ?? '';
  return {id, title: fm.title ?? body.match(/^#\s+(.+)$/m)?.[1] ?? id, summary: summary.slice(0, 300), updated: statSync(f).mtimeMs, previews, choices: readChoices(text), ...(shipped ? {shipped} : {}), ...(fm.from ? {from: fm.from} : {})};
};
export const readTemplate = (ws: string, id: string, platform?: string): Template | null => {
  const at = find(ws, id, platform);
  return at ? {...summarize(id, at.dir, at.shipped), text: readFileSync(join(at.dir, TEMPLATE_FILE), 'utf8')} : null;
};
export const templateFile = (ws: string, id: string, rel: string, platform?: string) => {
  if (!/^previews\/[\w.-]+$/.test(rel) || !PIC.test(rel)) throw new Error('not a preview');
  return join(find(ws, id, platform)?.dir ?? dirOf(ws, id), rel);
};
export const saveTemplate = (ws: string, id: string, text: string) => {
  const d = dirOf(ws, id);
  mkdirSync(d, {recursive: true});
  writeFileSync(join(d, TEMPLATE_FILE), text.endsWith('\n') ? text : `${text}\n`);
  return summarize(id, d);
};
/** A new id. With `platform`, never the id of one of its templates: a workspace's own would hide it. */
export const templateId = (ws: string, title: string, platform?: string) => {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().split(/[\s_-]+/).filter(Boolean).slice(0, 6).join('-').slice(0, 50) || 'template';
  let id = base === 'draft' ? 'draft-template' : base;
  const taken = (x: string) => existsSync(join(templatesRoot(ws), x)) || (!!platform && existsSync(join(shippedRoot(platform), x)));
  for (let n = 2; taken(id); n++) id = `${base}-${n}`;
  return id;
};
/** A new template from a video's set-up: its choices under a name; the words come from the template it started from, if any. */
export const templateFromChoices = (o: {title: string; summary: string; choices: Choices; base?: string}) => {
  const line = (s: string) => s.replace(/\s+/g, ' ').trim(), title = line(o.title);
  const body = o.base?.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').replace(/^\s*# .*\n/, '').trim();
  return writeChoices(`---\ntitle: ${title}\nsummary: ${line(o.summary)}\nfrom: saved from a video's set-up\n---\n# ${title}\n${body ? `\n${body}\n` : ''}`, o.choices);
};
/** Up to `n` pictures from a finished video, spread over its images (look/, images/, photos/), as the template's previews. */
export const copyPreviews = (ws: string, id: string, vdir: string, n = 4) => {
  const pics: string[] = [];
  // the finished video's own frames first: the middle frame of each rendered shot (scenes/<shot>/*.png)
  const sc = join(vdir, 'scenes');
  if (existsSync(sc)) for (const shot of readdirSync(sc).sort()) {
    const d = join(sc, shot);
    if (!statSync(d).isDirectory()) continue;
    const fr = readdirSync(d).filter((f) => PIC.test(f)).sort();
    if (fr.length) pics.push(join(d, fr[Math.floor(fr.length / 2)]));
  }
  if (!pics.length) for (const sub of ['look', 'images', 'photos', 'visuals']) {
    const d = join(vdir, sub);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).sort()) if (PIC.test(f) && statSync(join(d, f)).size < 8e6) pics.push(join(d, f));
  }
  if (!pics.length) return 0;
  const pick = Array.from({length: Math.min(n, pics.length)}, (_, i) => pics[Math.floor(i * pics.length / Math.min(n, pics.length))]);
  const pd = join(dirOf(ws, id), 'previews');
  mkdirSync(pd, {recursive: true});
  pick.forEach((p, i) => copyFileSync(p, join(pd, `${String(i + 1).padStart(2, '0')}${extname(p).toLowerCase()}`)));
  return pick.length;
};
const readObj = (f: string): Record<string, unknown> => { try { return JSON.parse(readFileSync(f, 'utf8')) ?? {}; } catch { return {}; } };
/** Who made a choice, as picks.json keeps it. No `by` = the owner's own pick; a template's or the channel's is no sign of taste. */
type Mark = {title: string; option: string; at: string; voice?: string; by?: string};
export type StartOptions = {
  /** Its template's id; none = the channel's and the platform's defaults alone. */
  template?: string; platform?: string; lib?: Library;
  /** The channel's own choices (channelChoices), taken where the template says nothing. */
  channel?: Choices;
  /** The owner's changes for this one video; a key set to undefined = ask me. */
  changes?: Partial<Record<ChoiceKey, unknown>>};
/**
 * What a video is made with, written once: its own template.md (the template's text, or a header alone) with every
 * choice in the header, video.json {template}, and picks.json saying who decided what. Also how a video changes to
 * another template later. A template that decides nothing (prose only) is copied as it is, and the lead asks as before.
 */
export const startFrom = (ws: string, vdir: string, o: StartOptions) => {
  const t = o.template ? readTemplate(ws, o.template, o.platform) : null;
  if (o.template && !t) throw new Error(`no template ${o.template}`);
  const {choices, from} = layered({template: t?.choices, channel: o.channel, changes: o.changes, lib: o.lib});
  const bad = o.lib ? choiceProblems(choices, o.lib) : [];
  if (bad.length) throw new Error(`${t ? `the template "${t.title}"` : 'the channel\'s defaults'} cannot be used: ${bad.join('; ')}`);
  mkdirSync(vdir, {recursive: true});
  const every = Object.fromEntries(CHOICE_KEYS.map((k) => [k, choices[k]]));
  writeFileSync(join(vdir, TEMPLATE_FILE), t && !decides(choices) ? t.text : writeChoices(t?.text ?? '', every));
  const f = join(vdir, 'video.json'), {template: _was, ...video} = readObj(f);
  if (t || _was || existsSync(f)) writeFileSync(f, `${JSON.stringify({...video, ...(t ? {template: t.id} : {})}, null, 2)}\n`);
  const pf = join(vdir, 'picks.json'), picks = readObj(pf) as Record<string, Mark>;
  for (const k of CHOICE_KEYS) if (picks[k]?.by || k in choices) delete picks[k];
  for (const c of choiceTitles(choices, o.lib ?? NO_LIBRARY)) { const by = from[c.key]; picks[c.key] = markOf(choices, c, by === 'you' ? undefined : by === 'template' ? `template:${t!.id}` : by); }
  if (Object.keys(picks).length || existsSync(pf)) writeFileSync(pf, `${JSON.stringify(picks, null, 2)}\n`);
  return {template: t ? {id: t.id, title: t.title} : undefined, choices, from};
};
export const NO_LIBRARY: Library = {formats: [], styles: [], hosts: [], plans: []};
const optionOf = (c: Choices, k: ChoiceKey) => (k === 'voice' ? c.voice!.id : k === 'guests' ? c.guests!.join(', ') || 'all' : String(c[k]));
const markOf = (c: Choices, x: {key: ChoiceKey; title: string}, by?: string): Mark =>
  ({title: x.title, option: optionOf(c, x.key), at: new Date().toISOString(), ...(x.key === 'voice' ? {voice: c.voice!.id} : {}), ...(by ? {by} : {})});
const idIn = (f: string): string | undefined => { const x = readObj(f).id; return typeof x === 'string' ? x : undefined; };
/** What a video is made with: its header, else (a video from before every video had one) what its own files say. */
export const videoChoices = (vdir: string, channel: Choices = {}): Choices => {
  const f = join(vdir, TEMPLATE_FILE), own = existsSync(f) ? readChoices(readFileSync(f, 'utf8')) : {};
  if (decides(own)) return own;
  const host = readObj(join(vdir, 'host.json')), v = readObj(join(vdir, 'picks.json')).voice as Mark | undefined;
  const at = (k: string) => existsSync(join(vdir, k)), music = at('music.json') ? readObj(join(vdir, 'music.json')) : undefined;
  const c: Choices = {format: idIn(join(vdir, 'format.json')), style: idIn(join(vdir, 'style.json')), guests: channel.guests,
    host: at('host.json') ? host.name as string | undefined : at('shots.json') ? VOICE_ONLY : undefined, plan: host.plan as string | undefined,
    // the free draft voice is a stand-in, not a choice
    voice: v?.voice && /^[A-Za-z0-9]{10,40}$/.test(v.voice) ? {id: v.voice, name: v.title} : undefined, music: music && !music.file ? NO_MUSIC : undefined};
  return Object.fromEntries(Object.entries(c).filter(([, x]) => x !== undefined)) as Choices;
};
/** Who made each choice, from picks.json: a mark without `by` is the owner's own click. */
export const choiceSources = (vdir: string): Sources => {
  const picks = readObj(join(vdir, 'picks.json')) as Record<string, Mark | undefined>, out: Sources = {};
  for (const k of CHOICE_KEYS) { const m = picks[k]; if (m) out[k] = !m.by ? 'you' : m.by.startsWith('template:') ? 'template' : m.by as Source; }
  return out;
};
/**
 * One video's choices, changed; its template itself stays. picks.json stops saying the template decided it: `owner` (a
 * click in the studio) records it as their own pick, a tool only takes the old mark away.
 */
export const changeForVideo = (vdir: string, change: Partial<Record<ChoiceKey, unknown>>, lib: Library, owner = false, channel?: Choices): Choices => {
  const f = join(vdir, TEMPLATE_FILE), pf = join(vdir, 'picks.json');
  const was = existsSync(f) ? readFileSync(f, 'utf8') : writeChoices('', videoChoices(vdir, channel));
  const text = writeChoices(was, change), choices = readChoices(text), bad = choiceProblems(choices, lib);
  if (bad.length) throw new Error(bad.join('; '));
  writeFileSync(f, text);
  const picks = readObj(pf) as Record<string, Mark | undefined>;
  for (const k of Object.keys(change) as ChoiceKey[]) if (owner || picks[k]?.by) delete picks[k];
  if (owner) for (const c of choiceTitles(choices, lib)) if (c.key in change) picks[c.key] = markOf(choices, c);
  if (owner || existsSync(pf)) writeFileSync(pf, `${JSON.stringify(picks, null, 2)}\n`);
  return choices;
};
/** Another template for a video that has started: what the owner chose for it stays where the template says nothing, and
 *  so does their voice in any case (it may already be paid for). */
export const switchTemplate = (ws: string, vdir: string, o: StartOptions) => {
  const now = videoChoices(vdir, o.channel), from = choiceSources(vdir), next = o.template ? readTemplate(ws, o.template, o.platform)?.choices ?? {} : {};
  const mine = Object.fromEntries(CHOICE_KEYS.filter((k) => from[k] === 'you' && now[k] !== undefined && (k === 'voice' || !(k in next))).map((k) => [k, now[k]]));
  return startFrom(ws, vdir, {...o, changes: {...mine, ...o.changes}});
};
export const videoTemplate = (vdir: string): string | undefined => {
  try { const j = JSON.parse(readFileSync(join(vdir, 'video.json'), 'utf8')); return typeof j.template === 'string' ? j.template : undefined; } catch { return undefined; }
};

/** The header's choices are taken without asking, so a line with nothing sure to say is left out. */
const HEADER_RULE = 'In the header, format, style, guests, host, plan, voice and music are taken as they are for every video made from this template, and nobody is asked again: name only what was really chosen, with ids that exist, and leave out a line you are not sure of.';
const SECTIONS = `---
title: <a short name for this kind of video>
summary: <one sentence: what a video made from this template is like>
from: <where it came from, e.g. "made from the video <slug>" or "written with Claude">
format: <id from templates/formats/>
style: <id from templates/styles/ that can hold a whole video>
guests: <style ids single shots may borrow, comma separated; "all" for any>
host: <who the viewer meets: voice-only, or an id from templates/hosts/>
plan: <where a host on screen sits, an id from templates/host-plans/; leave out for voice-only>
voice: <the voice's id, then its name>
music: <mood, instruments, tempo in one line; "none" for no music>
---
# <title>

## What kind of video
## Format
(the visual format and its grammar, e.g. comic panels written as code; how a shot is built)
## Look
(palette with hex values, lettering and type, grounds, layouts, recurring visual devices)
## Voice
(narrator voice by name and provider if known, delivery, pace in words per minute, reading level)
## Music and sound
(mood, how music sits under the voice, sound effects)
## Pacing and length
(target length, shot length, how fast ideas land)
## Structure
(the beats in order: cold open, question, acts, recap, ending hook; with rough timings)
## Shots
(the shot types that work, how many, how they vary)
## Rules
(do and never; facts rules)
## What the owner liked and turned down
(concrete choices from the picks and the chat, and why)`;

/** By conversation: Claude asks a few questions at a time, then writes the template in a ```template fence. */
export type TalkMsg = {role: 'you' | 'claude'; text: string};
export const talkPrompt = (o: {skill: string; messages: TalkMsg[]; base?: {label: string; text: string}[]}) => `Read the skill ${o.skill} (the method; follow "3. By conversation" and "The template"). You are helping the owner write a video template in the studio app, by conversation.
${(o.base ?? []).map((b) => `\nThe owner wants to start from ${b.label}:\n<base>\n${b.text.slice(0, 12000)}\n</base>\n`).join('')}
The conversation so far:
<conversation>
${o.messages.map((m) => `${m.role === 'you' ? 'OWNER' : 'YOU'}: ${m.text.slice(0, 4000)}`).join('\n\n').slice(-30000)}
</conversation>

Reply to the owner. Either ask the next two or three questions (plain words, short, each with a default they can accept), or, when you have enough or they asked you to write it, write the whole template inside a fence that starts with \`\`\`template and ends with \`\`\`, after one short line saying it is ready to review. Never both. ${HEADER_RULE}`;

export const templateFrom = (reply: string) => reply.match(/```template\n([\s\S]*?)```/)?.[1]?.trim();

/** From an example video the studio studied (vp style add): its contact sheets, transcript and style notes. */
export const draftFromExamplePrompt = (o: {skill: string; dir: string; title: string}) => `Read the skill ${o.skill} (the method; follow "2. From an example video" and "The template"). The studio studied an example video, "${o.title}", into ${o.dir}/: look at EVERY contact sheet image there (sheet-*.jpg), read transcript.txt, style.md and source.json. Work out how the video was made and write the template for making videos of that kind, borrowing techniques and never the creator's identity.

${HEADER_RULE}

Answer with the template Markdown only, starting with ---.`;

/** What a finished video leaves behind, for drafting a template from it. */
export function videoMaterial(o: {root: string; vdir: string; chatFile?: string; bible?: string}) {
  const read = (p: string, max: number) => { try { const t = readFileSync(p, 'utf8'); return t.length > max ? `${t.slice(0, max)}\n…(cut)` : t; } catch { return ''; } };
  const parts: string[] = [];
  const add = (label: string, p: string, max: number) => { const t = read(p, max); if (t.trim()) parts.push(`<file name="${label}">\n${t}\n</file>`); };
  for (const [f, max] of [['brief.md', 4000], ['template.md', 8000], ['story.md', 12000], ['format.md', 6000], ['format.json', 4000], ['style.md', 6000], ['style.json', 5000], ['look.json', 4000], ['ink.json', 4000], ['music.json', 3000], ['music-candidates.md', 3000], ['picks.json', 6000], ['picks-history.json', 10000], ['shots.json', 14000], ['facts.md', 3000]] as const) add(f, join(o.vdir, f), max);
  for (const f of ['voice/voice.json', 'voice/alignment.json'].slice(0, 1)) add(f, join(o.vdir, f), 2000);
  if (o.bible) add('series bible', o.bible, 6000);
  if (o.chatFile && existsSync(o.chatFile)) {
    try {
      const c = JSON.parse(readFileSync(o.chatFile, 'utf8'));
      const msgs = (Array.isArray(c.messages) ? c.messages : []).map((m: {role?: string; text?: string; blocks?: {kind?: string; picked?: unknown; options?: unknown}[]}) => {
        const picks = (m.blocks ?? []).filter((b) => b.kind === 'pick').map((b) => `[pick: ${JSON.stringify(b.options ?? '').slice(0, 300)} → chose ${JSON.stringify(b.picked ?? 'nothing')}]`).join(' ');
        return `${m.role === 'you' ? 'OWNER' : 'CLAUDE'}: ${(m.text ?? '').slice(0, 1500)} ${picks}`.trim();
      });
      let t = msgs.join('\n\n');
      if (t.length > 40000) t = `${t.slice(0, 12000)}\n…\n${t.slice(-28000)}`;
      parts.push(`<chat>\n${t}\n</chat>`);
    } catch { /* no chat */ }
  }
  return parts.join('\n\n');
}
export const draftFromVideoPrompt = (o: {skill: string; title: string; material: string}) => `Read the skill ${o.skill} (the method; follow "1. From a finished video" and "The template"). You write a TEMPLATE for explainer videos: a reusable recipe a future video's Claude reads before making a video of this kind. The owner finished the video "${o.title}" and liked the result. Below is everything it left behind: the owner's words and picks in the chat (including what they turned down), the story, shots, look, voice and music choices.

${o.material}

Distil the KIND of video this is, so the next one on a different topic comes out the same way: its format, look, voice, music, pacing, structure and rules, and what the owner liked and turned down (quote their reasons briefly). Leave out this video's topic, facts and numbers. Be concrete: colours as hex, the voice by name, lengths in seconds.

Write it as Markdown in exactly this shape:

${SECTIONS.replace('<where it came from, e.g. "made from the video <slug>" or "written with Claude">', `made from the video "${o.title}"`)}

${HEADER_RULE}

Answer with the Markdown only, starting with ---.`;

export const markdownOnly = (t: string) => { const m = t.match(/```(?:markdown|md)?\n([\s\S]*?)```/); const s = (m ? m[1] : t).trim(); const i = s.indexOf('---'); return i > 0 ? s.slice(i) : s; };
