// YouTube after the upload: videos.update bodies, schedules, chapters, releases, reach, comments, quota, and the
// studio routes against a scripted YouTube (no network).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {Channel} from '../src/schema/channel';
import {addReach, chapterBlock, differences, liveOf, needsReply, reachOf, scheduleProblem, staggerTimes, threadOf, tidyChapters, todoFor, updateBody, withChapters, toDo, parseSuggestions, suggestionsStale, changePrefs, todoKey} from '../src/youtube/manage';
import {parseDirector} from '../src/studio/director';
import {chapterProblems} from '../src/youtube/limits';
import {quotaDay, quotaProblem, readQuota, spend} from '../src/youtube/quota';
import {readRecord, writeRecord} from '../src/youtube/record';
import {buildPublishPlan} from '../src/youtube/plan';
import {youtubeRoutes} from '../cli/studio-youtube';
import {YouTubeApi} from '../src/youtube/api';
import {fakeYouTube} from './youtube-fake';

const NOW = new Date('2026-12-17T12:00:00Z');
const raw = (o: {privacy?: string; publishAt?: string; lang?: string} = {}) => ({
  id: 'abcdefghijk',
  snippet: {title: 'Old title', description: 'Intro.\n\n0:00 Start\n0:30 Middle\n1:00 End', tags: ['a', 'b'], categoryId: '28', ...(o.lang === undefined ? {defaultLanguage: 'en'} : o.lang ? {defaultLanguage: o.lang} : {}), defaultAudioLanguage: 'en', publishedAt: '2026-12-16T10:00:00Z'},
  status: {privacyStatus: o.privacy ?? 'private', ...(o.publishAt ? {publishAt: o.publishAt} : {}), selfDeclaredMadeForKids: false, containsSyntheticMedia: true, license: 'youtube', embeddable: true},
  paidProductPlacementDetails: {hasPaidProductPlacement: false},
  localizations: {hi: {title: 'पुराना', description: 'विवरण'}},
  statistics: {viewCount: '12', likeCount: '3', commentCount: '1'},
  contentDetails: {duration: 'PT2M5S'},
});

test('updateBody: whole parts copied from YouTube, only the edits change', () => {
  const b = updateBody(raw(), {title: 'New title'}, NOW) as any;
  assert.deepEqual(Object.keys(b).sort(), ['id', 'snippet']);
  assert.equal(b.snippet.title, 'New title');
  assert.equal(b.snippet.description, raw().snippet.description, 'description kept: a part sent replaces the whole part');
  assert.deepEqual(b.snippet.tags, ['a', 'b']);
  assert.equal(b.snippet.categoryId, '28');
  const s = updateBody(raw(), {madeForKids: false, synthetic: false}, NOW) as any;
  assert.deepEqual(s.status, {privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: false, license: 'youtube', embeddable: true});
  assert.deepEqual((updateBody(raw(), {paid: true}, NOW) as any).paidProductPlacementDetails, {hasPaidProductPlacement: true});
});

test('updateBody: schedule = private + publishAt; cancel keeps it private; public now drops the schedule', () => {
  const at = '2026-12-20T09:30:00+05:30';
  const s = updateBody(raw({privacy: 'unlisted'}), {publishAt: at}, NOW) as any;
  assert.equal(s.status.privacyStatus, 'private');
  assert.equal(s.status.publishAt, '2026-12-20T04:00:00.000Z');
  const c = updateBody(raw({publishAt: '2026-12-20T04:00:00Z'}), {publishAt: null}, NOW) as any;
  assert.equal(c.status.privacyStatus, 'private'); assert.equal(c.status.publishAt, undefined);
  const p = updateBody(raw({publishAt: '2026-12-20T04:00:00Z'}), {privacy: 'public'}, NOW) as any;
  assert.equal(p.status.privacyStatus, 'public'); assert.equal(p.status.publishAt, undefined);
  assert.throws(() => updateBody(raw({privacy: 'public'}), {publishAt: at}, NOW), /been public already/);
  assert.throws(() => updateBody(raw(), {publishAt: '2026-12-17T12:01:00Z'}, NOW), /5 minutes/);
  assert.equal(scheduleProblem('nope', NOW), '"nope" is not a date and time');
});

test('updateBody: bad metadata and translations are refused with plain sentences', () => {
  assert.throws(() => updateBody(raw(), {title: 'x'.repeat(101)}, NOW), /title 101 chars/);
  assert.throws(() => updateBody(raw(), {description: 'Hi\n\n0:05 A\n0:20 B\n0:40 C'}, NOW), /first chapter must be 0:00/);
  const l = updateBody(raw(), {localizations: {te: {title: 'తెలుగు', description: 'వివరణ'}}}, NOW) as any;
  assert.deepEqual(Object.keys(l.localizations).sort(), ['hi', 'te'], 'existing translations kept');
  assert.throws(() => updateBody(raw({lang: ''}), {localizations: {te: {title: 't', description: ''}}}, NOW), /video language first/);
  assert.ok((updateBody(raw({lang: ''}), {defaultLanguage: 'en', localizations: {te: {title: 't', description: ''}}}, NOW) as any).snippet.defaultLanguage === 'en');
});

