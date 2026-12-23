// Styles x formats: the platform libraries parse, every style answers every shot intent, and picking one sets a video up.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadFormats, loadStyles, skippedSteps} from '../src/styles/library';
import {Format, formatLikeness, formatProblems, Style, styleProblems} from '../src/styles/spec';
import {INTENT_IDS} from '../src/styles/intents';
import {stepViews} from '../src/explainer/progress';
import {explainerFiles} from '../src/explainer/files';

const repo = fileURLToPath(new URL('../', import.meta.url));

test('every platform style and format parses with no problems', () => {
  const styles = loadStyles(repo), formats = loadFormats(repo);
  for (const id of ['comic', 'painted']) assert.ok(styles.some((s) => s.id === id), id);
  assert.ok(formats.some((f) => f.id === 'explainer'));
  for (const e of [...styles, ...formats]) assert.deepEqual(e.problems, [], e.id);
  for (const s of styles) assert.deepEqual(Object.keys(s.spec.camera).sort(), [...INTENT_IDS].sort(), `${s.id} answers every intent`);
});

test('a style missing an intent, or a format whose shares do not add up, is reported', () => {
  const comic = loadStyles(repo).find((s) => s.id === 'comic')!.spec;
  const {punchline: _gone, ...camera} = comic.camera;
  // zod checks a record keyed by intents is complete; styleProblems says it in words for hand-built objects.
  assert.throws(() => Style.parse({...comic, camera}), /punchline/);
  assert.match(styleProblems({...comic, camera} as never)[0], /punchline/);
  const ex = loadFormats(repo)[0].spec;
  assert.match(formatProblems(Format.parse({...ex, sections: ex.sections.slice(0, 2)}))[0], /shares add up/);
  assert.throws(() => Style.parse({...comic, extra: 1}));
  assert.throws(() => Style.parse({...comic, variation: ['a']}));
});

test('no two formats tell the story the same way', () => {
  const formats = loadFormats(repo).map((f) => f.spec);
  assert.ok(formats.length >= 3);
  for (const [i, a] of formats.entries()) for (const b of formats.slice(i + 1)) {
    const same = formatLikeness(a, b);
    assert.ok(same <= 0.6, `${a.id} and ${b.id} run ${Math.round(same * 100)}% alike`);
  }
  assert.ok(Math.abs(formatLikeness(formats[0], formats[0]) - 1) < 1e-9);
});

test('the rail skips what the style skips; old videos with the style in format.json still skip', () => {
  const f = explainerFiles('videos', 'out', 'v');
  const files: Record<string, string> = {};
  const read = (k: string) => files[k];
  const has = () => false;
  files.style = JSON.stringify({title: 'Comic book', skip: ['look', 'images']});
  files.format = JSON.stringify({title: 'Explainer', skip: []});
  const look = () => stepViews(f, has, read as never).find((s) => s.id === 'look')!;
  assert.equal(look().state, 'later', 'nothing made yet: no tick');
  assert.equal(look().detail, 'Not needed: Comic book style');
  delete files.style;
  files.format = JSON.stringify({title: 'Comic book', skip: ['look', 'images']});
  assert.equal(look().detail, 'Not needed: Comic book format');
  assert.deepEqual(skippedSteps({skip: ['look']}, {skip: ['look', 'images']}), ['look', 'images']);
});

