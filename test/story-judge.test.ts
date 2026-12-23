/** The model that reads a story's structure: the rules it is given, and what counts as a readable, honest answer. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {agreed, formatRules, judgePrompt, rulesFor, STORY_RULES, storyVerdict} from '../src/explainer/story-judge';
import {renderChannel, writeChannel} from '../src/scaffold/channel';

const repo = fileURLToPath(new URL('..', import.meta.url));

test('the format\'s own story rules win; without them the platform\'s, fewer for a short video', () => {
  const md = '# Myth\n\n## Story rules\n- Open on the hero\'s\n  worst day.\n- End on the lesson.\n\n## Look\n- Warm\n';
  assert.deepEqual(rulesFor(md, 30).map((r) => r.rule), ['Open on the hero\'s worst day.', 'End on the lesson.']);
  assert.deepEqual(formatRules('## Story rules\n- Last part.').map((r) => r.rule), ['Last part.']);
  assert.ok(rulesFor('# No rules here', 30).length < rulesFor(undefined, 600).length);
  assert.equal(rulesFor(undefined, 600).length, STORY_RULES.length);
  assert.match(judgePrompt('An oven.', rulesFor(md, 30)), /1\. Open on the hero[\s\S]*2\. End on the lesson/);
});

test('a kept rule needs words that are in the script; an answer that skips a rule is no verdict', () => {
  const text = 'The oven heats everywhere. So why is the middle frozen? Ask Percy Spencer, 1945.', rules = [{rule: 'a'}, {rule: 'b'}, {rule: 'c'}];
  const v = storyVerdict(`Here: ${JSON.stringify({rules: [{n: 1, kept: true, quote: 'so why is the middle FROZEN'}, {n: 2, kept: true, quote: 'a line it made up'}, {n: 3, kept: false, fix: 'end on the oven'}],
    leave: {quote: 'The oven heats ... Percy Spencer', why: 'slow'}})}`, text, rules)!;
  assert.deepEqual(v.rules.map((r) => r.kept), [true, undefined, false]);
  assert.equal(v.rules[2].fix, 'end on the oven');
  assert.equal(v.leave?.why, 'slow');
  assert.equal(storyVerdict('{"rules": [{"n": 1, "kept": true, "quote": "x"}]}', text, rules), undefined);
  assert.equal(storyVerdict('no idea', text, rules), undefined);
});

test('a rule is missing only when both readings miss it', () => {
  const v = (...k: (boolean | undefined)[]) => ({rules: k.map((kept, i) => ({rule: String(i), ...(kept === undefined ? {} : {kept}), ...(kept === false ? {fix: 'do it'} : {})}))});
  const r = agreed(v(false, false, true, undefined, undefined), v(false, true, false, false, undefined));
  assert.deepEqual(r.rules.map((x) => x.kept), [false, true, true, false, undefined]);
  assert.equal(r.rules[3].fix, 'do it');
});

test('vp explainer check --story --judge: only after the script is clean, blind, and never a failure', {skip: process.platform === 'win32'}, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'vp-story-judge-')), root = join(tmp, 'chan'), dir = join(root, 'videos', 'oven'), bin = join(tmp, 'claude.mjs'), log = join(tmp, 'log');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(dir, {recursive: true});
  writeFileSync(log, '');
  writeFileSync(join(dir, 'facts.md'), '1. The spots are 6 cm apart.');
  writeFileSync(join(dir, 'format.md'), '# X\n\n## Story rules\n- Ask a question.\n- Name a person.\n');
  writeFileSync(bin, `#!${process.execPath}
import {appendFileSync, existsSync} from 'node:fs';
const a = process.argv.slice(2), p = a[a.indexOf('-p') + 1] ?? '';
if (a[0] === '--version') console.log('9.9.9 (Fake)'); else if (a[0] === '--help') console.log('-p'); else if (a[0] === 'auth') console.log('Claude Max subscription');
else {
  appendFileSync(${JSON.stringify(log)}, [/Sharp|Why: /.test(p), existsSync('channel.yaml')].join() + '\\n');
  const result = JSON.stringify({rules: [{n: 1, kept: true, quote: 'so why is the middle frozen'}, {n: 2, kept: false, quote: '', fix: 'name who found it'}]});
  console.log(JSON.stringify({type: 'result', subtype: 'success', is_error: false, result, session_id: 's', num_turns: 1, total_cost_usd: 0.01, usage: {input_tokens: 1, output_tokens: 1}}));
}
`);
  chmodSync(bin, 0o755);
  const run = () => spawnSync(process.execPath, [join(repo, 'cli', 'vp.mjs'), '--channel', root, 'explainer', 'check', 'oven', '--story', '--drafts', '--judge'], {encoding: 'utf8', cwd: root, env: {...process.env, STUDIO_CLAUDE_BIN: bin}});
  const story = (n: string) => writeFileSync(join(dir, 'story-drafts.md'), `## Sharp\nWhy: puzzle\nThe oven heats everywhere, so why is the middle frozen? The spots are ${n} cm apart.\n`);
  story('900');
  const bad = run();
  assert.equal(bad.status, 1); assert.match(bad.stdout, /structure not judged yet/); assert.equal(readFileSync(log, 'utf8'), '');
  story('6');
  const r = run();
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /1 of 2 story rules kept[^\n]*\n {2}missing: Name a person\.\n {4}name who found it/);
  assert.equal(readFileSync(log, 'utf8'), 'false,false\n'.repeat(2), 'read twice');
  assert.equal(JSON.parse(readFileSync(join(dir, 'story-judge.json'), 'utf8')).stories[0].title, 'Sharp');
});