test('liveOf + differences: what Save would change', () => {
  const l = liveOf(raw());
  assert.equal(l.stats.views, 12); assert.equal(l.synthetic, true); assert.equal(l.localizations.hi.title, 'पुराना');
  assert.deepEqual(differences(l, {title: 'Old title', description: l.description, tags: ['a', 'b']}), []);
  assert.deepEqual(differences(l, {title: 'New', description: l.description, tags: ['a']}).map((d) => d.field), ['title', 'tags']);
});

test('chapters: tidy to YouTube rules, replace the block in place, or add after the first paragraph', () => {
  const t = tidyChapters([{at: 3, title: ' Start '}, {at: 50, title: 'Why'}, {at: 55, title: 'too close'}, {at: 90, title: 'How'}, {at: 119, title: 'in the tail'}], 125);
  assert.deepEqual(t, [{at: 0, title: 'Start'}, {at: 50, title: 'Why'}, {at: 90, title: 'How'}]);
  assert.equal(chapterBlock(t), '0:00 Start\n0:50 Why\n1:30 How');
  const d = withChapters('Intro.\n\n0:00 Old\n0:30 Old2\n1:00 Old3\n\n#tags', t);
  assert.equal(d, 'Intro.\n\n0:00 Start\n0:50 Why\n1:30 How\n\n#tags');
  assert.deepEqual(chapterProblems(d), []);
  assert.equal(withChapters('Intro.\n\nMore text.', t), 'Intro.\n\n0:00 Start\n0:50 Why\n1:30 How\n\nMore text.');
});

test('releases helpers: staggered Short times, Do in YouTube items (fewer for a Short)', () => {
  assert.deepEqual(staggerTimes('2026-12-20T10:00:00Z', 3, 24, 24), ['2026-12-21T10:00:00.000Z', '2026-12-22T10:00:00.000Z', '2026-12-23T10:00:00.000Z']);
  assert.throws(() => staggerTimes('x', 2));
  const t = todoFor('abcdefghijk', {'end-screen': '2026-12-17T10:00:00Z'});
  assert.equal(t.length, 4);
  assert.equal(t.find((x) => x.id === 'end-screen')?.done, '2026-12-17T10:00:00Z');
  assert.match(t[0].url, /^https:\/\/studio\.youtube\.com\/video\/abcdefghijk\/editor$/);
  assert.deepEqual(todoFor('abcdefghijk', {}, true).map((x) => x.id), ['audio-tracks', 'settings']);
});

test('reach: impressions summed, click rate weighted by impressions, across report files', () => {
  const agg = new Map();
  addReach(agg, 'date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr\n20261215,UC1,v1,1000,0.05\n20261215,UC1,v2,10,0\n');
  addReach(agg, 'date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr\n20261216,UC1,v1,3000,0.01\n');
  assert.deepEqual(reachOf(agg.get('v1')), {impressions: 4000, ctr: 2, days: 2});
  assert.deepEqual(reachOf(agg.get('v2')), {impressions: 10, ctr: 0, days: 1});
});

test('comments: a thread needs a reply until the channel answered last', () => {
  const c = (id: string, ch: string) => ({id, snippet: {authorDisplayName: ch, authorChannelId: {value: ch}, textOriginal: 'hi', publishedAt: '2026-12-17T00:00:00Z', likeCount: 0}});
  const t = (replies: any[]) => threadOf({id: 't1', snippet: {videoId: 'v', topLevelComment: c('c1', 'UCviewer'), totalReplyCount: replies.length}, replies: {comments: replies}}, 'UCme');
  assert.equal(needsReply(t([])), true);
  assert.equal(needsReply(t([c('r1', 'UCme')])), false);
  assert.equal(needsReply(t([c('r1', 'UCme'), c('r2', 'UCviewer')])), true);
  assert.equal(t([]).videoId, 'v');
});

test('quota: counted per Pacific day; work that would pass the cap is refused up front', () => {
  process.env.VP_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'vp-q-'));
  assert.equal(quotaDay(new Date('2026-12-17T07:59:00Z')), '2026-12-16');
  assert.equal(quotaDay(new Date('2026-12-17T08:00:00Z')), '2026-12-17');
  spend('acc', 'videos.update', 3, NOW); spend('acc', 'videos.insert', 1, NOW);
  const q = readQuota('acc', NOW);
  assert.equal(q.units, 150); assert.equal(q.uploads, 1);
  assert.equal(readQuota('acc', new Date('2026-12-18T12:00:00Z')).units, 0, 'a new day starts at 0');
  assert.equal(quotaProblem(q, 9850), null);
  assert.match(quotaProblem(q, 9851)!, /9850 are left today/);
});

