/**
 * Templates: a reusable recipe for a kind of video (format, look, voice, music, pacing, structure, rules), kept at the
 * workspace level so every channel can use it: <workspace>/templates/<id>/template.md (+ previews/*.png|jpg).
 * A video made from one gets a copy as videos/<slug>/template.md (so its Claude reads it, and git keeps it with the
 * video) and {"template": id} in video.json. A template can be written with Claude from the owner's words or a style
 * guide, or drafted from a finished video: its chat, picks (and what was turned down), story, shots, look, voice, music.
 */
import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {extname, join} from 'node:path';

export const TEMPLATES_DIR = 'templates';
export const TEMPLATE_FILE = 'template.md';
const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
const PIC = /\.(png|jpe?g|webp)$/i;

import type {Template, TemplateSummary} from '../studio/api-types';
export type {Template, TemplateSummary};

const front = (text: string) => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const get = (k: string) => m?.[1].match(new RegExp(`^${k}:\\s*(.*)$`, 'm'))?.[1].trim().replace(/^["']|["']$/g, '');
  return {title: get('title'), summary: get('summary'), from: get('from')};
};
export const templatesRoot = (ws: string) => join(ws, TEMPLATES_DIR);
const dirOf = (ws: string, id: string) => { if (!ID.test(id)) throw new Error('bad template id'); return join(templatesRoot(ws), id); };

export function listTemplates(ws: string): TemplateSummary[] {
  const r = templatesRoot(ws);
  if (!existsSync(r)) return [];
  return readdirSync(r).filter((id) => ID.test(id) && existsSync(join(r, id, TEMPLATE_FILE))).map((id) => summarize(ws, id)).sort((a, b) => b.updated - a.updated);
}
const summarize = (ws: string, id: string): TemplateSummary => {
  const d = dirOf(ws, id), f = join(d, TEMPLATE_FILE), text = readFileSync(f, 'utf8'), fm = front(text);
  const pd = join(d, 'previews');
  const previews = existsSync(pd) ? readdirSync(pd).filter((x) => PIC.test(x)).sort().map((x) => `previews/${x}`) : [];
  const body = text.replace(/^---\n[\s\S]*?\n---\n?/, '');
  const summary = fm.summary ?? body.split('\n').find((l) => l.trim() && !l.startsWith('#'))?.trim() ?? '';
  return {id, title: fm.title ?? body.match(/^#\s+(.+)$/m)?.[1] ?? id, summary: summary.slice(0, 300), updated: statSync(f).mtimeMs, previews, ...(fm.from ? {from: fm.from} : {})};
};
export const readTemplate = (ws: string, id: string): Template | null => {
  const f = join(dirOf(ws, id), TEMPLATE_FILE);
  return existsSync(f) ? {...summarize(ws, id), text: readFileSync(f, 'utf8')} : null;
};
export const templateFile = (ws: string, id: string, rel: string) => {
  if (!/^previews\/[\w.-]+$/.test(rel) || !PIC.test(rel)) throw new Error('not a preview');
  return join(dirOf(ws, id), rel);
};
export const saveTemplate = (ws: string, id: string, text: string) => {
  const d = dirOf(ws, id);
  mkdirSync(d, {recursive: true});
  writeFileSync(join(d, TEMPLATE_FILE), text.endsWith('\n') ? text : `${text}\n`);
  return summarize(ws, id);
};
export const templateId = (ws: string, title: string) => {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().split(/[\s_-]+/).filter(Boolean).slice(0, 6).join('-').slice(0, 50) || 'template';
  let id = base === 'draft' ? 'draft-template' : base;
  for (let n = 2; existsSync(join(templatesRoot(ws), id)); n++) id = `${base}-${n}`;
  return id;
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
/** A new video made from a template: its own copy (videos/<slug>/template.md) and video.json {template}. */
export const useTemplate = (ws: string, id: string, vdir: string) => {
  const t = readTemplate(ws, id);
  if (!t) throw new Error(`no template ${id}`);
  mkdirSync(vdir, {recursive: true});
  writeFileSync(join(vdir, TEMPLATE_FILE), t.text);
  const f = join(vdir, 'video.json');
  const cur = existsSync(f) ? (() => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } })() : {};
  writeFileSync(f, `${JSON.stringify({...cur, template: id}, null, 2)}\n`);
  return t;
};
export const videoTemplate = (vdir: string): string | undefined => {
  try { const j = JSON.parse(readFileSync(join(vdir, 'video.json'), 'utf8')); return typeof j.template === 'string' ? j.template : undefined; } catch { return undefined; }
};

const SECTIONS = `---
title: <a short name for this kind of video>
summary: <one sentence: what a video made from this template is like>
from: <where it came from, e.g. "made from the video <slug>" or "written with Claude">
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

Reply to the owner. Either ask the next two or three questions (plain words, short, each with a default they can accept), or, when you have enough or they asked you to write it, write the whole template inside a fence that starts with \`\`\`template and ends with \`\`\`, after one short line saying it is ready to review. Never both.`;

export const templateFrom = (reply: string) => reply.match(/```template\n([\s\S]*?)```/)?.[1]?.trim();

/** From an example video the studio studied (vp style add): its contact sheets, transcript and style notes. */
export const draftFromExamplePrompt = (o: {skill: string; dir: string; title: string}) => `Read the skill ${o.skill} (the method; follow "2. From an example video" and "The template"). The studio studied an example video, "${o.title}", into ${o.dir}/: look at EVERY contact sheet image there (sheet-*.jpg), read transcript.txt, style.md and source.json. Work out how the video was made and write the template for making videos of that kind, borrowing techniques and never the creator's identity.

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

Answer with the Markdown only, starting with ---.`;

export const markdownOnly = (t: string) => { const m = t.match(/```(?:markdown|md)?\n([\s\S]*?)```/); const s = (m ? m[1] : t).trim(); const i = s.indexOf('---'); return i > 0 ? s.slice(i) : s; };
