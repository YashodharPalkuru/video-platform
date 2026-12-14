import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stillsTextGate} from '../src/standard/early';
import {FILM_DEFAULTS, textChecks, textStats} from '../src/standard/film';
import {frameText, type TextFrame} from '../src/standard/frames';

const run = (frames: TextFrame[], shots: {t: number; id: string}[]) => {
  const text = {...textStats(frames, FILM_DEFAULTS.smallText), ...frameText(frames, FILM_DEFAULTS.maxTextLayers ?? Infinity)};
  return stillsTextGate(textChecks(text, FILM_DEFAULTS), shots, 'en');
};

test('stills text gate: one keyword plus big labels passes', () => {
  const frames: TextFrame[] = [
    {t: 2, lines: [{text: 'Shor', h: 0.08, x: 0.1, y: 0.1, w: 0.2}, {text: 'lock', h: 0.05, x: 0.5, y: 0.6, w: 0.1}]},
    {t: 9, lines: [{text: '73%', h: 0.12, x: 0.4, y: 0.4, w: 0.2}]},
  ];
  const g = run(frames, [{t: 2, id: 'cold-01'}, {t: 9, id: 'cold-02'}]);
  assert.equal(g.ok, true, g.fails.join('; '));
  assert.equal(g.fix, null);
});

test('stills text gate: tiny captions and overlapping labels fail and name the scene', () => {
  const frames: TextFrame[] = [
    {t: 2, lines: [{text: 'Shor', h: 0.08, x: 0.1, y: 0.1, w: 0.2}]},
    {t: 26, lines: [
      {text: 'QUANTUM COMPUTER', h: 0.04, x: 0.2, y: 0.5, w: 0.3},
      {text: '20,000,000', h: 0.04, x: 0.25, y: 0.5, w: 0.2},
      {text: 'arxiv.org/abs/1905.09749', h: 0.018, x: 0.6, y: 0.9, w: 0.3},
      {text: 'Gidney and Ekerå, 2019', h: 0.018, x: 0.6, y: 0.93, w: 0.3},
      {text: 'QUBITS NEEDED', h: 0.1, x: 0.1, y: 0.1, w: 0.4},
    ]},
  ];
  const g = run(frames, [{t: 2, id: 'cold-01'}, {t: 26, id: 'hist-02'}]);
  assert.equal(g.ok, false);
  assert.ok(g.fails.some((f) => /overlap/.test(f)), g.fails.join('; '));
  assert.ok(g.fails.some((f) => /under 3%/.test(f)), g.fails.join('; '));
  assert.equal(g.fix?.step, 'visuals');
  assert.deepEqual(g.scenes, ['hist-02']);
  assert.match(g.fix!.instruction, /vp stills/);
});

test('new pictures gate: too few big changes fails, names the longest holds and their scenes', async () => {
  const {newPicturesGate} = await import('../src/standard/early');
  const plan = {fps: 30, scenes: [{id: 'cold-01', from: 0, durationInFrames: 600}, {id: 'mech-02', from: 600, durationInFrames: 1200}]};
  const lim = {minBigChangesPerMin: 7, maxBigChangesPerMin: 16};
  const g = newPicturesGate({bigChangesPerMin: 3, seconds: 60, bigAt: [5, 18, 20]}, lim, plan, 'en');
  assert.equal(g.ok, false);
  assert.match(g.fails[0], /new pictures 3 a minute, want 7-16: longest holds mech-02 at 0:20 \(40s\), cold-01 at 0:05 \(13s\)/);
  assert.deepEqual(g.scenes, ['mech-02', 'cold-01']);
  assert.match(newPicturesGate({bigChangesPerMin: 1, seconds: 60, bigAt: [59]}, lim, plan).fails[0], /cold-01\+mech-02 at 0:00 \(59s\)/);
  assert.equal(g.fix?.step, 'visuals');
  assert.equal(newPicturesGate({bigChangesPerMin: 8, seconds: 60, bigAt: [7, 14, 21, 28, 35, 42, 49, 56]}, lim, plan).ok, true);
});

test('hero media gate: real media must be big in a share of scenes; small media scenes are named', async () => {
  const {heroMediaGate} = await import('../src/standard/early');
  const lim = {heroMediaArea: 0.15, minHeroMediaShare: 0.25};
  const areas = [{id: 'cold-01', area: 0.05, media: 1}, {id: 'hist-01', area: 0.14, media: 1}, {id: 'mech-01', area: 0, media: 0}, {id: 'twist-01', area: 0.25, media: 1}, {id: 'a', area: 0, media: 0}, {id: 'b', area: 0, media: 0}, {id: 'c', area: 0, media: 0}, {id: 'd', area: 0, media: 0}];
  const g = heroMediaGate(areas, lim, 'en');
  assert.equal(g.ok, false);
  assert.match(g.fails[0], /in 1 of 8 scenes, need 2: small in hist-01 \(14%\), cold-01 \(5%\)/);
  assert.equal(g.fix?.step, 'visuals');
  assert.deepEqual(g.scenes?.slice(0, 2), ['hist-01', 'cold-01']);
  assert.equal(heroMediaGate(areas.map((a) => (a.id === 'hist-01' ? {...a, area: 0.3} : a)), lim).ok, true);
  assert.equal(heroMediaGate(areas, {heroMediaArea: null, minHeroMediaShare: null}).ok, true);
});

test('story gate: a Story block, the running example at both ends, few numbers', async () => {
  const {storyGate} = await import('../src/standard/early');
  const story = '# Script\n\n## Story\n- Question: why is the bowl cool?\n- Character: Ravi, hungry, wants hot soup\n- Wrong intuition: microwaves heat everything\n- Running example: the soup bowl\n- Clues: steam, a cool rim, a thermometer test\n- Reveal: only water shakes\n- Payoff: the bowl is warm only from the soup\n\n## Lines\n';
  const beats = [{id: 'cold-01', narration: 'Ravi waits two minutes: the soup boils but the bowl stays cool.'}, {id: 'mech-01', narration: 'Water molecules flip a billion times a second.'}, {id: 'close-01', narration: 'So, Ravi, the bowl is only warm where the soup touches it.'}];
  assert.equal(storyGate(story, beats).ok, true, JSON.stringify(storyGate(story, beats).fails));
  const bad = storyGate('# Script\n', [...beats.slice(0, 2), {id: 'close-01', narration: 'In 1945, 1946, 1947 and 2024 things changed.'}]);
  assert.equal(bad.ok, false);
  assert.match(bad.fails.join('\n'), /no "## Story" block/);
  assert.match(bad.fails.join('\n'), /different numbers spoken/);
  assert.equal(bad.fix?.step, 'script');
  const gone = storyGate(story, [...beats.slice(0, 2), {id: 'close-01', narration: 'So the bowl is only warm where the soup touches it.'}]);
  assert.match(gone.fails.join('\n'), /character \("Ravi"\) is not in the last beat/);
  assert.match(storyGate(story.replace(/- Clues:.*\n/, ''), beats).fails.join('\n'), /missing: Clues/);
});
