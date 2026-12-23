/** Style control: the channel's main and guest styles, the style of a new video, and the style of one shot. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderChannel, writeChannel} from '../src/scaffold/channel';
import {loadStyles} from '../src/styles/library';
import {suggestStyles} from '../src/styles/suggest';
import {guestProblems} from '../src/styles/guests';
import {applyShotStyles, shotStylesMessage, shotStylesView} from '../src/studio/shot-styles';
import {directorPrompt} from '../src/studio/director';
import {readModels, writeModels} from '../src/studio/profile';

const repo = fileURLToPath(new URL('..', import.meta.url));
const list = loadStyles(repo).map((x) => x.spec);
const styles = new Map(list.map((s) => [s.id, s]));
const shots = [{id: 's01', line: 'A dam holds back a lake.', picture: 'p'}, {id: 's02', line: 'Three numbers.', library: {scene: 'chart-story/bar-build'}}, {id: 's03', line: 'The end.', style: 'map-story'}];

test('a shot takes the style the owner picked, and goes back to the video\'s own', () => {
  const r = applyShotStyles(shots, 'painted', {s01: 'silhouette-beat', s03: null}, styles);
  assert.equal(r.shots[0].style, 'silhouette-beat');
  assert.equal(r.shots[0].picture, 'p', 'the rest of the shot is kept');
  assert.ok(!('style' in r.shots[2]));
  assert.deepEqual(r.changed, [{id: 's01', to: 'silhouette-beat'}, {id: 's03', from: 'map-story'}]);
  // Its library scene still belongs to another style: the video's style is named, so the check holds the lead to it.
  const back = applyShotStyles(shots, 'painted', {s02: null}, styles);
  assert.equal(back.shots[1].style, 'painted');
  assert.match(guestProblems({shots: back.shots, base: 'painted', styles, times: new Map()}).problems.join(), /s02: style painted but its library scene/);
  assert.deepEqual(applyShotStyles(shots, 'painted', {s01: null, s02: 'chart-story', s03: 'map-story'}, styles).changed, [], 'nothing new, nothing changed');
  assert.throws(() => applyShotStyles(shots, 'painted', {s09: null}, styles), /no shot s09/);
  assert.throws(() => applyShotStyles(shots, 'painted', {s01: 'nope'}, styles), /no style nope/);
  const msg = shotStylesMessage(r.changed, 'painted', styles);
  assert.match(msg, /s01: Silhouette Beat \(was Painted pictures\)/);
  assert.match(msg, /Keep the words/);
});

test('the Shots step offers the channel\'s guests first and only advises', () => {
  const v = shotStylesView({shots, base: 'painted', styles: list, channel: {guests: ['silhouette-beat']}});
  assert.equal(v.styles[0].id, 'silhouette-beat');
  assert.ok(v.styles[0].channel && !v.styles.some((s) => s.id === 'painted'));
  assert.deepEqual(v.shots.map((s) => s.style), [undefined, 'chart-story', 'map-story']);
  assert.deepEqual(v.problems, []);
  assert.ok(!/video kit/.test(v.advice.join()));
  assert.match(shotStylesView({shots, base: 'painted', styles: list, noKit: true}).advice[0], /^Living Chart, 3D Map cannot be drawn .*vp scenes setup --kit/);
  assert.match(v.advice.join(), /not one of the channel's guest styles/);
});

test('the suggester keeps to the channel\'s guests', () => {
  const lines = [{id: 'a', line: 'Look at this.'}, {id: 'b', line: 'From orbit, zoom to the place on the map: where the river, the city and the country meet, thousands of kilometres north.'}, {id: 'c', line: 'It works.'}, {id: 'd', line: 'And so it holds.'}, {id: 'e', line: 'Water waits behind it.'}, {id: 'f', line: 'Nothing moves for a long while here.'}];
  const free = suggestStyles(list, {topic: 'a dam', shots: lines, current: 'painted'}).guests.map((g) => g.style);
  assert.ok(free.length, 'something to restrict');
  const only = suggestStyles(list, {topic: 'a dam', shots: lines, current: 'painted', guests: ['neon-sign']}).guests;
  assert.ok(only.every((g) => g.style === 'neon-sign'));
});

test('channel.yaml keeps the styles; a save that does not name them leaves them; the lead is told', () => {
  const root = join(mkdtempSync(join(tmpdir(), 'vp-style-')), 'chan');
  writeChannel(root, renderChannel({name: 'Style Lab', handle: '@stylelab', languages: ['en']}, repo));
  const m = readModels(root);
  assert.equal(m.style, undefined);
  assert.deepEqual(writeModels(root, {...m, style: {main: 'painted', guests: ['silhouette-beat', 'scale-zoom']}}), []);
  assert.match(readFileSync(join(root, 'channel.yaml'), 'utf8'), /style:\s*\n?\s*\{?\s*main: painted/);
  assert.deepEqual(readModels(root).style, {main: 'painted', guests: ['silhouette-beat', 'scale-zoom']});
  assert.deepEqual(writeModels(root, {...readModels(root), style: undefined, critic: 'opus'}), []);
  assert.equal(readModels(root).style?.main, 'painted');
  assert.deepEqual(writeModels(root, {...readModels(root), style: null}), []);
  assert.equal(readModels(root).style, undefined);
  assert.ok(writeModels(root, {...m, style: {main: '--use', guests: []}}).length);
  const p = directorPrompt({slug: 'tea', videosDir: 'videos', outDir: 'out', platform: '/p', vp: 'vp', text: 'go', first: true, now: 'n', files: [], style: {main: 'painted', guests: ['scale-zoom']}});
  assert.match(p, /main style is painted/); assert.match(p, /guest styles are scale-zoom/);
});

test('server: a new video takes the channel\'s style or the one picked; shot styles are checked, then saved', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'vp-ws-'));
  const port = 4900 + Math.floor(Math.random() * 90);
  const srv = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), 'studio', '--workspace', ws, '--port', String(port)], {env: {...process.env, PATH: join(process.execPath, '..'), STUDIO_CLAUDE_BIN: '/nonexistent/claude'}, stdio: ['ignore', 'pipe', 'inherit']});
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('server did not start')), 20000);
      srv.stdout.on('data', (b) => { if (String(b).includes('vp studio:')) { clearTimeout(t); res(); } });
      srv.on('exit', (c) => { clearTimeout(t); rej(new Error(`server exited ${c}`)); });
    });
    const base = `http://127.0.0.1:${port}/api`, h = {'x-vp-studio': '1', 'content-type': 'application/json'};
    const call = async (method: string, path: string, body?: unknown) => { const r = await fetch(`${base}${path}`, {method, headers: h, ...(body ? {body: JSON.stringify(body)} : {})}); return {status: r.status, body: await r.json()}; };
    assert.equal((await call('POST', '/channels', {name: 'Style Lab', handle: '@stylelab'})).status, 200);
    const ch = '/channels/stylelab', models = (await call('GET', `${ch}/settings`)).body.models;
    assert.equal((await call('PUT', `${ch}/models`, {...models, style: {main: 'nope', guests: []}})).status, 400);
    assert.deepEqual((await call('PUT', `${ch}/models`, {...models, style: {main: 'painted', guests: ['silhouette-beat']}})).body.models.style, {main: 'painted', guests: ['silhouette-beat']});
    const styleOf = async (slug: string) => {
      const p = join(ws, 'stylelab/videos', slug, 'style.json');
      for (let i = 0; i < 60 && !existsSync(p); i++) await new Promise((r) => setTimeout(r, 250));
      return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).id : undefined;
    };
    assert.equal((await call('POST', `${ch}/videos`, {text: 'one', slug: 'one'})).status, 200);
    assert.equal((await call('POST', `${ch}/videos`, {text: 'two', slug: 'two', choices: {style: 'line-art'}})).status, 200);
    assert.equal((await call('POST', `${ch}/videos`, {text: 'three', slug: 'three', choices: {style: null}})).status, 200);
    assert.equal((await call('POST', `${ch}/videos`, {text: 'four', slug: 'four', choices: {style: 'nope'}})).status, 400);
    assert.ok(!existsSync(join(ws, 'stylelab/videos/four')), 'a refused style leaves no folder');
    assert.deepEqual(await Promise.all([styleOf('one'), styleOf('two')]), ['painted', 'line-art']);
    assert.ok(!existsSync(join(ws, 'stylelab/videos/three/style.json')), 'the lead suggests');

    assert.equal((await call('PUT', `${ch}/models`, {...models, defaults: {host: 'nope'}})).status, 400);
    assert.deepEqual((await call('PUT', `${ch}/models`, {...models, defaults: {template: 'falling-giant'}})).body.models.defaults, {template: 'falling-giant'});
    assert.equal((await call('POST', `${ch}/videos`, {text: 'five', slug: 'five'})).status, 200);
    const five = (await call('GET', `${ch}/videos/five/setup`)).body;
    assert.deepEqual([five.template.id, five.choices.style, five.from.style], ['falling-giant', 'chart-story', 'template']);
    const change = async (body: unknown) => { let r = await call('PUT', `${ch}/videos/five/setup`, body); for (let i = 0; i < 80 && r.status === 409; i++) { await new Promise((x) => setTimeout(x, 250)); r = await call('PUT', `${ch}/videos/five/setup`, body); } return r; };
    const back = (await change({template: null})).body;
    assert.deepEqual([back.template, back.choices.style, back.from.style, back.from.format], [undefined, 'painted', 'channel', 'platform']);
    assert.equal((await change({choices: {style: 'line-art'}})).body.from.style, 'you');
    assert.equal((await call('PUT', `${ch}/videos/five/setup`, {})).status, 400);

    const v = `${ch}/videos/one/shot-styles`, file = join(ws, 'stylelab/videos/one/shots.json');
    assert.equal((await call('GET', v)).status, 409, 'no shots yet');
    mkdirSync(join(ws, 'stylelab/videos/one'), {recursive: true});
    writeFileSync(file, JSON.stringify({title: 'One', shots: shots.slice(0, 1)}));
    assert.equal((await call('GET', v)).body.base.id, 'painted');
    assert.equal((await call('POST', v, {changes: {s01: 'neon-sign'}, check: true})).body.shots[0].style, 'neon-sign');
    assert.ok(!('style' in JSON.parse(readFileSync(file, 'utf8')).shots[0]), 'check saves nothing');
    let r = await call('POST', v, {changes: {s01: 'silhouette-beat'}});
    for (let i = 0; i < 40 && r.status === 409; i++) { await new Promise((x) => setTimeout(x, 250)); r = await call('POST', v, {changes: {s01: 'silhouette-beat'}}); }
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(saved.shots[0].style, 'silhouette-beat');
    assert.equal(saved.title, 'One');
    assert.match(r.body.warning, /Claude/, 'the lead cannot start here, and the owner is told');
    assert.equal((await call('POST', v, {changes: ['s01']})).status, 400);
  } finally { srv.kill(); }
});
