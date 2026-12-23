/** Holding a shot list to its files, cards, styles and format, and keeping a step that is still fine. */
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {notMadeYet} from '../../../src/explainer/check';
import {keepStep} from '../../../src/explainer/keep';
import {ShotList} from '../../../src/explainer/shots';
import {checkStory, storyOptions} from '../../../src/explainer/story-check';
import {storyContext} from '../../story-context';
import {type Command, die, readJson} from '../command';
import {check as checkList, sayAdvice} from '../shot-check';
import type {VideoContext} from '../video';

/** `--story`: story.md, or with --drafts every script in story-drafts.md, against STORY_CHECKS. */
const checkStories = ({flag, f, ch, slug}: VideoContext) => {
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
  process.exit(bad ? 1 : 0);
};

export const check: Command = {
  name: 'check',
  usage: [
    'vp explainer check <slug> [--drafts]         shots.json (or the options in shots-drafts.json) against its files, cards, styles and format',
    'vp explainer check <slug> --story [--drafts] story.md (or every script in story-drafts.md): numbers against facts.md, opening, ending, turns, copied words',
  ],
  run: (c) => {
    const {flag, f, shotList} = c;
    if (flag('story')) checkStories(c);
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