test('plan: paid promotion always declared; a Short takes thumbnail-short-<id>.png', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-p0-'));
  const pub = join(dir, 'videos/tides/publish'); const out = join(dir, 'out/tides/en');
  mkdirSync(pub, {recursive: true}); mkdirSync(out, {recursive: true}); mkdirSync(join(dir, 'out/tides/shorts'), {recursive: true});
  writeFileSync(join(pub, 'pack.md'), '## Title\n```\nTides\n```\n## Description\n```\nWhy.\n```\n## Tags\n```\ntides\n```\n## Settings\n```yaml\nmadeForKids: false\ncontainsSyntheticMedia: false\n```\n');
  writeFileSync(join(out, 'tides-en.mp4'), Buffer.alloc(10)); writeFileSync(join(dir, 'out/tides/shorts/s1.mp4'), Buffer.alloc(10));
  writeFileSync(join(pub, 'thumbnail-short-1.png'), Buffer.from('png'));
  const ch = Channel.parse({version: 1, name: 'T', languages: ['en'], paths: {videos: join(dir, 'videos'), out: join(dir, 'out'), ledger: 'l', lessons: 'l', performance: join(dir, 'p')}});
  const p = buildPublishPlan(ch, 'tides', {explainer: true, root: dir});
  assert.deepEqual(p.video?.paidProductPlacementDetails, {hasPaidProductPlacement: false});
  const s = buildPublishPlan(ch, 'tides', {explainer: true, root: dir, short: {id: '1', title: 'Short'}, video: join(dir, 'out/tides/shorts/s1.mp4')});
  assert.equal(s.files.thumbnail, join(pub, 'thumbnail-short-1.png'));
  assert.equal(s.steps.find((x) => x.id === 'thumbnail')?.skip, undefined);
});

// ---- studio routes ------------------------------------------------------------------------------------------------

class Http extends Error { constructor(public code: number, m: string) { super(m); } }

test('studio routes: schedule a video and its Short, refuse past times, captions in every language', async () => {
  process.env.VP_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'vp-rt-'));
  const dir = mkdtempSync(join(tmpdir(), 'vp-studio-yt-'));
  const ch = Channel.parse({version: 1, name: 'T', languages: ['en', 'hi'], paths: {videos: 'videos', out: 'out', ledger: 'l', lessons: 'l', performance: 'perf'}});
  const pub = join(dir, 'videos/tides/publish'); mkdirSync(pub, {recursive: true});
  const up = (videoId: string) => ({version: 1 as const, uploads: {en: {sha256: 'x', file: 'f', bytes: 1, videoId, privacy: 'private' as const, captions: {}, playlists: {}}}, previous: []});
  writeRecord(join(pub, 'youtube.json'), up('vvvvvvvvvvv'));
  writeRecord(join(pub, 'youtube-short-1.json'), up('sssssssssss'));
  for (const l of ['en', 'hi']) { mkdirSync(join(dir, `out/tides/${l}`), {recursive: true}); writeFileSync(join(dir, `out/tides/${l}/tides-${l}.srt`), `1\n00:00:00,000 --> 00:00:01,000\n${l}\n`); }
  const yt = fakeYouTube({videos: [{...raw(), id: 'vvvvvvvvvvv'}, {...raw(), id: 'sssssssssss'}]});
  const f = (async (u: any, init: any = {}) => {
    const url = new URL(String(u));
    if (url.pathname === '/youtube/v3/videos' && init.method === 'PUT') { const b = JSON.parse(String(init.body)); return new Response(JSON.stringify({...b}), {status: 200}); }
    return yt.f(u, init);
  }) as typeof fetch;
  const sent: {code: number; body: any}[] = [];
  const routes = youtubeRoutes({HttpError: Http as any, send: (_r, code, body) => { sent.push({code, body}); }, readBody: async (req) => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; },
    claude: async () => '', startJob: () => ({}), api: () => new YouTubeApi(f, async () => 't', 0, (m) => spend('t', m))});
  // a token must exist for the routes to run
  mkdirSync(join(process.env.VP_CONFIG_DIR, 'tokens'), {recursive: true});
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'client_secret.json'), JSON.stringify({installed: {client_id: 'x.apps.googleusercontent.com'}}));
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'tokens', 't.json'), JSON.stringify({accessToken: 'a', expiresAt: 0, scopes: []}));
  const run = async (method: string, parts: string[], body?: unknown, q = '') => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as any; req.method = method; req.headers = {};
    try {
      const ok = parts[3] === 'videos' ? await routes.video(req, {} as any, parts, dir, ch, 'c', parts[4]) : await routes.channel(req, {} as any, new URL(`http://x/${q}`), parts, dir, ch);
      assert.ok(ok, `${method} ${parts.join('/')} handled`);
      return sent.at(-1)!;
    } catch (e) { return {code: (e as Http).code, body: {error: (e as Error).message}}; }
  };
  const rel = await run('GET', ['api', 'channels', 'c', 'youtube', 'releases']);
  assert.deepEqual(rel.body.rows.map((r: any) => [r.kind, r.videoId, r.privacy]), [['video', 'vvvvvvvvvvv', 'private'], ['short', 'sssssssssss', 'private']]);
  const at = new Date(Date.now() + 2 * 86400_000).toISOString();
  const s = await run('POST', ['api', 'channels', 'c', 'youtube', 'schedule'], {items: [{videoId: 'vvvvvvvvvvv', publishAt: at}, {videoId: 'sssssssssss', privacy: 'public'}]});
  assert.equal(s.code, 200, JSON.stringify(s.body));
  assert.deepEqual(s.body.done.map((x: any) => x.privacy), ['private', 'public']);
  assert.equal(readRecord(join(pub, 'youtube.json')).uploads.en.live?.publishAt, at);
  assert.equal(readRecord(join(pub, 'youtube-short-1.json')).uploads.en.live?.privacy, 'public');
  const puts = yt.calls.length; // the fake records GETs; PUTs went to the wrapper
  assert.ok(puts >= 1);
  const past = await run('POST', ['api', 'channels', 'c', 'youtube', 'schedule'], {items: [{videoId: 'vvvvvvvvvvv', publishAt: '2020-01-01T00:00:00Z'}]});
  assert.equal(past.code, 400);
  const cap = await run('POST', ['api', 'channels', 'c', 'videos', 'tides', 'youtube', 'captions']);
  assert.deepEqual(cap.body.done, ['en', 'hi']);
  assert.deepEqual(Object.keys(readRecord(join(pub, 'youtube.json')).uploads.en.captions), ['en', 'hi']);
  const again = await run('POST', ['api', 'channels', 'c', 'videos', 'tides', 'youtube', 'captions']);
  assert.deepEqual(again.body.done, [], 'unchanged files are not sent twice (400 units each)');
  const del = await run('POST', ['api', 'channels', 'c', 'youtube', 'bulk'], {ids: ['vvvvvvvvvvv'], action: 'delete', confirm: 'yes'});
  assert.equal(del.code, 400, 'delete needs the typed confirm');
  assert.ok(readQuota('t').units >= 50 * 2 + 800, 'calls were counted');
});