test('vp explainer style/format: pick a style, get the default format; the old format --use comic still works', () => {
  const ch = mkdtempSync(join(tmpdir(), 'vp-styles-'));
  writeFileSync(join(ch, 'channel.yaml'), 'version: 1\nname: t\n');
  mkdirSync(join(ch, 'videos', 'a'), {recursive: true});
  const vp = (...a: string[]) => spawnSync(process.execPath, [join(repo, 'cli', 'vp.mjs'), 'explainer', ...a], {cwd: ch, encoding: 'utf8'});
  let r = vp('style', 'a');
  assert.equal(r.status, 0, r.stderr);
  // best first, each with its audit score and draft/ready
  assert.match(r.stdout, /comic\s+\d+\.\d (draft|      ) Comic book/);
  r = vp('style', 'a', '--use', 'painted');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(join(ch, 'videos/a/style.json'), 'utf8')).id, 'painted');
  assert.equal(JSON.parse(readFileSync(join(ch, 'videos/a/format.json'), 'utf8')).id, 'explainer');
  assert.ok(existsSync(join(ch, 'videos/a/style.md')) && existsSync(join(ch, 'videos/a/format.md')));
  // A format picked first stays when the style is picked after it.
  mkdirSync(join(ch, 'videos', 'c'), {recursive: true});
  assert.equal(vp('format', 'c', '--use', 'what-went-wrong').status, 0);
  assert.equal(vp('style', 'c', '--use', 'painted').status, 0);
  assert.equal(JSON.parse(readFileSync(join(ch, 'videos/c/format.json'), 'utf8')).id, 'what-went-wrong');
  assert.match(readFileSync(join(ch, 'videos/c/format.md'), 'utf8'), /what went wrong/);
  // Before styles existed the studio sent the style as a "format": it lands as the style.
  mkdirSync(join(ch, 'videos', 'b'), {recursive: true});
  r = vp('format', 'b', '--use', 'painted');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(join(ch, 'videos/b/style.json'), 'utf8')).id, 'painted');
  assert.equal(vp('format', 'b', '--use', 'nope').status, 1);
});

test('guest scenes: unknown, too short, too many, too much of the video, and a style with no bridge are caught', async () => {
  const {guestProblems, guestRuns} = await import('../src/styles/guests');
  const all = loadStyles(repo);
  const comic = all.find((s) => s.id === 'comic')!.spec, painted = all.find((s) => s.id === 'painted')!.spec;
  const styles = new Map([['comic', comic], ['painted', painted], ['nobridge', {...painted, id: 'nobridge', bridges: []}], ['whole', {...painted, id: 'whole', uses: ['video' as const]}]]);
  const times = new Map(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((id, i) => [id, [i * 5, i * 5 + 5] as const]));
  const both = (...a: Parameters<typeof guestProblems>) => { const g = guestProblems(...a); return [...g.problems, ...g.advice]; };
  const shots = (m: Record<string, string>) => [...times.keys()].map((id) => ({id, style: m[id]}));
  assert.deepEqual(guestRuns(shots({b: 'painted', c: 'painted', e: 'painted'}), 'comic', times).map((r) => [r.shots.join(''), r.seconds]), [['bc', 10], ['e', 5]]);
  assert.deepEqual(both({shots: shots({b: 'painted', c: 'painted'}), base: 'comic', styles, times}), []);
  assert.match(both({shots: shots({b: 'nope'}), base: 'comic', styles, times}).join('\n'), /no style "nope"/);
  assert.match(both({shots: shots({b: 'nobridge'}), base: 'comic', styles, times}).join('\n'), /no bridge/);
  assert.match(both({shots: shots({b: 'whole'}), base: 'comic', styles, times}).join('\n'), /not made for guest scenes/);
  assert.match(both({shots: shots({b: 'painted', c: 'painted', d: 'painted', e: 'painted'}), base: 'comic', styles, times}).join('\n'), /40% of the video/);
  const short = new Map(times); short.set('b', [5, 7]);
  assert.match(both({shots: shots({b: 'painted'}), base: 'comic', styles, times: short}).join('\n'), /runs 2.0 s, under 4 s/);
  // the base style is never a guest
  assert.deepEqual(both({shots: shots({a: 'comic'}), base: 'comic', styles, times}), []);
  // the format's limits are advice; a scene that cannot work is a problem
  const many = guestProblems({shots: shots({b: 'painted', c: 'painted', d: 'painted', e: 'painted'}), base: 'comic', styles, times});
  assert.deepEqual([many.problems.length, many.advice.length], [0, 1]);
  // a library scene of another style is a guest even when the shot does not say so
  const lib = [...times.keys()].map((id) => ({id, ...('bcde'.includes(id) ? {library: {scene: 'painted/x'}} : {})}));
  assert.match(guestProblems({shots: lib, base: 'comic', styles, times}).advice.join(), /40% of the video/);
  assert.match(guestProblems({shots: [{id: 'a', style: 'comic', library: {scene: 'painted/x'}}], base: 'comic', styles, times}).problems.join(), /style comic but its library scene is painted\/x/);
});
