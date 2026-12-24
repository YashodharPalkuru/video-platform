/**
 * The studio's chat-first driver: one Claude Code session per video that does the work (skill video-explainer) and
 * talks to the owner in plain words plus small fenced blocks the app draws (pick cards, pictures and videos, the
 * publish card). Pure functions (tested); the process is cli/studio-chat.ts.
 */
import {RUN_TOOLS, type ChatBlock, type ChatFile, type PickOption} from './api-types';
import {choiceTitles, NO_MUSIC, VOICE_ONLY, type Choices, type Library} from '../templates/choices';
import {HARNESS_RULE, HARNESS_TOOLS_RULE, isHarnessStep} from '../explainer/harness-step';

export type DirectorInput = {slug: string; videosDir: string; outDir: string; platform: string; vp: string; text: string; first: boolean; about?: string; now: string; timeZone?: string; files: string[]; rail?: string;
  /** The video is an episode of a series (series/<id>/): its bible is read first and kept true. */
  series?: {id: string; title: string; episode?: number; bible: string; episodes: string[]};
  /** The video was started from a template: its copy (videos/<slug>/template.md) is the recipe. */
  template?: string;
  /** What that template decides, in words, and the lines that say how to carry it out (templateDecisions). */
  decided?: string[];
  /** That file is a header alone: no template was picked, only the defaults. */
  bareTemplate?: boolean;
  /** The channel's styles (channel.yaml explainer.style): what a video starts in and which guests its shots may borrow. */
  style?: {main?: string; guests: string[]};
  /** The lead has the harness tools (false when they could not start). */
  harnessTools?: boolean;
  /** A new session on a video that was already under way (another agent took over): the talk so far. */
  handover?: string};

const size = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const long = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** The owner's words with the files they attached: where each is, what it is, and how to treat it. */
export const withFiles = (text: string, files: ChatFile[] | undefined, dir: string) => (!files?.length ? text : [
  text || 'Here are files for this video.',
  `The owner attached:\n${files.map((f) => `- ${dir}/${f.path} (${[f.kind, f.seconds ? long(f.seconds) : '', f.width ? `${f.width}x${f.height}` : '', f.kind === 'video' && f.sound === false ? 'no sound' : '', size(f.bytes)].filter(Boolean).join(', ')})`).join('\n')}`,
  FILES_RULE,
].join('\n\n'));
const FILES_RULE = 'Look at the files before you answer: open pictures and documents; for a video take a few frames with ffmpeg. Never edit, move, commit or upload them. If the owner did not say what a file is for, say in one line what it is and ask with a pick. A recording of a person reading the script is the host\'s take (explainer host <slug> --take <file>). A recording of a person singing becomes a singing lesson when `explainer --help` lists `sing`.';