test('To do: waiting uploads by video, cut Shorts, comments to answer, recent YouTube-only steps, what is scheduled', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const rows = [
    {key: 'a/main/en', slug: 'a', kind: 'video' as const, lang: 'en', title: 'Ep1', videoId: 'v1', privacy: 'public' as const},
    {key: 'a/1/en', slug: 'a', kind: 'short' as const, lang: 'en', shortId: '1', title: 'CPU vs GPU', videoId: 's1', privacy: 'private' as const},
    {key: 'a/2/en', slug: 'a', kind: 'short' as const, lang: 'en', shortId: '2', title: 'Move 37', videoId: 's2', privacy: 'private' as const, publishAt: '2026-12-20T13:00:00Z'},
    {key: 'a/3/-', slug: 'a', kind: 'short' as const, lang: 'en', shortId: '3', title: 'Not up'},
  ];
  const thread = (id: string, mineLast: boolean) => ({id, threadId: id, videoId: 'v1', author: 'x', text: 'q?', at: '', likes: 0, mine: false, replyCount: mineLast ? 1 : 0,
    replies: mineLast ? [{id: `${id}.r`, threadId: id, author: 'me', text: 'a', at: '', likes: 0, mine: true}] : []});
  const t = toDo({rows, now, multiLanguage: false,
    cut: [{slug: 'b', title: 'Quantum', shorts: [{id: '1', title: 'Q1'}, {id: '2', title: 'Q2'}]}, {slug: 'c', title: 'None', shorts: []}],
    uploads: [{slug: 'a', lang: 'en', videoId: 'v1', title: 'Ep1', uploadedAt: '2026-12-16T00:00:00Z', todo: {'end-screen': 'x'}}, {slug: 'old', lang: 'en', videoId: 'v0', title: 'Old', uploadedAt: '2026-09-01T00:00:00Z'}],
    threads: [thread('t1', false), thread('t2', true)]});
  assert.deepEqual(t.release.map((g) => [g.slug, g.title, g.items.map((x) => x.videoId)]), [['a', 'Ep1', ['s1']]], 'private and not scheduled only');
  assert.deepEqual(t.upcoming.map((x) => x.videoId), ['s2']);
  assert.deepEqual(t.upload.map((g) => g.slug), ['b']);
  assert.deepEqual(t.reply.threads.map((x) => x.id), ['t1'], 'answered threads are done');
  assert.deepEqual(t.inYouTube.map((x) => x.item.id), ['settings'], 'end screen ticked, cards optional, audio tracks only with more languages, old videos left out');
  assert.equal(t.count, 1 + 2 + 1 + 1);
  assert.ok(toDo({rows, now, multiLanguage: true, cut: [], uploads: [{slug: 'a', lang: 'en', videoId: 'v1', title: 'Ep1'}]}).inYouTube.some((x) => x.item.id === 'audio-tracks'));
  // Skip one item of each kind, then turn comments off as a whole
  let p = {skipped: {}, off: []} as Parameters<typeof changePrefs>[0];
  for (const k of [todoKey.release('s1'), todoKey.upload('b', '1'), todoKey.inYouTube('v1', 'settings')]) p = changePrefs(p, {skip: k});
  p = changePrefs(p, {section: 'reply'});
  const s = toDo({rows, now, multiLanguage: false, prefs: p, cut: [{slug: 'b', title: 'Quantum', shorts: [{id: '1', title: 'Q1'}, {id: '2', title: 'Q2'}]}],
    uploads: [{slug: 'a', lang: 'en', videoId: 'v1', title: 'Ep1', uploadedAt: '2026-12-16T00:00:00Z', todo: {'end-screen': 'x'}}], threads: [thread('t1', false)]});
  assert.deepEqual([s.release.length, s.upload[0].shorts.map((x) => x.id), s.inYouTube.length, s.reply.count, s.skipped, s.off, s.count], [0, ['2'], 0, 0, 3, ['reply'], 1]);
  assert.equal(toDo({rows, now, multiLanguage: false, prefs: changePrefs(p, {unskipAll: true, section: 'reply', on: true}), cut: [], uploads: [], threads: [thread('t1', false)]}).count, 2, 'skips cleared, comments back');
  assert.throws(() => changePrefs(p, {skip: 'x:../../etc'}));
});

