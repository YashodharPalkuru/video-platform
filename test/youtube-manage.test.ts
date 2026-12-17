// YouTube after the upload: videos.update bodies, schedules, chapters, releases, reach, comments, quota, and the
// studio routes against a scripted YouTube (no network).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {Channel} from '../src/schema/channel';
import {addReach, chapterBlock, differences, liveOf, needsReply, reachOf, scheduleProblem, staggerTimes, threadOf, tidyChapters, todoFor, updateBody, withChapters} from '../src/youtube/manage';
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
