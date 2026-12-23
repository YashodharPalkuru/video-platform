import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cuesFromWords, parseSrt, parseVerdict, panelScore, watchBrief, watchPasses, WATCH_KEYS} from '../src/standard/watch';

const W = (s: string, t0 = 0) => s.split(' ').map((text, i) => ({text, start: t0 + i * 0.3, end: t0 + i * 0.3 + 0.25}));

test('cues break at punctuation and after max words', () => {
  const c = cuesFromWords(W('One picture is enough. Think of un-mixing as a wall.'));
  assert.deepEqual(c.map((x) => x.text), ['One picture is enough.', 'Think of un-mixing as a wall.']);
  assert.equal(c[1].start, 1.2);
  assert.equal(cuesFromWords(W('a b c d e f g h i j k'), 4).length, 3);
});

test('srt cut to a window and shifted to start at 0', () => {
  const srt = '1\n00:01:21,133 --> 00:01:22,533\nOne picture is enough.\n\n2\n00:01:22,800 --> 00:01:24,400\nThink of it\nas a wall.\n\n3\n00:02:00,000 --> 00:02:01,000\nLater.\n';
  const c = parseSrt(srt, 80.9, 99.9);
  assert.equal(c.length, 2);
  assert.equal(c[0].start, 0.23);
  assert.equal(c[1].text, 'Think of it as a wall.');
});

test('verdict parsing: JSON inside text, all five scores 0-10', () => {
  const ok = parseVerdict('here: {"scores":{"explains":7,"sync":6,"focus":7,"continuity":9,"calm":8},"verdict":"x"} done');
  assert.equal(ok.scores.continuity, 9);
  assert.throws(() => parseVerdict('{"scores":{"explains":7}}'), /sync/);
  assert.throws(() => parseVerdict('{"scores":{"explains":11,"sync":1,"focus":1,"continuity":1,"calm":1}}'), /explains/);
  assert.throws(() => parseVerdict('no json'), /no JSON/);
});

test('panel: median per score, overall, spread, pass rule', () => {
  const v = (e: number, s: number) => ({scores: {explains: e, sync: s, focus: 7, continuity: 9, calm: 8}});
  const p = panelScore([v(7, 7), v(7, 6), v(4, 7)]);
  assert.equal(p.median.explains, 7); assert.equal(p.median.sync, 7);
  assert.equal(p.overall, 7.6); assert.equal(p.spread, 3);
  assert.ok(watchPasses(p));
  assert.ok(!watchPasses(panelScore([v(6, 7), v(6, 7), v(6, 7)])), 'explains below 7 fails even with a good overall');
});

test('brief lists every sheet, every cue with its time and every rubric key', () => {
  const b = watchBrief({seconds: 19.1, sheets: ['/a/sheet-01.png', '/a/sheet-02.png'], fps: 4, perSheet: 4, cues: [{start: 3.2, end: 4.1, text: 'a wall.'}]});
  for (const k of WATCH_KEYS) assert.match(b, new RegExp(`"${k}":0`));
  assert.match(b, /sheet-02\.png/); assert.match(b, /0:03\.2-0:04\.1 {2}a wall\./); assert.match(b, /JSON only/);
});