test('suggestions: only known videos and actions survive; stale after a day', () => {
  const s = parseSuggestions('Here: {"channel":[{"text":"Publish the Shorts","why":"48% from Shorts","action":"release"},{"text":"x","action":"hack"}],' +
    '"videos":{"a":[{"text":"Try thumbnail B","why":"CTR 2.1%","action":"thumbnail"}],"made-up":[{"text":"no"}]}}', ['a'], '2026-12-17T00:00:00Z');
  assert.deepEqual(s.channel.map((x) => x.action), ['release', 'none']);
  assert.deepEqual(Object.keys(s.videos), ['a']);
  assert.equal(s.videos.a[0].slug, 'a');
  assert.throws(() => parseSuggestions('no json', ['a']));
  assert.equal(suggestionsStale(s, Date.parse('2026-12-17T20:00:00Z')), false);
  assert.equal(suggestionsStale(s, Date.parse('2026-12-18T01:00:00Z')), true);
});

test('chat: a shorts block becomes the upload card, never an upload', () => {
  const p = parseDirector('Cut 3 Shorts.\n\n```shorts\n{"ids": ["1", "3", "../x"]}\n```');
  assert.equal(p.text, 'Cut 3 Shorts.');
  assert.deepEqual(p.blocks, [{kind: 'shorts', ids: ['1', '3']}]);
  assert.deepEqual(parseDirector('```shorts\n{}\n```').blocks, [{kind: 'shorts'}]);
});

