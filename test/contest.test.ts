import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {contest, contestPrompt, roundsFor, verdict} from '../src/explainer/contest';
import {checkStory, HOOK_CHECKS} from '../src/explainer/story-check';
import {explainerFiles} from '../src/explainer/files';
import {stepViews} from '../src/explainer/progress';
import {renderChannel, writeChannel} from '../src/scaffold/channel';

const repo = fileURLToPath(new URL('..', import.meta.url));

/** Strength by index: a judge that always finds the stronger one. */
const strength = [3, 9, 1, 7, 5, 8, 2, 6];

test('eight hooks: the best three come out on top, in a bounded number of matches, nobody meets twice', async () => {
  const seen: string[] = [];
  const r = await contest(8, async (a, b) => { seen.push([a, b].sort().join('-')); return {score: strength[a] > strength[b] ? 1 : 0, why: `beats ${Math.min(strength[a], strength[b])}`}; });
  assert.deepEqual(r.slice(0, 2).map((x) => strength[x.i]), [9, 8]);
  assert.ok(r.slice(0, 3).every((x) => strength[x.i] >= 6));
  assert.ok(seen.length >= 14 && seen.length <= 4 * roundsFor(8), String(seen.length)); assert.equal(new Set(seen).size, seen.length);
  assert.ok(r[0].why.length > 0);
});

test('three titles all meet; an odd field and missing votes still give an order; a split vote is half each', async () => {
  const three = await contest(3, async (a, b) => ({score: a === 2 ? 1 : b === 2 ? 0 : 0.5}));
  assert.deepEqual(three.map((x) => [x.i, x.points, x.matches]), [[2, 2, 2], [0, 0.5, 2], [1, 0.5, 2]]);
  assert.equal((await contest(7, async () => undefined)).length, 7);
});

test('the prompt is blind and the last verdict counts', () => {
  assert.match(contestPrompt('hook', 'x', 'y', 'curious adults'), /<A>\nx\n<\/A>[\s\S]*<B>\ny\n<\/B>/);
  assert.deepEqual(verdict('Format: {"winner":"A","why":"..."}\n{"winner": "B", "why": "asks a question"}'), {winner: 'B', why: 'asks a question'});
  assert.equal(verdict('I like both'), undefined);
});

test('a hook is short and clean; the story opens with the one the owner picked', () => {
  const c = {banned: [], examples: [], facts: '1. The plate turns.'};
  assert.equal(checkStory({...c, text: 'Why does the plate turn? '.repeat(20)}, HOOK_CHECKS).fix.length, 1);
  assert.deepEqual(checkStory({...c, text: 'Why does the plate turn?'}, HOOK_CHECKS), {block: [], fix: [], advice: []});
  const hook = 'Why does the plate turn? Nobody asks.';
  assert.deepEqual(checkStory({...c, hook, text: `# The plate\n${hook} It moves your dinner.`}).fix, []);
  assert.match(checkStory({...c, hook, text: 'The plate turns, but why?'}).fix[0], /does not open with the hook the owner picked/);
});

test('the rail: Hook comes before Story, and a video that already has a story does not go back for one', () => {
  const f = explainerFiles('videos', 'out', 'v'), rail = (...have: string[]) => stepViews(f, (p) => have.includes(p), () => undefined).filter((s) => ['hook', 'story'].includes(s.id)).map((s) => s.state);
  assert.deepEqual(rail(f.brief, f.facts), ['now', 'later']);
  assert.deepEqual(rail(f.brief, f.facts, f.hook), ['done', 'now']);
  assert.deepEqual(rail(f.brief, f.facts, f.story), ['done', 'done']);
});

test('vp contest: a hook that breaks a rule stays out, the rest are judged blind outside the channel, best first', {skip: process.platform === 'win32'}, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'vp-contest-test-')), root = join(tmp, 'chan'), dir = join(root, 'videos', 'oven'), bin = join(tmp, 'claude.mjs'), log = join(tmp, 'log');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(dir, {recursive: true});
  writeFileSync(join(dir, 'facts.md'), '1. The spots are 6 cm apart.');
  writeFileSync(join(dir, 'hook-drafts.md'), '## Flat\nWhy: calm\nAn oven has a plate, but it turns.\n## Sharp\nWhy: puzzle\nThe oven heats everywhere, so why is the middle frozen?\n## Made up\nIt burns 900 dinners a day, but why?\n');
  // A judge that likes a question, and fails when it sees a title, a reason or the channel.
  writeFileSync(bin, `#!${process.execPath}
import {appendFileSync, existsSync} from 'node:fs';
const a = process.argv.slice(2), p = a[a.indexOf('-p') + 1] ?? '';
if (a[0] === '--version') console.log('9.9.9 (Fake)'); else if (a[0] === '--help') console.log('-p'); else if (a[0] === 'auth') console.log('Claude Max subscription');
else {
  appendFileSync(${JSON.stringify(log)}, [/Sharp|Flat|Why: /.test(p), existsSync('channel.yaml')].join() + '\\n');
  const w = /<A>[^<]*\\?[^<]*<\\/A>/.test(p) ? 'A' : 'B';
  console.log(JSON.stringify({type: 'result', subtype: 'success', is_error: false, result: '{"winner":"' + w + '","why":"it asks"}', session_id: 's', num_turns: 1, total_cost_usd: 0.01, usage: {input_tokens: 1, output_tokens: 1}}));
}
`);
  chmodSync(bin, 0o755);
  const run = (...a: string[]) => spawnSync(process.execPath, [join(repo, 'cli', 'vp.mjs'), '--channel', root, 'contest', 'oven', ...a], {encoding: 'utf8', cwd: root, env: {...process.env, STUDIO_CLAUDE_BIN: bin}});
  const r = run('hook');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /not in the contest: Made up\n {2}"900" is not in facts\.md/);
  assert.match(r.stdout, /1\. Sharp {2}won 1 of 1 {2}\(it asks\)\n2\. Flat/);
  assert.equal(readFileSync(log, 'utf8'), 'false,false\nfalse,false\n');
  const saved = JSON.parse(readFileSync(join(dir, 'hook-contest.json'), 'utf8'));
  assert.deepEqual([saved.options[0].title, saved.out[0].title], ['Sharp', 'Made up']);
  assert.match(run('title', '--option', 'Only one').stderr, /needs two/);
  assert.match(run('title', '--option', 'Why it turns?', '--option', 'The plate').stdout, /1\. Why it turns\?/);
});
