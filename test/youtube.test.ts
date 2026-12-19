// vp publish / analytics / youtube login: pack parsing, plan gates, upload against a fake YouTube, OAuth, analytics maths.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {request} from 'node:http';
import {Channel} from '../src/schema/channel';
import {parsePack} from '../src/youtube/pack';
import {metadataProblems, tagCost, categoryId} from '../src/youtube/limits';
import {buildPublishPlan} from '../src/youtube/plan';
import {createSeries, savePlaylist, setVideoSeries} from '../src/series/series';
import {executePlan} from '../src/youtube/publish';
import {readRecord, writeRecord} from '../src/youtube/record';
import {YouTubeApi, CHUNK} from '../src/youtube/api';
import * as auth from '../src/youtube/auth';
import {fetchVideoAnalytics, findDips, isoSeconds, parseCsv, scenesFromPlan, signals, upsertHistory, watchAt} from '../src/youtube/analytics';
import {fakeYouTube} from './youtube-fake';

const DESC = 'Why the sea rises twice a day.\nThe moon pulls both sides.\n\n0:00 Intro\n0:15 Two bulges\n0:40 The twist\n\n#tides #science #howitworks';
const pack = (settings = 'madeForKids: false\ncontainsSyntheticMedia: false') => `# Publish pack: Tides\n\n## Title\n\`\`\`\nWhy the sea rises twice a day\n\`\`\`\n\n## Description (1,000 chars)\n\`\`\`\n${DESC}\n\`\`\`\n\n## Tags\n\`\`\`\ntides, how tides work, moon\n\`\`\`\n3 tags\n\n## Settings\nNotes for Studio.\n\`\`\`yaml\n${settings}\n\`\`\`\n\n## Pinned comment\ntext\n`;

/** A channel folder with a finished video: pack, mastered render, standard result, captions, thumbnail. */
const channelDir = (o: {pack?: string; renderOk?: boolean; videoBytes?: number; yaml?: Record<string, unknown>} = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-yt-'));
  const pub = join(dir, 'videos/tides/publish'); const out = join(dir, 'out/tides/en');
  mkdirSync(pub, {recursive: true}); mkdirSync(out, {recursive: true});
  writeFileSync(join(pub, 'pack.md'), o.pack ?? pack());
  writeFileSync(join(pub, 'thumbnail.png'), Buffer.from('png'));
  writeFileSync(join(out, 'tides-en.master.mp4'), Buffer.alloc(o.videoBytes ?? 1000, 7));
  writeFileSync(join(out, 'tides-en.srt'), '1\n00:00:00,000 --> 00:00:01,000\nHi\n');
  writeFileSync(join(out, 'render.json'), JSON.stringify({ok: o.renderOk ?? true, fails: o.renderOk === false ? ['gap 4s > 2.8s'] : []}));
  const ch = Channel.parse({version: 1, name: 'T', languages: ['en', 'hi'], ...o.yaml,
    paths: {videos: join(dir, 'videos'), out: join(dir, 'out'), ledger: 'l', lessons: 'lessons', performance: join(dir, 'performance')}});
  return {dir, ch};
};