test('studio routes: To do lists cut Shorts and waiting uploads; dashboard, suggestions and lessons', async () => {
  process.env.VP_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'vp-rt-'));
  const dir = mkdtempSync(join(tmpdir(), 'vp-studio-todo-'));
  const ch = Channel.parse({version: 1, name: 'T', languages: ['en'], paths: {videos: 'videos', out: 'out', ledger: 'l', lessons: 'lessons', performance: 'perf'}});
  const pub = join(dir, 'videos/tides/publish'); mkdirSync(pub, {recursive: true});
  const up = (videoId: string) => ({version: 1 as const, uploads: {en: {sha256: 'x', file: 'f', bytes: 1, videoId, privacy: 'private' as const, captions: {}, playlists: {}}}, previous: []});
  writeRecord(join(pub, 'youtube.json'), up('vvvvvvvvvvv'));
  writeRecord(join(pub, 'youtube-short-1.json'), up('sssssssssss'));
  mkdirSync(join(dir, 'videos/tides/shorts'), {recursive: true});
  writeFileSync(join(dir, 'videos/tides/shorts/cuts.json'), JSON.stringify({cuts: [{id: '1', title: 'One', from: 0, to: 40}, {id: '2', title: 'Two', from: 50, to: 95}, {id: '3', title: 'Three (not rendered)', from: 100, to: 130}]}));
  mkdirSync(join(dir, 'out/tides/shorts'), {recursive: true});
  for (const id of ['1', '2']) writeFileSync(join(dir, `out/tides/shorts/tides-short-${id}.mp4`), 'x');
  const yt = fakeYouTube({videos: [{...raw(), id: 'vvvvvvvvvvv'}, {...raw(), id: 'sssssssssss'}, {...raw(), id: 'ooooooooooo', snippet: {...raw().snippet, title: 'Old upload'}}]});
  const thread = {id: 'Ugx1', snippet: {videoId: 'ooooooooooo', totalReplyCount: 0, topLevelComment: {id: 'Ugx1', snippet: {videoId: 'ooooooooooo', authorDisplayName: '@v', textOriginal: 'Is this still true?', publishedAt: '2026-12-17T10:00:00Z', likeCount: 0}}}};
  const f = (async (u: any, init: any = {}) => new URL(String(u)).pathname === '/youtube/v3/commentThreads' ? new Response(JSON.stringify({items: [thread]}), {status: 200}) : yt.f(u, init)) as typeof fetch;
  const sent: {code: number; body: any}[] = [];
  const prompts: string[] = [];
  const routes = youtubeRoutes({HttpError: Http as any, send: (_r, code, body) => { sent.push({code, body}); }, readBody: async (req) => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; },
    claude: async (_root, p) => { prompts.push(p); return '{"channel":[{"text":"Release the Short","why":"0 views yet","action":"release"}],"videos":{"tides":[{"text":"Keep intros short","why":"drop at 0:42","action":"lesson"}]}}'; },
    startJob: () => ({}), jobs: () => [], api: () => new YouTubeApi(f, async () => 't', 0, (m) => spend('t', m))});
  mkdirSync(join(process.env.VP_CONFIG_DIR, 'tokens'), {recursive: true});
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'client_secret.json'), JSON.stringify({installed: {client_id: 'x.apps.googleusercontent.com'}}));
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'tokens', 't.json'), JSON.stringify({accessToken: 'a', expiresAt: 0, scopes: []}));
  const run = async (method: string, parts: string[], body?: unknown) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as any; req.method = method; req.headers = {};
    try {
      const ok = parts[3] === 'videos' ? await routes.video(req, {} as any, parts, dir, ch, 'c', parts[4]) : await routes.channel(req, {} as any, new URL('http://x/'), parts, dir, ch);
      assert.ok(ok); return sent.at(-1)!;
    } catch (e) { return {code: (e as Http).code, body: {error: (e as Error).message}}; }
  };
  const t = await run('GET', ['api', 'channels', 'c', 'youtube', 'todo']);
  assert.equal(t.code, 200, JSON.stringify(t.body));
  assert.deepEqual(t.body.release[0].items.map((x: any) => x.videoId), ['vvvvvvvvvvv', 'sssssssssss']);
  assert.deepEqual(t.body.upload[0].shorts.map((x: any) => [x.id, x.seconds]), [['2', 45]], 'Short 1 is on YouTube, Short 3 has no render');
  assert.deepEqual(t.body.reply.threads.map((x: any) => x.videoTitle), ['Old upload'], 'a comment on an upload the studio did not make still names its video');
  assert.deepEqual(t.body.release[0].items.map((x: any) => x.file ?? null), [null, join('out', 'tides', 'shorts', 'tides-short-1.mp4').replace(/\\/g, '/')], 'the local render to watch, when it is here');
  assert.equal(t.body.upload[0].shorts[0].file, 'out/tides/shorts/tides-short-2.mp4');
  const month = new Date().toISOString().slice(0, 7);
  writeFileSync(join(dir, 'l'), [
    {at: `${month}-01T10:00:00Z`, provider: 'elevenlabs', kind: 'voice', slug: 'tides', chars: 1000, usd: 0.08},
    {at: `${month}-01T10:01:00Z`, provider: 'anthropic', kind: 'claude', slug: 'tides', session: 'a', apiEquivalentUsd: 2},
    {at: `${month}-01T10:02:00Z`, provider: 'anthropic', kind: 'claude', slug: 'tides', session: 'a', apiEquivalentUsd: 5},
  ].map((x) => JSON.stringify(x)).join('\n') + '\n');
  for (const [slug, title] of [['draft', 'A draft'], ['hello', 'hello (sample)']]) { mkdirSync(join(dir, 'videos', slug), {recursive: true}); writeFileSync(join(dir, 'videos', slug, 'brief.md'), `# ${title}\n`); }
  const d = await run('GET', ['api', 'channels', 'c', 'youtube', 'dashboard']);
  assert.equal(d.body.videos.length, 2);
  assert.deepEqual([d.body.costs.videos.tides.costUsd, d.body.costs.videos.tides.claudeUsd, d.body.costs.videos.tides.claudeRuns, d.body.costs.videos.tides.voiceChars], [0.08, 5, 2, 1000], 'Claude value is the session total, not 2 + 5');
  assert.equal(d.body.costs.spentUsd, 0.08);
  assert.deepEqual(d.body.studio.map((v: any) => v.title), ['A draft'], 'never-uploaded videos, without the sample');
  assert.equal(d.body.daily, null, 'nothing public yet: no Analytics call');
  assert.equal(d.body.suggestionsStale, true);
  const s = await run('POST', ['api', 'channels', 'c', 'youtube', 'suggest']);
  assert.equal(s.body.channel[0].action, 'release');
  assert.match(prompts[0], /tides/);
  const n = await run('GET', ['api', 'channels', 'c', 'videos', 'tides', 'youtube', 'numbers']);
  assert.equal(n.body.suggestions[0].text, 'Keep intros short');
  const l = await run('POST', ['api', 'channels', 'c', 'youtube', 'lesson'], {text: 'Keep intros short', slug: 'tides'});
  assert.equal(l.body.file, join('lessons', 'youtube.md'));
  assert.match(readFileSync(join(dir, 'lessons/youtube.md'), 'utf8'), /\(tides\): Keep intros short/);
});

