// The style auditor: a complete style scores high; each gap loses points with a fix that says what to change.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Style} from '../src/styles/spec';
import {INTENT_IDS} from '../src/styles/intents';
import {auditAll, auditStyle, LOOK_SHARE, pxHits, topFixes, UNREVIEWED_CAP, unprovenSignatures, type AuditInput, type StyleAudit} from '../src/styles/audit';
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
const cat = (a: StyleAudit, id: string) => a.categories.find((c) => c.id === id)!;

/** The same style written deep enough to direct from, with a demo film. */
const DEEP_CAMERA: Record<string, string> = {
  establish: 'The whole valley in one frame, a 6 s pull so the river reads as one line before any stop',
  focus: 'A 3 s push until the town fills a third of the frame, so the eye lands on one stop',
  reveal: 'Locked frame for 2 s; the scroll unrolls past the edge so the next stretch shows only when the line says it',
  context: 'Pull back 2x over 4 s so the stop sits small in the whole valley again',
  cause: 'Pan along the water at 0.1 of the frame a second, so the current leads the eye from cause to effect',
  compare: 'Two stretches side by side at one scale, held 3 s so the difference reads',
  count: 'Locked; a seal lands on each town as it is said, never more than 5 in one frame',
  punchline: 'One crash of 2x in half a second onto the last seal, only on the line that turns the story',
  breath: 'A slow drift for 3 s with no new marks, so the paper and the water carry the moment',
  section: 'Tilt up off the paper to the sky for 2 s, then down onto the next sheet for a new chapter',
};
const deep = (o: Partial<Style> = {}) => full({
  camera: Object.fromEntries(INTENT_IDS.map((i) => [i, {move: MOVES[i], how: DEEP_CAMERA[i]}])) as Style['camera'],
  feel: {ease: 'in-out', maxSpeed: 0.15, hold: 2, zoom: 'log-even', notes: 'Moves run at 0.1 of the frame a second; every seal holds 2 s; the frame never sits still over 1 s (a 3% creep).'},
  signatures: [
    {id: 'seal-stamp', fits: 'a place the story stops at', intents: ['focus'], how: 'The town draws on in 1 s, the seal drops and lands on the town name as it is said, then holds 2 s'},
    {id: 'long-pan', fits: 'a long distance travelled in one breath', intents: ['context'], how: 'Start on the first town, pan the whole river at an even 0.1 frame a second, then land on the last town and hold 2 s'},
  ],
  pitfalls: ['Seals that drift: pin them to the paper', 'Labels on the ink wash: put them on clear paper', 'Moving too fast along the scroll: keep the rate even'],
  sound: {sfx: 'A soft stamp on each seal as it lands, brush strokes as lines draw', instruments: 'bamboo flute and soft drum, music 12 dB under the voice', ambience: 'running water; a 0.3 s silence before the last seal'},
  ...o,
});
const DEEP_MD = `${MD.replace(/## The look\n[^#]*/, '')}
## The look
Paper, ink and a wash. The accent red means one thing only: a stop on the journey.
- paper (#f2ead8) is the ground, ink (#1d1a16) draws every line, the wash (#9fb3b0) is water only.
- Text: town names 56 px, the one reading 120 px, credits 24 px.
- It is not a map with icons and not a watercolour painting: only ink lines and seals.

## Motion
Moves run at 0.1 of the frame a second, seals hold 2 s, nothing sits still over 1 s.

## Demo film
A 40 s film down one river: 0-6 s the valley; 6-14 s seal stamp on the first town at 8 s; 14-30 s long pan of the river to the sea at an even rate; 30-40 s the last seal and the pull back.
`;
const deepInput = (o: Partial<Style> = {}, i: Partial<AuditInput> = {}) => input({spec: deep(o), md: DEEP_MD, ...i});
const reviewed = (o: Partial<AuditInput> = {}) => deepInput({review: REVIEW}, o);

test('a deep style with a demo film and a well-reviewed look scores high', () => {
  const a = auditStyle(reviewed(), [other]);
  assert.ok(cat(a, 'depth').score >= 9, `depth ${cat(a, 'depth').score}: ${cat(a, 'depth').fixes.join(' | ')}`);
  assert.ok(a.files >= 9, `files ${a.files}: ${JSON.stringify(topFixes(a, 5))}`);
  assert.equal(a.look, 9.5);
  assert.ok(a.score >= 9, `score ${a.score}`);
  assert.equal(a.score, Math.min(9.5 + 1, Math.round((LOOK_SHARE * 9.5 + (1 - LOOK_SHARE) * a.files) * 10) / 10));
  assert.equal(a.nearest?.id, 'chart-thing');
  const weights = a.categories.filter((c) => c.id !== 'look').reduce((t, c) => t + c.weight, 0);
  assert.equal(weights, 100);
});

