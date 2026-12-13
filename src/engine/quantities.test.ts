import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {convert, expandNarration, expandText, fmtNum, handTypedUnits, numberWords, roundSig, roundSpoken, spoken, written, Quantities} from './quantities';
import {validateStoryboard as validateWith} from './validate';
import {registry} from '../../test/fixtures/registry';
const validateStoryboard = (raw: unknown) => validateWith(raw, registry);
import {buildPlan} from './plan';
import {Storyboard} from '../schema/storyboard';

const qs: Quantities = {
  orbit: {value: 20200, unit: 'km', source: 'example-source', alt: 12550},
  acc: {value: 4.9, unit: 'm', prefix: '±', alt: 16},
  light_us: {value: 299.79, unit: 'm', alt: 983, spokenDigits: 1},
  speed: {value: 14000, unit: 'km/h', alt: 8700, spokenDigits: 1},
  big: {value: 1000000, unit: 'km'},
  temp: {value: 20, unit: 'C'},
  one_mile: {value: 1, unit: 'mi'},
};

test('convert', () => {
  assert.equal(Math.round(convert(20200, 'km', 'mi')), 12552);
  assert.equal(Math.round(convert(1, 'mi', 'km') * 1000), 1609);
  assert.equal(Math.round(convert(299.79, 'm', 'ft')), 984);
  assert.equal(convert(100, 'C', 'F'), 212);
  assert.equal(Math.round(convert(14000, 'km/h', 'mph')), 8699);
  assert.equal(Math.round(convert(1, 'kg', 'lb') * 100), 220);
  assert.throws(() => convert(1, 'km', 'kg'));
});

test('rounding', () => {
  assert.equal(roundSig(12551.7, 3), 12600);
  assert.equal(roundSig(16.076, 3), 16.1);
  assert.equal(roundSpoken(12551.7), 12500);
  assert.equal(roundSpoken(20200), 20000);
  assert.equal(roundSpoken(983, 1), 1000);
  assert.equal(roundSpoken(16.08), 16);
  assert.equal(roundSpoken(6.2), 6);
  assert.equal(roundSpoken(2.13), 2);
  assert.equal(roundSpoken(1.6), 1.5);
});

test('number words', () => {
  assert.equal(numberWords(12500), 'twelve thousand five hundred');
  assert.equal(numberWords(1000), 'a thousand');
  assert.equal(numberWords(16), 'sixteen');
  assert.equal(numberWords(45), 'forty-five');
  assert.equal(numberWords(8700), 'eight thousand seven hundred');
  assert.equal(numberWords(2500000), 'two million five hundred thousand');
  assert.equal(numberWords(4.5), 'four point five');
});

test('Indian grouping for hi/te, US grouping for en', () => {
  assert.equal(fmtNum(1000000, 'en'), '1,000,000');
  assert.equal(fmtNum(1000000, 'hi'), '10,00,000');
  assert.equal(fmtNum(1000000, 'te'), '10,00,000');
});

test('written: both systems, US first in English, metric first in hi/te', () => {
  assert.equal(written(qs.orbit, 'en'), '12,550 mi · 20,200 km');
  assert.equal(written(qs.orbit, 'hi'), '20,200 km · 12,550 mi');
  assert.equal(written(qs.acc, 'en'), '±16 ft · ±4.9 m');
  assert.equal(written(qs.big, 'te'), '10,00,000 km · 6,21,000 mi');
  assert.equal(written(qs.temp, 'en'), '68°F · 20°C');
  assert.equal(written(qs.speed, 'en'), '8,700 mph · 14,000 km/h');
});

test('spoken: US units in English, metric in hi/te', () => {
  assert.equal(spoken(qs.orbit, 'en'), 'twelve thousand five hundred miles');
  assert.equal(spoken(qs.orbit, 'hi'), '20,000 किलोमीटर');
  assert.equal(spoken(qs.orbit, 'te'), '20,000 కిలోమీటర్లు');
  assert.equal(spoken(qs.acc, 'en'), 'sixteen feet');
  assert.equal(spoken(qs.acc, 'hi'), '5 मीटर');
  assert.equal(spoken(qs.light_us, 'en'), 'a thousand feet');
  assert.equal(spoken(qs.speed, 'en'), 'nine thousand miles an hour');
  assert.equal(spoken(qs.one_mile, 'en'), 'one mile');
  assert.equal(spoken(qs.orbit, 'te', true), '20,000');
});