test('studio routes: redraft a reply with the owner\'s guidance; edit a posted reply with comments.update', async () => {
  process.env.VP_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'vp-rt-'));
  const dir = mkdtempSync(join(tmpdir(), 'vp-studio-yt-'));
  const ch = Channel.parse({version: 1, name: 'T', languages: ['en'], paths: {videos: 'videos', out: 'out', ledger: 'l', lessons: 'l', performance: 'perf'}});
  const puts: any[] = [];
  const f = (async (u: any, init: any = {}) => {
    const url = new URL(String(u));
    if (url.pathname === '/youtube/v3/comments' && init.method === 'PUT') { const b = JSON.parse(String(init.body)); puts.push(b); return new Response(JSON.stringify({id: b.id, snippet: b.snippet}), {status: 200}); }
    return new Response(JSON.stringify({error: {message: 'no route'}}), {status: 404});
  }) as typeof fetch;
  const prompts: string[] = [];
  const sent: {code: number; body: any}[] = [];
  const routes = youtubeRoutes({HttpError: Http as any, send: (_r, code, body) => { sent.push({code, body}); }, readBody: async (req) => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; },
    claude: async (_root: string, p: string) => { prompts.push(p); return '"Warmer reply"'; }, startJob: () => ({}), api: () => new YouTubeApi(f, async () => 't', 0, (m) => spend('t', m))});
  mkdirSync(join(process.env.VP_CONFIG_DIR, 'tokens'), {recursive: true});
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'client_secret.json'), JSON.stringify({installed: {client_id: 'x.apps.googleusercontent.com'}}));
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'tokens', 't.json'), JSON.stringify({accessToken: 'a', expiresAt: 0, scopes: []}));
  const run = async (method: string, parts: string[], body?: unknown) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as any; req.method = method; req.headers = {};
    try { assert.ok(await routes.channel(req, {} as any, new URL('http://x/'), parts, dir, ch)); return sent.at(-1)!; }
    catch (e) { return {code: (e as Http).code, body: {error: (e as Error).message}}; }
  };
  // A published video and its Short: a comment on the Short gets the full video's real link.
  const pub = join(dir, 'videos/tides/publish'); mkdirSync(pub, {recursive: true});
  const up = (videoId: string, privacy: 'private' | 'unlisted', publishAt?: string) => ({version: 1 as const, uploads: {en: {sha256: 'x', file: 'f', bytes: 1, videoId, privacy, ...(publishAt ? {publishAt} : {}), captions: {}, playlists: {}}}, previous: []});
  writeRecord(join(pub, 'youtube.json'), up('fullVideo01', 'private', '2026-01-01T00:00:00Z'));
  writeRecord(join(pub, 'youtube-short-1.json'), up('theShort001', 'private', '2026-01-02T00:00:00Z'));
  const full = await run('POST', ['api', 'channels', 'c', 'youtube', 'comments', 'draft'], {text: 'gpus', videoId: 'theShort001', previous: 'Thanks!', change: 'add the full video link at the end'});
  assert.equal(full.code, 200, JSON.stringify(full.body));
  assert.match(prompts.at(-1)!, /This is a Short\. The full video: .* https:\/\/www\.youtube\.com\/watch\?v=fullVideo01/);
  assert.match(prompts.at(-1)!, /never invent facts or links/);
  const red = await run('POST', ['api', 'channels', 'c', 'youtube', 'comments', 'draft'], {text: 'Part 2?', author: 'A', previous: 'Thanks!', change: 'warmer'});
  assert.equal(red.body.text, 'Warmer reply');
  assert.match(prompts.at(-1)!, /Current draft:\nThanks!/);
  assert.match(prompts.at(-1)!, /What the owner wants changed: warmer/);
  const ed = await run('PUT', ['api', 'channels', 'c', 'youtube', 'comments', 'UgxReply0000001'], {text: 'Fixed typo'});
  assert.equal(ed.code, 200, JSON.stringify(ed.body));
  assert.equal(ed.body.text, 'Fixed typo');
  assert.deepEqual(puts, [{id: 'UgxReply0000001', snippet: {textOriginal: 'Fixed typo'}}]);
  assert.equal((await run('PUT', ['api', 'channels', 'c', 'youtube', 'comments', 'UgxReply0000001'], {text: ''})).code, 400);
  assert.equal(readQuota('t').calls?.['comments.update'], 1);
});