test('a complete but shallow spec scores well under 8 on files: structure alone is not depth', () => {
  const a = auditStyle(input({spec: {...full(), review: REVIEW}}), [other]);
  assert.ok(a.files < 8 && a.files >= 6, `files ${a.files}: ${JSON.stringify(topFixes(a, 5))}`);
  for (const id of ['completeness', 'camera', 'standard', 'discoverability', 'licence']) assert.equal(cat(a, id).score, 10, id);
  assert.ok(cat(a, 'depth').score < 5, `depth ${cat(a, 'depth').score}`);
  assert.ok(a.score < auditStyle(reviewed(), [other]).score);
});

test('complete files are not a finished look: unreviewed stops at 6, a weak look pulls the score down', () => {
  const none = auditStyle(deepInput(), [other]);
  assert.ok(none.files >= 9);
  assert.equal(none.score, UNREVIEWED_CAP);
  assert.equal(none.look, undefined);
  assert.equal(topFixes(none, 1)[0].category, 'look');
  assert.match(topFixes(none, 1)[0].fix, /Nobody has scored the look/);
  const weak = auditStyle(deepInput({review: {...REVIEW, score: 3.5, areas: {...REVIEW.areas, hero: 2, composition: 3}}}), [other]);
  assert.ok(weak.score < 6, `score ${weak.score}`);
  assert.equal(weak.score, 3.5 + 1, 'files lift the look by 1 at most');
  assert.equal(topFixes(weak, 1)[0].category, 'look');
  assert.match(cat(weak, 'look').fixes[0], /hero objects 2\/10/);
  const essence = auditStyle(deepInput({review: {...REVIEW, against: 'essence'}}), [other]);
  assert.ok(cat(essence, 'look').fixes.some((f) => /reference video study/.test(f)));
});

test('spec vs proof: signatures no clip or demo shot shows lose proof points and are named', () => {
  const spec = full({signatures: [...full().signatures, {id: 'flood-rings', fits: 'a river flooding year after year', intents: ['compare'], how: 'rings print one by one'}]});
  const a = auditStyle(input({spec}), [other]);
  assert.deepEqual(unprovenSignatures(input({spec})), ['flood-rings']);
  assert.ok(cat(a, 'proof').fixes.some((f) => /1 of 3 signatures/.test(f) && /flood-rings/.test(f)));
  assert.ok(cat(a, 'proof').fixes.some((f) => /No demo film/.test(f)));
  assert.deepEqual(unprovenSignatures(input({spec, md: `${MD}\n## Demo film\n${'A 30 s film. '.repeat(20)}At 12 s the flood rings print, one a second.\n`})), []);
});

test('depth names camera answers with no number, untimed signatures and pitfalls with no fix', () => {
  const a = auditStyle(input({spec: full({pitfalls: ['Seals that drift', 'Labels on the wash', 'Moving too fast']})}), [other]);
  const fixes = cat(a, 'depth').fixes.join('\n');
  assert.match(fixes, /number or limit to the camera answers/);
  assert.match(fixes, /timed recipes/);
  assert.match(fixes, /no fix \(3 of 3\)/);
  assert.match(fixes, /what the style is not/);
  assert.match(fixes, /mix rule/);
});

test('a missing intent loses camera points and says which intent', () => {
  const spec = full();
  const {punchline: _gone, ...camera} = spec.camera;
  const a = auditStyle(input({spec: {...spec, camera, review: REVIEW} as unknown as Style}), [other]);
  assert.ok(cat(a, 'camera').score < 10);
  assert.ok(cat(a, 'camera').fixes.some((f) => /intent "punchline"/.test(f)));
  const whole = auditStyle(input({spec: {...spec, review: REVIEW}}), [other]);
  assert.ok(a.files < whole.files, `files ${a.files} vs ${whole.files}`);
  assert.ok(a.score <= whole.score);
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
  const hair = auditStyle(input({md: `${MD}\n- Leader hairlines are 2 px.\n- Paper grain texture lines 1 px.\n`}), [other]);
  assert.ok(cat(hair, 'standard').fixes.some((f) => /2 px/.test(f) && /never under 6 px/.test(f)), 'a hairline that carries meaning is a line');
  assert.ok(!cat(hair, 'standard').fixes.some((f) => /1 px/.test(f)), 'texture is exempt');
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
    assert.ok(a.look !== undefined || a.score <= UNREVIEWED_CAP, a.id);
  }
  assert.ok(audits.filter((a) => a.look !== undefined).length >= 26, 'every style with frames has a look review');
});
