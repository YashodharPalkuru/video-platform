/**
 * What the owner chose, and what they turned down: every pick card with all its options, in the video folder
 * (videos/<slug>/choices.json). picks.json says where the video stands; this is the record a taste is learned from.
 * Node-only.
 */
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import type {Channel} from '../schema/channel';
import type {ChatState, PickOption} from '../studio/api-types';
import {listVideos} from '../studio/channels';

type Card = {step?: string; question?: string; options: PickOption[]};
/** `said`: the owner took none of the options and typed this instead. Then `picked` is missing. */
export type Choice = {step: string; at: string; question?: string; picked?: string; said?: string; options: {id: string; title: string; body?: string; note?: string; recommended?: true}[]};
/** `ignore`: these picks are not the owner's taste (a test, someone else at the keyboard), and why. */
export type ChoiceFile = {choices: Choice[]; ignore?: string};

export const choiceOf = (b: Card, picked: string | undefined, at: string, said?: string): Choice => ({step: b.step ?? 'pick', at, ...(b.question ? {question: b.question} : {}), ...(picked ? {picked} : {}), ...(said ? {said} : {}),
  options: b.options.map((o) => ({id: o.id, title: o.title, ...(o.body ? {body: o.body} : {}), ...(o.note ? {note: o.note} : {}), ...(o.recommended ? {recommended: true as const} : {})}))});

const fileOf = (vdir: string) => join(vdir, 'choices.json');
export const readChoices = (vdir: string): ChoiceFile => {
  if (!existsSync(fileOf(vdir))) return {choices: []};
  const f = JSON.parse(readFileSync(fileOf(vdir), 'utf8')) as ChoiceFile;
  return {...f, choices: f.choices ?? []};
};
const write = (vdir: string, f: ChoiceFile) => { mkdirSync(dirname(fileOf(vdir)), {recursive: true}); writeFileSync(fileOf(vdir), `${JSON.stringify(f, null, 1)}\n`); };
export const addChoice = (vdir: string, c: Choice) => { const f = readChoices(vdir); write(vdir, {...f, choices: [...f.choices, c]}); };
export const ignoreChoices = (vdir: string, why: string) => write(vdir, {...readChoices(vdir), ignore: why});

/** The studio's own words for a click (pickMessage). */
const isPick = (text: string) => text.startsWith('Picked: ');
/** A message the studio wrote to the lead itself (a job's end, a board's button): it stands in the chat as the owner's, but it is not their words. */
const byStudio = (text: string) => /^(The studio finished: |The studio's job failed: |I went through the images on the board )/.test(text);
/**
 * The answers a video's chat still holds: options picked, and words typed instead of picking (the owner's first message
 * after an open card, before the next card). The time is the card's: the chat does not keep the click's.
 */
export const choicesInChat = (s: {messages: ChatState['messages']}): Choice[] => s.messages.flatMap((m, i) => {
  const cards = (m.blocks ?? []).flatMap((b) => (b.kind === 'pick' ? [b] : []));
  if (!cards.length) return [];
  const next = s.messages.slice(i + 1).find((x) => (x.role === 'you' && !byStudio(x.text)) || x.blocks?.some((b) => b.kind === 'pick'));
  const said = next?.role === 'you' && !isPick(next.text) && !cards.some((b) => b.picked) ? next.text.trim().slice(0, 1000) : '';
  return cards.flatMap((b) => (b.picked ? [choiceOf(b, b.picked, m.at)] : said ? [choiceOf(b, undefined, m.at, said)] : []));
});

const key = (c: Choice) => JSON.stringify([c.step, c.picked, c.said, c.options.map((o) => o.title)]);
/** Add what the chat holds and the record does not; a card already recorded stays as it is. Returns how many were added. */
export const syncChoices = (vdir: string, chat: {messages: ChatState['messages']}): number => {
  const f = readChoices(vdir), have = new Set(f.choices.map(key));
  const add = choicesInChat(chat).filter((c) => !have.has(key(c)));
  if (add.length) write(vdir, {...f, choices: [...f.choices, ...add].sort((a, b) => (a.at < b.at ? -1 : 1))});
  return add.length;
};
/** Every video's answers from its chat: the ones made before they were recorded. */
export const backfill = (root: string, ch: Channel): number => {
  let n = 0;
  for (const slug of listVideos(root, ch)) {
    let chat: ChatState;
    try { chat = JSON.parse(readFileSync(join(root, ch.paths.out, 'studio', 'chat', `${slug}.json`), 'utf8')); } catch { continue; }
    n += syncChoices(join(root, ch.paths.videos, slug), {messages: chat.messages ?? []});
  }
  return n;
};

/** Every choice of the channel that counts as the owner's taste, oldest first. */
export const channelChoices = (root: string, ch: Channel): (Choice & {slug: string})[] => listVideos(root, ch).flatMap((slug) => {
  let f: ChoiceFile;
  try { f = readChoices(join(root, ch.paths.videos, slug)); } catch { return []; } // one broken file must not hide the rest
  return f.ignore ? [] : f.choices.filter((c) => !c.said || !byStudio(c.said)).map((c) => ({...c, slug}));
}).sort((a, b) => (a.at < b.at ? -1 : 1));

export type StepTaste = {step: string; picks: number; /** Cards answered in words instead of a pick. */ typed: number; /** Cards that recommended an option, and how often the owner took it. */ recommended: number; taken: number; /** Share a blind guess would get on those cards. */ luck: number};
export const tasteByStep = (cs: Choice[]): StepTaste[] => [...new Set(cs.map((c) => c.step))].map((step) => {
  const all = cs.filter((c) => c.step === step), mine = all.filter((c) => c.picked), rec = mine.filter((c) => c.options.length > 1 && c.options.some((o) => o.recommended));
  return {step, picks: mine.length, typed: all.length - mine.length, recommended: rec.length, taken: rec.filter((c) => c.options.find((o) => o.id === c.picked)?.recommended).length,
    luck: rec.length ? rec.reduce((a, c) => a + 1 / c.options.length, 0) / rec.length : 0};
});

/**
 * What the choices say, for the model that writes the next options: the answers that taught something (typed words, or
 * another option than the recommended one), newest first. A pick of the recommended option only confirms the model's own guess.
 */
export const tasteNotes = (cs: (Choice & {slug: string})[], limit = 12): string => {
  const short = (t: string, n = 160) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
  return [...cs].reverse().flatMap((c) => {
    const picked = c.options.find((o) => o.id === c.picked), rec = c.options.find((o) => o.recommended);
    if (c.said) return [`- ${c.step} (${c.slug}): took none of the options and said "${short(c.said, 240)}"`];
    if (!picked || !rec || picked === rec) return [];
    return [`- ${c.step} (${c.slug}): picked "${short(picked.title)}" over the recommended "${short(rec.title)}"`];
  }).slice(0, limit).join('\n');
};
