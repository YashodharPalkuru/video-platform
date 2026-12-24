/** Holding a shot list to its files, cards, styles and format, and keeping a step that is still fine. */
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {notMadeYet} from '../../../src/explainer/check';
import {keepStep} from '../../../src/explainer/keep';
import {ShotList} from '../../../src/explainer/shots';
import {checkStory, spoken, spokenSeconds, storyOptions} from '../../../src/explainer/story-check';
import {agreed, judgePrompt, rulesFor, storyVerdict} from '../../../src/explainer/story-judge';
import type {Format} from '../../../src/styles/spec';
import {askerFor} from '../../ask';
import {storyContext, viewerOf} from '../../story-context';
import {type Command, die, readJson} from '../command';
import {loadShorts, sayShorts, strangerReads} from '../short-check';
import {check as checkList, sayAdvice} from '../shot-check';
import type {VideoContext} from '../video';

/** `--judge`: Settings' critic reads each script twice against the format's story rules. Advice, and it never fails the check. */
const judgeStories = async ({f, ch, slug}: VideoContext, all: {title: string; text: string}[], format?: Format) => {
  const md = join(f.dir, 'format.md'), rulesMd = existsSync(md) ? readFileSync(md, 'utf8') : undefined;
  let judge: ReturnType<typeof askerFor>;
  try { judge = askerFor({job: 'critic', slug, root: process.cwd(), ch, step: 'story-judge'}); } catch (e) { console.log(`structure not judged: ${(e as Error).message}`); return; }
  const empty = mkdtempSync(join(tmpdir(), 'vp-story-')), viewer = viewerOf(ch);
  const out = await Promise.all(all.map(async (o) => {
    const text = spoken(o.text), rules = rulesFor(rulesMd, spokenSeconds({text, format}));
    const ask = async () => storyVerdict(await judge.ask(judgePrompt(text, rules, viewer), {cwd: empty, timeoutMs: 3 * 60_000}), text, rules);
    const read = () => ask().then((v) => v ?? ask()).catch(() => undefined);
    const [a, b] = await Promise.all([read(), read()]);
    return {title: o.title, verdict: a && b ? agreed(a, b) : undefined};
  }));
  for (const [i, {title, verdict: v}] of out.entries()) {
    const name = `${all.length > 1 ? `option ${i + 1}` : 'story'}${title ? ` (${title})` : ''}`;
    if (!v) { console.log(`${name}: structure not judged, the answer could not be read`); continue; }
    console.log(`${name}: ${v.rules.filter((r) => r.kept).length} of ${v.rules.length} story rules kept, judged by ${judge.label}`);
    for (const r of v.rules) if (!r.kept) console.log(`  ${r.kept === false ? 'missing' : 'not shown where'}: ${r.rule}${r.fix ? `\n    ${r.fix}` : ''}`);
    if (v.leave) console.log(`  viewers may leave at "${v.leave.quote}": ${v.leave.why}`);
  }
  writeFileSync(join(f.dir, 'story-judge.json'), `${JSON.stringify({at: new Date().toISOString(), judge: judge.label, stories: out}, null, 1)}\n`);
};

/** `--shorts`: shorts/cuts.json, or with --drafts shorts-drafts.json, against SHORT_CHECKS; --judge: read by a stranger. */
const checkShorts = async (c: VideoContext) => {
  const {flag, f} = c, file = flag('drafts') ? join(f.dir, 'shorts-drafts.json') : f.cuts;
  if (!existsSync(file)) die(`${file} does not exist (the Shorts step writes it)`);
  const cuts = loadShorts(file), n = sayShorts(c, cuts), bad = n.block + n.fix;
  if (flag('judge')) { if (bad) console.log('not read by a stranger yet: fix the problems above first'); else await strangerReads(c, cuts); }
  process.exit(bad ? 1 : 0);
};