/** The first message of a video's session carries the rules; later ones only the owner's words (the session remembers). */
export const directorPrompt = (i: DirectorInput) => {
  const dir = `${i.videosDir}/${i.slug}`;
  const msg = i.about ? `[at ${i.about}] ${i.text}` : i.text;
  if (!i.first) return `${msg}\n\n(Now ${i.now}${i.timeZone ? `, owner's time zone ${i.timeZone}` : ''}. Files in ${dir}/: ${i.files.join(', ') || 'none'}.${i.rail ? ` The studio's rail: ${i.rail}` : ''} ${RUN_RULE} ${HARNESS_RULE} ${SHORTS_RULE})`;
  return [
    `You are making the video "${i.slug}" with its owner, in the studio app. You are in the channel repo; the video folder is ${dir}/.`,
    `Follow the skill ${i.platform.replace(/\/+$/, '')}/skills/video-explainer/SKILL.md (read it now, and the channel's CLAUDE.md, playbook/ and lessons/). The channel's instructions win over the skill.`,
    `Run the tools as: ${i.vp} explainer <command> ${i.slug} (and ${i.vp} explainer --help). Renders land in ${i.outDir}/${i.slug}/.`,
    `Files already in ${dir}/: ${i.files.join(', ') || 'none (a new video)'}. Continue from the first step that is not done.${i.rail ? ` The studio's rail: ${i.rail}` : ''}`,
    ...(i.series ? [seriesRule(i.series)] : []),
    ...(i.template ? [templateRule(i.template, i.decided, i.bareTemplate)] : []),
    ...(i.style?.main || i.style?.guests.length ? [styleRule(i.style, `${i.vp} explainer style ${i.slug}`)] : []),
    'Write to the owner in plain words: never internal ids (scene or shot ids, file or component names); say what the picture shows.',
    'Work until you need the owner, then stop with one short message and, when it is a choice, one pick block. Do the "auto" steps without asking.',
    `Helpers (\`${i.vp} helper research|story|critic ${i.slug} "<ask>"\`) answer in a few minutes: run them in the foreground and wait for the answer before you reply; never end your turn while one is still running.`,
    RUN_RULE,
    HARNESS_RULE,
    ...(i.harnessTools ? [HARNESS_TOOLS_RULE] : []),
    SHORTS_RULE,
    'Never spend money, upload, commit or push, and never edit picks.json: the owner\'s clicks in the studio do those.',
    `Now ${i.now}${i.timeZone ? `, owner's time zone ${i.timeZone}` : ''}.`,
    ...(i.handover ? [`You take over this video from another AI, whose session you cannot see. What it made is in the folder and stays: go on from the first step that is not done, and never redo or overwrite drafts or the owner's picks. The talk so far, oldest first:\n${i.handover}`] : []),
    `The owner says: ${msg}`,
  ].join('\n\n');
};

/** Every video has a template.md: its header says what the video is made with, taken without a card. When it came from a
 *  template (more than a header), the text under it guides the work too. */
export const templateRule = (file: string, decided: string[] = [], bare = false) =>
  `${bare ? `What this video is made with is in the header of ${file}.` : `This video follows the template in ${file}: read it before the topic step. Use its format, look, voice, music, pacing, structure and rules unless the owner asks otherwise.`} ${decided.length
    ? `The studio set these from the template, the channel and the platform so that you do not stop for them; they are decided, never offer a card or ask about them:\n${decided.map((x) => `- ${x}`).join('\n')}\nEverything else that is a taste choice (topic, story, shots, review) stays the owner's pick. When the owner wants one of the decided things different in this video, run \`explainer template <slug> --set style=<id>\` (format, style, guests, host, plan, voice, music): it changes this video only. The studio also suggests a template and style that fit the story, in the video's Set-up panel: the owner takes it there, so do not offer that yourself.`
    : 'Offer its choices first in each pick.'} A series bible, when there is one, wins where the two differ.`;

/** What each decision means for the lead's work: one line per choice, for templateRule. */
export const templateDecisions = (c: Choices, lib: Library): string[] => {
  const who = lib.hosts.find((h) => h.id === c.host);
  // A person's recording is the narration: no voice is made for it.
  return choiceTitles(c, lib).filter((x) => x.key !== 'voice' || who?.kind !== 'recording').map(({key, name, title}) => {
    const say = `${name}: ${title}`;
    if (key === 'format' || key === 'style') return `${say} (${c[key]}). The studio is setting it up; its rules land in ${key}.md.`;
    if (key === 'guests') return `${say}. A single shot may borrow ${c.guests!.length ? 'one of these' : 'any style that fits it'}: choose yourself.`;
    if (key === 'voice') return `${say} (${c.voice!.id}). Making it costs money, so when the shots are picked offer one voice card with this voice ("voice": "${c.voice!.id}") and the free draft voice, and no other voices.`;
    if (key === 'host' && c.host !== VOICE_ONLY) return `${say} (${c.host}). The studio is setting it up (host.json).${who?.needs ? ` At the voice step it needs ${who.needs.join('; ')}: ask the owner for that once, and make no other voice.` : ''}`;
    if (key === 'plan') return `${say} (${c.plan}): it says where the host sits by each shot's intent, so give every shot its intent; change single shots only when the picture needs the whole frame.`;
    if (key === 'music') return c.music === NO_MUSIC ? `${say}. The studio has turned the soundtrack off.` : `${say}. Choose the track in the channel's library that fits this best, set it (explainer music <slug> --use <file>) and say which in one line. Only when nothing there fits, offer a card.`;
    return `${say}.`;
  });
};

