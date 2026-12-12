import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify, normaliseLicence} from '../src/media/licence';
import {PROVIDERS, search, type Fetcher} from '../src/media/providers';
import {checkMedia, creditLine, mediaRefs, MediaRecord} from '../src/media/record';
import {Channel} from '../src/schema/channel';

test('licence policy: ok / pause / block', () => {
  assert.equal(classify({licence: 'CC0'}).status, 'ok');
  assert.equal(classify({licence: 'CC-BY'}).credit, true);
  assert.equal(classify({licence: 'CC-BY-SA'}).status, 'pause');
  assert.equal(classify({licence: 'CC-BY-NC'}).status, 'block');
  assert.equal(classify({licence: 'CC-BY-ND'}).status, 'block');
  assert.equal(classify({licence: 'unknown'}).status, 'block');
  assert.equal(classify({licence: 'editorial'}).status, 'block');
  assert.equal(classify({licence: 'Pexels', people: true}).status, 'pause');
  assert.equal(classify({licence: 'AI', ai: {tool: 'x', realistic: true}}).status, 'pause');
  assert.equal(classify({licence: 'AI', ai: {tool: 'x', realistic: false}}).status, 'ok');
  assert.equal(classify({licence: 'AI'}).status, 'block', 'AI without the tool');
  assert.equal(classify({licence: 'paid'}).status, 'block', 'paid without the service');
  assert.equal(classify({licence: 'paid', paid: {service: 'Storyblocks'}}).status, 'ok');
  assert.equal(classify({licence: 'CC-BY-SA', cleared: {by: 'Y', at: '2026-12-12'}}).status, 'ok', 'a person clears a pause');
  assert.equal(classify({licence: 'CC-BY-NC', cleared: {by: 'Y', at: '2026-12-12'}}).status, 'block', 'never a block');
});

test('provider licence names normalise', () => {
  const cases: Record<string, string> = {'Public domain': 'PD', 'CC0': 'CC0', 'CC BY 4.0': 'CC-BY', 'CC BY-SA 3.0': 'CC-BY-SA', 'CC BY-NC-SA 2.0': 'CC-BY-NC', 'CC BY-ND 4.0': 'CC-BY-ND', '': 'unknown', 'GFDL': 'unknown', 'No known copyright restrictions': 'PD'};
  for (const [k, v] of Object.entries(cases)) assert.equal(normaliseLicence(k), v, k);
});

const NASA = {collection: {items: [{data: [{nasa_id: 'as11-40-5903', title: 'Apollo 11 bootprint', center: 'JSC', media_type: 'image'}], links: [{href: 'https://images-assets.nasa.gov/image/as11-40-5903/as11-40-5903~thumb.jpg'}]}]}};
const COMMONS = {query: {pages: {'1': {pageid: 1, title: 'File:Engine.jpg', imageinfo: [{url: 'https://upload.wikimedia.org/a/Engine.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Engine.jpg', thumburl: 't.jpg', width: 3000, height: 2000, extmetadata: {LicenseShortName: {value: 'CC BY-SA 4.0'}, Artist: {value: '<a href="x">Ann Smith</a>'}, LicenseUrl: {value: 'https://creativecommons.org/licenses/by-sa/4.0'}}}]}, '2': {pageid: 2, title: 'File:Old.png', imageinfo: [{url: 'https://upload.wikimedia.org/b/Old.png', descriptionurl: 'd', extmetadata: {LicenseShortName: {value: 'Public domain'}}}]}}}};
const PEXELS = {photos: [{id: 42, url: 'https://www.pexels.com/photo/42/', photographer: 'Raj', alt: 'Circuit board', width: 4000, height: 3000, src: {original: 'https://images.pexels.com/42.jpeg', medium: 'm.jpeg'}}]};
const PEXELS_V = {videos: [{id: 7, url: 'https://www.pexels.com/video/server-room-7/', user: {name: 'Lee'}, image: 'i.jpg', video_files: [{link: 'a.mp4', width: 3840}, {link: 'b.mp4', width: 1920, height: 1080}, {link: 'c.mp4', width: 640}]}]};
const PIXABAY = {hits: [{id: 9, pageURL: 'https://pixabay.com/photos/9', user: 'kim', largeImageURL: 'https://pixabay.com/get/9.jpg', previewURL: 'p.jpg', tags: 'gear, metal', imageWidth: 1920, imageHeight: 1280}]};
const MET = {objectIDs: [10, 11]};
const MET_O: Record<number, unknown> = {10: {objectID: 10, title: 'Astrolabe', artistDisplayName: '', isPublicDomain: true, primaryImage: 'https://images.metmuseum.org/10.jpg', primaryImageSmall: 's.jpg', objectURL: 'https://www.metmuseum.org/art/collection/search/10'}, 11: {objectID: 11, title: 'Modern print', isPublicDomain: false, primaryImage: 'https://images.metmuseum.org/11.jpg', objectURL: 'o'}};
const LOC = {results: [{id: 'http://www.loc.gov/item/2017000001/', title: 'Telegraph office', url: 'https://www.loc.gov/item/2017000001/', image_url: ['s.jpg#h=1', 'https://tile.loc.gov/large.jpg#h=2']}]};