/** `--story`: story.md, or with --drafts every script in story-drafts.md, against STORY_CHECKS. */
const checkStories = async (c: VideoContext) => {
  const {flag, f, ch, slug} = c;
  const drafts = flag('drafts'), file = drafts ? join(f.dir, 'story-drafts.md') : f.story;
  if (!existsSync(file)) die(`${file} does not exist (the Story step writes it)`);
  const md = readFileSync(file, 'utf8'), all = drafts ? storyOptions(md) : [{title: '', text: md}], ctx = storyContext(process.cwd(), ch, slug);
  if (!all.length) die(`${file} is empty`);
  let bad = 0;
  for (const [i, o] of all.entries()) {
    const r = checkStory({...ctx, text: o.text}), p = [...r.block, ...r.fix];
    bad += p.length;
    console.log(`${all.length > 1 ? `option ${i + 1}` : 'story'}${o.title ? ` (${o.title})` : ''}: ${p.length ? `${p.length} problem(s)` : 'ok'}`);
    for (const x of p) console.log(`  ${x}`);
    sayAdvice(r.advice);
  }
  // A script with a wrong number is rewritten first: judging it now would be judged again.
  if (flag('judge')) { if (bad) console.log('structure not judged yet: fix the problems above first'); else await judgeStories(c, all, ctx.format); }
  process.exit(bad ? 1 : 0);
};

export const check: Command = {
  name: 'check',
  usage: [
    'vp explainer check <slug> [--drafts]         shots.json (or the options in shots-drafts.json) against its files, cards, styles and format',
    'vp explainer check <slug> --story [--drafts] story.md (or every script in story-drafts.md): numbers against facts.md, opening, ending, turns, copied words',
    '                                             --judge: the critic also reads each one against the format\'s story rules (about a minute)',
    'vp explainer check <slug> --shorts [--drafts] shorts/cuts.json (or shorts-drafts.json): each Short opens cold, asks its question and says the answer',
    '                                             --judge: the critic also reads each one as a stranger who never saw the video (about a minute)',
  ],
  run: async (c) => {
    const {flag, f, shotList} = c;
    if (flag('story')) await checkStories(c);
    if (flag('shorts')) await checkShorts(c);
    // --drafts: the options of the Shots step before the owner picks one, so every option can be built.
    if (flag('drafts')) {
      const file = join(f.dir, 'shots-drafts.json');
      if (!existsSync(file)) die(`${file} does not exist (the Shots step writes it)`);
      let bad = 0;
      for (const [i, o] of ((readJson(file).options ?? []) as {title?: string; shots?: unknown}[]).entries()) {
        const r = ShotList.safeParse({shots: o.shots});
        const found = r.success ? checkList(c, r.data, {timed: false}) : {block: r.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`), fix: [], advice: []};
        const p = [...found.block, ...found.fix].filter((x) => !notMadeYet(x));
        bad += p.length;
        console.log(`option ${i + 1}${o.title ? ` (${o.title})` : ''}: ${p.length ? `${p.length} problem(s)` : 'ok'}`);
        for (const x of p) console.log(`  ${x}`);
        sayAdvice(found.advice);
      }
      process.exit(bad ? 1 : 0);
    }
    const s = shotList(), r = checkList(c, s), p = [...r.block, ...r.fix];
    for (const x of p) console.log(`  ${x}`);
    sayAdvice(r.advice);
    console.log(p.length ? `${p.length} problem(s)` : `ok: ${s.shots.length} shots`);
    process.exit(p.some((x) => !/does not exist yet/.test(x)) ? 1 : 0);
  },
};

export const keep: Command = {
  name: 'keep',
  usage: [
    'vp explainer keep <slug> <step>              a step marked "look at this" is still fine: keep it',
  ],
  run: (c) => {
    const {pos, f} = c;
    try { keepStep(f.checked, pos[1] ?? ''); } catch (e) { die((e as Error).message); }
    console.log(`ok ${pos[1]} stays as it is`);
  },
};
