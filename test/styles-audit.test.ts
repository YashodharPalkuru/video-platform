// The style auditor: a complete style scores high; each gap loses points with a fix that says what to change.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Style} from '../src/styles/spec';
import {INTENT_IDS} from '../src/styles/intents';
import {accentKeys, auditAll, auditLines, auditStyle, demoFilm, gateFailures, LOOK_SHARE, plannedSignatures, pxHits, READY_SCORE, topFixes, UNREVIEWED_CAP, unprovenSignatures, type AuditInput, type StyleAudit} from '../src/styles/audit';
import {scaffoldStyle, studySections, type StudyMeasures} from '../src/styles/scaffold';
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
const deepInput = (o: Partial<Style> = {}, i: Partial<AuditInput> = {}) => input({spec: deep(o), md: DEEP_MD, files: [...FILES, 'demo/river-ink.mp4'], ...i});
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
  const written = `${MD}\n## Demo film\n${'A 30 s film. '.repeat(20)}At 4 s the seal stamp lands; at 8 s the long pan starts; at 12 s long-pan: the flood rings print, one a second.\n`;
  // A written shot list proves nothing until the film is rendered: partial credit only.
  assert.deepEqual(unprovenSignatures(input({spec, md: written})), ['flood-rings']);
  assert.deepEqual(plannedSignatures(input({spec, md: written})), ['flood-rings']);
  const plan = auditStyle(input({spec, md: written}), [other]);
  assert.ok(cat(plan, 'proof').score < 10);
  assert.ok(cat(plan, 'proof').fixes.some((f) => /only written in the demo film/.test(f)));
  assert.ok(cat(plan, 'proof').fixes.some((f) => /plan only/.test(f)));
  assert.ok(cat(plan, 'proof').score > cat(a, 'proof').score, 'a plan earns a little more than nothing');
  assert.deepEqual(unprovenSignatures(input({spec, md: written, files: [...FILES, 'demo/river.mp4']})), []);
});