test('pack: title, description, tags and the Settings yaml block', () => {
  const p = parsePack(pack());
  assert.equal(p.title, 'Why the sea rises twice a day');
  assert.equal(p.description, DESC);
  assert.deepEqual(p.tags, ['tides', 'how tides work', 'moon']);
  assert.deepEqual(p.settings, {madeForKids: false, containsSyntheticMedia: false});
  assert.deepEqual(p.problems, []);
  assert.match(parsePack(pack('madeForKids: maybe')).problems.join(), /Settings madeForKids/);
  assert.match(parsePack(pack('privacy: public')).problems.join(), /privacy/, 'public is not a pack option');
  assert.match(parsePack('# empty').problems.join(), /## Title/);
});

test('limits: title, angle brackets, description bytes, tags (API count), chapters', () => {
  assert.deepEqual(metadataProblems({title: 'ok', description: DESC, tags: ['a']}), []);
  assert.equal(tagCost(['a b', 'c']), 3 + 2 + 1 + 1);
  const p = metadataProblems({title: 'x'.repeat(101), description: '<b>\n0:05 a\n0:20 b', tags: ['t'.repeat(101)]}).join('\n');
  for (const re of [/title 101/, /< or >/, /tag over 100/, /first chapter must be 0:00/, /at least 3 chapters/]) assert.match(p, re);
  assert.match(metadataProblems({title: 'a', description: 'é'.repeat(2501), tags: []}).join(), /5002 bytes/);
  assert.equal(categoryId('Science & Technology'), '28');
  assert.equal(categoryId('27'), '27');
});

test('plan: a finished video has no blockers, uploads private, sets every field explicitly', () => {
  const {ch} = channelDir();
  const p = buildPublishPlan(ch, 'tides');
  assert.deepEqual(p.blockers, []);
  assert.equal(p.video!.status.privacyStatus, 'private', 'never left to the API default (public since 2026-11)');
  assert.equal(p.video!.status.selfDeclaredMadeForKids, false);
  assert.equal(p.video!.status.containsSyntheticMedia, false);
  assert.equal(p.video!.snippet.categoryId, '28');
  assert.match(p.files.video!, /master\.mp4$/);
  assert.deepEqual(p.steps.map((s) => [s.id, !!s.skip]), [['upload', false], ['thumbnail', false], ['captions', false], ['playlist', true]]);
  assert.deepEqual(p.quota, {units: 450, uploads: 1});
  assert.equal(buildPublishPlan(ch, 'tides', {privacy: 'unlisted'}).video!.status.privacyStatus, 'unlisted');
});

test('plan: an episode of a series goes to the series playlist, over the channel default', () => {
  const {dir, ch} = channelDir({yaml: {youtube: {defaults: {playlists: {'*': 'PLchanneldefault1'}}}}});
  assert.equal(buildPublishPlan(ch, 'tides', {root: dir}).playlist, 'PLchanneldefault1');
  const s = createSeries(dir, {title: 'Sea and sky'});
  setVideoSeries(join(dir, 'videos/tides'), s.id, 1);
  const p = buildPublishPlan(ch, 'tides', {root: dir});
  assert.equal(p.playlist, 'PLchanneldefault1');
  assert.match(p.warnings.join('\n'), /series "Sea and sky" has no playlist for en yet: vp series playlist sea-and-sky --create/);
  savePlaylist(dir, s.id, 'en', 'PLseriesplaylist1');
  assert.equal(buildPublishPlan(ch, 'tides', {root: dir}).playlist, 'PLseriesplaylist1');
  assert.equal(buildPublishPlan(ch, 'tides', {root: dir, lang: 'hi'}).playlist, 'PLchanneldefault1');
});

test('plan: a Short has its own title and record, no chapters, captions or thumbnail', () => {
  const {ch} = channelDir();
  const long = buildPublishPlan(ch, 'tides');
  const p = buildPublishPlan(ch, 'tides', {short: {id: '2', title: 'Why the sea bulges'}, video: long.files.video!});
  assert.deepEqual(p.blockers, []);
  assert.equal(p.video!.snippet.title, 'Why the sea bulges #Shorts');
  assert.doesNotMatch(p.video!.snippet.description, /^\d{1,2}:\d{2}\s/m, 'no chapters');
  assert.match(p.video!.snippet.description, /#Shorts$/);
  assert.match(p.files.record, /youtube-short-2\.json$/, "the long video's youtube.json is not touched");
  assert.notEqual(p.files.record, long.files.record);
  assert.deepEqual(p.steps.map((s) => [s.id, !!s.skip]), [['upload', false], ['thumbnail', true], ['captions', true], ['playlist', true]]);
});

test('plan: a Short links to its full video once the video is on YouTube, and says when that link is not live yet', () => {
  const {ch} = channelDir();
  const long = buildPublishPlan(ch, 'tides');
  const none = buildPublishPlan(ch, 'tides', {short: {id: '2', title: 'Bulge'}, video: long.files.video!});
  assert.doesNotMatch(none.video!.snippet.description, /Full video/);
  assert.match(none.warnings.join('\n'), /full video is not on YouTube yet/);
  writeRecord(long.files.record, {version: 1, uploads: {en: {sha256: 'x', file: 'f', bytes: 1, videoId: 'fullVid0001', privacy: 'private', publishAt: '2099-01-01T00:00:00Z', captions: {}, playlists: {}}}, previous: []});
  const p = buildPublishPlan(ch, 'tides', {short: {id: '2', title: 'Bulge'}, video: long.files.video!, publishAt: '2098-06-01T00:00:00Z'});
  assert.match(p.video!.snippet.description, /^Full video: https:\/\/www\.youtube\.com\/watch\?v=fullVid0001\n\n/);
  assert.match(p.video!.snippet.description, /#Shorts$/);
  assert.match(p.warnings.join('\n'), /not public until 2099-01-01.*"unavailable"/);
  assert.match(p.warnings.join('\n'), /Related video/);
  const later = buildPublishPlan(ch, 'tides', {short: {id: '2', title: 'Bulge'}, video: long.files.video!, publishAt: '2099-02-01T00:00:00Z'});
  assert.doesNotMatch(later.warnings.join('\n'), /unavailable/, 'the Short goes out after the full video');
});

test('plan: undecided made-for-kids / AI use, a failed standard, gates and bad schedules block', () => {
  const {ch} = channelDir({pack: pack('category: Education'), renderOk: false});
  const b = buildPublishPlan(ch, 'tides', {gates: ['fact check: X']}).blockers.join('\n');
  for (const re of [/made for kids not decided/, /AI use .* not decided/, /visual standard: gap 4s/, /fact check: X/]) assert.match(b, re);
  const {ch: ch2} = channelDir({yaml: {youtube: {defaults: {madeForKids: false, containsSyntheticMedia: true}}}, pack: pack('category: Education')});
  const p2 = buildPublishPlan(ch2, 'tides');
  assert.deepEqual(p2.blockers, [], 'channel defaults decide it');
  assert.equal(p2.video!.snippet.categoryId, '27');
  const now = new Date('2026-12-12T00:00:00Z');
  assert.match(buildPublishPlan(ch2, 'tides', {publishAt: '2026-12-20T10:00', now}).blockers.join(), /ISO time with a zone/);
  assert.match(buildPublishPlan(ch2, 'tides', {publishAt: '2026-12-12T00:05:00Z', now}).blockers.join(), /15 minutes ahead/);
  const s = buildPublishPlan(ch2, 'tides', {publishAt: '2026-12-20T10:00:00+05:30', now});
  assert.deepEqual(s.blockers, []);
  assert.equal(s.video!.status.privacyStatus, 'private');
  assert.equal(s.video!.status.publishAt, '2026-12-20T04:30:00.000Z');
  assert.match(buildPublishPlan(ch2, 'tides', {lang: 'hi'}).blockers.join(), /pack\.hi\.md/);
});

test('publish: resumable upload in chunks, then thumbnail, captions, playlist; a re-run does nothing', async () => {
  const {ch} = channelDir({videoBytes: CHUNK + 1234, yaml: {youtube: {channelId: 'UCaaaaaaaaaaaaaaaaaaaaaa', defaults: {playlists: {'*': 'PL1'}}}}});
  const yt = fakeYouTube();
  const api = new YouTubeApi(yt.f, async () => 'tok');
  const plan = buildPublishPlan(ch, 'tides');
  const res = await executePlan(plan, api, ch);
  assert.equal(res.videoId, 'vid123');
  assert.deepEqual(res.done, ['upload', 'thumbnail', 'captions', 'playlist']);
  const init = yt.calls.find((c) => c.method === 'POST' && c.url.pathname === '/upload/youtube/v3/videos')!;
  const meta = JSON.parse(init.body!.toString());
  assert.equal(meta.status.privacyStatus, 'private');
  assert.equal(meta.status.selfDeclaredMadeForKids, false);
  assert.equal(init.url.searchParams.get('notifySubscribers'), 'false');
  assert.equal(init.headers.authorization, 'Bearer tok');
  assert.equal(yt.calls.filter((c) => c.url.pathname === '/upload/session/abc' && !c.headers['content-range'].startsWith('bytes */')).length, 2, 'two chunks');
  assert.match(yt.calls.find((c) => c.url.pathname === '/upload/youtube/v3/captions')!.body!.toString(), /"language":"en"[\s\S]*00:00:00,000/);
  const rec = readRecord(plan.files.record).uploads.en;
  assert.equal(rec.videoId, 'vid123'); assert.equal(rec.session, undefined); assert.equal(rec.captions.en.id, 'cap1'); assert.equal(rec.playlists.PL1.itemId, 'pli1');
  const again = buildPublishPlan(ch, 'tides');
  assert.ok(again.steps.every((s) => s.skip), JSON.stringify(again.steps));
  assert.deepEqual(again.quota, {units: 0, uploads: 0});
  const n = yt.calls.length;
  assert.deepEqual((await executePlan(again, api, ch)).done, []);
  assert.equal(yt.calls.length, n + 1, 'only the account check');
});

test('publish: wrong account stops before any upload; a failed step keeps the video and the re-run does only that step', async () => {
  const {ch} = channelDir({yaml: {youtube: {channelId: 'UCbbbbbbbbbbbbbbbbbbbbbb'}}});
  const wrong = fakeYouTube();
  await assert.rejects(executePlan(buildPublishPlan(ch, 'tides'), new YouTubeApi(wrong.f, async () => 't'), ch), /youtube.channelId is UCbbb/);
  assert.equal(wrong.calls.filter((c) => c.method !== 'GET').length, 0);

  const {ch: ch2} = channelDir();
  const yt = fakeYouTube({fail: {'POST /upload/youtube/v3/thumbnails/set': 1}});
  const api = new YouTubeApi(yt.f, async () => 't');
  await assert.rejects(executePlan(buildPublishPlan(ch2, 'tides'), api, ch2), /thumbnail failed after the upload \(video vid123 is safe/);
  const plan = buildPublishPlan(ch2, 'tides');
  assert.deepEqual(plan.steps.filter((s) => !s.skip).map((s) => s.id), ['thumbnail', 'captions']);
  assert.deepEqual((await executePlan(plan, api, ch2)).done, ['thumbnail', 'captions']);
  assert.equal(yt.calls.filter((c) => c.method === 'POST' && c.url.pathname === '/upload/youtube/v3/videos').length, 1, 'uploaded once');
});

test('publish: an interrupted upload resumes from the byte YouTube has; a different file is refused', async () => {
  const {ch} = channelDir({videoBytes: CHUNK * 2 + 10});
  const yt = fakeYouTube({fail: {'PUT /upload/session/abc': 0}});
  const api = new YouTubeApi(yt.f, async () => 't');
  const plan = buildPublishPlan(ch, 'tides');
  // Simulate a crash after the session started and one chunk arrived.

  const total = statSync(plan.files.video!).size;
  writeRecord(plan.files.record, {version: 1, uploads: {en: {sha256: plan.sha256.video!, file: plan.files.video!, bytes: total, session: 'https://www.googleapis.com/upload/session/abc', sessionStartedAt: new Date().toISOString(), privacy: 'private', captions: {}, playlists: {}}}, previous: []});
  yt.setReceived(CHUNK, total);
  const res = await executePlan(buildPublishPlan(ch, 'tides'), api, ch);
  assert.equal(res.videoId, 'vid123');
  assert.equal(yt.calls.filter((c) => c.method === 'POST' && c.url.pathname === '/upload/youtube/v3/videos').length, 0, 'no new session');
  const chunks = yt.calls.filter((c) => c.url.pathname === '/upload/session/abc' && !c.headers['content-range'].startsWith('bytes */'));
  assert.equal(chunks[0].headers['content-range'], `bytes ${CHUNK}-${2 * CHUNK - 1}/${total}`);
  writeFileSync(plan.files.video!, Buffer.alloc(50, 1));
  assert.match(buildPublishPlan(ch, 'tides').blockers.join(), /different file.*--new-upload/);
  assert.deepEqual(buildPublishPlan(ch, 'tides', {newUpload: true}).blockers, []);
});

test('auth: consent URL uses PKCE + offline; tokens saved 0600 and refreshed before expiry; scopes imply', async () => {
  process.env.VP_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'vp-cfg-'));
  const c = {clientId: 'cid.apps.googleusercontent.com', clientSecret: 's'};
  const u = new URL(auth.authorizeUrl(c, {redirectUri: 'http://127.0.0.1:5/callback', scopes: auth.SCOPES.publish, state: 'st', challenge: 'ch'}));
  for (const [k, v] of [['access_type', 'offline'], ['code_challenge_method', 'S256'], ['state', 'st'], ['scope', 'https://www.googleapis.com/auth/youtube.force-ssl']]) assert.equal(u.searchParams.get(k), v);
  const yt = fakeYouTube();
  auth.saveToken('chan', {accessToken: 'old', refreshToken: 'r', expiresAt: Date.now() + 10_000, scopes: [...auth.SCOPES.publish]});
  if (process.platform !== 'win32') assert.equal(statSync(auth.tokenFile('chan')).mode & 0o777, 0o600); // Windows: no POSIX modes (the file sits in the user's profile)
  assert.equal(await auth.tokenSource(yt.f, c, 'chan', 'publish')(), 'fresh-token');
  assert.equal(auth.loadToken('chan')!.accessToken, 'fresh-token');
  await assert.rejects(auth.tokenSource(yt.f, c, 'chan', 'analytics')(), /lacks the analytics scopes/);
  await assert.rejects(auth.tokenSource(yt.f, c, 'nobody', 'publish')(), /not signed in/);
  assert.ok(auth.hasScopes(auth.loadToken('chan')!, ['https://www.googleapis.com/auth/youtube.readonly']));
  assert.throws(() => auth.tokenFile('../x'), /bad account/);
  writeFileSync(join(process.env.VP_CONFIG_DIR, 'client_secret.json'), JSON.stringify({installed: {client_id: 'x', client_secret: 'y'}}));
  assert.deepEqual(auth.loadClient(), {clientId: 'x', clientSecret: 'y'});
});

test('auth: loopback login takes the redirect, checks state, exchanges the code with the PKCE verifier', async () => {
  const yt = fakeYouTube();
  const hit = (url: string) => new Promise<string>((ok) => request(url, (r) => { let s = ''; r.on('data', (d) => (s += d)); r.on('end', () => ok(s)); }).end());
  const t = await auth.loopbackLogin(yt.f, {clientId: 'cid'}, auth.SCOPES.publish, (url) => {
    const q = new URL(url).searchParams;
    void hit(`${q.get('redirect_uri')}?code=abc&state=${q.get('state')}`);
  });
  assert.equal(t.refreshToken, 'refresh-1');
  const body = new URLSearchParams(yt.calls.find((c) => c.url.pathname === '/token')!.body!.toString());
  assert.equal(body.get('code'), 'abc'); assert.ok((body.get('code_verifier') ?? '').length >= 43);
  await assert.rejects(auth.loopbackLogin(yt.f, {clientId: 'cid'}, auth.SCOPES.publish, (url) => {
    void hit(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=forged`);
  }), /state mismatch/);
});

test('analytics: pulls metrics, retention, traffic; finds drops and maps them to scenes; history keeps other cells', async () => {
  const pub = '2026-11-01T12:00:00Z';
  const yt = fakeYouTube({
    videos: [{id: 'vid123', snippet: {title: 'Tides', publishedAt: pub}, contentDetails: {duration: 'PT2M'}, statistics: {viewCount: '900', likeCount: '40'}, status: {privacyStatus: 'public'}}],
    analytics: (q) => {
      const dims = q.get('dimensions');
      if (dims === 'elapsedVideoTimeRatio') {
        // 100 points over 120 s: flat 0.9 to 0:36, a 12-point drop by 0:48, then flat.
        const rows = Array.from({length: 100}, (_, i) => { const r = (i + 1) / 100; const t = r * 120; return [r, t < 36 ? 0.9 : t < 48 ? 0.9 - ((t - 36) / 12) * 0.12 : 0.78, 1.1]; });
        return {columnHeaders: [{name: 'elapsedVideoTimeRatio'}, {name: 'audienceWatchRatio'}, {name: 'relativeRetentionPerformance'}], rows};
      }
      if (dims === 'insightTrafficSourceType') return {columnHeaders: [{name: 'insightTrafficSourceType'}, {name: 'views'}, {name: 'estimatedMinutesWatched'}], rows: [['YT_SEARCH', 500, 700], ['SUGGESTED', 300, 400]]};
      const m = q.get('metrics')!.split(',');
      return {columnHeaders: m.map((name) => ({name})), rows: [m.map((x) => (x === 'views' ? (q.get('endDate') === '2026-11-07' ? 600 : 900) : x === 'subscribersLost' ? 1 : 10))]};
    },
  });
  const a = await fetchVideoAnalytics(new YouTubeApi(yt.f, async () => 't'), 'vid123', new Date('2026-12-01T12:00:00Z'));
  assert.equal(a.day, 30); assert.equal(a.durationS, 120);
  assert.equal(a.windows.d7!.views, 600); assert.equal(a.windows.d28!.views, 900);
  const scenes = scenesFromPlan({fps: 30, scenes: [{id: 'hook', from: 0, durationInFrames: 900, words: [{text: 'Your'}, {text: 'phone'}]}, {id: 'bulges', from: 900, durationInFrames: 2700, words: [{text: 'Two'}, {text: 'bulges'}]}]});
  const sig = signals(a, scenes);
  assert.equal(sig.ret30, 90);
  assert.equal(sig.dips.length, 1);
  assert.equal(sig.dips[0].scene, 'bulges'); assert.equal(sig.dips[0].narration, 'Two bulges');
  assert.ok(sig.dips[0].drop >= 10, String(sig.dips[0].drop));
  assert.equal(sig.topSource, 'YT_SEARCH'); assert.equal(sig.confidence, 'medium');
  const csv = upsertHistory('slug,publish_date,notes,custom\nold,2026-01-01,"keep, me",x\ntides,,my note,y\n', 'tides', 'en', a, sig);
  const rows = parseCsv(csv);
  const h = rows[0]; const tides = rows.find((r) => r[0] === 'tides')!;
  assert.equal(tides[h.indexOf('notes')], 'my note'); assert.equal(tides[h.indexOf('custom')], 'y');
  assert.equal(tides[h.indexOf('views_7d')], '600'); assert.equal(tides[h.indexOf('ret_30s')], '90'); assert.equal(tides[h.indexOf('lang')], 'en');
  assert.equal(rows.find((r) => r[0] === 'old')![h.indexOf('notes')], 'keep, me');
  assert.equal(parseCsv(upsertHistory(csv, 'tides', 'en', a, sig)).length, 3, 'idempotent');
});

test('analytics helpers: ISO durations, interpolation, no dips before 0:30', () => {
  assert.equal(isoSeconds('PT1H2M3S'), 3723); assert.equal(isoSeconds('PT45S'), 45); assert.equal(isoSeconds('P1DT1S'), 86401);
  const r = [{ratio: 0.1, t: 10, watch: 1, relative: null}, {ratio: 0.2, t: 20, watch: 0.5, relative: null}];
  assert.equal(watchAt(r, 15), 0.75);
  assert.deepEqual(findDips(r), []);
});

test('publish: a 503 mid-upload backs off, asks YouTube where it stands and carries on', async () => {
  const {ch} = channelDir({videoBytes: CHUNK * 2 + 5});
  const yt = fakeYouTube({fail503: {'PUT /upload/session/abc': 1}});
  const res = await executePlan(buildPublishPlan(ch, 'tides'), new YouTubeApi(yt.f, async () => 't', 0), ch);
  assert.equal(res.videoId, 'vid123');
  assert.equal(yt.state().received, CHUNK * 2 + 5);
});