test('studio routes: Shorts without their full-video link are listed with the planned description, changed only on confirm', async () => {
  process.env.VP_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'vp-rt-'));
  const dir = mkdtempSync(join(tmpdir(), 'vp-studio-yt-'));
  const ch = Channel.parse({version: 1, name: 'T', languages: ['en'], paths: {videos: 'videos', out: 'out', ledger: 'l', lessons: 'l', performance: 'perf'}});
  const pub = join(dir, 'videos/tides/publish'); mkdirSync(pub, {recursive: true});
  const up = (videoId: string) => ({version: 1 as const, uploads: {en: {sha256: 'x', file: 'f', bytes: 1, videoId, privacy: 'private' as const, captions: {}, playlists: {}}}, previous: []});
  writeRecord(join(pub, 'youtube.json'), up('fullVideo01'));
  writeRecord(join(pub, 'youtube-short-1.json'), up('shortOne001'));
  writeRecord(join(pub, 'youtube-short-2.json'), up('shortTwo002'));
  const vids = [{...raw(), id: 'fullVideo01'}, {...raw(), id: 'shortOne001', snippet: {...raw().snippet, description: 'Intro.\n\n#Shorts'}},
    {...raw(), id: 'shortTwo002', snippet: {...raw().snippet, description: 'Watch https://youtu.be/fullVideo01\n#Shorts'}}];
  const yt = fakeYouTube({videos: vids});
  const puts: any[] = [];
  const f = (async (u: any, init: any = {}) => {
    const url = new URL(String(u));
    if (url.pathname === '/youtube/v3/videos' && init.method === 'PUT') { const b = JSON.parse(String(init.body)); puts.push(b); return new Response(JSON.stringify(b), {status: 200}); }
    return yt.f(u, init);
  }) as typeof fetch;
  const sent: {code: number; body: any}[] = [];
  const routes = youtubeRoutes({HttpError: Http as any, send: (_r, code, body) => { sent.push({code, body}); }, readBody: async (req) => { let s = ''; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; },
    claude: async () => '', startJob: () => ({}), api: () => new YouTubeApi(f, async () => 't', 0, (m) => spend('t', m))});
  mkdirSync(join(process.env.VP_CONFIG_DIR, 'tokens'), {recursive: true});
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'client_secret.json'), JSON.stringify({installed: {client_id: 'x.apps.googleusercontent.com'}}));
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'tokens', 't.json'), JSON.stringify({accessToken: 'a', expiresAt: 0, scopes: []}));
  const run = async (method: string, body?: unknown) => {
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as any; req.method = method; req.headers = {};
    try { assert.ok(await routes.channel(req, {} as any, new URL('http://x/'), ['api', 'channels', 'c', 'youtube', 'shorts-links'], dir, ch)); return sent.at(-1)!; }
    catch (e) { return {code: (e as Http).code, body: {error: (e as Error).message}}; }
  };
  const list = await run('GET');
  assert.equal(list.code, 200, JSON.stringify(list.body));
  const by = Object.fromEntries(list.body.items.map((i: any) => [i.videoId, i]));
  assert.equal(by.shortOne001.state, 'missing');
  assert.equal(by.shortOne001.planned, 'Full video: https://www.youtube.com/watch?v=fullVideo01\n\nIntro.\n\n#Shorts');
  assert.equal(by.shortTwo002.state, 'linked', 'a youtu.be link counts');
  assert.match(by.shortOne001.related, /studio\.youtube\.com\/video\/shortOne001\/edit/);
  assert.equal(puts.length, 0, 'listing changes nothing');
  assert.equal((await run('POST', {ids: ['shortOne001']})).code, 400, 'needs confirm');
  const done = await run('POST', {ids: ['shortOne001', 'shortTwo002'], confirm: 'yes'});
  assert.deepEqual(done.body.done, ['shortOne001']);
  assert.deepEqual(done.body.failed, []);
  assert.equal(puts.length, 1);
  assert.match(puts[0].snippet.description, /^Full video: https:\/\/www\.youtube\.com\/watch\?v=fullVideo01\n\nIntro\./);
  assert.equal(puts[0].snippet.title, 'Old title', 'the rest of the snippet is kept');
});