/** The channel's own styles win over the suggester; the owner, the video's own style, a template or a series win over them. */
export const styleRule = (s: {main?: string; guests: string[]}, cmd: string) =>
  `${s.main ? `This channel's main style is ${s.main}: unless the owner, style.json, the template or the series names another, set it yourself (${cmd} --use ${s.main}) and do not ask which style. ` : ''}${s.guests.length ? `Its guest styles are ${s.guests.join(', ')}: a single shot may borrow one of these; use another only when the owner asks. ` : ''}A style the owner put on a shot ("style" in shots.json) stays.`;

/** An episode keeps the series' hero, format and recurring elements, and adds itself to the story so far. */
export const seriesRule = (x: NonNullable<DirectorInput['series']>) =>
  `This video is ${x.episode ? `episode ${x.episode}` : 'an episode'} of the series "${x.title}". Read ${x.bible} before the topic step and keep it true: the same hero, format, recurring elements and rules; build on the story so far and never re-explain what an earlier episode covered.${x.episodes.length ? ` Earlier episodes (videos/<slug>/): ${x.episodes.join(', ')}.` : ''} When the owner approves the final video, add one line for this episode under "Story so far" in the bible (what it explained, where it left off), and propose bible changes the owner asked for as edits there.`;

/** Long renders go to the studio as jobs, so the owner's chat never sits on a sleep. */
/** "Upload the Shorts": the studio's upload card, never an upload by Claude. */
export const SHORTS_RULE = 'When the owner asks to upload or release the Shorts (after they are cut), end your message with a shorts block (```shorts, then {} or {"ids": ["1", "3"]}, then ```): the studio shows an upload card where the owner picks which and when. Never upload yourself.';
const RUN_RULE = 'Long steps (build, draft, the opening preview, painting images, rendering 3D scenes, Shorts, contact sheet) go to the studio: end your message with a run block (a fence: ```run, then {"tool": "build"} on its own line, then ```), never a sleep that waits on a render; the studio tells you when it ends.';
const BLOCK = /```(pick|show|publish|run|shorts)[^\n]*\n([\s\S]*?)\n```/g;
const str = (x: unknown, n = 4000) => (typeof x === 'string' ? x.slice(0, n) : undefined);
/** Paths stay inside the channel: relative, no "..", no absolute paths (a "../../out/..." render path is allowed one level up to the channel root). */
export const safeRel = (p: unknown): string | undefined => {
  if (typeof p !== 'string' || !p || p.length > 300 || /^[/\\]|^[a-z]:/i.test(p) || p.includes('\0')) return undefined;
  const parts = p.split(/[/\\]/);
  let depth = 0;
  for (const x of parts) { if (x === '..') depth--; else if (x && x !== '.') depth++; if (depth < -2) return undefined; }
  return p;
};
const sampleOf = (x: any): PickOption['sample'] => {
  const text = str(x?.text, 1000)?.trim();
  const voices = (Array.isArray(x?.voices) ? x.voices : []).flatMap((v: any) => (typeof v?.id === 'string' && /^[A-Za-z0-9]{10,40}$/.test(v.id) ? [{id: v.id, name: str(v.name, 40) ?? v.id}] : [])).slice(0, 5);
  return text && !text.startsWith('-') && text.length <= 300 && voices.length ? {text, voices} : undefined;
};
const option = (o: any, k: number): PickOption | null => {
  // Claude sometimes says label/detail (or name/description) for title/body: same card, not raw text.
  if (o && typeof o === 'object') o = {...o, title: o.title ?? o.label ?? o.name, body: o.body ?? o.detail ?? o.description};
  if (!o || typeof o !== 'object' || !str(o.title)) return null;
  return {id: String(o.id ?? String.fromCharCode(97 + k)).slice(0, 20), title: str(o.title, 120)!, ...(str(o.body) ? {body: str(o.body)} : {}), ...(str(o.note, 300) ? {note: str(o.note, 300)} : {}),
    ...(o.recommended === true ? {recommended: true} : {}), ...(safeRel(o.image) ? {image: safeRel(o.image)} : {}), ...(safeRel(o.audio) ? {audio: safeRel(o.audio)} : {}),
    ...(safeRel(o.video) ? {video: safeRel(o.video)} : {}), ...(typeof o.voice === 'string' && /^[\w-]{6,40}$/.test(o.voice) ? {voice: o.voice} : {}), ...(sampleOf(o.sample) ? {sample: sampleOf(o.sample)} : {}), ...(str(o.music, 400)?.trim() ? {music: str(o.music, 400)!.trim()} : {}), ...(typeof o.format === 'string' && /^[a-z][a-z0-9-]{0,30}$/.test(o.format) ? {format: o.format} : {}), ...(o.shorts === 'voice' || o.shorts === 'draft' ? {shorts: o.shorts} : {}), ...(o.approve === true ? {approve: true} : {}), ...(Number.isInteger(o.audit) && o.audit >= 0 && o.audit <= 5 ? {audit: o.audit} : {})};
};