test('provider parsers map saved responses to hits', () => {
  const n = PROVIDERS.nasa.parse(NASA, 'photo')[0];
  assert.equal(n.download, 'https://images-assets.nasa.gov/image/as11-40-5903/as11-40-5903~orig.jpg'); assert.equal(n.licence, 'NASA');
  const c = PROVIDERS.commons.parse(COMMONS, 'photo');
  assert.equal(c[0].licence, 'CC-BY-SA'); assert.equal(c[0].author, 'Ann Smith'); assert.equal(c[1].licence, 'PD');
  const p = PROVIDERS.pexels.parse(PEXELS, 'photo')[0]; assert.equal(p.download, 'https://images.pexels.com/42.jpeg'); assert.equal(p.author, 'Raj');
  const v = PROVIDERS.pexels.parse(PEXELS_V, 'video')[0]; assert.equal(v.download, 'b.mp4', 'largest file up to 1920 wide');
  const x = PROVIDERS.pixabay.parse(PIXABAY, 'photo')[0]; assert.equal(x.licence, 'Pixabay'); assert.equal(x.download, 'https://pixabay.com/get/9.jpg');
  const l = PROVIDERS.loc.parse(LOC, 'photo')[0]; assert.equal(l.licence, 'rights-check'); assert.equal(l.download, 'https://tile.loc.gov/large.jpg'); assert.equal(l.id, '2017000001');
});

const fakeFetch = (routes: Array<[RegExp, number, unknown]>): Fetcher => async (url) => {
  const r = routes.find(([re]) => re.test(url));
  return r ? {ok: r[1] === 200, status: r[1], json: async () => r[2]} : {ok: false, status: 404, json: async () => ({})};
};

test('search: keys, blocked hosts and the Met two-step; never fatal', async () => {
  const f = fakeFetch([[/images-api\.nasa/, 403, {}], [/metmuseum.*search/, 200, MET], [/metmuseum.*objects\/10/, 200, MET_O[10]], [/metmuseum.*objects\/11/, 200, MET_O[11]], [/pexels/, 200, PEXELS]]);
  const r = await search('astrolabe', ['nasa', 'met', 'pexels', 'pixabay'], {fetch: f, env: {PEXELS_API_KEY: 'k'}});
  assert.deepEqual(r.hits.map((h) => `${h.provider}:${h.id}:${h.licence}`), ['met:10:CC0', 'met:11:unknown', 'pexels:42:Pexels']);
  assert.match(r.skipped.find((s) => s.provider === 'nasa')!.reason, /403/);
  assert.match(r.skipped.find((s) => s.provider === 'pixabay')!.reason, /PIXABAY_API_KEY/);
  const v = await search('x', ['met'], {kind: 'video', fetch: f});
  assert.match(v.skipped[0].reason, /no video/);
});

