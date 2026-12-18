// The style auditor: a complete style scores high; each gap loses points with a fix that says what to change.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Style} from '../src/styles/spec';
import {INTENT_IDS} from '../src/styles/intents';
import {auditAll, auditStyle, pxHits, topFixes, type AuditInput, type StyleAudit} from '../src/styles/audit';
import {auditStyles, loadStyles} from '../src/styles/library';

const MOVES = {establish: 'pull', focus: 'push', reveal: 'locked', context: 'pull', cause: 'pan', compare: 'locked', count: 'locked', punchline: 'crash', breath: 'drift', section: 'tilt'} as const;
const full = (o: Partial<Style> = {}) => Style.parse({
  id: 'river-ink', title: 'River Ink', summary: 'For journeys along a river told as one long ink scroll unrolling under the camera.',
  render: 'scenes', scenes: true, family: 'worlds',
  essence: 'One long ink scroll of a river valley that unrolls under a steady camera, every stop marked by a red seal.',
  fonts: {display: {latin: 'Fraunces', devanagari: 'Noto Sans Devanagari', telugu: 'Noto Sans Telugu'}, text: {latin: 'Inter', devanagari: 'Noto Sans Devanagari', telugu: 'Noto Sans Telugu'}},
  palette: {paper: '#f2ead8', ink: '#1d1a16', wash: '#9fb3b0', accent: '#c8372d'},
  camera: Object.fromEntries(INTENT_IDS.map((i) => [i, {move: MOVES[i], how: `The scroll ${MOVES[i]}s gently to show the ${i} moment in ink`}])),
  feel: {ease: 'in-out', maxSpeed: 0.15, hold: 2, zoom: 'log-even', notes: 'Moves run at an even, slow rate; every seal holds still for two seconds before the scroll moves on.'},
  transitions: [{id: 'unroll', how: 'the scroll unrolls to the next stretch'}, {id: 'fold', how: 'the paper folds over to a new sheet'}],
  sound: {sfx: 'brush strokes and paper', instruments: 'bamboo flute and soft drum', ambience: 'running water'},
  variation: ['the river', 'the season', 'where the seals fall', 'the opening stretch', 'the ending'],
  pitfalls: ['Seals that drift: pin them to the paper', 'Labels on the ink wash: put them on clear paper', 'Moving too fast along the scroll: keep the rate even'],
  uses: ['video', 'scene'],
  bridges: [{id: 'scroll-in', how: 'a scroll unrolls across the host frame and the camera pushes onto it'}],
  signatures: [
    {id: 'seal-stamp', fits: 'a place the story stops at', intents: ['focus'], how: 'a red seal stamps beside the town'},
    {id: 'long-pan', fits: 'a long distance travelled in one breath', intents: ['context'], how: 'the whole river pans past'},
  ],
  bestFor: ['a journey along a river', 'trade towns along a route'], needs: ['journey', 'route', 'place'],
  library: {style: 'river-ink', scenes: ['seal-stamp', 'long-pan']},
  preview: {video: 'previews/seal-stamp.mp4', poster: 'previews/seal-stamp.jpg'},
  ...o,
});
const MD = `# Style: River Ink

## Order
Topic, facts, story, shots, scenes.

## The look
Paper, ink and a wash. The accent red means one thing only: a stop on the journey.

## Motion
Moves run at an even rate. Seals hold for two seconds.

## As a guest scene
A scroll unrolls inside the host's frame.

## Hard rules
- Labels at least 40 px; nothing off screen.

## Pitfalls
- Seals that drift.
`;
const FILES = ['style.json', 'style.md', 'previews/seal-stamp.mp4', 'previews/seal-stamp.jpg', 'previews/long-pan.mp4', 'previews/long-pan.jpg'];
const input = (o: Partial<AuditInput> = {}): AuditInput => ({spec: full(), md: MD, files: FILES, code: '', ...o});
const other = full({id: 'chart-thing', title: 'Chart', summary: 'For numbers over time.', essence: 'A chart drawn by a pencil on cream paper, each mark a real number.', needs: ['number', 'trend'], bestFor: ['a trend over years', 'one big number']});
const REVIEW = {score: 9.5, areas: {finish: 9, hero: 10, composition: 9, type: 10, colour: 10, motion: 9}, against: 'reference' as const, at: '2026-12-19', notes: []};
const reviewed = (o: Partial<AuditInput> = {}) => input({spec: {...full(), review: REVIEW}, ...o});
const cat = (a: StyleAudit, id: string) => a.categories.find((c) => c.id === id)!;

test('a complete style whose look was reviewed well scores high', () => {
  const a = auditStyle(reviewed(), [other]);
  assert.ok(a.score >= 9.5, `score ${a.score}: ${JSON.stringify(topFixes(a, 5))}`);
  assert.ok(a.files >= 9.5);
  assert.equal(a.look, 9.5);
  assert.equal(a.nearest?.id, 'chart-thing');
  const weights = a.categories.filter((c) => c.id !== 'look').reduce((t, c) => t + c.weight, 0);
  assert.equal(weights, 100);
});

