import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {briefSeconds, checkStory, storyOptions, type StoryContext} from '../src/explainer/story-check';

const repo = fileURLToPath(new URL('..', import.meta.url)), topics = join(repo, 'packages/harness/suites/topics');
const topic = (id: string): StoryContext => { const r = (f: string) => readFileSync(join(topics, id, f), 'utf8'); return {text: r('story.md'), facts: r('facts.md'), brief: r('brief.md'), banned: ['smash that'], examples: []}; };
const oven = topic('microwave-turntable'), only = (r: {block: string[]; fix: string[]; advice: string[]}) => [r.block.length, r.fix.length, r.advice.length];

test('the good stories of the quality check pass with nothing to say', () => {
  for (const id of readdirSync(topics)) assert.deepEqual(checkStory(topic(id)), {block: [], fix: [], advice: []}, id);
});

test('each broken rule is named, and only that one', () => {
  const swap = (a: string, b: string, over: Partial<StoryContext> = {}) => { assert.ok(oven.text.includes(a)); return checkStory({...oven, text: oven.text.replace(a, b), ...over}); };
  const wrong = swap('twelve', 'fifty-two');
  assert.deepEqual(only(wrong), [0, 1, 0]);
  assert.match(wrong.fix[0], /"fifty-two" is not in facts\.md/);
  assert.match(swap('Take the plate', 'Welcome back to the channel. Take the plate').fix[0], /the opening spends words on "Welcome back"/);
  assert.match(swap('That is all', 'Smash that button. That is all').fix[0], /never says "smash that"/);
  const copied = checkStory({...oven, examples: [{name: 'a-video', text: 'So: they hit the metal walls, and bounce back! Going out they said.'}]});
  assert.match(copied.fix[0], /word for word from the example video "a-video"/);
  assert.deepEqual(only(checkStory({...oven, brief: 'Length: about 5 minutes'})), [0, 0, 1]);
  assert.deepEqual(checkStory({...oven, text: '# Only a title'}).block, ['the story is empty']);
});

test('weak shape is advice: a flat opening, a long stretch with no turn, an ending about something else', () => {
  const flat = 'The harbour has cranes. They lift boxes from ships and put them on trucks. '.repeat(20), a = checkStory({text: `${flat}Bees dance. Flowers open. ${'Honey fills combs in spring meadows. '.repeat(12)}`, banned: [], examples: []}).advice.join('\n');
  assert.match(a, /nothing in the first 10 s surprises/);
  assert.match(a, /with no question, catch or surprise/);
  assert.match(a, /the ending names nothing from the opening/);
});

test('years must match exactly, spoken round numbers may be close, and a story in Telugu is not judged by English words', () => {
  const say = (text: string, facts: string) => checkStory({text, facts, banned: [], examples: []}).fix;
  assert.equal(say('In 1947 but nobody knew.', 'It was 1946.').length, 1);
  assert.deepEqual(say('It flies twenty thousand kilometres up?', 'Orbit: 20,200 km'), []);
  assert.deepEqual(say('It costs millions, but why?', 'Cost: 4,500,000'), []);
  const te = checkStory({text: 'ఒక ఊరిలో ఒక రాజు ఉండేవాడు. '.repeat(60), facts: '', brief: 'Length: 1 min', banned: [], examples: []});
  assert.deepEqual(only(te), [0, 0, 0]);
});

test('scripts in the drafts file, and the length a brief asks for', () => {
  assert.deepEqual(storyOptions('intro\n## The puzzle\nWhy: it bites\nWords here.\n\n## The person\n**Why it works:** calm\nOther words.'), [{title: 'The puzzle', text: 'Words here.'}, {title: 'The person', text: 'Other words.'}]);
  assert.deepEqual(['Length: about 60 seconds', 'a 3 minute video, 1080p', 'Length: 2 min', 'no length'].map(briefSeconds), [60, 180, 120, undefined]);
});

test('vp explainer check --story --drafts names the option with the problem', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-story-')), 'chan'), dir = join(root, 'videos', 'oven');
  writeChannel(root, renderChannel({name: 'Kitchen Physics', handle: '@kitchenphysics', languages: ['en']}, repo));
  mkdirSync(join(root, 'style', 'ref'), {recursive: true}); mkdirSync(dir, {recursive: true});
  writeFileSync(join(root, 'style', 'ref', 'transcript.txt'), 'Take the plate out of a microwave, lay down some cheese');
  for (const [f, t] of Object.entries({'facts.md': oven.facts!, 'brief.md': oven.brief!, 'story-drafts.md': `## Good\nWhy: short\n${oven.text.replace('out of a microwave', 'from an oven').replace('twelve', 'ninety')}\n## Copy\n${oven.text}`})) writeFileSync(join(dir, f), t);
  const run = (...a: string[]) => spawnSync(process.execPath, [join(repo, 'cli', 'vp.mjs'), '--channel', root, 'explainer', 'check', 'oven', '--story', ...a], {encoding: 'utf8', cwd: root});
  const r = run('--drafts');
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /option 1 \(Good\): 1 problem\(s\)\n {2}"ninety" is not in facts\.md/);
  assert.match(r.stdout, /option 2 \(Copy\): 1 problem\(s\)\n {2}"take the plate out of a microwave lay" is word for word from the example video "ref"/);
  assert.match(run().stderr, /story\.md does not exist/);
});
