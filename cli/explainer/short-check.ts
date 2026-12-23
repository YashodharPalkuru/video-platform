/** Shorts held to SHORT_CHECKS (src/explainer/short-check.ts), and read by a stranger when asked. */
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bothSay, checkShort, strangerPrompt, strangerVerdict, whole} from '../../src/explainer/short-check';
import {type Short, shortSeconds, ShortsFile, shortText} from '../../src/explainer/shorts';
import {type Alignment, words} from '../../src/explainer/timing';
import {askerFor} from '../ask';
import {viewerOf} from '../story-context';
import {die, readJson} from './command';
import {sayAdvice} from './shot-check';
import type {VideoContext} from './video';

export const loadShorts = (file: string): Short[] => {
  const r = ShortsFile.safeParse(readJson(file));
  if (!r.success) die(`${file} is invalid:\n${r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  return r.data!.cuts;
};
const spokenIn = ({f}: VideoContext) => (existsSync(f.alignment) ? words(readJson(f.alignment) as Alignment) : die('no voice yet: the Shorts are chosen from what the video says'));

/** Prints what is wrong with each Short; how many problems there are. */
export const sayShorts = (c: VideoContext, cuts: Short[]): {block: number; fix: number} => {
  const all = spokenIn(c), {f, ch} = c, n = {block: 0, fix: 0};
  const texts = cuts.map((s) => ({id: s.id, text: shortText(s, all)}));
  const facts = existsSync(f.facts) ? readFileSync(f.facts, 'utf8') : undefined, shots = new Set(c.shotList().shots.map((s) => s.id));
  for (const [i, s] of cuts.entries()) {
    const seconds = shortSeconds(s), r = checkShort({short: s, text: texts[i].text, seconds, words: all, shots, others: texts, story: {facts, banned: ch.factcheck.banned}});
    n.block += r.block.length; n.fix += r.fix.length;
    const p = [...r.block, ...r.fix];
    console.log(`Short ${s.id} (${s.title}), about ${Math.round(seconds)} s, ${s.script ? 'its own script' : 'cut from the video'}: ${p.length ? `${p.length} problem(s)` : 'ok'}`);
    for (const x of p) console.log(`  ${x}`);
    sayAdvice(r.advice);
  }
  return n;
};

/** The critic reads each Short twice, as someone who never saw the video. Advice: it never fails the check. */
export const strangerReads = async (c: VideoContext, cuts: Short[]): Promise<void> => {
  const {ch, slug, f} = c, all = spokenIn(c);
  let judge: ReturnType<typeof askerFor>;
  try { judge = askerFor({job: 'critic', slug, root: process.cwd(), ch, step: 'short-judge'}); } catch (e) { console.log(`not read by a stranger: ${(e as Error).message}`); return; }
  const cwd = mkdtempSync(join(tmpdir(), 'vp-short-')), viewer = viewerOf(ch);
  const out = await Promise.all(cuts.map(async (s) => {
    const text = shortText(s, all), ask = async () => strangerVerdict(await judge.ask(strangerPrompt(text, viewer), {cwd, timeoutMs: 3 * 60_000}), text);
    const read = () => ask().then((v) => v ?? ask()).catch(() => undefined), [a, b] = await Promise.all([read(), read()]);
    return {id: s.id, title: s.title, verdict: a && b ? bothSay(a, b) : undefined};
  }));
  for (const {id, title, verdict: v} of out) {
    if (!v) { console.log(`Short ${id} (${title}): not judged, the answer could not be read`); continue; }
    console.log(`Short ${id} (${title}): ${whole(v) ? 'a stranger gets it' : 'NOT WHOLE'}, ${v.score}/10, read by ${judge.label}`);
    console.log(`  what it asks: ${v.question || 'nothing'}`);
    if (!v.answered) console.log('  it is never answered');
    if (!v.ends) console.log('  it stops as if more should follow');
    if (v.lost.length) console.log(`  lost at: ${v.lost.map((x) => `"${x}"`).join(', ')}`);
    if (v.fix) console.log(`  ${whole(v) ? 'would help' : 'fix'}: ${v.fix}`);
  }
  writeFileSync(join(f.dir, 'shorts-judge.json'), `${JSON.stringify({at: new Date().toISOString(), judge: judge.label, shorts: out}, null, 1)}\n`);
};
