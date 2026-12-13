// vp shorts: picker (scores, limits, hints) and vertical storyboard builder. Pure: no rendering.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Channel} from '../src/schema/channel';
import {Shorts} from '../src/shorts/config';
import {Storyboard} from '../src/schema/storyboard';
import {buildPlan} from '../src/engine/plan';
import {validateStoryboard} from '../src/engine/validate';
import {buildShort, chooseShorts, END_CARD_ID, scoreCandidates, startAtZero, voiceSubset} from '../src/shorts';
import type {VoiceManifest} from '../src/engine/voice-types';
import {registry} from './fixtures/registry';

// ~12 words a scene at the estimated rate is about 5 s; sections of 4 scenes ~ 20 s.
const line = (s: string) => ({en: s, es: `ES ${s}`});
const scene = (id: string, section: string, narration: string, component = 'Title', extra: object = {}) => ({
  id, section, component, narration: line(narration), props: component === 'Title' ? {title: '$text.t', at: '@m'} : {bars: [{label: '$text.t', value: 1}]},
  text: {t: {en: id, es: id}}, ...extra,
});
const n = (s: string) => `${s.replace('{#m}', '')} {#m}one two three four five six seven eight nine ten eleven twelve.`;
const long = () => Storyboard.parse({
  version: 1, meta: {slug: 'demo', title: {en: 'Demo video', es: 'Vídeo demo'}, ground: 'light', langs: ['en', 'es']},
  quantities: {speed: {value: 3, unit: 'km', source: 'x'}},
  scenes: [
    scene('a1', 'open', n('Why does your plate stay cold?')),
    scene('a2', 'open', n('It uses 2 waves'), 'BarChart'),
    scene('a3', 'open', n('Here is the end.')),
    scene('b1', 'body', n('So this continues the idea.')),
    scene('b2', 'body', n('As we saw, it repeats.')),
    scene('b3', 'body', n('Middle bit.')),
    scene('c1', 'myth', n('Do waves cook from inside?')),
    scene('c2', 'myth', n('No, only {q:speed} deep.'), 'BarChart'),
    scene('c3', 'myth', n('Stir and rest.')),
  ],
} as never);
const cfg = (o: object = {}) => Shorts.parse({minSeconds: 10, maxSeconds: 30, targetSeconds: [12, 25], ...o});
const plans = (sb: Storyboard) => ['en', 'es'].map((l) => buildPlan(sb, l, null));

test('channel.yaml shorts: defaults are 3 x <= 60 s, 1080x1920, karaoke captions, no end card', () => {
  const s = Channel.parse({version: 1, name: 'X'}).shorts;
  assert.equal(s.count, 3); assert.equal(s.maxSeconds, 60); assert.deepEqual([s.width, s.height], [1080, 1920]);
  assert.equal(s.captions, 'karaoke'); assert.equal(s.endCard, null);
  assert.equal(Shorts.safeParse({maxSeconds: 181}).success, false, 'YouTube limit is 3 minutes');
});

test('picker: questions at a section start win; mid-thought and back-references lose', () => {
  const sb = long();
  const c = scoreCandidates({storyboard: sb, plans: plans(sb), config: cfg()});
  const best = chooseShorts(c, 3);
  assert.equal(best[0].scenes[0], 'a1');
  assert.ok(best.some((b) => b.scenes[0] === 'c1'));
  assert.ok(!best.some((b) => b.scenes[0] === 'b1'), 'never starts on "So ..."');
  const b1 = c.find((x) => x.scenes[0] === 'b1')!;
  assert.ok(b1.reasons.some((r) => /mid-thought/.test(r.why)));
  assert.ok(c.find((x) => x.scenes.includes('b2'))!.reasons.some((r) => /refers back/.test(r.why)));
  // no two picks share a scene
  const all = best.flatMap((b) => b.scenes);
  assert.equal(new Set(all).size, all.length);
});

test('picker: every language must fit maxSeconds; avoid and skip remove scenes', () => {
  const sb = long();
  const p = plans(sb);
  for (const c of scoreCandidates({storyboard: sb, plans: p, config: cfg()})) for (const s of Object.values(c.seconds)) assert.ok(s <= 30);
  const withAvoid = Storyboard.parse({...sb, shorts: {avoid: ['a2']}});
  assert.ok(scoreCandidates({storyboard: withAvoid, plans: p, config: cfg()}).every((c) => !c.scenes.includes('a2')));
  const skipBars = scoreCandidates({storyboard: sb, plans: p, config: cfg({components: {BarChart: {skip: true}}})});
  assert.ok(skipBars.every((c) => !c.scenes.includes('a2') && !c.scenes.includes('c2')));
});

