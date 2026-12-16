// Video names (Claude's title -> folder), series in a channel, the scenes project setup state, the publish playlist.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {namePrompt, readName, seriesSlug, slugify, uniqueSlug} from '../src/studio/naming';
import {createSeries, episodesOf, listSeries, nextEpisode, readSeries, readVideoSeries, savePlaylist, seriesPlaylist, setVideoSeries, suggestCode} from '../src/series/series';
import {addThreeD, scenesState} from '../src/scaffold/scenes';
import {scenesChecks} from '../src/studio/setup';
import {directorPrompt, seriesRule} from '../src/studio/director';

const tmp = () => mkdtempSync(join(tmpdir(), 'vp-series-'));

test('slugify: whole words, ascii, limits', () => {
  assert.equal(slugify('Okay, I want to create a series of videos about AI'), 'okay-i-want-to-create-a-series');
  assert.equal(slugify('Café — naïve résumé!'), 'cafe-naive-resume');
  assert.equal(slugify('How AI got its name', 6, 12), 'how-ai-got');
  assert.equal(slugify('!!!'), '');
  assert.equal(seriesSlug('ai', 2, 'What a neuron is'), 'ai-e02-what-a-neuron-is');
  assert.equal(uniqueSlug('x', (s) => ['x', 'x-2'].includes(s)), 'x-3');
});

test("readName: Claude's title and slug, series prefix, fallback to the owner's words", () => {
  const ask = {text: 'Okay I want to create a series about AI from 2017 on', channel: 'Bit Explorer'};
  const n = readName('Sure:\n{"title": "AI, from the name to now", "slug": "AI From The Name To Now"}', ask);
  assert.deepEqual(n, {title: 'AI, from the name to now', slug: 'ai-from-the-name-to-now', fromClaude: true});
  const s = readName('{"title": "What a neuron is", "slug": "what-a-neuron-is"}', {...ask, series: {title: 'AI', code: 'ai', episode: 2}});
  assert.equal(s.slug, 'ai-e02-what-a-neuron-is');
  const f = readName('no json here', ask);
  assert.equal(f.fromClaude, false);
  assert.equal(f.slug, 'okay-i-want-to-create-a-series');
  assert.match(namePrompt({...ask, series: {title: 'AI', code: 'ai', episode: 3}}), /episode 3 of the series "AI"/);
});