test('a rendered demo film proves a signature only on a timed shot that plays a library scene', () => {
  const sig = {id: 'flood-rings', fits: 'a river flooding year after year', intents: ['compare' as const], how: 'rings print one by one'};
  const spec = full({signatures: [...full().signatures, sig], library: {style: 'x', scenes: ['river-pan']}});
  const files = [...FILES, 'previews/river-pan.mp4', 'demo/river.mp4'];
  const film = (body: string) => `${MD}\n## Demo film\nBuilt: demo/river.mp4, 20 s. ${'A real river. '.repeat(15)}\n${body}\n`;
  // Named only in prose, or on a shot that plays no scene: not proven.
  assert.ok(unprovenSignatures(input({spec, files, md: film('Still to film: the flood rings, once a scene draws them.')})).includes('flood-rings'));
  assert.ok(unprovenSignatures(input({spec, files, md: film('- 0-6 s: flood-rings: rings print one a second')})).includes('flood-rings'));
  // The shot names the scene it plays: proven.
  assert.ok(!unprovenSignatures(input({spec, files, md: film('- 0-6 s: river-pan (flood-rings): rings print one a second')})).includes('flood-rings'));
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
  const thin = auditStyle(input({md: `${MD}\n## Lines\n- Route lines are 3 px.\n`}), [other]);
  assert.ok(cat(thin, 'standard').fixes.some((f) => /never under 6 px/.test(f)));
  const hair = auditStyle(input({md: `${MD}\n## Lines\n- Leader hairlines are 2 px.\n- Paper grain texture lines 1 px.\n`}), [other]);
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

test('the demo film check: built, a timed shot list that spends every signature, 30-60 s, a real hero', () => {
  const d = demoFilm(deepInput());
  assert.equal(d.built, true);
  assert.deepEqual(d.missing, []);
  assert.equal(d.seconds, 40);
  const short = `${DEEP_MD.replace(/## Demo film[\s\S]*/, '')}## Demo film\nA 20 s film with a grey box as the hero: 0-6 s the valley; 6-14 s seal stamp on the first town at 8 s.\n`;
  const a = auditStyle(deepInput({}, {md: short}), [other]);
  const fixes = cat(a, 'proof').fixes.join('\n');
  assert.match(fixes, /spends no long-pan/);
  assert.match(fixes, /about 20 s/);
  assert.match(fixes, /placeholder/);
  assert.ok(a.notReady.some((x) => /misses long-pan/.test(x)));
});

test('honest status: ready needs a current review of 8+, a built demo film and no TODO; stale reviews say re-review', () => {
  const ok = auditStyle(reviewed(), [other]);
  assert.equal(ok.status, 'ready');
  assert.deepEqual(ok.notReady, []);
  const noFilm = auditStyle(deepInput({review: REVIEW, status: 'ready'}, {files: FILES}), [other]);
  assert.equal(noFilm.status, 'draft');
  assert.equal(noFilm.declared, 'ready');
  assert.ok(noFilm.notReady.includes('no demo film built'));
  assert.match(auditLines(noFilm)[1], /style.json says ready/);
  const low = auditStyle(deepInput({review: {...REVIEW, score: 7}}), [other]);
  assert.ok(low.notReady.some((x) => new RegExp(`under ${READY_SCORE}`).test(x)));
  const stale = auditStyle(reviewed({changed: '2026-12-20'}), [other]);
  assert.deepEqual(stale.stale, {review: '2026-12-19', changed: '2026-12-20'});
  assert.equal(stale.status, 'draft');
  assert.match(topFixes(stale, 1)[0].fix, /^Re-review/);
  assert.equal(auditStyle(reviewed({changed: '2026-12-19'}), [other]).stale, undefined, 'same day is current');
  const fails = gateFailures([ok, stale, low], 8);
  assert.deepEqual(fails.map((f) => f.id), ['river-ink', 'river-ink']);
  assert.ok(fails[0].why.some((w) => /re-review/.test(w)));
  assert.ok(fails[1].why.some((w) => /under 8/.test(w)));
  assert.deepEqual(gateFailures([ok], 8), []);
});

test('the fix list is ordered by score gain, and each fix says its gain', () => {
  const a = auditStyle(input({spec: {...full(), review: {...REVIEW, score: 8}}}), [other]);
  const top = topFixes(a, 50);
  for (let i = 1; i < top.length; i++) assert.ok(top[i - 1].gain >= top[i].gain, `${top[i - 1].gain} then ${top[i].gain}`);
  assert.ok(top[0].gain > 0);
  for (const c of a.categories) for (let i = 1; i < c.items.length; i++) assert.ok(c.items[i - 1].gain >= c.items[i].gain || c.items[i - 1].first);
  assert.ok(auditLines(a).some((l) => /\[\+\d\.\d\]/.test(l)));
});

test('phrase checks read the meaning, not one wording', () => {
  const camera = {...deep().camera,
    establish: {move: 'pull' as const, how: 'Pull back until the valley sits a third in from the edge, which tells the viewer where the river runs'},
    focus: {move: 'push' as const, how: 'Push in over 3 s on the seal, which gives the object weight'}};
  const a = auditStyle(deepInput({camera,
    sound: {sfx: 'a soft click on every ring lock; a seal pressed on each verdict', instruments: 'flute, music 12 dB under the voice', ambience: 'water'}}), [other]);
  const depthFixes = cat(a, 'depth').fixes.join('\n');
  assert.doesNotMatch(depthFixes, /number or limit to the camera answers for[^.]*establish/);
  assert.doesNotMatch(depthFixes, /what the move expresses[^.]*(establish|focus)/);
  assert.doesNotMatch(depthFixes, /what the sound lands on/);
  // A cap on stillness is not a short hold; a pitfall that quotes a bad size is not a size the style sets.
  const md = `${DEEP_MD.replace('- Seals that drift.', '- Seals that drift: pin them.\n- Labels set at 20-30 px vanish on a phone: set them at 48 px.')}\n- Nothing holds still more than 1 s.\n`;
  const b = auditStyle(deepInput({pitfalls: ['Tick labels at 18 px: raise them to 40 px', ...deep().pitfalls]}, {md}), [other]);
  const std = cat(b, 'standard').fixes.join('\n');
  assert.doesNotMatch(std, /holds at least 1.5 s/);
  assert.doesNotMatch(std, /20-30 px|18 px/);
  // The look review's notes are not spec text.
  const c = auditStyle(deepInput({review: {...REVIEW, notes: ['axis labels about 14 px: raise them']}}), [other]);
  assert.doesNotMatch(cat(c, 'standard').fixes.join('\n'), /14 px/);
});

test('the accent can be a palette role named in style.md, not only a key called accent', () => {
  const spec = full({palette: {paper: '#f2ead8', ink: '#1d1a16', wash: '#9fb3b0', seal: '#c8372d'}});
  const md = MD.replace('The accent red means one thing only: a stop on the journey.', '- seal (#c8372d) is the accent: it means one thing only, a stop on the journey.');
  assert.deepEqual(accentKeys(spec, md), ['seal']);
  const a = auditStyle(input({spec, md}), [other]);
  assert.ok(!cat(a, 'standard').fixes.some((f) => /accent/.test(f)), cat(a, 'standard').fixes.join('\n'));
  const none = auditStyle(input({spec, md: MD.replace(/accent/g, 'colour')}), [other]);
  assert.ok(cat(none, 'standard').fixes.some((f) => /Mark which palette colour is the accent/.test(f)));
});

const STUDY: StudyMeasures = {
  seconds: 48, shots: {count: 14, perMinute: 17.5, median: 2.9, p25: 2, p75: 4.1, longest: 8.2},
  camera: {share: {locked: 0.5, push: 0.3, pan: 0.2}, speed: {median: 0.08, p90: 0.22, max: 0.4}, moves: [{start: 3, end: 7, move: 'push', speed: 0.08, hold: 1.5}]},
  holds: {median: 1.8, longest: 3.5},
  palette: [{hex: '#101418', share: 60, role: 'ground'}, {hex: '#e8e4da', share: 8, role: 'ink'}, {hex: '#d9482b', share: 1.2, role: 'accent'}, {hex: '#5a6470', share: 9, role: 'second'}],
  sound: {lufs: -14.2, lra: 5, silences: [[11.2, 11.6]], onsets: 90, onsetsPerMinute: 112, hitsPerMinute: 20, cutsOnOnsets: 0.6, silenceBeforeHit: [[11.2, 11.6]], strongest: [11.6, 20.1]},
  signatures: [{start: 11.6, end: 15, move: 'push', recipe: '0.4 s of silence, then; 0.0 s cut in on a hit; 0.5-3.0 s push at 0.08 frame/s; holds still 1.5 s; 3.4 s out'}],
  frames: ['frames/f-0013.3.jpg'], text: {lines: 40, display: 96, body: 44, smallest: 22, under40: 0.2},
};

test('the scaffold asks for every deep part, starts as a draft, and a study fills it section by section', () => {
  const {spec, md} = scaffoldStyle({id: 'new-look'});
  assert.equal(spec.status, 'draft');
  for (const h of ['## Essence, and what it is not', '## The look', '## Motion', '## Camera', '## Sound', '## Library scenes', '## Demo film', '## Hard rules', '## Pitfalls']) assert.ok(md.includes(h), h);
  assert.match(md, /Text sizes at 1080p/);
  assert.match(md, /accent \(#[0-9a-f]{6}\) means one thing only/);
  assert.match(md, /Hero subject/);
  assert.match(md, /\| # \| Time \| Shot \| Camera \| Signature \|/);
  for (const x of spec.signatures) assert.match(x.how, /timed recipe/);
  for (const c of Object.values(spec.camera)) assert.match(c.how, /expresses[^]*number or limit/);
  assert.ok(spec.pitfalls.every((p) => /:/.test(p)));
  const a = auditStyle({spec, md, files: ['style.json', 'style.md']}, [other]);
  assert.equal(a.status, 'draft');
  assert.ok(a.score <= 6);
  // Study → scaffold, 1:1: every section of the study lands under the scaffold section of the same name.
  const sec = studySections(STUDY);
  for (const k of ['essence', 'look', 'motion', 'camera', 'sound', 'signatures', 'demo'] as const) assert.ok(sec[k].length, k);
  const fromStudy = scaffoldStyle({id: 'learned', study: {dir: '/ch/style/x', measures: STUDY}});
  assert.equal(fromStudy.spec.palette?.accent, '#d9482b');
  assert.equal(fromStudy.spec.palette?.ground, '#101418');
  assert.equal(fromStudy.spec.feel.maxSpeed, 0.22);
  assert.equal(fromStudy.spec.feel.hold, 1.8);
  const section = (h: string) => fromStudy.md.split(h)[1].split('\n## ')[0];
  assert.match(section('## Motion'), /median 2.9 s/);
  assert.match(section('## Sound'), /-14.2 LUFS/);
  assert.match(section('## Library scenes'), /0.0 s cut in on a hit/);
  assert.match(section('## The look'), /display 96 px/);
  assert.match(section('## Demo film'), /frames\/f-0013.3.jpg/);
});