test('picker: storyboard picks come first, in order, even when they score lower', () => {
  const sb = Storyboard.parse({...long(), shorts: {picks: [{from: 'b3', to: 'c1', title: {en: 'Custom'}}]}});
  const c = scoreCandidates({storyboard: sb, plans: plans(sb), config: cfg()});
  assert.deepEqual(c[0].scenes, ['b3', 'c1']); assert.equal(c[0].picked, true); assert.equal(c[0].title?.en, 'Custom');
  assert.throws(() => scoreCandidates({storyboard: Storyboard.parse({...long(), shorts: {picks: [{from: 'c1', to: 'a1'}]}}), plans: plans(sb), config: cfg()}), /not a run/);
});

test('builder: vertical size, captions, hook at frame 0, swaps, end card; result validates', () => {
  const sb = long();
  const c = {scenes: ['c1', 'c2', 'c3'], seconds: {}, score: 0, reasons: []};
  const config = cfg({
    components: {BarChart: {props: {title: 'vertical'}}},
    endCard: {component: 'Title', props: {kicker: '$text.cta', title: '$text.title'}, text: {cta: {en: 'FULL VIDEO', es: 'VÍDEO'}}},
  });
  const raw = buildShort({storyboard: sb, candidate: c, config, n: 2, sourceHash: 'abc'});
  const r = validateStoryboard(raw, registry, ['en', 'es']);
  assert.equal(r.ok, true, JSON.stringify(r.issues.filter((i) => i.level === 'error')));
  const s = r.storyboard!;
  assert.equal(s.meta.slug, 'demo-short-2');
  assert.deepEqual([s.meta.width, s.meta.height], [1080, 1920]);
  assert.equal(s.meta.burnCaptions, true); assert.equal(s.meta.captionStyle, 'karaoke');
  assert.deepEqual(s.meta.derivedFrom, {slug: 'demo', kind: 'short', scenes: ['c1', 'c2', 'c3'], hash: 'abc'});
  assert.equal(s.scenes[0].duration.padBefore, 0); assert.equal(s.scenes[0].props.at, 0); assert.equal(s.scenes[0].motion.preroll, 1);
  assert.equal(s.scenes[1].props.title, 'vertical', 'channel component swap props');
  assert.equal(s.scenes.at(-1)!.id, END_CARD_ID); assert.equal(s.scenes.at(-1)!.text.title.es, 'Vídeo demo');
  assert.deepEqual(Object.keys(s.quantities), ['speed'], 'quantities the scenes use');
  assert.equal((s as {shorts?: unknown}).shorts, undefined);
  assert.equal(buildPlan(s, 'en', null).scenes[0].props.at, 0);
});

test('builder: scene `vertical` override beats the channel swap; captions false = none', () => {
  const sb = Storyboard.parse({...long(), scenes: long().scenes.map((s) => (s.id === 'a2' ? {...s, vertical: {props: {title: 'scene'}}} : s))});
  const raw = buildShort({storyboard: sb, candidate: {scenes: ['a1', 'a2'], seconds: {}, score: 0, reasons: []}, config: cfg({captions: false, components: {BarChart: {props: {title: 'channel'}}}}), n: 1});
  const s = Storyboard.parse(raw);
  assert.equal(s.scenes[1].props.title, 'scene');
  assert.equal(s.meta.burnCaptions, false); assert.equal(s.meta.captionStyle, undefined);
  assert.equal(s.scenes.at(-1)!.id, 'a2', 'no end card by default');
});

test('voice is reused: manifest subset keeps only the short scenes', () => {
  const m: VoiceManifest = {lang: 'en', provider: 'x', voice: 'v', createdAt: '', scenes: {a1: {file: 'voice/demo/en/a1.wav', durationSec: 1, words: [], markers: {}, timing: 'provider'}, b1: {file: 'b', durationSec: 1, words: [], markers: {}, timing: 'provider'}}};
  assert.deepEqual(Object.keys(voiceSubset(m, ['a1', 'a2']).scenes), ['a1']);
  assert.equal(voiceSubset(m, ['a1']).scenes.a1.file, 'voice/demo/en/a1.wav', 'files are shared, not copied');
});

test('startAtZero: every at / ...At at any depth, nothing else', () => {
  assert.deepEqual(startAtZero({at: '@x', bars: [{at: 3, label: 'L'}], highlightAt: 'end-1', cue: 'a'}), {at: 0, bars: [{at: 0, label: 'L'}], highlightAt: 0, cue: 'a'});
});

test('working title: pick title, else the hook sentence, else the long title', () => {
  const sb = long();
  const t = buildShort({storyboard: sb, candidate: {scenes: ['c1', 'c2'], seconds: {}, score: 0, reasons: []}, config: cfg(), n: 1}).meta.title as Record<string, string>;
  assert.equal(t.en, 'Do waves cook from inside?');
  const q = buildShort({storyboard: sb, candidate: {scenes: ['c2'], seconds: {}, score: 0, reasons: [], title: {en: 'Mine'}}, config: cfg(), n: 1}).meta.title as Record<string, string>;
  assert.equal(q.en, 'Mine'); assert.equal(q.es, 'Vídeo demo', '{q:} line falls back to the long title');
});