test('series: create, join, episodes, playlist ids', () => {
  const root = tmp();
  try {
    const videos = join(root, 'videos');
    mkdirSync(join(videos, 'okay-i-want-to-create-a-series'), {recursive: true});
    writeFileSync(join(videos, 'okay-i-want-to-create-a-series', 'video.json'), JSON.stringify({languages: ['en']}));
    const s = createSeries(root, {title: 'AI, from the name to now', about: 'AI after 2017'});
    assert.equal(s.id, 'ai-from-the-name-to-now');
    assert.equal(s.code, 'ai');
    assert.match(readFileSync(join(root, 'series', s.id, 'bible.md'), 'utf8'), /## Story so far/);
    assert.equal(nextEpisode(videos, s.id), 1);
    setVideoSeries(join(videos, 'okay-i-want-to-create-a-series'), s.id, 1);
    // video.json keeps its other fields
    assert.deepEqual(JSON.parse(readFileSync(join(videos, 'okay-i-want-to-create-a-series', 'video.json'), 'utf8')), {languages: ['en'], series: s.id, episode: 1});
    mkdirSync(join(videos, 'ai-e02-what-a-neuron-is'));
    setVideoSeries(join(videos, 'ai-e02-what-a-neuron-is'), s.id, nextEpisode(videos, s.id));
    assert.deepEqual(episodesOf(videos, s.id).map((e) => e.episode), [1, 2]);
    assert.equal(createSeries(root, {title: 'AI, from the name to now'}).id, 'ai-from-the-name-to-now-2');
    assert.equal(listSeries(root).length, 2);
    savePlaylist(root, s.id, 'en', 'PLabcdefghij1234');
    assert.equal(seriesPlaylist(readSeries(root, s.id)!, 'en'), 'PLabcdefghij1234');
    assert.equal(seriesPlaylist(readSeries(root, s.id)!, 'hi'), null);
    assert.throws(() => savePlaylist(root, s.id, 'en', 'bad id!'));
    setVideoSeries(join(videos, 'ai-e02-what-a-neuron-is'), null);
    assert.deepEqual(readVideoSeries(join(videos, 'ai-e02-what-a-neuron-is')), {});
    assert.equal(suggestCode('How engines work'), 'how');
    assert.equal(suggestCode('Electronics from the inside'), 'ei');
    assert.equal(suggestCode('Lights at sea'), 'lights');
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('director: an episode reads the bible first and adds to the story so far', () => {
  const series = {id: 'ai', title: 'AI', episode: 2, bible: 'series/ai/bible.md', episodes: ['ai-e01-x']};
  assert.match(seriesRule(series), /episode 2 of the series "AI".*series\/ai\/bible\.md.*ai-e01-x.*Story so far/s);
  const base = {slug: 's', videosDir: 'videos', outDir: 'out', platform: 'p', vp: 'vp', text: 'hi', first: true, now: 'now', files: []};
  assert.match(directorPrompt({...base, series}), /series\/ai\/bible\.md/);
  assert.doesNotMatch(directorPrompt(base), /series/);
});

test('scenes project: state, 3D packages, setup rows', () => {
  const dir = tmp();
  try {
    assert.equal(scenesState(dir).project, false);
    writeFileSync(join(dir, 'package.json'), JSON.stringify({dependencies: {remotion: '4.0.549', react: '^18.3.1'}}));
    mkdirSync(join(dir, 'node_modules', 'remotion'), {recursive: true});
    writeFileSync(join(dir, 'node_modules', 'remotion', 'package.json'), '{}');
    let st = scenesState(dir);
    assert.deepEqual([st.project, st.installed, st.missing, st.browser, st.threeD], [true, false, ['react'], false, false]);
    assert.equal(addThreeD(dir), true);
    assert.equal(addThreeD(dir), false);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    assert.equal(pkg.dependencies['@remotion/three'], '4.0.549');
    assert.ok(pkg.dependencies.three && pkg.devDependencies['@types/three']);
    for (const n of Object.keys({...pkg.dependencies, ...pkg.devDependencies})) { mkdirSync(join(dir, 'node_modules', n), {recursive: true}); writeFileSync(join(dir, 'node_modules', n, 'package.json'), '{}'); }
    // a failed download leaves only a lock file
    mkdirSync(join(dir, 'node_modules', '.remotion', 'chrome-headless-shell', '158.0'), {recursive: true});
    writeFileSync(join(dir, 'node_modules', '.remotion', 'chrome-headless-shell', '158.0', 'download.lock'), '');
    const notYet = scenesChecks([{name: 'Bit', root: '/ch', scenes: scenesState(dir)}], 'darwin');
    assert.equal(notYet[0].ok, false);
    assert.match(notYet[0].detail!, /browser not downloaded/);
    assert.equal(notYet[0].command, "cd '/ch' && npx vp scenes setup");
    mkdirSync(join(dir, 'node_modules', '.remotion', 'chrome-headless-shell', '158.0', 'mac-arm64', 'chrome-headless-shell-mac-arm64'), {recursive: true});
    st = scenesState(dir);
    assert.deepEqual([st.installed, st.browser, st.threeD], [true, true, true]);
    assert.deepEqual(scenesChecks([{name: 'Bit', root: '/ch', scenes: st}], 'darwin').map((c) => [c.ok, c.detail]), [[true, 'ready, with 3D']]);
    assert.deepEqual(scenesChecks([{name: 'None', root: '/x', scenes: scenesState(join(dir, 'nope'))}]), []);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
