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