test('expand narration keeps markers and hedge words', () => {
  assert.equal(expandNarration('More than {#mi}{q:orbit} above you.', 'en', qs), 'More than {#mi}twelve thousand five hundred miles above you.');
  assert.equal(expandNarration('to within {#ft}about {q:acc}.', 'hi', qs), 'to within {#ft}about 5 मीटर.');
  assert.equal(expandNarration('{q:orbit:n} కిలోమీటర్లకు', 'te', qs), '20,000 కిలోమీటర్లకు');
  const missing: string[] = [];
  assert.equal(expandNarration('{q:nope}', 'en', qs, (k) => missing.push(k)), '?nope');
  assert.deepEqual(missing, ['nope']);
});

test('expand text: inline token and whole $q value', () => {
  assert.equal(expandText('$q.orbit', 'en', qs), '12,550 mi · 20,200 km');
  assert.equal(expandText('speed · {q:speed}', 'hi', qs), 'speed · 14,000 km/h · 8,700 mph');
  assert.equal(expandText('no units here', 'en', qs), 'no units here');
  assert.equal(expandText('{q:orbit:1}', 'en', qs), '12,550 mi');
  assert.equal(expandText('{q:orbit:2} · 32 stations', 'en', qs), '20,200 km · 32 stations');
  assert.equal(expandText('{q:orbit:1}', 'te', qs), '20,200 km');
  assert.equal(expandNarration('{q:orbit:1}', 'en', qs), 'twelve thousand five hundred miles');
});

test('hand-typed units are found, quantity tokens are not', () => {
  assert.deepEqual(handTypedUnits('about sixteen feet away', 'en'), ['sixteen feet']);
  assert.deepEqual(handTypedUnits('12,550 mi', 'en'), ['12,550 mi']);
  assert.deepEqual(handTypedUnits('wander off by miles every day', 'en'), ['by miles']);
  assert.deepEqual(handTypedUnits('about {q:acc} away', 'en'), []);
  assert.deepEqual(handTypedUnits('one microsecond, 20 ns, ninety degrees', 'en'), []);
  assert.deepEqual(handTypedUnits('20,000 किलोमीटर ऊपर', 'hi'), ['किलोमीटर']);
  assert.deepEqual(handTypedUnits('{q:orbit:n} కిలోమీటర్లకు పైగా', 'te'), []);
  // फ़ुटबॉल (football) is not फ़ुट (foot)
  assert.deepEqual(handTypedUnits('एक फ़ुटबॉल मैदान, एक फुटबॉल', 'hi'), []);
  assert.deepEqual(handTypedUnits('करीब 16 फ़ुट दूर', 'hi'), ['फ़ुट']);
});

const board = (scene: Record<string, unknown>, quantities: Quantities = qs) => ({
  version: 1,
  meta: {slug: 't', title: {en: 'T'}, ground: 'light', langs: ['en', 'hi']},
  quantities,
  scenes: [{id: 's1', component: 'Title', ...scene}],
});

test('validator: undefined quantity is an error, hand-typed unit a warning, manualUnits silences it', () => {
  const bad = validateStoryboard(board({narration: {en: 'Up {q:nope}.', hi: 'ऊपर।'}, props: {title: 'x'}}));
  assert.equal(bad.ok, false);
  assert.ok(bad.issues.some((i) => i.level === 'error' && /quantity "nope"/.test(i.msg)));
  const hand = validateStoryboard(board({narration: {en: 'About sixteen feet.', hi: 'करीब 5 मीटर।'}, props: {title: 'x'}}));
  assert.equal(hand.ok, true);
  assert.equal(hand.issues.filter((i) => /typed by hand/.test(i.msg)).length, 2);
  const manual = validateStoryboard(board({narration: {en: 'About sixteen feet.', hi: 'करीब 5 मीटर।'}, props: {title: 'x'}, manualUnits: true}));
  assert.equal(manual.issues.filter((i) => /typed by hand/.test(i.msg)).length, 0);
  const half = validateStoryboard(board({props: {title: '$text.t'}, text: {t: {en: '{q:orbit:1}', hi: '{q:orbit:1}'}}}));
  assert.ok(half.issues.some((i) => /only part 1 of quantity "orbit"/.test(i.msg)));
  const both = validateStoryboard(board({props: {title: '$text.t', sub: '$text.s'}, text: {t: {en: '{q:orbit:1}', hi: '{q:orbit:1}'}, s: {en: '{q:orbit:2}', hi: '{q:orbit:2}'}}}));
  assert.ok(!both.issues.some((i) => /only part/.test(i.msg)));
});

