import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {classify} from '../src/policy';
import {runStep, stepContext, templateStyles} from '../src/runner';
import {callTool} from '../src/server';
import {stepOutputs, stepPrompt, STEPS, type StepId} from '../src/steps';
import {TOOLS, WRITABLE} from '../src/tools';
import {readTrace, summarize} from '../src/trace';

const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const chan = () => { const d = mkdtempSync(join(tmpdir(), 'steps-')); cpSync(join(FIX, 'channel'), d, {recursive: true}); return d; };
/** An engine that writes one file (or none) into the video and ends well. */
const engine = (dir: string, file?: string, text = '') => {
  const p = join(dir, 'engine.mjs');
  writeFileSync(p, `import {writeFileSync} from 'node:fs';\n${file ? `writeFileSync(${JSON.stringify(join(dir, 'videos', 'demo', file))}, ${JSON.stringify(text)});\n` : ''}console.log(JSON.stringify({type: 'result', is_error: false, result: 'done', usage: {}}));`);
  return [process.execPath, p];
};
const go = (dir: string, step: StepId, bin: string[]) => runStep({engine: 'claude', step, slug: 'demo', channel: dir, picks: 'owner', binOverride: bin});

test('a step that made nothing is a failed step, whatever its exit code says', async () => {
  const dir = chan(), f = 'story-drafts.md';
  const none = await go(dir, 'story', engine(dir));
  assert.equal(none.ok, false); assert.match(none.usage.error!, /without writing story-drafts\.md/);
  assert.equal(summarize(readTrace(none.trace)).ok, false, 'the run list says so too');
  assert.equal((await go(dir, 'story', engine(dir, f, '# Three scripts'))).ok, true);
  const old = await go(dir, 'story', engine(dir));
  assert.match(old.usage.error!, /without changing story-drafts\.md/, 'options from an earlier run are not this run\'s');
  assert.match((await go(dir, 'story', engine(dir, f, ' \n'))).usage.error!, /is empty/);
  assert.match((await go(dir, 'shots', engine(dir, 'shots-drafts.json', '{"options": ['))).usage.error!, /not valid JSON/);
});

test('every step names files an engine may write', () => {
  for (const s of Object.keys(STEPS) as StepId[]) for (const f of [...stepOutputs(s), ...stepOutputs(s, 'owner')]) assert.ok((WRITABLE as readonly string[]).includes(f), `${s}: ${f}`);
  for (const s of ['topic', 'facts', 'story', 'shots', 'look', 'scenes', 'review', 'publish', 'shorts'] as StepId[]) for (const f of stepOutputs(s, 'owner')) assert.ok(stepPrompt(s, 'demo', 'owner').includes(f), `${s} is told to write ${f}`);
});

test('a step hears of the template, the series and the owner\'s words, and can read them', async () => {
  const dir = chan(), v = join(dir, 'videos', 'demo');
  assert.deepEqual(stepContext(dir, 'demo'), {});
  assert.doesNotMatch(stepPrompt('story', 'demo', 'owner'), /template|series-bible|owner asked/);
  writeFileSync(join(v, 'template.md'), 'Cold open, then the myth.');
  writeFileSync(join(v, 'video.json'), JSON.stringify({series: 'kitchen', episode: 2}));
  assert.deepEqual(stepContext(dir, 'demo'), {template: true}, 'no bible written yet');
  mkdirSync(join(dir, 'series', 'kitchen'), {recursive: true});
  writeFileSync(join(dir, 'series', 'kitchen', 'bible.md'), 'The hero is a spoon.');
  const p = stepPrompt('story', 'demo', 'owner', stepContext(dir, 'demo', ' make it funnier '));
  assert.match(p, /video_read template\.md/); assert.match(p, /video_read series-bible/); assert.match(p, /"make it funnier"/);
  const read = TOOLS.find((t) => t.name === 'video_read')!;
  const o = {channel: dir, vp: ['vp']} as Parameters<typeof callTool>[0];
  assert.match((await callTool(o, read, {slug: 'demo', file: 'series-bible'})).text, /hero is a spoon/);
  writeFileSync(join(v, 'video.json'), JSON.stringify({series: '../../etc'}));
  assert.notEqual((await callTool(o, read, {slug: 'demo', file: 'series-bible'})).code, 0);
  assert.ok(readFileSync(join(v, 'template.md'), 'utf8'));
});

