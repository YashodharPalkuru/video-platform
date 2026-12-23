/**
 * vp contest <slug> hook [--from hook-drafts.md]             every "## <title>" in the file, its words judged
 * vp contest <slug> title --option "..." --option "..."      titles, 2 to 12
 * Blind: the judge (Setup's critic) sees two texts at a time in both orders, no names, outside the channel folder.
 * Hooks are checked first (src/explainer/story-check.ts HOOK_CHECKS): one that breaks a rule does not play.
 * Prints the options best first and writes videos/<slug>/<kind>-contest.json. It orders; the owner picks.
 */
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative, resolve} from 'node:path';
import {askerFor, type Asker} from './ask';
import {loadChannel} from './channel';
import {storyContext} from './story-context';
import {contest, contestPrompt, isContest, MAX_OPTIONS, verdict} from '../src/explainer/contest';
import {checkStory, HOOK_CHECKS, storyOptions} from '../src/explainer/story-check';

const die = (m: string): never => { console.error(`vp contest: ${m}`); process.exit(1); };
const [slug, asked_, ...rest] = process.argv.slice(2);
const kind = asked_ && isContest(asked_) ? asked_ : die('usage: vp contest <slug> hook [--from hook-drafts.md] | vp contest <slug> title --option "..." --option "..."');
if (!slug) die('which video?');
const all = (name: string) => rest.flatMap((x, i) => (x === `--${name}` && rest[i + 1] ? [rest[i + 1]] : []));
const root = process.cwd(), ch = loadChannel(), vdir = join(root, ch.paths.videos, slug);
if (!existsSync(vdir)) die(`no video ${slug}`);

const given = all('option').map((t) => ({title: t.trim(), text: t.trim()})).filter((o) => o.text);
const from = all('from')[0] ?? 'hook-drafts.md', file = resolve(vdir, from);
if (!given.length && kind === 'title') die('titles: --option "..." for each one');
if (relative(vdir, file).startsWith('..')) die('--from: a file inside the video folder');
if (!given.length && !existsSync(file)) die(`${from} does not exist in the video folder`);
const listed = given.length ? given : storyOptions(readFileSync(file, 'utf8')).map((o) => ({title: o.title || 'untitled', text: o.text}));
if (listed.length > MAX_OPTIONS) die(`${listed.length} options: at most ${MAX_OPTIONS}`);

const ctx = storyContext(root, ch, slug);
const checked = listed.map((o) => ({...o, problems: kind === 'hook' ? (({block, fix}) => [...block, ...fix])(checkStory({...ctx, text: o.text}, HOOK_CHECKS)) : []}));
const options = checked.filter((o) => !o.problems.length), out = checked.filter((o) => o.problems.length);
for (const o of out) console.log(`not in the contest: ${o.title}\n${o.problems.map((p) => `  ${p}`).join('\n')}`);
if (options.length < 2) die(`${options.length} option${options.length === 1 ? '' : 's'} left: a contest needs two. Fix the ones above and run it again`);

let judge: Asker;
try { judge = askerFor({job: 'critic', slug, root, ch, step: `contest-${kind}`}); } catch (e) { die((e as Error).message); }
const empty = mkdtempSync(join(tmpdir(), 'vp-contest-')), viewer = [ch.audience.level, ch.audience.niche && `into ${ch.audience.niche}`, ch.audience.country].filter(Boolean).join(', ') || undefined;
let free = 4, asked = 0, failed = 0;
const waiting: (() => void)[] = [];
const vote = async (a: string, b: string) => {
  if (free > 0) free--; else await new Promise<void>((r) => waiting.push(r));
  try { asked++; const v = verdict(await judge.ask(contestPrompt(kind, a, b, viewer), {cwd: empty, timeoutMs: 2 * 60_000})); if (!v) failed++; return v; }
  catch { failed++; return undefined; }
  finally { const n = waiting.shift(); if (n) n(); else free++; }
};
console.error(`${options.length} ${kind}s, judged blind by ${judge!.label}…`);
const table = await contest(options.length, async (a, b) => {
  const [x, y] = await Promise.all([vote(options[a].text, options[b].text), vote(options[b].text, options[a].text)]);
  if (!x || !y) return undefined;
  const wins = +(x.winner === 'A') + +(y.winner === 'B');
  return {score: wins / 2, ...(wins !== 1 && x.why ? {why: x.why} : {})};
});
// Too many missing votes would rank by luck: say so and leave the order to the lead.
if (failed > asked / 3) die(`${failed} of ${asked} votes did not come back: no contest. Recommend one yourself and say why`);
const rows = table.map((s, k) => ({place: k + 1, title: options[s.i].title, text: options[s.i].text, points: s.points, matches: s.matches, why: s.why.slice(0, 2)}));
writeFileSync(join(vdir, `${kind}-contest.json`), `${JSON.stringify({at: new Date().toISOString(), judge: judge!.label, options: rows, out: out.map(({title, problems}) => ({title, problems}))}, null, 1)}\n`);
for (const r of rows) console.log(`${r.place}. ${r.title}  won ${r.points} of ${r.matches}${r.why[0] ? `  (${r.why[0]})` : ''}`);
console.log(`Offer the top 3; the owner picks. ${asked - failed} votes, written to ${kind}-contest.json`);