const rec = (o: Partial<MediaRecord>): MediaRecord => MediaRecord.parse({file: 'a.jpg', kind: 'photo', title: 'Saturn V', source: {provider: 'nasa', url: 'https://images.nasa.gov/details/x'}, licence: 'NASA', fetchedAt: '2026-12-12', ...o});

test('storyboard refs and the media gate', () => {
  const sb = {scenes: [{id: 's1', props: {src: 'media/a.jpg', items: [{image: 'media/b.png'}], title: 'not a file'}}, {id: 's2', props: {src: 'media/a.jpg', clip: 'media/c.mp4', url: 'https://x.org/y.jpg'}}, {id: 's3', props: {src: 'media/d.jpg'}}, {id: 's4', props: {src: 'media/e.gif'}}]};
  const refs = mediaRefs(sb);
  assert.deepEqual(refs.map((r) => r.path), ['media/a.jpg', 'media/b.png', 'media/a.jpg', 'media/c.mp4', 'media/d.jpg', 'media/e.gif']);
  const db: Record<string, ReturnType<Parameters<typeof checkMedia>[1]>> = {
    'media/a.jpg': {exists: true, record: rec({})},
    'media/b.png': {exists: true, record: rec({file: 'b.png', licence: 'CC-BY-SA', source: {provider: 'commons', url: 'u'}, author: 'Ann'})},
    'media/c.mp4': {exists: true},
    'media/d.jpg': {exists: false},
    'media/e.gif': {exists: true, record: rec({file: 'e.gif', kind: 'gif', licence: 'AI', ai: {tool: 'img-model', realistic: true}, source: {provider: 'ai'}})},
  };
  const r = checkMedia(refs, (p) => db[p]);
  assert.equal(r.ok, false); assert.equal(r.needsPerson, true); assert.equal(r.aiDisclosure, true);
  assert.deepEqual(r.items.map((i) => `${i.path}:${i.status}`), ['media/a.jpg:ok', 'media/b.png:pause', 'media/c.mp4:no-record', 'media/d.jpg:missing', 'media/e.gif:pause']);
  assert.deepEqual(r.credits, ['Saturn V, NASA', 'Saturn V, Ann, Wikimedia Commons (CC-BY-SA)']);
  const clean = checkMedia([{scene: 's1', path: 'media/a.jpg'}], (p) => db[p]);
  assert.equal(clean.ok && !clean.needsPerson, true);
});

test('credit lines: generated, overridden, skipped when not needed', () => {
  assert.equal(creditLine(rec({licence: 'CC0', source: {provider: 'met', url: 'u'}})), '');
  assert.equal(creditLine(rec({licence: 'CC0', source: {provider: 'met', url: 'u'}}), true), 'Saturn V, The Met (CC0)');
  assert.equal(creditLine(rec({credit: 'Photo: NASA/JSC'})), 'Photo: NASA/JSC');
  assert.equal(creditLine(rec({licence: 'Pexels', author: 'Raj', source: {provider: 'pexels', url: 'u'}})), 'Saturn V, Raj, Pexels');
});

test('channel.yaml media section has defaults', () => {
  const ch = Channel.parse({version: 1, name: 'T'});
  const m = (ch as unknown as {media: {dir: string; providers: string[]}}).media;
  assert.equal(m.dir, 'media'); assert.ok(m.providers.includes('met'));
});

import {aiPrompt, checkAiPrompt} from '../src/media/ai';
test('AI props: illustration prompts only; realistic asks are refused', () => {
  const p = aiPrompt('a vacuum tube', 'engraving');
  assert.match(p, /engraving/); assert.match(p, /No text/); assert.deepEqual(checkAiPrompt(p), []);
  assert.equal(checkAiPrompt('photorealistic rocket over Earth').length, 1);
  assert.equal(checkAiPrompt('cinematic shot of a launch').length, 1);
  assert.equal(checkAiPrompt('portrait of Grace Hopper').length, 1);
  assert.equal(checkAiPrompt('a gear with the company logo').length, 1);
});
