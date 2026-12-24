/**
 * Everything a story is held to before anyone pays for a voice or a picture, in one table: add a check to STORY_CHECKS
 * and the Story step, `vp explainer check --story` and the harness all use it. Words only, no model. Browser-safe: the
 * caller brings the texts (StoryContext).
 *   block   there is no story to check
 *   fix     a rule is broken: a number with no fact, borrowed words, a banned phrase
 *   advice  signs of a weak story; fine when the writer meant it
 */
import {inMagnitude, numbers, sameValue} from '../factcheck/extract';
import type {Format} from '../styles/spec';
import type {CheckResult} from './check';
import {teluguSpelt} from './speech';
import {scriptLanguage} from './timing';

export type StoryContext = {
  text: string;
  /** facts.md; undefined = the video has none. */
  facts?: string;
  brief?: string; format?: Format;
  /** hook.md: the opening the owner picked. */
  hook?: string;
  banned: string[];
  /** Transcripts of the channel's example videos: to learn from, never to copy. */
  examples: {name: string; text: string}[];
};
export type StoryCheck = {id: string; run: (c: StoryContext) => Partial<CheckResult>};

const WPM = 150;
/** Distinct numbers a story may speak: at least maxNumbers, more in a longer video. */
const STORY = {maxNumbers: 3, numbersPerMin: 2};
/** Only the words said aloud: no headings, comments, tables or lines in brackets. */
export const spoken = (text: string) => text.split('\n').filter((l) => !/^\s*(#|\||>|---)/.test(l)).join('\n').replace(/^\s*\[[^\]]*\]\s*$/gm, '').trim();
export const wordsOf = (t: string) => t.split(/\s+/).filter(Boolean);
export const bare = (t: string) => t.toLowerCase().match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
const sentences = (t: string) => t.split(/(?<=[.!?।])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
export const clip = (t: string) => (t.length > 70 ? `${t.slice(0, 67)}...` : t);
const perMinute = (c: Pick<StoryContext, 'format'>) => (c.format ? (c.format.pace.wpm[0] + c.format.pace.wpm[1]) / 2 : WPM);
/** The word lists below are English; a story in another script skips the checks that read them. */
export const english = (t: string) => !scriptLanguage(t);

const TURN = /\?|\b(but|yet|instead|except|however|until|unless|wrong|problem|catch|surprise|nobody|nothing|never|impossible|strange|still)\b/i;
const HOUSEKEEPING = /\b(welcome(?: back)?|(?:hey|hi|hello)[, ]+(?:guys|everyone|everybody|friends|there)|in (?:this|today's) video|today,? (?:we|i)(?:'re|'ll| are| will|'m| am) (?:going|gonna|be|look|talk|explain|learn)|before we (?:start|begin|get started)|sponsor(?:ed)?|subscribe)\b/i;
const COMMON = new Set('about above after again against almost along always another around because become before being below between could doing during every first found going having inside instead itself little makes making might never nothing other others people place right should since small still their there these thing things think those three through today under until using video water where which while whole whose without world would years'.split(' '));
const names = (t: string) => bare(t).filter((w) => w.length >= 4 && !COMMON.has(w)).map((w) => w.replace(/(ies|es|s|ing|ed)$/, ''));

/** The length the brief asks for, in seconds ("about 60 seconds", "Length: 3 min"). */
export const briefSeconds = (brief = ''): number | undefined => {
  const m = brief.match(/\blength\b[^\n]*?(\d+(?:\.\d+)?)[ -]?(s|sec|secs|seconds?|m|min|mins|minutes?)\b/i) ?? brief.match(/(\d+(?:\.\d+)?)[ -]?(s|sec|secs|seconds?|min|mins|minutes?)\b/i);
  return m ? Number(m[1]) * (/^s/i.test(m[2]) ? 1 : 60) : undefined;
};
/** How long a text takes to say, at the format's pace. */
export const spokenSeconds = (c: Pick<StoryContext, 'text' | 'format'>) => wordsOf(spoken(c.text)).length / perMinute(c) * 60;
const clock = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`);

export const STORY_CHECKS: StoryCheck[] = [
  // The first seconds: no housekeeping, and something that makes a stranger stay.
  {id: 'opening', run: ({text}) => {
    if (!english(text)) return {};
    const first = wordsOf(text).slice(0, 40).join(' '), ten = wordsOf(text).slice(0, 28).join(' '), m = first.match(HOUSEKEEPING);
    return {...(m ? {fix: [`the opening spends words on "${m[0]}": start on the thing itself`]} : {}),
      ...(TURN.test(ten) || numbers(ten, 'en').length ? {} : {advice: ['nothing in the first 10 s surprises: no question, no number, nothing that goes against what the viewer expects']})};
  }},
  // A number on screen without a fact behind it is the costliest mistake to find late.
  {id: 'numbers', run: ({text, facts}) => {
    if (facts === undefined) return {};
    const lang = english(text) ? 'en' : scriptLanguage(text)!;
    const known = numbers(facts.replace(/https?:\/\/\S+/g, ' '), 'en').map((n) => n.value);
    const year = (v: number) => Number.isInteger(v) && v >= 1000 && v <= 2100;
    const missing = numbers(text, lang).filter((n) => n.value >= 10 && !known.some((k) => (n.kind === 'magnitude' ? inMagnitude(n.value, k) : year(n.value) && n.kind === 'digits' ? k === n.value : sameValue(n.value, k, 0.05))));
    return missing.length ? {fix: [...new Set(missing.map((n) => n.raw))].map((r) => `"${r}" is not in facts.md: find its source, or say it without the number`)} : {};
  }},
  // The owner picked these words: the story has to start with them.
  {id: 'hook', run: ({text, hook}) => {
    const first = hook && sentences(spoken(hook))[0], start = bare(text).slice(0, 80).join(' ');
    return first && !start.includes(bare(first).join(' ')) ? {fix: [`the story does not open with the hook the owner picked: "${clip(first)}"`]} : {};
  }},
  {id: 'banned', run: ({text, banned}) => ({fix: banned.filter((b) => b.trim() && text.toLowerCase().includes(b.trim().toLowerCase())).map((b) => `the channel never says "${b}"`)})},
  // Students say these words in English and read them in English letters; the voice says them right from those letters too.
  {id: 'mixed-script', run: ({text}) => {
    const w = teluguSpelt(text);
    return w.length ? {fix: [`technical words in Telugu letters: write ${w.map((x) => `${x.said} as "${x.english}"`).join(', ')}`]} : {};
  }},
  // Learn the pattern of an example video, never its words.
  {id: 'copied', run: ({text, examples}) => {
    const N = 8, mine = bare(text);
    return {fix: examples.flatMap((e) => {
      const theirs = bare(e.text), have = new Set(theirs.map((_, i) => theirs.slice(i, i + N).join(' ')));
      const at = mine.findIndex((_, i) => i + N <= mine.length && have.has(mine.slice(i, i + N).join(' ')));
      return at < 0 ? [] : [`"${mine.slice(at, at + N).join(' ')}" is word for word from the example video "${e.name}": say it your own way`];
    })};
  }},
  {id: 'length', run: (c) => {
    if (!english(c.text)) return {}; // words a minute only means something for scripts written like English
    const seconds = wordsOf(c.text).length / perMinute(c) * 60, ask = briefSeconds(c.brief), [lo, hi] = ask ? [ask * 0.75, ask * 1.25] : c.format?.length ?? [0, Infinity];
    return seconds < lo || seconds > hi ? {advice: [`about ${clock(seconds)} spoken; ${ask ? `the brief asks for ${clock(ask)}` : `the ${c.format!.title} format is ${clock(lo)} to ${clock(hi)}`}`]} : {};
  }},
  // Something has to change every so often, or people leave.
  {id: 'turns', run: (c) => {
    if (!english(c.text)) return {};
    let run = 0, from = '', worst = {words: 0, from: ''};
    for (const s of sentences(c.text)) {
      if (TURN.test(s)) { run = 0; from = ''; continue; }
      from ||= s; run += wordsOf(s).length;
      if (run > worst.words) worst = {words: run, from};
    }
    const seconds = worst.words / perMinute(c) * 60;
    return seconds > 75 ? {advice: [`about ${clock(seconds)} with no question, catch or surprise, from "${clip(worst.from)}"`]} : {};
  }},
  // The ending answers the opening: it names something the opening named.
  {id: 'ending', run: ({text}) => {
    const w = wordsOf(text);
    if (!english(text) || w.length < 100) return {};
    const n = Math.max(40, Math.round(w.length * 0.15)), open = new Set(names(w.slice(0, n).join(' ')));
    return names(w.slice(-n).join(' ')).some((x) => open.has(x)) ? {} : {advice: ['the ending names nothing from the opening: come back to the thing the video started on']};
  }},
  {id: 'numbers-heard', run: (c) => {
    const n = new Set(numbers(c.text, english(c.text) ? 'en' : scriptLanguage(c.text)!).filter((x) => x.kind !== 'magnitude').map((x) => x.value)).size, max = Math.max(STORY.maxNumbers + 2, Math.round(wordsOf(c.text).length / perMinute(c) * STORY.numbersPerMin) + 2);
    return n > max ? {advice: [`${n} different numbers to remember; about ${max} is what a listener keeps up with at this length`]} : {};
  }},
  {id: 'sentences', run: ({text}) => {
    const long = sentences(text).filter((s) => wordsOf(s).length > 30);
    return long.length ? {advice: [`${long.length} sentence${long.length > 1 ? 's are' : ' is'} over 30 words, hard to say in one breath: "${clip(long[0])}"`]} : {};
  }},
];

/** A hook is a story's first words: the checks that make sense on them, and its length. */
export const HOOK_CHECKS: StoryCheck[] = [
  ...STORY_CHECKS.filter((k) => ['opening', 'numbers', 'banned', 'mixed-script', 'copied'].includes(k.id)),
  {id: 'hook-length', run: (c) => {
    const n = wordsOf(c.text).length, max = Math.round(perMinute(c) / 2);
    return english(c.text) && n > max ? {fix: [`${n} words: a hook is at most 30 seconds, about ${max} words`]} : {};
  }},
];

export const checkStory = (c: StoryContext, checks: StoryCheck[] = STORY_CHECKS): CheckResult => {
  const text = spoken(c.text), out: CheckResult = {block: [], fix: [], advice: []};
  if (!text) return {...out, block: ['the story is empty']};
  for (const k of checks) { const r = k.run({...c, text}); for (const l of ['fix', 'advice'] as const) out[l].push(...(r[l] ?? [])); }
  return out;
};

/** The scripts in story-drafts.md: each starts with "## <title>"; a "Why: ..." line is for the owner, not spoken. */
export const storyOptions = (md: string): {title: string; text: string}[] => {
  const parts = md.split(/^## +(?=\S)/m).slice(1).map((p) => ({title: p.split('\n')[0].trim(), text: p.split('\n').slice(1).filter((l) => !/^\W*why\b[^:]{0,30}:/i.test(l)).join('\n').trim()}));
  return parts.length ? parts : md.trim() ? [{title: '', text: md}] : [];
};
