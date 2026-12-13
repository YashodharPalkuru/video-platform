// Base language: a storyboard written in a language other than English (meta.base) and the channel's baseLanguage.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateStoryboard} from './validate';
import {buildPlan, pick} from './plan';
import {Storyboard} from '../schema/storyboard';
import {Channel} from '../schema/channel';
import {check} from '../factcheck/check';
import {registry} from '../../test/fixtures/registry';

const es = (scene: Record<string, unknown> = {}, meta: Record<string, unknown> = {}) => ({
  version: 1,
  meta: {slug: 't', title: {es: 'Hola'}, ground: 'light', langs: ['es', 'en'], base: 'es', ...meta},
  scenes: [{id: 's1', component: 'Title', narration: {es: 'Un puente {#peak}enorme.'}, props: {title: '$text.t', at: '@peak'}, text: {t: {es: 'Puente'}}, ...scene}],
});

test('base: a Spanish-first storyboard validates without English', () => {
  const r = validateStoryboard(es(), registry, ['es', 'en'], undefined, 'es');
  assert.ok(r.ok, JSON.stringify(r.issues));
  assert.ok(r.issues.some((i) => i.msg === 'missing en narration' && i.level === 'warn'));
});

test('base: the base language is required; English is not', () => {
  const bad = Storyboard.safeParse(es({narration: {en: 'A bridge.'}}));
  assert.equal(bad.success, false);
  assert.match(JSON.stringify(bad.error?.issues), /missing es/);
  assert.equal(Storyboard.safeParse({...es(), meta: {...es().meta, base: undefined, title: {en: 'Hi'}}}).success, false); // default base en: scene text has no en
});

test('base: channel baseLanguage must match and be listed', () => {
  const r = validateStoryboard(es(), registry, ['es', 'en'], undefined, 'en');
  assert.ok(r.issues.some((i) => i.where === 'meta.base' && i.level === 'error'));
  assert.equal(Channel.safeParse({version: 1, name: 'X', languages: ['en'], baseLanguage: 'es'}).success, false);
  assert.equal(Channel.parse({version: 1, name: 'X'}).baseLanguage, 'en');
});

test('base: other languages fall back to the base language', () => {
  const sb = Storyboard.parse(es());
  assert.equal(pick({es: 'hola'}, 'en', 'es'), 'hola');
  const plan = buildPlan(sb, 'en', null);
  assert.ok(plan.warnings.some((w) => w.includes('using es')));
  assert.equal(plan.scenes[0].props.title, 'Puente');
});

test('base: fact-check reads the base language', () => {
  const sb = Storyboard.parse(es({narration: {es: 'Mide 2737 metros {#peak}de largo.', en: 'It is 2737 metres long.'}}));
  const issues = check(sb, null, {langs: ['es', 'en']});
  assert.ok(issues.some((i) => i.code === 'UNSOURCED' || i.code === 'NO_CLAIMS' || i.level === 'error'), JSON.stringify(issues.map((i) => i.code)));
});

test("meta.screenText 'base': other languages show the base language's on-screen text; narration stays translated", () => {
  const sb = Storyboard.parse({version: 1, meta: {slug: 'v', title: {en: 'V'}, langs: ['en', 'hi'], screenText: 'base'},
    scenes: [{id: 's1', component: 'Title', narration: {en: 'A big {#peak}bridge.', hi: 'एक बड़ा {#peak}पुल।'}, props: {title: '$text.t', at: '@peak'}, text: {t: {en: 'Bridge', hi: 'पुल'}}}]});
  const hi = buildPlan(sb, 'hi', null);
  assert.equal((hi.scenes[0].props as {title: string}).title, 'Bridge');
  assert.ok(hi.warnings.every((w) => !/no hi for text/.test(w)));
  const own = buildPlan(Storyboard.parse({...sb, meta: {...sb.meta, screenText: 'own'}}), 'hi', null);
  assert.equal((own.scenes[0].props as {title: string}).title, 'पुल');
});
