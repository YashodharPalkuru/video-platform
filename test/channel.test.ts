// Channel profile + language-agnostic engine.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel} from '../src/schema/channel';
import {validateStoryboard} from '../src/engine/validate';
import {buildPlan} from '../src/engine/plan';
import {configureQuantities, written} from '../src/engine/quantities';
import {registry} from './fixtures/registry';

test('channel.yaml: minimal profile gets defaults; English is required', () => {
  const c = Channel.parse({version: 1, name: 'Mini'});
  assert.deepEqual(c.languages, ['en']);
  assert.equal(c.remotion.entry, 'remotion/index.ts');
  assert.equal(c.paths.videos, 'videos');
  assert.equal(c.budget.perRun, 8000);
  assert.equal(Channel.safeParse({version: 1, name: 'X', languages: ['es']}).success, false);
});

const sb = (langs: string[], narration: Record<string, string>) => ({
  version: 1, meta: {slug: 'x', title: {en: 'X'}, ground: 'light', langs},
  scenes: [{id: 's1', component: 'Title', narration, props: {title: '$text.t'}, text: {t: {en: 'Hello', es: 'Hola'}}}],
});

test('any language code works: Spanish narration and text plan without falling back', () => {
  const r = validateStoryboard(sb(['en', 'es'], {en: 'Hello there.', es: 'Hola a todos.'}), registry, ['en', 'es']);
  assert.equal(r.ok, true, JSON.stringify(r.issues));
  const plan = buildPlan(r.storyboard!, 'es', null);
  assert.equal(plan.scenes[0].props.title, 'Hola');
  assert.equal(plan.warnings.filter((w) => /using English/.test(w)).length, 0);
});

test('a storyboard language outside channel.yaml is an error', () => {
  const r = validateStoryboard(sb(['en', 'fr'], {en: 'Hi.', fr: 'Salut.'}), registry, ['en', 'es']);
  assert.ok(r.issues.some((i) => i.level === 'error' && /"fr" is not in channel.yaml languages/.test(i.msg)));
});

test('units per language come from the channel', () => {
  const q = {value: 10, unit: 'km' as const, alt: 6.2};
  assert.match(written(q, 'en'), /^6\.2 mi/); // default: English speaks US first
  configureQuantities({units: {en: 'metric'}});
  assert.match(written(q, 'en'), /^10 km/);
  configureQuantities({units: {en: 'us'}});
});

test('elevenlabs: language_code only for models that accept it', async () => {
  const {elevenBody} = await import('../cli/voice/elevenlabs');
  assert.deepEqual(elevenBody('hi', 'eleven_multilingual_v2', 'en'), {text: 'hi', model_id: 'eleven_multilingual_v2'});
  assert.deepEqual(elevenBody('hi', 'eleven_v3', 'te'), {text: 'hi', model_id: 'eleven_v3', language_code: 'te'});
});