test('validator: chart unit prop with a convertible unit is flagged', () => {
  const r = validateStoryboard(board({component: 'BarChart', props: {unit: 'm', bars: [{label: 'a', value: 1}]}}));
  assert.ok(r.issues.some((i) => /props.unit = "m" shows one unit system only/.test(i.msg)));
  const ok = validateStoryboard(board({component: 'BarChart', props: {unit: 'µs/day', bars: [{label: 'a', value: 1, valueLabel: '$q.acc'}]}}));
  assert.ok(!ok.issues.some((i) => /one unit system only/.test(i.msg)));
});

test('plan: narration, text and $q props resolve per language', () => {
  const sb = Storyboard.parse(board({narration: {en: 'Up {#a}{q:orbit}.', hi: 'ऊपर {#a}{q:orbit}।'}, props: {title: '$text.t', sub: '$q.acc'}, text: {t: {en: 'Height {q:orbit}', hi: 'ऊँचाई {q:orbit}'}}}));
  const en = buildPlan(sb, 'en', null).scenes[0];
  assert.equal(en.props.title, 'Height 12,550 mi · 20,200 km');
  assert.equal(en.props.sub, '±16 ft · ±4.9 m');
  assert.equal(en.words.map((w) => w.text).join(' '), 'Up twelve thousand five hundred miles.');
  const hi = buildPlan(sb, 'hi', null).scenes[0];
  assert.equal(hi.props.title, 'ऊँचाई 20,200 km · 12,550 mi');
  assert.equal(hi.words.map((w) => w.text).join(' '), 'ऊपर 20,000 किलोमीटर।');
});

test('voice defaults: channel.yaml first, then the library\'s first voice per language', async () => {
  const {libraryDefault, loadLibrary} = await import('./voice-library');
  const lib = loadLibrary(fileURLToPath(new URL('../../test/fixtures/library.json', import.meta.url)));
  assert.deepEqual(libraryDefault('en', {}, lib), {provider: 'elevenlabs', voice: 'g14YnDYCsy3k7XLlcKlO', name: 'Todd'});
  assert.equal(libraryDefault('hi', {}, lib)?.name, 'Taksh');
  assert.equal(libraryDefault('fr', {}, lib), null);
  // no platform default narrator: without a channel library there is no default
  const {mergeLibraries, loadCatalogue, auditionLibrary, PLATFORM_LIBRARY} = await import('./voice-library');
  assert.ok(PLATFORM_LIBRARY);
  assert.equal(loadLibrary(undefined), null);
  assert.equal(libraryDefault('te', {}, loadLibrary(undefined)), null);
  // the catalogue is for auditions: the channel's own list wins per language, the catalogue fills the rest
  assert.ok(loadCatalogue()?.voices.te?.length, 'catalogue lists te voices');
  const chan = {provider: 'google', voices: {en: [{name: 'Own', voice_id: 'en-US-x'}]}};
  const m = mergeLibraries(chan, {provider: 'elevenlabs', voices: {en: [{name: 'P', voice_id: 'p'}], hi: [{name: 'H', voice_id: 'h'}]}});
  assert.deepEqual(m?.voices.en, [{name: 'Own', voice_id: 'en-US-x'}]);
  assert.deepEqual(m?.voices.hi, [{name: 'H', voice_id: 'h', provider: 'elevenlabs'}]);
  assert.ok(auditionLibrary(undefined)?.voices.en?.length, 'audition offers catalogue voices with no channel library');
  // channel.yaml voices.default wins over the library
  assert.deepEqual(libraryDefault('en', {en: {provider: 'google', voice: 'en-US-Neural2-D'}}, lib), {provider: 'google', voice: 'en-US-Neural2-D', name: 'en-US-Neural2-D'});
});

test('storyboard: no light/dark mode; meta.ground is optional', () => {
  const {meta, ...rest} = board({props: {title: 'x'}});
  const {ground: _g, ...noGround} = meta as typeof meta & {ground?: string};
  assert.equal(validateStoryboard({...rest, meta: noGround}).ok, true);
  assert.equal(validateStoryboard({...rest, meta: {...meta, ground: 'paper'}}).ok, true);
});

test('units: audience.country sets the English default, explicit units win', async () => {
  const {configureQuantities, spokenSystem} = await import('./quantities.ts');
  configureQuantities({country: 'IN'});
  assert.equal(spokenSystem('en'), 'metric');
  configureQuantities({country: 'GB', units: {en: 'us'}});
  assert.equal(spokenSystem('en'), 'us');
  configureQuantities({country: 'us'});
  assert.equal(spokenSystem('en'), 'us');
  assert.equal(spokenSystem('hi'), 'metric');
});