/** Claude's answer → the text the owner reads and the blocks the app draws. A malformed block stays as text, so nothing is lost. */
export const parseDirector = (answer: string): {text: string; blocks: ChatBlock[]} => {
  const blocks: ChatBlock[] = [];
  const text = answer.replace(BLOCK, (whole, kind: string, body: string) => {
    let j: any;
    try { j = JSON.parse(body); } catch { return whole; }
    if (kind === 'pick') {
      const options = (Array.isArray(j.options) ? j.options : []).map(option).filter(Boolean).slice(0, 6) as PickOption[];
      if (options.length < 1) return whole;
      blocks.push({kind: 'pick', ...(str(j.step, 30) ? {step: str(j.step, 30)} : {}), ...(str(j.question, 200) ? {question: str(j.question, 200)} : {}), options});
    } else if (kind === 'show') {
      const items = (Array.isArray(j.items) ? j.items : []).flatMap((x: any) => { const p = safeRel(x?.path); return p ? [{path: p, ...(str(x.caption, 120) ? {caption: str(x.caption, 120)} : {}), ...(['image', 'video', 'audio'].includes(x.kind) ? {kind: x.kind} : {})}] : []; }).slice(0, 24);
      if (!items.length) return whole;
      blocks.push({kind: 'show', items});
    } else if (kind === 'shorts') {
      const ids = Array.isArray(j.ids) ? j.ids.map(String).filter((x: string) => /^[\w-]{1,20}$/.test(x)).slice(0, 20) : [];
      if (!blocks.some((b) => b.kind === 'shorts')) blocks.push({kind: 'shorts', ...(ids.length ? {ids} : {})});
    } else if (kind === 'run') {
      if (!RUN_TOOLS.includes(j.tool)) return whole;
      const only = typeof j.only === 'string' && /^[\w,.-]{1,200}$/.test(j.only) ? j.only : undefined;
      if (j.tool === 'harness' && !isHarnessStep(only)) return whole;
      const note = j.tool === 'harness' ? str(j.note, 1000)?.replace(/\s+/g, ' ').trim() : undefined;
      if (!blocks.some((b) => b.kind === 'run')) blocks.push({kind: 'run', tool: j.tool, ...(only ? {only} : {}), ...(note ? {note} : {})});
    } else {
      blocks.push({kind: 'publish', title: str(j.title, 100) ?? '', description: str(j.description, 5000) ?? '', tags: Array.isArray(j.tags) ? j.tags.map(String).slice(0, 30) : [],
        thumbnails: (Array.isArray(j.thumbnails) ? j.thumbnails : []).map(safeRel).filter(Boolean).slice(0, 4) as string[],
        ...(str(j.playlist, 150) ? {playlist: str(j.playlist, 150)} : {}), ...(str(j.schedule, 40) && !isNaN(Date.parse(j.schedule)) ? {schedule: j.schedule} : {})});
    }
    return '';
  }).replace(/\n{3,}/g, '\n\n').trim();
  return {text, blocks};
};

/** The owner's pick, as the message Claude reads next. */
export const pickMessage = (step: string | undefined, o: PickOption, extra?: string) =>
  [`Picked: ${o.title}${step ? ` (${step})` : ''}.`, extra].filter(Boolean).join(' ');