test('complete files are not a finished look: unreviewed stops at 6, a weak look pulls the score down', () => {
  const none = auditStyle(input(), [other]);
  assert.ok(none.files >= 9.5);
  assert.equal(none.score, 6);
  assert.equal(none.look, undefined);
  assert.match(topFixes(none, 1)[0].fix, /Nobody has scored the look/);
  const weak = auditStyle(input({spec: {...full(), review: {...REVIEW, score: 3.5, areas: {...REVIEW.areas, hero: 2, composition: 3}}}}), [other]);
  assert.ok(weak.score < 6, `score ${weak.score}`);
  assert.equal(topFixes(weak, 1)[0].category, 'look');
  assert.match(cat(weak, 'look').fixes[0], /hero objects 2\/10/);
  const essence = auditStyle(input({spec: {...full(), review: {...REVIEW, against: 'essence'}}}), [other]);
  assert.ok(cat(essence, 'look').fixes.some((f) => /reference video study/.test(f)));
});

test('a missing intent loses camera points and says which intent', () => {
  const spec = full();
  const {punchline: _gone, ...camera} = spec.camera;
  const a = auditStyle(input({spec: {...spec, camera, review: REVIEW} as unknown as Style}), [other]);
  assert.ok(cat(a, 'camera').score < 10);
  assert.ok(cat(a, 'camera').fixes.some((f) => /intent "punchline"/.test(f)));
  assert.ok(a.score < auditStyle(reviewed(), [other]).score);
});

test('a guest style with no bridges loses completeness points', () => {
  const a = auditStyle(input({spec: full({bridges: []})}), [other]);
  assert.ok(cat(a, 'completeness').score <= 7);
  assert.ok(cat(a, 'completeness').fixes.some((f) => /no bridges/.test(f)));
});

test('label sizes under 40 px lose standard points; credits and stated minimums do not', () => {
  const md = `${MD}\n## Labels\n- Tick labels are 24 px Inter.\n- Credits 18 px at the end.\n- Never use labels under 40 px.\n`;
  const a = auditStyle(input({md}), [other]);
  const fixes = cat(a, 'standard').fixes;
  assert.ok(fixes.some((f) => /24 px/.test(f) && /at least 40 px/.test(f)), fixes.join('\n'));
  assert.ok(!fixes.some((f) => /18 px|under 40/.test(f)), fixes.join('\n'));
  assert.ok(cat(a, 'standard').score <= 8);
  assert.deepEqual(pxHits('leader lines 3 px').map((h) => h.value), [3]);
  const thin = auditStyle(input({md: `${MD}\n- Route lines are 3 px.\n`}), [other]);
  assert.ok(cat(thin, 'standard').fixes.some((f) => /never under 6 px/.test(f)));
});

test('a near-duplicate is named in the distinctness fix', () => {
  const twin = full({id: 'river-scroll', title: 'River Scroll'});
  const [a] = auditAll([input(), {...input(), spec: twin}]);
  assert.equal(a.nearest?.id, 'river-scroll');
  assert.ok(cat(a, 'distinctness').score <= 4);
  assert.ok(cat(a, 'distinctness').fixes.some((f) => /Near-duplicate of river-scroll \(River Scroll\)/.test(f)));
});

test('hits off the punchline, a moving count, missing proof, outside names and TODO each cost points', () => {
  const spec = full();
  const camera = {...spec.camera, cause: {move: 'whip', how: 'a fast blurred pan to the next town on the river'}, count: {move: 'pan', how: 'pan along the towns one by one as they are named'}};
  const a = auditStyle(input({spec: {...spec, camera} as Style}), [other]);
  assert.ok(cat(a, 'camera').fixes.some((f) => /"cause" uses a whip/.test(f)));
  assert.ok(cat(a, 'camera').fixes.some((f) => /"count" uses a pan/.test(f)));
  const bare = auditStyle(input({files: ['style.json', 'style.md']}), [other]);
  assert.ok(cat(bare, 'proof').fixes.some((f) => /seal-stamp/.test(f)));
  const named = auditStyle(input({md: `${MD}\nLooks like a Studio Ghibli river, inspired by old scrolls.\n`, code: '// Adapted from somewhere, MIT License'}), [other]);
  assert.ok(cat(named, 'licence').fixes.some((f) => /Ghibli/.test(f)));
  assert.ok(cat(named, 'licence').fixes.some((f) => /inspired by/.test(f)));
  assert.ok(cat(named, 'licence').fixes.some((f) => /our own code/.test(f)));
  const todo = auditStyle(input({md: `${MD}\nTODO: the look\n`}), [other]);
  assert.ok(todo.score <= 6);
});

test('the platform library audits: every style gets a score and fixes in words', () => {
  const repo = fileURLToPath(new URL('../', import.meta.url));
  const audits = auditStyles(loadStyles(repo));
  assert.ok(audits.length >= 20);
  for (const a of audits) {
    assert.ok(a.score >= 0 && a.score <= 10, a.id);
    for (const c of a.categories) for (const f of c.fixes) assert.ok(f.length > 20, `${a.id}: ${f}`);
  }
});