test('a template\'s styles win over the channel\'s', async () => {
  const dir = chan(), v = join(dir, 'videos', 'demo'), fake = join(dir, 'vp.mjs');
  writeFileSync(join(v, 'template.md'), '---\nstyle: dark-report\n---\n');
  writeFileSync(fake, `if (process.argv.slice(2).join(' ') === 'explainer template demo --json') console.log(JSON.stringify({styles: {main: 'dark-report', guests: ['comic']}}));`);
  const style = await templateStyles([process.execPath, fake], dir, 'demo');
  assert.deepEqual(style, {main: 'dark-report', guests: ['comic']});
  const p = stepPrompt('shots', 'demo', 'owner', {template: true, style});
  assert.match(p, /This video's main style is dark-report/); assert.match(p, /come from: comic/); assert.match(p, /is decided: offer no other/);
  assert.equal(await templateStyles([process.execPath, '-e', ''], dir, 'demo'), undefined, 'an answer it cannot read names no style');
});

test('a lead may re-time the shots', () => {
  assert.equal(classify(['explainer', 'times', 'demo']).risk, 'write');
});

test('a step follows the style and the format the video has; the owner\'s length wins', () => {
  const dir = chan(), v = join(dir, 'videos', 'demo');
  assert.doesNotMatch(stepPrompt('story', 'demo', 'owner', stepContext(dir, 'demo')), /style\.md|format\.md/, 'a video without them is not sent to look');
  writeFileSync(join(v, 'style.md'), '# Comic'); writeFileSync(join(v, 'format.md'), '# Explainer');
  const ctx = stepContext(dir, 'demo');
  for (const s of ['story', 'shots', 'look', 'scenes', 'review', 'publish', 'shorts'] as StepId[]) assert.match(stepPrompt(s, 'demo', 'owner', ctx), /video_read style\.md and format\.md before the work[\s\S]*brief\.md wins over both/, s);
  assert.doesNotMatch(stepPrompt('facts', 'demo', 'owner', ctx), /format\.md/);
  assert.match(stepPrompt('shots', 'demo', 'owner', ctx), /video_check with drafts true/);
});

test('an engine that stops too soon gets one more try, told why; the cost is both tries\'', async () => {
  const dir = chan(), p = join(dir, 'slow.mjs'), seen = join(dir, 'seen'), out = join(dir, 'videos', 'demo', 'facts.md');
  writeFileSync(p, `import {existsSync, writeFileSync} from 'node:fs';
const again = existsSync(${JSON.stringify(seen)}), told = process.argv.join(' ').includes('ended too soon');
writeFileSync(${JSON.stringify(seen)}, String(told));
if (again) writeFileSync(${JSON.stringify(out)}, '1. A fact');
console.log(JSON.stringify({type: 'result', is_error: false, num_turns: 1, session_id: 's', total_cost_usd: 0.25, usage: {input_tokens: 10, output_tokens: 5}}));\n`);
  const r = await go(dir, 'facts', [process.execPath, p]);
  assert.equal(r.ok, true, r.usage.error);
  assert.equal(readFileSync(seen, 'utf8'), 'true');
  assert.deepEqual([r.usd, r.usage.input, r.usage.turns], [0.5, 20, 2]);
});

test('a new topic is told what the channel already has; other steps are not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-'));
  cpSync(join(FIX, 'channel'), dir, {recursive: true});
  for (const [v, text] of [['gps', '# How GPS works\n'], ['bench-x', '# A test\n'], ['new', 'pick a topic\n']]) { mkdirSync(join(dir, 'videos', v), {recursive: true}); writeFileSync(join(dir, 'videos', v, 'brief.md'), text); }
  const p = stepPrompt('topic', 'new', 'owner', stepContext(dir, 'new'));
  assert.match(p, /already has these videos.*"How GPS works"/); assert.doesNotMatch(p, /A test/);
  assert.doesNotMatch(stepPrompt('story', 'new', 'owner', stepContext(dir, 'new')), /already has/);
});
