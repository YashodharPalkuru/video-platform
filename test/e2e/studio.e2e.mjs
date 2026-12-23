/**
 * End-to-end tests for `vp studio` (cli/studio/ + studio-ui): the HTTP contract (src/studio/api-types.ts) and the
 * app in a real browser (Playwright + Chromium), against a fresh copy of a finished test channel.
 *
 *   node --test test/e2e/studio.e2e.mjs
 *
 * Nothing here spends money or plan quota: Claude is a stand-in (test/e2e/fake-claude.mjs via STUDIO_CLAUDE_BIN),
 * the paid voice and every upload are never started (the browser aborts those requests as a second guard, and the
 * server runs without voice keys), and the only tools run are free ones (draft build, publish dry run, QA, sheet).
 * Tests named "[BUG-NN]" assert the documented behaviour and are marked `todo` while that bug is open
 * (docs/qa/bugs.md): they run and report, but do not fail the suite.
 *
 * Environment:
 *   VP_E2E_CHANNEL     the channel to copy (default: the QA scratch copy of engineering-explained, see README.md)
 *   PLAYWRIGHT_MODULE  path to a playwright package if `playwright` does not resolve from here
 *   QA_SCREENSHOTS=1   also save the key screens to docs/qa/screenshots/
 */
import {after, before, describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawn, spawnSync} from 'node:child_process';
import {cpSync, existsSync, realpathSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync, readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse as parseYaml} from 'yaml';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const VP = join(REPO, 'cli', 'vp.mjs');
const FAKE_CLAUDE = join(HERE, 'fake-claude.mjs');
const FAKE_CODEX = join(HERE, 'fake-codex.mjs');
const FAKE_WHISPER = join(HERE, 'fake-whisper.mjs');
const SOURCE = process.env.VP_E2E_CHANNEL ?? '/private/tmp/claude-501/s/686930995136/scratchpad/ws/engineering-explained';
const SHOTS = process.env.QA_SCREENSHOTS === '1' ? join(REPO, 'docs', 'qa', 'screenshots') : null;
const CH = 'engineering-explained';
const SLUG = 'turbine-blades';
const FAKE_KEY = 'test-not-real-e2e-7f3a';

// ---------- Playwright ----------
const require = createRequire(import.meta.url);
const loadPlaywright = () => {
  const tries = [process.env.PLAYWRIGHT_MODULE, 'playwright', 'playwright-core', '@playwright/test',
    join(REPO, '..', 'ds-motion', 'node_modules', 'playwright'), join(REPO, '..', 'design-studio', 'node_modules', 'playwright')].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch { /* next */ } }
  return null;
};
const pw = loadPlaywright();
const launch = async () => {
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
  try { return await pw.chromium.launch({args}); } catch { return pw.chromium.launch({channel: 'chrome', args}); }
};

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (what, fn, ms = 30000, every = 200) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } await sleep(every); }
  throw new Error(`timed out waiting for ${what} (last: ${last instanceof Error ? last.message : JSON.stringify(last)?.slice(0, 200)})`);
};

/** Start `vp studio` on a free port. */
const startStudio = async (workspace, env = {}) => {
  const p = spawn(process.execPath, [VP, 'studio', '--workspace', workspace, '--port', '0'], {cwd: REPO, env: {...process.env, ...env}, stdio: ['ignore', 'pipe', 'pipe']});
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  p.stderr.on('data', (b) => { out += b; });
  const port = await waitFor('the studio to listen', () => /vp studio: http:\/\/localhost:(\d+)/.exec(out)?.[1], 60000);
  const url = `http://127.0.0.1:${port}`;
  const stop = async () => { if (p.exitCode === null) { p.kill('SIGTERM'); await waitFor('studio exit', () => p.exitCode !== null || p.signalCode !== null, 10000).catch(() => p.kill('SIGKILL')); } };
  return {url, proc: p, log: () => out, stop};
};

const mkApi = (base) => async (method, path, body, {header = true, raw = false} = {}) => {
  const headers = {};
  if (header) headers['x-vp-studio'] = '1';
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + path, {method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)});
  if (raw) return r;
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = undefined; }
  return {status: r.status, json, text, headers: r.headers};
};

/** The seeded conversation: every block kind, a picked card, an older paid-voice card, a publish card, and a waiting card. */
const seedChat = () => ({version: 2, slug: SLUG, messages: [
  {id: 'y-e2e1', role: 'you', at: '2026-12-14T10:00:00.000Z', text: 'Make a video about turbine blades'},
  {id: 'c-e2e1', role: 'claude', at: '2026-12-14T10:01:00.000Z', status: 'done',
    text: '**Bold words** and a list:\n\n- first item\n- second item\n\n# A heading\n\n[web link](https://example.com) and [file link](file:///etc/passwd) and [js link](javascript:alert(1))\n\n<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>\n\n| a | b |\n|---|---|\n| 1 | 2 |',
    blocks: [
      {kind: 'show', items: [{path: 'images/plane.png', caption: 'shot 1'}, {path: '../../out/turbine-blades/en/turbine-blades-en.mp4', kind: 'video'}]},
      {kind: 'pick', step: 'look', question: 'Which look?', picked: 'b', options: [
        {id: 'a', title: 'Real photo', image: 'images/engine-real.png'},
        {id: 'b', title: 'Real to blueprint', image: 'images/style-bp.png', recommended: true},
        {id: 'c', title: 'Flat diagram', body: 'Simple lines'}]},
    ]},
  {id: 'c-e2e2', role: 'claude', at: '2026-12-14T10:02:00.000Z', status: 'done', text: 'Three voices.',
    blocks: [{kind: 'pick', step: 'voice', question: 'Which voice?', options: [
      {id: 'a', title: 'Brian', audio: 'voice/voice.mp3', voice: 'nPczCjzI2devNBz1zQrb', recommended: true},
      {id: 'b', title: 'George', voice: 'JBFqnCBsd6RMkjVDRZzb'},
      {id: 'c', title: 'Daniel', voice: 'onwK4e9ZLuTAKqWW03F9'}]}]},
  {id: 'c-e2e3', role: 'claude', at: '2026-12-14T10:03:00.000Z', status: 'done', text: 'The publish card.',
    blocks: [{kind: 'publish', title: "Why Don't Jet Engine Turbine Blades Melt?", description: 'Chapters\n0:00 The puzzle', tags: ['jet engine', 'turbine'],
      thumbnails: ['publish/thumb-1.png', 'publish/thumb-2.png'], playlist: 'How things work'}]},
  {id: 'y-e2e2', role: 'you', at: '2026-12-14T10:04:00.000Z', text: 'slower here', about: '0:42'},
  {id: 's-e2e1', role: 'studio', at: '2026-12-14T10:05:00.000Z', text: 'A note from the studio.'},
  {id: 'c-e2e4', role: 'claude', at: '2026-12-14T10:06:00.000Z', status: 'done', text: 'Pick a title.',
    blocks: [{kind: 'pick', step: 'publish', question: 'Which title?', options: [
      {id: 'a', title: 'Title A', body: 'first', note: 'plain'},
      {id: 'b', title: 'Title B', body: 'second', recommended: true},
      {id: 'c', title: 'Title C', body: 'third'}]}]},
]});

const now = new Date();
const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)).toISOString();
const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 12)).toISOString();
const LEDGER = [
  {at: thisMonth, provider: 'anthropic', kind: 'claude', slug: SLUG, apiEquivalentUsd: 0.5, note: 'studio chat'},
  {at: thisMonth, provider: 'anthropic', kind: 'claude', slug: SLUG, apiEquivalentUsd: 0.25, note: 'studio chat'},
  {at: thisMonth, provider: 'chatgpt-plan', kind: 'image', slug: SLUG, usd: 0, seconds: 50},
  {at: thisMonth, provider: 'render', kind: 'render', slug: SLUG, seconds: 120, usd: 0},
  {at: thisMonth, provider: 'elevenlabs', kind: 'voice', slug: SLUG, chars: 1000, usd: 0.3},
  {at: lastMonth, provider: 'elevenlabs', kind: 'voice', slug: SLUG, chars: 1000, usd: 5},
];

/** A fresh, normalised copy of the test channel: known chat, picks, ledger, analytics; no keys, no jobs, no Shorts renders. */
const prepare = (root) => {
  const dst = join(root, 'ws', CH);
  mkdirSync(dirname(dst), {recursive: true});
  cpSync(SOURCE, dst, {recursive: true, filter: (src) => !/(^|[\\/])\.env($|\.)/.test(src.slice(SOURCE.length)) || src.endsWith('.env.example')});
  rmSync(join(dst, '.env'), {force: true});
  for (const d of ['out/studio', `out/${SLUG}/shorts`, `videos/${SLUG}/publish/youtube.json`, `out/${SLUG}/en/${SLUG}-en-draft.mp4`]) rmSync(join(dst, d), {recursive: true, force: true});
  for (const f of readdirSync(join(dst, 'videos'))) if (f !== SLUG) rmSync(join(dst, 'videos', f), {recursive: true, force: true});
  mkdirSync(join(dst, 'out/studio/chat'), {recursive: true});
  writeFileSync(join(dst, 'out/studio/chat', `${SLUG}.json`), JSON.stringify(seedChat(), null, 1));
  writeFileSync(join(dst, 'videos', SLUG, 'picks.json'), JSON.stringify({topic: {title: 'Turbine blades', at: '2026-12-14T10:00:00Z'}, story: {title: 'Puzzle', at: '2026-12-14T10:20:00Z'},
    voice: {title: 'Brian', at: '2026-12-14T11:00:00Z'}, look: {title: 'Real to blueprint', at: '2026-12-14T11:30:00Z'}, review: {title: 'Approve as is', at: '2026-12-14T23:15:22Z'}, audit: {title: 'Skip', skipped: true, at: '2026-12-14T23:16:00Z'}, images: {title: 'All images approved', at: '2026-12-14T12:00:00Z'}}, null, 2));
  writeFileSync(join(dst, 'ledger/voice-credits.jsonl'), LEDGER.map((e) => JSON.stringify(e)).join('\n') + '\n');
  writeFileSync(join(dst, 'performance/history.csv'), 'slug,publish_date,format,length_s,topic_type,views_7d,views_28d,impressions_7d,ctr_7d,ret_30s,avd_s,avg_pct,rel_retention,subs_7d,top_traffic_source,thumbnail_variant,notes,lang\n' +
    `${SLUG},2026-12-01,long,80,how,5000,12345,1,1,1,1,41,1,1,search,a,,en\n`);
  // Shorts: one cut has a file (its Upload button must exist and ask first), the others are not cut yet.
  mkdirSync(join(dst, 'out', SLUG, 'shorts'), {recursive: true});
  cpSync(join(dst, 'out', SLUG, 'en', `${SLUG}-en.srt`), join(dst, 'out', SLUG, 'shorts', `${SLUG}-short-2.mp4`));
  // A music library with one noted track, picked as this video's soundtrack before it was built.
  mkdirSync(join(dst, 'music'), {recursive: true});
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=4', join(dst, 'music', 'calm.wav')]);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', join(dst, 'music', 'unknown.wav')]);
  writeFileSync(join(dst, 'music', 'library.json'), JSON.stringify({tracks: [{file: 'calm.wav', title: 'Calm sine', source: 'YouTube Audio Library', licence: 'YouTube Audio Library, no attribution'}]}));
  writeFileSync(join(dst, 'videos', SLUG, 'music.json'), JSON.stringify({file: 'music/calm.wav', title: 'Calm sine', source: 'YouTube Audio Library', licence: 'YouTube Audio Library, no attribution'}));
  utimesSync(join(dst, 'videos', SLUG, 'music.json'), 1e9, 1e9);
  return dst;
};

// ---------- state shared by the tests ----------
let tmp, chan, A, api, browser, ctx, page, guarded = [], fakeLog;
const B = () => `/api/channels/${CH}`;
const V = () => `${B()}/videos/${SLUG}`;
const video = async () => (await api('GET', V())).json;
const idle = (slug = SLUG) => waitFor(`${slug} to be idle`, async () => { const v = (await api('GET', `${B()}/videos/${slug}`)).json; return v && !v.busy && !v.jobs.some((j) => j.status === 'running' || j.status === 'queued') && v; }, 90000);
const fakeRuns = () => (existsSync(fakeLog) ? readFileSync(fakeLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const shot = async (p, name) => { if (SHOTS) { mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: join(SHOTS, `${name}.png`)}); } };
const newPage = async (viewport = {width: 1440, height: 900}) => {
  const c = await browser.newContext({viewport, deviceScaleFactor: 1, serviceWorkers: 'block'});
  // Second guard (the first is that no test clicks these): never let an upload, a paid voice pick or a panel upload through.
  await c.route('**/api/**', async (route) => {
    const r = route.request();
    const u = r.url();
    const body = r.postData() ?? '';
    const paidPick = /\/pick$/.test(u) && /"message":"c-e2e2"/.test(body);
    if (r.method() === 'POST' && (/\/publish$/.test(u) || /\/tools\/short-upload$/.test(u) || (/panel-action$/.test(u) && /"id":"(upload|upload-short)"/.test(body)) || paidPick)) {
      guarded.push(`${r.method()} ${u} ${body}`);
      return route.abort();
    }
    return route.continue();
  });
  const pg = await c.newPage();
  pg.errors = [];
  pg.on('pageerror', (e) => pg.errors.push(e.message));
  return pg;
};
const overflowX = (p) => p.evaluate(() => {
  const W = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || r.right <= W + 1 || getComputedStyle(el).position === 'fixed') continue;
    let a = el.parentElement, clipped = false;
    while (a) { if (/(auto|scroll|hidden)/.test(getComputedStyle(a).overflowX)) { clipped = true; break; } a = a.parentElement; }
    if (!clipped) bad.push(`${el.tagName.toLowerCase()}.${el.className} right=${Math.round(r.right)}`);
  }
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const rg = document.createRange(); rg.selectNodeContents(n);
    const r = rg.getBoundingClientRect();
    if (r.width && r.right > W + 1 && n.parentElement && !n.parentElement.closest('.sr')) {
      let a = n.parentElement, clipped = false;
      while (a) { if (/(auto|scroll|hidden)/.test(getComputedStyle(a).overflowX)) { clipped = true; break; } a = a.parentElement; }
      if (!clipped) bad.push(`text in ${n.parentElement.tagName.toLowerCase()}.${n.parentElement.className}: "${n.textContent.slice(0, 40)}" right=${Math.round(r.right)}`);
    }
  }
  return {scrollWidth: document.documentElement.scrollWidth, width: W, bad: bad.slice(0, 5)};
});

const skip = !existsSync(SOURCE) ? `test channel not found at ${SOURCE} (set VP_E2E_CHANNEL)` : !pw ? 'playwright not found (set PLAYWRIGHT_MODULE)' : false;

describe('vp studio e2e', {skip}, () => {
  before(async () => {
    tmp = mkdtempSync(join(tmpdir(), 'vp-studio-e2e-'));
    chan = prepare(tmp);
    fakeLog = join(tmp, 'fake-claude.jsonl');
    A = await startStudio(chan, {STUDIO_CLAUDE_BIN: FAKE_CLAUDE, FAKE_CLAUDE_LOG: fakeLog, STUDIO_CODEX_BIN: FAKE_CODEX, STUDIO_AGY_BIN: FAKE_CODEX, FAKE_CODEX_LOG: join(tmp, 'codex.jsonl'), ANTHROPIC_API_KEY: 'sk-should-be-removed', ELEVENLABS_API_KEY: '', STUDIO_CLAUDE_MODEL: '',
      STUDIO_WHISPER_BIN: FAKE_WHISPER, STUDIO_WHISPER_MODEL: FAKE_WHISPER, VP_CONFIG_DIR: join(tmp, 'vp-config')});
    api = mkApi(A.url);
    browser = await launch();
  }, {timeout: 120000});
  after(async () => {
    await browser?.close();
    await A?.stop();
    if (tmp && !process.env.KEEP_E2E) rmSync(tmp, {recursive: true, force: true});
  });

  // ===================================================================== HTTP contract
  describe('API: workspace and video view', () => {
    it('lists the channel and the video, waiting for a pick', async () => {
      const r = await api('GET', '/api/workspace');
      assert.equal(r.status, 200);
      assert.equal(r.json.channels.length, 1);
      const c = r.json.channels[0];
      assert.equal(c.id, CH);
      assert.equal(c.name, 'Engineering explained');
      const v = c.videos.find((x) => x.slug === SLUG);
      assert.ok(v, 'video listed');
      assert.equal(v.waiting, true);
      assert.equal(v.now, 'Publish');
      assert.equal(v.busy, false);
      assert.equal(r.json.claude.available, true);
      assert.match(r.json.claude.version, /Fake/);
    });
    it('video view: rail read from the files matches `vp explainer status --json`', async () => {
      const v = await video();
      assert.equal(v.steps.length, 13);
      const cli = spawnSync(process.execPath, [VP, '--channel', chan, 'explainer', 'status', SLUG, '--json'], {cwd: chan, encoding: 'utf8'});
      assert.equal(cli.status, 0, cli.stderr);
      assert.deepEqual(v.steps.map((s) => [s.id, s.state]), JSON.parse(cli.stdout).map((s) => [s.id, s.state]));
      assert.deepEqual(v.steps.filter((s) => s.state === 'now').map((s) => s.id), ['publish']);
      assert.equal(v.steps.find((s) => s.id === 'shots').detail, '16 shots');
      assert.equal(v.files.folder, `videos/${SLUG}`);
      assert.ok(v.files.video && v.files.sheet && v.files.captions);
      assert.equal(v.shorts.length, 3);
      assert.ok(v.shorts.find((s) => s.id === '2').file, 'short 2 has a file');
      assert.deepEqual(v.panels.map((p) => `${p.ext}/${p.id}`).sort(), ['costs/video-costs', 'qa/qa', 'youtube/publish']);
    });
    it('rail changes when a step file goes away (and comes back)', async () => {
      const f = join(chan, 'videos', SLUG, 'look.json');
      const keep = readFileSync(f);
      rmSync(f);
      try {
        const v = await video();
        assert.equal(v.steps.find((s) => s.id === 'look').state, 'now');
        assert.equal(v.steps.find((s) => s.id === 'publish').state, 'later');
      } finally { writeFileSync(f, keep); }
      assert.equal((await video()).steps.find((s) => s.id === 'look').state, 'done');
    });
    it('an answer left "thinking" by a restart reads as interrupted', async () => {
      const f = join(chan, 'out/studio/chat', 'ghost-thinking.json');
      mkdirSync(join(chan, 'videos', 'ghost-thinking'), {recursive: true});
      writeFileSync(f, JSON.stringify({version: 2, slug: 'ghost-thinking', messages: [{id: 'c-1', role: 'claude', at: new Date().toISOString(), text: '', status: 'thinking'}]}));
      const v = (await api('GET', `${B()}/videos/ghost-thinking`)).json;
      assert.equal(v.chat.messages[0].status, 'failed');
      assert.match(v.chat.messages[0].text, /Interrupted/);
      rmSync(join(chan, 'videos', 'ghost-thinking'), {recursive: true});
      rmSync(f);
    });
  });

  describe('API: errors and security', () => {
    it('bad slug is 400, unknown video / channel / route is 404', async () => {
      assert.equal((await api('GET', `${B()}/videos/Bad_Slug`)).status, 400);
      assert.equal((await api('GET', `${B()}/videos/..%2F..%2Fetc`)).status, 400);
      const r = await api('GET', `${B()}/videos/no-such-video`);
      assert.equal(r.status, 404);
      assert.match(r.json.error, /no video/);
      assert.equal((await api('GET', '/api/channels/nope/settings')).status, 404);
      assert.equal((await api('GET', '/api/nothing-here')).status, 404);
    });
    it('every write without the x-vp-studio header is refused (403)', async () => {
      const writes = [['PUT', `${B()}/instructions`, {text: 'x'}], ['PUT', `${B()}/models`, {}], ['PUT', `${B()}/keys/ELEVENLABS_API_KEY`, {value: 'x'}],
        ['PUT', `${B()}/profile`, {}], ['POST', '/api/channels', {name: 'X'}], ['POST', `${B()}/videos`, {text: 'x'}], ['POST', `${V()}/chat`, {text: 'x'}],
        ['POST', `${V()}/pick`, {message: 'c-e2e4', block: 0, option: 'a'}], ['POST', `${V()}/tools/draft`, {}], ['POST', `${V()}/publish`, {}],
        ['POST', `${V()}/chat/stop`, {}], ['POST', '/api/jobs/x/stop', {}], ['POST', `${B()}/panel-action`, {}], ['POST', `${V()}/panel-action`, {}]];
      for (const [m, p, b] of writes) {
        const r = await api(m, p, b, {header: false});
        assert.equal(r.status, 403, `${m} ${p}`);
      }
      const wrong = await fetch(A.url + `${B()}/instructions`, {method: 'PUT', headers: {'x-vp-studio': '0'}, body: '{"text":"x"}'});
      assert.equal(wrong.status, 403);
      assert.doesNotMatch(readFileSync(join(chan, 'CLAUDE.md'), 'utf8'), /^x\n$/);
    });
    it('file API serves channel files, refuses ../, absolute paths and hidden files (.env)', async () => {
      writeFileSync(join(chan, '.env'), 'SARVAM_API_KEY=secret-e2e\n');
      try {
        for (const p of ['../ws', '../../etc/passwd', '/etc/passwd', '.env', '.env.example', 'videos/../.env', '.git/config', 'videos/.hidden', '']) {
          const r = await api('GET', `${B()}/file?path=${encodeURIComponent(p)}`);
          assert.equal(r.status, 403, `path ${p}`);
          assert.doesNotMatch(r.text, /secret-e2e/);
        }
        const ok = await api('GET', `${B()}/file?path=channel.yaml`);
        assert.equal(ok.status, 200);
        assert.match(ok.text, /name: "Engineering explained"/);
        assert.equal((await api('GET', `${B()}/file?path=videos/nope.png`)).status, 404);
      } finally { rmSync(join(chan, '.env'), {force: true}); }
    });
    it('file API supports Range requests (video seeking)', async () => {
      const r = await fetch(A.url + `${B()}/file?path=out/${SLUG}/en/${SLUG}-en.mp4`, {headers: {range: 'bytes=0-99'}});
      assert.equal(r.status, 206);
      assert.equal(r.headers.get('content-type'), 'video/mp4');
      assert.match(r.headers.get('content-range'), /^bytes 0-99\/\d+$/);
      assert.equal((await r.arrayBuffer()).byteLength, 100);
      const bad = await fetch(A.url + `${B()}/file?path=out/${SLUG}/en/${SLUG}-en.mp4`, {headers: {range: 'bytes=999999999-'}});
      assert.equal(bad.status, 416);
    });
    it('UI paths outside the build fall back to index.html (hash routes), never to repo files', async () => {
      const r = await api('GET', '/../../package.json');
      assert.equal(r.status, 200);
      assert.match(r.text, /<div id="root">|<!doctype html>/i);
      assert.doesNotMatch(r.text, /"name": "@studio\/video-platform"/);
    });
    it('[BUG-01] malformed JSON body is a 400, not a 500', async () => {
      const r = await api('PUT', `${B()}/instructions`, '{bad json');
      assert.equal(r.status, 400);
    });
    it('[BUG-20] instructions without text are refused and CLAUDE.md is kept', async () => {
      const before = readFileSync(join(chan, 'CLAUDE.md'), 'utf8');
      const r = await api('PUT', `${B()}/instructions`, {});
      assert.equal(r.status, 400);
      assert.equal(readFileSync(join(chan, 'CLAUDE.md'), 'utf8'), before);
    });
    it('[BUG-21] a JSON body that is not an object is a 400 (null, [])', async () => {
      for (const body of ['null', '[]']) assert.equal((await api('PUT', `${B()}/models`, body)).status, 400, body);
      assert.equal((await api('PUT', `${B()}/profile`, {name: 'x'})).status, 400, 'profile without audience');
    });
    it('[BUG-24] the profile refuses a country that is not a two-letter code', async () => {
      const cur = (await api("GET", `${B()}/settings`)).json.profile;
      const r = await api('PUT', `${B()}/profile`, {...cur, audience: {...cur.audience, country: 'USA'}});
      assert.equal(r.status, 400);
    });
    it('[BUG-02] chat refuses a path-traversal slug and writes nothing outside the chat folder', async () => {
      const before = fakeRuns().length;
      const r = await api('POST', `${B()}/videos/..%2F..%2F..%2Fe2e-escape/chat`, {text: 'hello'});
      const escaped = existsSync(join(chan, 'e2e-escape.json'));
      await sleep(1500);
      rmSync(join(chan, 'e2e-escape.json'), {force: true});
      assert.equal(escaped, false, 'chat file written at the channel root');
      assert.equal(r.status, 400);
      assert.equal(fakeRuns().length, before, 'Claude was started');
    });
    it('[BUG-03] chat for a video that does not exist is a 404 and starts no Claude', async () => {
      const before = fakeRuns().length;
      const r = await api('POST', `${B()}/videos/ghost-video/chat`, {text: 'hello'});
      await sleep(1500);
      const made = existsSync(join(chan, 'out/studio/chat/ghost-video.json'));
      rmSync(join(chan, 'out/studio/chat/ghost-video.json'), {force: true});
      assert.equal(r.status, 404);
      assert.equal(made, false);
      assert.equal(fakeRuns().length, before);
    });
  });

  describe('API: Setup (instructions, models, keys, checks)', () => {
    it('instructions save to the channel CLAUDE.md (newline added)', async () => {
      const keep = readFileSync(join(chan, 'CLAUDE.md'), 'utf8');
      const r = await api('PUT', `${B()}/instructions`, {text: '# E2E\nOpen on a puzzle.'});
      assert.equal(r.status, 200);
      assert.equal(readFileSync(join(chan, 'CLAUDE.md'), 'utf8'), '# E2E\nOpen on a puzzle.\n');
      assert.equal((await api('GET', `${B()}/settings`)).json.instructions, '# E2E\nOpen on a puzzle.\n');
      assert.equal((await api('PUT', `${B()}/instructions`, {text: 'x'.repeat(100001)})).status, 413);
      writeFileSync(join(chan, 'CLAUDE.md'), keep);
    });
    it('models save to channel.yaml explainer: and keep the rest of the file', async () => {
      const r = await api('PUT', `${B()}/models`, {chat: 'sonnet', research: 'codex', story: 'opus', critic: 'agy', images: 'agy'});
      assert.equal(r.status, 200);
      const y = parseYaml(readFileSync(join(chan, 'channel.yaml'), 'utf8'));
      assert.deepEqual(y.explainer, {chat: 'sonnet', research: 'codex', story: 'opus', critic: 'agy', images: 'agy'});
      assert.equal(y.name, 'Engineering explained');
      assert.match(readFileSync(join(chan, 'channel.yaml'), 'utf8'), /# Engineering explained: channel profile/);
      assert.deepEqual((await api('GET', `${B()}/settings`)).json.models, {chat: 'sonnet', research: 'codex', story: 'opus', critic: 'agy', images: 'agy'});
    });
    it('invalid model values are refused and change nothing', async () => {
      const before = readFileSync(join(chan, 'channel.yaml'), 'utf8');
      for (const m of [{chat: 'codex:gpt-5'}, {images: 'dalle'}, {chat: 'opus; rm -rf /'}, {chat: ''}, {voice: {id: 'abc'}}]) {
        const r = await api('PUT', `${B()}/models`, {chat: 'opus', research: 'sonnet', story: 'opus', critic: 'sonnet', images: 'codex', ...m});
        assert.equal(r.status, 400, JSON.stringify(m));
      }
      assert.equal(readFileSync(join(chan, 'channel.yaml'), 'utf8'), before);
    });
    it('[BUG-04] any agent may lead the chat (21 Dec 2026), but flag-like values are refused', async () => {
      const before = readFileSync(join(chan, 'channel.yaml'), 'utf8');
      try {
        for (const chat of ['codex', 'agy', 'codex:gpt-6.2']) {
          const r = await api('PUT', `${B()}/models`, {chat, research: 'sonnet', story: 'opus', critic: 'sonnet', images: 'codex'});
          assert.equal(r.status, 200, chat);
        }
        for (const chat of ['--dangerously-skip-permissions', '-x', 'codex:--a']) {
          const r = await api('PUT', `${B()}/models`, {chat, research: 'sonnet', story: 'opus', critic: 'sonnet', images: 'codex'});
          assert.equal(r.status, 400, chat);
        }
      } finally { writeFileSync(join(chan, 'channel.yaml'), before); }
    });
    it('a key is stored in the channel .env (600) and never returned by any API', async () => {
      const r = await api('PUT', `${B()}/keys/ELEVENLABS_API_KEY`, {value: FAKE_KEY});
      assert.equal(r.status, 200);
      assert.equal(r.json.keys.find((k) => k.name === 'ELEVENLABS_API_KEY').set, true);
      assert.equal(r.json.keys.find((k) => k.name === 'ELEVENLABS_API_KEY').from, 'channel');
      assert.equal(statSync(join(chan, '.env')).mode & 0o777, 0o600);
      const urls = ['/api/workspace', '/api/setup', '/api/remote', `${B()}/settings`, `${B()}/analytics`, `${B()}/panels`, V(), `${V()}/panels/youtube/publish`, `${V()}/panels/costs/video-costs`,
        `${B()}/panels/costs/costs`, `${B()}/panels/youtube/channel`, `${B()}/file?path=.env`];
      for (const u of urls) assert.doesNotMatch((await api('GET', u)).text, new RegExp(FAKE_KEY), u);
      assert.doesNotMatch(r.text, new RegExp(FAKE_KEY));
    });
    it('a key value cannot inject a second line; unknown key names are refused; empty clears', async () => {
      await api('PUT', `${B()}/keys/ELEVENLABS_API_KEY`, {value: 'a\nSARVAM_API_KEY=injected'});
      const s = (await api('GET', `${B()}/settings`)).json;
      assert.equal(s.keys.find((k) => k.name === 'SARVAM_API_KEY').set, false);
      assert.equal((await api('PUT', `${B()}/keys/PATH`, {value: 'x'})).status, 400);
      await api('PUT', `${B()}/keys/ELEVENLABS_API_KEY`, {value: ''});
      assert.equal((await api('GET', `${B()}/settings`)).json.keys.find((k) => k.name === 'ELEVENLABS_API_KEY').set, false);
    });
    it('setup checks list what this computer needs; remote is local-only by default', async () => {
      const s = (await api('GET', '/api/setup')).json;
      const ids = s.checks.map((c) => c.id);
      for (const id of ['claude', 'claude-login', 'node', 'git', 'ffmpeg', 'explainer']) assert.ok(ids.includes(id), id);
      assert.equal(s.checks.find((c) => c.id === 'claude').ok, true);
      assert.match(s.platformVersion, /^\d+\.\d+\.\d+/);
      assert.deepEqual((await api('GET', '/api/remote')).json, {mode: 'local', commands: {remote: 'vp studio --remote', lan: 'vp studio --lan'}});
    });
    it('profile save refuses an invalid channel (no name) and keeps channel.yaml', async () => {
      const before = readFileSync(join(chan, 'channel.yaml'), 'utf8');
      const p = (await api('GET', `${B()}/settings`)).json.profile;
      const r = await api('PUT', `${B()}/profile`, {...p, name: ''});
      assert.equal(r.status, 400);
      assert.equal(readFileSync(join(chan, 'channel.yaml'), 'utf8'), before);
    });
  });

  describe('API: analytics against the ledger', () => {
    it('totals, per-video cost, views and the money breakdown match the ledger and history.csv', async () => {
      const a = (await api('GET', `${B()}/analytics`)).json;
      assert.equal(a.channel, 'Engineering explained');
      assert.equal(a.totals.spentThisMonthUsd, 0.3, 'only this month, Claude not counted');
      assert.equal(a.totals.videosThisMonth, 1);
      assert.equal(a.totals.views28d, 12345);
      assert.equal(a.totals.avgViewPct, 41);
      const v = a.videos.find((x) => x.slug === SLUG);
      assert.equal(v.costUsd, 5.3);
      assert.equal(v.views, 12345);
      assert.equal(v.costPer1k, +((5.3 / 12345) * 1000).toFixed(2));
      const lines = Object.fromEntries(a.breakdown.lines.map((l) => [l.label, l]));
      assert.match(lines['Claude (research, story, chat)'].detail, /2 answers · API value \$0\.75/);
      assert.equal(lines['Claude (research, story, chat)'].usd, 0);
      assert.match(lines['ElevenLabs voice'].detail, /^2,000 characters, 2 takes$/);
      assert.equal(lines['ElevenLabs voice'].usd, 5.3);
      assert.match(lines.Images.detail, /1 images/);
      assert.match(lines.Rendering.detail, /2 min/);
    });
    it('[BUG-19] the Images line names the plan the channel uses (Gemini when explainer.images is agy)', async () => {
      const before = readFileSync(join(chan, 'channel.yaml'), 'utf8');
      try {
        await api('PUT', `${B()}/models`, {chat: 'sonnet', research: 'codex', story: 'opus', critic: 'agy', images: 'agy'});
        const a = (await api('GET', `${B()}/analytics`)).json;
        assert.doesNotMatch(a.breakdown.lines.find((l) => l.label === 'Images').detail, /ChatGPT/);
      } finally { writeFileSync(join(chan, 'channel.yaml'), before); }
    });
    it('[BUG-05] the breakdown of an unknown video is refused (not an empty breakdown)', async () => {
      const r = await api('GET', `${B()}/analytics?video=no-such-video`);
      assert.ok(r.status === 404 || r.json.breakdown === null, `breakdown for no-such-video: ${JSON.stringify(r.json.breakdown)?.slice(0, 80)}`);
    });
  });

  describe('API: panels only run what they declare', () => {
    it('channel and video panels render', async () => {
      const ch = (await api('GET', `${B()}/panels`)).json;
      assert.deepEqual(ch.panels.map((p) => `${p.ext}/${p.id}`).sort(), ['assets/library', 'costs/costs', 'queue/queue', 'youtube/channel']);
      for (const p of ch.panels) assert.equal((await api('GET', `${B()}/panels/${p.ext}/${p.id}`)).status, 200, p.id);
      for (const p of ['qa/qa', 'youtube/publish', 'costs/video-costs']) assert.equal((await api('GET', `${V()}/panels/${p}`)).status, 200, p);
      assert.equal((await api('GET', `${V()}/panels/queue/queue`)).status, 404);
    });
    it('undeclared action 404, disabled action 409, unknown panel 404', async () => {
      assert.equal((await api('POST', `${B()}/panel-action`, {ext: 'youtube', panel: 'channel', id: 'nope'})).status, 404);
      const d = await api('POST', `${B()}/panel-action`, {ext: 'youtube', panel: 'channel', id: 'analytics-all'});
      assert.equal(d.status, 409);
      assert.match(d.json.error, /Nothing uploaded yet/);
      assert.equal((await api('POST', `${B()}/panel-action`, {ext: 'nope', panel: 'x', id: 'y'})).status, 404);
      assert.equal((await api('POST', `${V()}/panel-action`, {ext: 'queue', panel: 'queue', id: 'draft'})).status, 404);
    });
    it('the publish dry run runs only its declared args (vp args in the request are ignored)', async () => {
      const r = await api('POST', `${V()}/panel-action`, {ext: 'youtube', panel: 'publish', id: 'dry-run', vp: ['publish', SLUG, '--upload'], args: ['--upload']});
      assert.equal(r.status, 200);
      assert.equal(r.json.job.command, `vp publish ${SLUG}`);
      const j = await waitFor('dry run done', async () => (await video()).jobs.find((x) => x.id === r.json.job.id && x.status !== 'running'), 60000);
      assert.equal(j.status, 'done');
      assert.ok(j.log.some((l) => /dry run|ready: run again with --upload/.test(l)), j.log.join('\n'));
      await idle();
    });
    it('a channel panel action runs (vp youtube status, read-only) and is listed as a channel job', async () => {
      const r = await api('POST', `${B()}/panel-action`, {ext: 'youtube', panel: 'channel', id: 'status'});
      assert.equal(r.status, 200);
      const j = await waitFor('status job done', async () => (await api('GET', `${B()}/panels`)).json.jobs.find((x) => x.id === r.json.job.id && x.status !== 'running'), 30000);
      assert.equal(j.status, 'done');
      assert.ok(j.log.some((l) => /^account/.test(l)), j.log.join('\n'));
    });
    it('[BUG-06] a finished read-only job (publish dry run) does not wake Claude (it costs plan quota)', async () => {
      await idle();
      const before = fakeRuns().length;
      const r = await api('POST', `${V()}/panel-action`, {ext: 'youtube', panel: 'publish', id: 'dry-run'});
      assert.equal(r.status, 200);
      await waitFor('dry run done', async () => (await video()).jobs.find((x) => x.id === r.json.job.id && x.status !== 'running'), 60000);
      await sleep(1500);
      await idle();
      assert.equal(fakeRuns().length, before, 'a Claude run was started by a dry run');
    });
  });

  describe('API: chat, picks and tools (fake Claude)', () => {
    it('a pick records picks.json, marks the card, tells Claude "Picked: <title> (<step>)."', async () => {
      await idle();
      const r = await api('POST', `${V()}/pick`, {message: 'c-e2e4', block: 0, option: 'b'});
      assert.equal(r.status, 200);
      const picks = JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'picks.json'), 'utf8'));
      assert.equal(picks.publish.title, 'Title B');
      assert.equal(picks.publish.option, 'b');
      assert.ok(Date.parse(picks.publish.at));
      assert.equal(picks.story.title, 'Puzzle', 'other picks kept');
      const v = await idle();
      const m = v.chat.messages.find((x) => x.id === 'c-e2e4');
      assert.equal(m.blocks[0].picked, 'b');
      assert.ok(v.chat.messages.some((x) => x.role === 'you' && x.text === 'Picked: Title B (publish).'));
      const last = v.chat.messages.at(-1);
      assert.equal(last.role, 'claude');
      assert.equal(last.status, 'done');
      assert.equal(last.blocks[0].kind, 'pick');
      assert.equal(last.blocks[0].step, 'review');
    });
    it('one pick per card: a second pick is 409; unknown message/option is 404', async () => {
      assert.equal((await api('POST', `${V()}/pick`, {message: 'c-e2e4', block: 0, option: 'a'})).status, 409);
      assert.equal((await api('POST', `${V()}/pick`, {message: 'nope', block: 0, option: 'a'})).status, 404);
      const last = (await video()).chat.messages.at(-1);
      assert.equal((await api('POST', `${V()}/pick`, {message: last.id, block: 0, option: 'zzz'})).status, 404);
      assert.equal((await api('POST', `${V()}/pick`, {message: 'c-e2e3', block: 0, option: 'a'})).status, 404, 'a publish card is not a pick');
    });
    it('Claude runs headless with the safety flags, the channel model, and without API keys in its environment', async () => {
      const runs = fakeRuns();
      assert.ok(runs.length >= 1);
      const run = runs.at(-1);
      const a = run.args;
      const val = (f) => a[a.indexOf(f) + 1];
      assert.equal(run.apiKeyInEnv, false);
      assert.equal(a.includes('--bare'), false);
      assert.equal(val('--output-format'), 'stream-json');
      assert.match(val('--disallowedTools'), /Bash\(\*--confirm\*\)/);
      assert.match(val('--disallowedTools'), /Bash\(git push\*\)/);
      assert.match(val('--disallowedTools'), /Bash\(curl \*\)/);
      assert.equal(val('--model'), 'sonnet', 'explainer.chat from Setup');
      assert.equal(realpathSync(run.cwd), realpathSync(chan));
    });
    it('the session id is kept and resumed on the next message; "about" prefixes the time', async () => {
      const r = await api('POST', `${V()}/chat`, {text: 'make it slower', about: '0:42'});
      assert.equal(r.status, 200);
      const you = r.json.messages.findLast((m) => m.role === 'you');
      assert.equal(you.about, '0:42');
      await idle();
      const run = fakeRuns().at(-1);
      assert.match(run.prompt, /^\[at 0:42\] make it slower/);
      assert.equal(run.args[run.args.indexOf('--resume') + 1], 'fake-session-0001');
      assert.equal((await video()).chat.session, 'fake-session-0001');
    });
    it('empty message 400; a second message while Claude works is 409; Stop ends the answer', async () => {
      assert.equal((await api('POST', `${V()}/chat`, {text: '   '})).status, 400);
      assert.equal((await api('POST', `${V()}/chat`, {text: 'SLOW answer please'})).status, 200);
      assert.equal((await video()).busy, true);
      // the line names the command; the log keeps every step with the command behind it
      await waitFor('progress', async () => /python3/.test((await video()).chat.messages.at(-1).progress ?? ''));
      const w = (await video()).chat.messages.at(-1);
      assert.equal(w.progress, 'Running python3 tools/place_photos.py --all');
      assert.deepEqual(w.log.map((x) => x.cmd), ['$ node vp.mjs --channel . explainer status x', '$ python3 tools/place_photos.py --all']);
      assert.equal(w.log[0].say, 'Reading where the video is');
      // a message while Claude works joins that answer; Stop ends the answer
      const second = await api('POST', `${V()}/chat`, {text: 'another'});
      assert.equal(second.status, 200);
      const added = second.json.messages.find((m) => m.text === 'another');
      assert.equal(added.added, true);
      assert.equal(added.queued, undefined);
      assert.equal((await api('POST', `${V()}/chat/stop`, {})).json.ok, true);
      const v = await idle();
      const stopped = v.chat.messages.findLast((m) => m.role === 'claude');
      assert.equal(stopped.status, 'failed');
      assert.equal(stopped.text, 'Stopped.');
      assert.equal((await api('POST', `${V()}/chat/stop`, {})).json.ok, false, 'nothing to stop');
    });
    it('a run block: the studio runs the long step as a job and tells Claude when it ends (no sleeping in the chat)', async () => {
      await api('POST', `${V()}/chat`, {text: 'RUNDRAFT please'});
      await waitFor('job reported back', async () => (await video()).chat.messages.some((m) => m.role === 'you' && /^The studio finished: Build a draft/.test(m.text)), 120000);
      const v = await idle();
      const asked = v.chat.messages.find((m) => m.role === 'claude' && m.blocks?.some((b) => b.kind === 'run'));
      const b = asked.blocks.find((x) => x.kind === 'run');
      assert.equal(b.tool, 'draft');
      const j = v.jobs.find((x) => x.id === b.job);
      assert.equal(j.label, 'Build a draft');
      assert.equal(j.status, 'done');
      assert.match(fakeRuns().at(-1).prompt, /^The studio finished: Build a draft[\s\S]*Carry on\./);
    });
    it('a message sent while Claude works joins the same answer (no waiting); a queued one (after a restart) goes on Send now, or Remove takes it back', async () => {
      await api('POST', `${V()}/chat`, {text: 'SLOW long one'});
      await waitFor('working', async () => (await video()).busy);
      const r = await api('POST', `${V()}/chat`, {text: 'also shorten the title'});
      assert.equal(r.status, 200);
      const v = await idle();
      const reply = v.chat.messages.at(-1);
      assert.equal(reply.role, 'claude');
      assert.match(reply.text, /Fake answer to: SLOW long one[\s\S]*Also: The owner adds, while you work: also shorten the title/);
      assert.deepEqual(v.chat.messages.slice(-3).map((m) => [m.role, m.text.slice(0, 22)]), [['you', 'SLOW long one'], ['you', 'also shorten the title'], ['claude', reply.text.slice(0, 22)]]);
      assert.equal(fakeRuns().filter((x) => /also shorten/.test(x.prompt)).length, 0, 'no second Claude run');
      // queued messages left by a restart wait for the owner
      const f = join(chan, 'out/studio/chat', `${SLUG}.json`);
      const st = JSON.parse(readFileSync(f, 'utf8'));
      st.messages.push({id: 'q-left1', role: 'you', at: new Date().toISOString(), text: 'left in the queue', queued: true}, {id: 'q-left2', role: 'you', at: new Date().toISOString(), text: 'drop me', queued: true});
      writeFileSync(f, JSON.stringify(st));
      assert.equal((await api('DELETE', `${V()}/chat/queued/q-left2`)).status, 200);
      assert.equal((await api('DELETE', `${V()}/chat/queued/q-left2`)).status, 409);
      assert.equal((await api('POST', `${V()}/chat/queued/q-left1/send`, {})).status, 200);
      await waitFor('sent', async () => fakeRuns().some((x) => /^left in the queue/.test(x.prompt)));
      const w = await idle();
      assert.equal(w.chat.messages.some((m) => m.queued), false);
    });
    it('a failed answer is shown as failed', async () => {
      await api('POST', `${V()}/chat`, {text: 'FAIL now'});
      const v = await idle();
      assert.equal(v.chat.messages.at(-1).status, 'failed');
      assert.match(v.chat.messages.at(-1).text, /Fake failure/);
    });
    it('soundtrack card: a library track plays from music/; the "make one" option starts the paid Make music job only on the pick', async () => {
      const f = join(chan, 'out/studio/chat', `${SLUG}.json`);
      const st = JSON.parse(readFileSync(f, 'utf8'));
      st.messages.push({id: 'c-music', role: 'claude', at: new Date().toISOString(), status: 'done', text: 'Which soundtrack?', blocks: [{kind: 'pick', step: 'music', options: [
        {id: 'a', title: 'Calm sine', audio: '../../music/calm.wav'}, {id: 'd', title: 'Make one for this video', music: 'warm, curious, light piano and soft pads, 80 bpm'}]}]});
      writeFileSync(f, JSON.stringify(st));
      const card = (await video()).chat.messages.find((m) => m.id === 'c-music').blocks[0];
      assert.equal(card.options[1].music, 'warm, curious, light piano and soft pads, 80 bpm');
      assert.equal((await api('GET', `${B()}/file?path=${encodeURIComponent('music/calm.wav')}`)).status, 200);
      assert.equal((await video()).jobs.filter((j) => j.label === 'Make music').length, 0, 'nothing made before the pick');
      assert.equal((await api('POST', `${V()}/pick`, {message: 'c-music', block: 0, option: 'd'})).status, 200);
      const job = await waitFor('make music job', async () => (await video()).jobs.find((j) => j.label === 'Make music' && (j.status === 'failed' || j.status === 'done')), 60000);
      assert.equal(job.status, 'failed', 'no key in the test: nothing spent');
      assert.match(job.log.join('\n'), /no ELEVENLABS_API_KEY/);
      await idle();
    });
    it('image board: every shot in order with its layers and a still; repaint with a note keeps the old one; approving tells Claude to build', {timeout: 240000}, async () => {
      let b = (await api('GET', `${V()}/images`)).json;
      const sh = JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'shots.json'), 'utf8')).shots;
      assert.deepEqual(b.shots.map((x) => x.id), sh.map((x) => x.id));
      assert.deepEqual(b.shots.map((x) => x.n), sh.map((_, i) => i + 1));
      assert.equal(b.approved, true);
      assert.equal(b.ready, true);
      const first = b.shots[0].layers.find((l) => l.paintable);
      assert.ok(first.path.endsWith(first.image) && existsSync(join(chan, first.path)));
      assert.equal((await api('POST', `${V()}/images/previews`, {})).status, 200);
      await waitFor('stills', async () => { b = (await api('GET', `${V()}/images`)).json; return b.previews?.status === 'done' && b.shots.every((x) => x.preview) && b; }, 120000, 500);
      assert.ok(existsSync(join(chan, b.shots[0].preview)));
      assert.equal((await api('POST', `${V()}/images/redo`, {image: '../channel.yaml'})).status, 400);
      const shotsF = join(chan, 'videos', SLUG, 'shots.json'), shotsBefore = readFileSync(shotsF, 'utf8');
      const withPic = JSON.parse(shotsBefore); withPic.shots[0].picture = 'A jet engine turbine blade on a workbench.';
      writeFileSync(shotsF, JSON.stringify(withPic));
      try {
      assert.equal((await api('POST', `${V()}/images/redo`, {image: first.image, note: 'make the blade bigger'})).status, 200);
      await waitFor('repaint', async () => { b = (await api('GET', `${V()}/images`)).json; const l = b.shots[0].layers.find((x) => x.image === first.image); if (l.job?.status === 'failed') assert.fail((await video()).jobs.find((j) => j.id === l.job.id)?.log.join('\n')); return l.job?.status === 'done' && l.earlier?.length && b; }, 60000, 500);
      writeFileSync(shotsF, shotsBefore);
      const codex = readFileSync(join(tmp, 'codex.jsonl'), 'utf8');
      assert.match(codex, /The owner's note on the last version, follow it: make the blade bigger/);
      assert.ok(existsSync(join(chan, b.shots[0].layers.find((x) => x.image === first.image).earlier[0])));
      // Back to review: the rail asks for it, and approving on the board tells Claude to go on.
      const pf = join(chan, 'videos', SLUG, 'picks.json'), picks = JSON.parse(readFileSync(pf, 'utf8'));
      delete picks.images; writeFileSync(pf, JSON.stringify(picks));
      await idle();
      const im = (await video()).steps.find((x) => x.id === 'images');
      assert.equal(im.state, 'now');
      assert.match(im.detail, /: review them$/);
      assert.equal((await api('POST', `${V()}/images/approve`, {})).status, 200);
      assert.equal(JSON.parse(readFileSync(pf, 'utf8')).images.title, 'All images approved');
      await waitFor('claude told', async () => fakeRuns().some((r) => /I went through the images on the board and I am good with all of them\. Go on with the build\./.test(r.prompt)));
      await idle();
      } finally {
      writeFileSync(shotsF, shotsBefore);
      const jd = join(chan, 'out', 'studio', 'jobs');
      for (const x of readdirSync(jd)) if (/\.json$/.test(x) && /"label": ?"(Shot previews|Repaint [^"]+)"/.test(readFileSync(join(jd, x), 'utf8'))) rmSync(join(jd, x));
      }
    });
    it('audit loop: "skip" records the step; 1 loop = auditors, Claude fixes and rebuilds, a last scoring round; the rail and panel show the trend', {timeout: 420000}, async () => {
      const f = join(chan, 'out/studio/chat', `${SLUG}.json`);
      const add = (id, options) => { const st = JSON.parse(readFileSync(f, 'utf8')); st.messages.push({id, role: 'claude', at: new Date().toISOString(), status: 'done', text: 'Audit?', blocks: [{kind: 'pick', step: 'audit', options}]}); writeFileSync(f, JSON.stringify(st)); };
      const picksF = join(chan, 'videos', SLUG, 'picks.json');
      // "Run the audit" alone does not finish the step (the loops question comes next).
      add('c-audit-q', [{id: 'yes', title: 'Run the audit'}, {id: 'no', title: 'Skip', audit: 0}]);
      assert.equal((await api('POST', `${V()}/pick`, {message: 'c-audit-q', block: 0, option: 'yes'})).status, 200);
      await idle();
      assert.equal(JSON.parse(readFileSync(picksF, 'utf8')).audit, undefined);
      add('c-audit-n', [{id: '1', title: '1 loop', audit: 1}, {id: '2', title: '2 loops', audit: 2}]);
      assert.equal((await api('POST', `${V()}/pick`, {message: 'c-audit-n', block: 0, option: '1'})).status, 200);
      const done = await waitFor('audit loop done', async () => { const l = JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'audit', 'loop.json'), 'utf8')); return l.phase === 'done' && l; }, 400000, 1000);
      assert.deepEqual(done.rounds.map((r) => r.overall), [6, 8]);
      assert.equal(done.rounds[0].reports.length, 3);
      assert.ok(existsSync(join(chan, 'videos', SLUG, 'audit', 'round-1', 'sheet-1.png')));
      assert.match(readFileSync(join(chan, 'videos', SLUG, 'audit', 'round-2', 'brief-a.md'), 'utf8'), /This is round 2/);
      const labels = (await video()).jobs.map((j) => j.label);
      for (const l of ['Audit round 1', 'Build the video', 'Audit round 2']) assert.ok(labels.includes(l), `${l} in ${labels}`);
      assert.match(fakeRuns().map((r) => r.prompt).join('\n'), /Read every report[\s\S]*The audit loop is done\. Overall scores by round \(median of the panel\): 6 → 8/);
      assert.match(JSON.parse(readFileSync(picksF, 'utf8')).audit.title, /1 audit loop: 6 → 8/);
      await idle();
      const step = (await video()).steps.find((x) => x.id === 'audit');
      assert.equal(step.state, 'done');
      assert.equal(step.detail, '1 loop: 6.0 → 8.0');
      const d = (await api('GET', `${V()}/steps/audit`)).json;
      assert.match(d.text, /\| \*\*overall\*\* \| 6 \| 8 \|/);
      assert.deepEqual(d.rounds.map((r) => [r.round, r.overall, !!r.video, !!r.last]), [[1, 6, true, false], [2, 8, true, true]]);
      assert.ok(existsSync(join(chan, d.rounds[0].video)), 'each round keeps the video it saw');
      // Leave the job lane as the later tests expect it (it shows the latest six).
      const jd = join(chan, 'out', 'studio', 'jobs');
      for (const x of readdirSync(jd)) if (/\.json$/.test(x) && /"label": ?"(Audit round \d|Build the video|Make music)"/.test(readFileSync(join(jd, x), 'utf8'))) rmSync(join(jd, x));
    });
    it('several cards in one answer: a pick while Claude answers another is recorded at once and joins that answer', async () => {
      // a fresh waiting card
      const f = join(chan, 'out/studio/chat', `${SLUG}.json`);
      const s = JSON.parse(readFileSync(f, 'utf8'));
      s.messages.push({id: 'c-busy', role: 'claude', at: new Date().toISOString(), status: 'done', text: 'Pick.', blocks: [{kind: 'pick', step: 'shorts', options: [{id: 'a', title: 'Cut A'}, {id: 'b', title: 'Cut B'}]}]});
      s.messages.push({id: 'c-busy2', role: 'claude', at: new Date().toISOString(), status: 'done', text: 'And this.', blocks: [{kind: 'pick', options: [{id: 'x', title: 'Plain X'}, {id: 'y', title: 'SLOW Y'}]}]});
      writeFileSync(f, JSON.stringify(s));
      assert.equal((await api('POST', `${V()}/pick`, {message: 'c-busy2', block: 0, option: 'y'})).status, 200);
      assert.equal((await video()).busy, true);
      const r = await api('POST', `${V()}/pick`, {message: 'c-busy', block: 0, option: 'a'});
      assert.equal(r.status, 200, 'the second card is not locked by the first answer');
      await idle();
      const picks = JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'picks.json'), 'utf8'));
      const msgs = (await video()).chat.messages;
      assert.equal(msgs.find((m) => m.id === 'c-busy').blocks[0].picked, 'a');
      assert.equal(picks.shorts.title, 'Cut A');
      assert.equal(picks.pick.title, 'SLOW Y');
      assert.ok(msgs.some((m) => m.added && /Cut A/.test(m.text)) || msgs.some((m) => m.role === 'claude' && /Also: .*Cut A/s.test(m.text ?? '')), 'the second pick joined the running answer');
    });
    it('publish card: no upload without the final video; title 1-100 characters (validated before anything runs)', async () => {
      const vid = join(chan, 'out', SLUG, 'en', `${SLUG}-en.mp4`);
      const r1 = await api('POST', `${V()}/publish`, {message: 'c-e2e3', block: 0, title: '', description: '', tags: []});
      assert.equal(r1.status, 400);
      const r2 = await api('POST', `${V()}/publish`, {message: 'c-e2e3', block: 0, title: 'x'.repeat(101), description: '', tags: []});
      assert.equal(r2.status, 400);
      assert.equal((await api('POST', `${V()}/publish`, {message: 'c-e2e4', block: 0, title: 'T', description: '', tags: []})).status, 404, 'not a publish card');
      const tmpName = vid + '.away';
      cpSync(vid, tmpName); rmSync(vid);
      try {
        const r3 = await api('POST', `${V()}/publish`, {message: 'c-e2e3', block: 0, title: 'Fine title', description: '', tags: []});
        assert.equal(r3.status, 409);
        assert.match(r3.json.error, /build the final video first/);
      } finally { cpSync(tmpName, vid); rmSync(tmpName); }
      assert.equal((await video()).jobs.some((j) => /Upload/.test(j.label)), false, 'no upload job was started');
      assert.equal(existsSync(join(chan, 'videos', SLUG, 'publish', 'youtube.json')), false);
    });
    it('tools: unknown tool 404; a Short that is not cut cannot be uploaded (404)', async () => {
      assert.equal((await api('POST', `${V()}/tools/nope`, {})).status, 404);
      assert.equal((await api('POST', `${V()}/tools/short-upload`, {short: '99'})).status, 404);
      assert.equal((await api('POST', `${V()}/tools/short-upload`, {short: '1'})).status, 404, 'cut 1 has no file');
    });
    it('an uploaded Short shows as uploaded (from its publish record) and cannot be uploaded again', async () => {
      const pub = join(chan, 'videos', SLUG, 'publish'), rec = join(pub, 'youtube-short-1.json');
      const v0 = await video();
      const cut = v0.shorts.find((x) => x.id === '1');
      const file = join(chan, cut?.file ?? `out/${SLUG}/shorts/${SLUG}-short-1.mp4`);
      const hadFile = existsSync(file), hadPub = existsSync(pub);
      mkdirSync(pub, {recursive: true}); mkdirSync(dirname(file), {recursive: true});
      if (!hadFile) writeFileSync(file, 'x');
      writeFileSync(rec, JSON.stringify({uploads: {en: {videoId: 'abcdefghijk', privacy: 'private'}}}));
      try {
        const s1 = (await video()).shorts.find((x) => x.id === '1');
        assert.equal(s1.uploaded, 'abcdefghijk');
        assert.match(s1.url, /studio\.youtube\.com\/video\/abcdefghijk/);
        const again = await api('POST', `${V()}/tools/short-upload`, {short: '1'});
        assert.equal(again.status, 409);
        assert.match(again.json.error, /already on YouTube/);
      } finally {
        rmSync(rec, {force: true}); if (!hadFile) rmSync(file, {force: true}); if (!hadPub) rmSync(pub, {recursive: true, force: true});
      }
      assert.equal((await video()).jobs.some((j) => /^Upload/.test(j.label) && j.status !== 'done'), false, 'no upload job was started');
    });
    it('Draft build runs as a job, writes the draft, refuses a second copy while running, and Claude hears when it ends', async () => {
      await idle();
      const before = fakeRuns().length;
      const r = await api('POST', `${V()}/tools/draft`, {});
      assert.equal(r.status, 200);
      assert.equal(r.json.job.label, 'Build a draft');
      assert.equal(r.json.job.command, `vp explainer build ${SLUG} --draft`);
      const again = await api('POST', `${V()}/tools/draft`, {});
      assert.equal(again.status, 409);
      const j = await waitFor('draft done', async () => (await video()).jobs.find((x) => x.id === r.json.job.id && x.status !== 'running'), 180000, 1000);
      assert.equal(j.status, 'done', j.log.join('\n'));
      const v = await idle();
      assert.equal(v.files.draft, `out/${SLUG}/en/${SLUG}-en-draft.mp4`);
      assert.ok(v.chat.messages.some((m) => m.role === 'you' && /^The studio finished: Build a draft\./.test(m.text)));
      assert.ok(fakeRuns().length > before);
    });
    it('[BUG-08] Stop on a running tool job stops the work and shows it as Stopped', async () => {
      await idle();
      const draft = join(chan, 'out', SLUG, 'en', `${SLUG}-en-draft.mp4`);
      rmSync(draft, {force: true});
      const r = await api('POST', `${V()}/tools/draft`, {});
      await sleep(2500);
      assert.equal((await api('POST', `/api/jobs/${r.json.job.id}/stop`, {})).json.ok, true);
      const j = await waitFor('job ended', async () => (await video()).jobs.find((x) => x.id === r.json.job.id && x.status !== 'running'), 60000);
      await sleep(15000);
      await idle();
      assert.equal(j.status, 'stopped');
      assert.equal(existsSync(draft), false, 'the draft render kept going after Stop');
    });
    it('Retry: a stopped or failed step runs again as it was, from the chat note or Running for you', async () => {
      await idle();
      const old = (await video()).jobs.find((x) => x.label === 'Build a draft' && x.status === 'stopped');
      assert.equal(old?.retry, true, 'the latest stopped run offers Retry');
      assert.equal((await api('POST', `${B()}/jobs/nope/retry`, {})).status, 409);
      const p = await newPage();
      await p.goto(`${A.url}/#/${CH}/${SLUG}`);
      await p.locator('.lane .job', {hasText: 'Build a draft'}).getByRole('button', {name: 'Retry'}).first().click();
      const j = await waitFor('the retry ran', async () => (await video()).jobs.find((x) => x.label === 'Build a draft' && x.id !== old.id && x.status !== 'running' && x.startedAt > old.startedAt), 180000, 1000);
      assert.equal(j.command, old.command);
      assert.equal(j.status, 'done', j.log.join('\n'));
      assert.equal((await video()).jobs.find((x) => x.id === old.id).retry, undefined, 'only the latest run of a step offers Retry');
      assert.equal((await api('POST', `${B()}/jobs/${old.id}/retry`, {})).status, 409);
      await p.context().close();
      await idle();
    });
    it('a new video: slug from the words, brief.md with instructions, Claude started; same words get -2; empty is 400', async () => {
      await idle();
      const r = await api('POST', `${B()}/videos`, {text: 'How does a dam hold back a lake?', instructions: 'Under 90 seconds.'});
      assert.equal(r.status, 200);
      assert.equal(r.json.slug, 'how-does-a-dam-hold-back-a');
      const brief = readFileSync(join(chan, 'videos', r.json.slug, 'brief.md'), 'utf8');
      assert.match(brief, /^# How does a dam hold back a lake\?/);
      assert.match(brief, /Owner's instructions for this video: Under 90 seconds\./);
      const v = await idle(r.json.slug);
      assert.equal(v.chat.messages[0].text, 'How does a dam hold back a lake?\n\nInstructions for this video: Under 90 seconds.');
      assert.equal(v.chat.messages.at(-1).status, 'done');
      assert.match(fakeRuns().at(-1).prompt, /You are making the video "how-does-a-dam-hold-back-a"/);
      const r2 = await api('POST', `${B()}/videos`, {text: 'How does a dam hold back a lake?'});
      assert.equal(r2.json.slug, 'how-does-a-dam-hold-back-a-2');
      await idle(r2.json.slug);
      assert.equal((await api('POST', `${B()}/videos`, {text: '  '})).status, 400);
      assert.equal((await api('POST', `${B()}/videos`, {text: 'x', slug: 'Bad Slug'})).status, 400);
      assert.equal(existsSync(join(chan, 'videos', 'Bad Slug')), false);
    });
    it('a new video is named by Claude first (nothing written), and can start as the next episode of a series', async () => {
      await idle();
      const before = readdirSync(join(chan, 'videos')).length;
      const n = await api('POST', `${B()}/video-name`, {text: 'Okay I want to make a video about lighthouses'});
      assert.equal(n.status, 200, JSON.stringify(n.json));
      assert.deepEqual(n.json, {title: 'Named: Okay I want to make a video about lighthouses', slug: 'named-okay-i-want-to-make', fromClaude: true});
      assert.equal(readdirSync(join(chan, 'videos')).length, before, 'naming writes nothing');
      const last = fakeRuns().at(-1);
      assert.equal(last.args[last.args.indexOf('--model') + 1], 'haiku');
      const s = await api('POST', `${B()}/series`, {title: 'Lights at sea'});
      assert.equal(s.status, 200, JSON.stringify(s.json));
      assert.deepEqual(s.json, {id: 'lights-at-sea', title: 'Lights at sea', code: 'lights', episodes: 0, next: 1, playlist: false});
      assert.ok(existsSync(join(chan, 'series', 'lights-at-sea', 'bible.md')));
      const n2 = await api('POST', `${B()}/video-name`, {text: 'How a lighthouse lens works', series: 'lights-at-sea'});
      assert.equal(n2.json.slug, 'lights-e01-named-how-a-lighthouse-lens-works');
      assert.equal(n2.json.episode, 1);
      const r = await api('POST', `${B()}/videos`, {text: 'How a lighthouse lens works', title: 'How a lighthouse lens works', slug: n2.json.slug, series: 'lights-at-sea'});
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.deepEqual(JSON.parse(readFileSync(join(chan, 'videos', r.json.slug, 'video.json'), 'utf8')), {series: 'lights-at-sea', episode: 1});
      await idle(r.json.slug);
      assert.match(fakeRuns().at(-1).prompt, /episode 1 of the series "Lights at sea"\. Read series\/lights-at-sea\/bible\.md/);
      assert.deepEqual((await api('GET', `${B()}/series`)).json.series.find((x) => x.id === 'lights-at-sea'), {id: 'lights-at-sea', title: 'Lights at sea', code: 'lights', episodes: 1, next: 2, playlist: false});
      assert.equal((await api('POST', `${B()}/video-name`, {text: 'x', series: 'nope'})).status, 404);
      // the rest of the run sees the channel as before: no extra video or series
      rmSync(join(chan, 'videos', r.json.slug), {recursive: true, force: true});
      rmSync(join(chan, 'series'), {recursive: true, force: true});
    });
    it('a failed step holds the flow: Claude is told to stop and wait, and the message offers Retry', async () => {
      const slug = 'how-does-a-dam-hold-back-a-2';
      await idle(slug);
      const r = await api('POST', `${B()}/videos/${slug}/tools/draft`, {});
      assert.equal(r.status, 200, JSON.stringify(r.json));
      const j = await waitFor('the draft failed', async () => (await api('GET', `${B()}/videos/${slug}`)).json.jobs.find((x) => x.id === r.json.job.id && x.status !== 'running'), 60000, 500);
      assert.equal(j.status, 'failed');
      const v = await idle(slug);
      const m = v.chat.messages.find((x) => x.role === 'you' && x.text.startsWith("The studio's job failed: Build a draft"));
      assert.match(m.text, /Stop here: do not start the next step/);
      assert.equal(m.job, j.id);
      assert.doesNotMatch(m.text, /Carry on\./);
      assert.match(fakeRuns().at(-1).prompt, /The studio's rail: Step now: /, 'Claude hears where the video is');
    });
    it('Redo a step: a round divider, Claude is asked to go back and redo what depends on it; the step detail lists versions', async () => {
      const slug = 'how-does-a-dam-hold-back-a-2';
      await idle(slug);
      assert.equal((await api('POST', `${B()}/videos/${slug}/steps/nope/redo`, {})).status, 404);
      const r = await api('POST', `${B()}/videos/${slug}/steps/story/redo`, {});
      assert.equal(r.status, 200, JSON.stringify(r.json));
      const v = await idle(slug);
      const div = v.chat.messages.find((m) => m.round);
      assert.equal(div.text, 'Round 2 · back to Story');
      assert.match(fakeRuns().at(-1).prompt, /^Redo the story step: go back to it and do it again with me\. Then redo, in order, what depends on it: Shots, Voice, Soundtrack, Images, Build, Review, Audit, Publish, Shorts\./);
      const d = (await api('GET', `${B()}/videos/${slug}/steps/voice`)).json;
      assert.deepEqual(d.from, ['Shots']);
      assert.deepEqual(d.feeds, ['Build']);
      assert.deepEqual(d.redoes, ['Build', 'Review', 'Audit', 'Publish', 'Shorts']);
      assert.equal((await api('GET', `${B()}/videos/${slug}/steps/nope`)).status, 404);
    });
    it('[BUG-18] a new video (no shots.json yet) offers only the explainer panels', async () => {
      const v = (await api('GET', `${B()}/videos/how-does-a-dam-hold-back-a`)).json;
      assert.deepEqual(v.panels.map((p) => `${p.ext}/${p.id}`).sort(), ['costs/video-costs', 'qa/qa', 'youtube/publish']);
    });
  });

  // ===================================================================== the app in a browser
  describe('UI: start page', () => {
    it('heading, composer focused, instructions box, starters, recent list with "Waiting for you"', async () => {
      // a waiting card again for the start page
      const f = join(chan, 'out/studio/chat', `${SLUG}.json`);
      const s = JSON.parse(readFileSync(f, 'utf8'));
      s.messages.push({id: 'c-wait', role: 'claude', at: new Date().toISOString(), status: 'done', text: 'Pick a cut.', blocks: [{kind: 'pick', step: 'publish', question: 'Which?', options: [{id: 'a', title: 'One'}, {id: 'b', title: 'Two', recommended: true}]}]});
      writeFileSync(f, JSON.stringify(s));
      page = await newPage();
      await page.goto(`${A.url}/#/${CH}`);
      await page.getByRole('heading', {name: 'What should the next video explain?'}).waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'msg');
      await page.getByLabel('Instructions for this video (optional)').waitFor();
      for (const t of ['How does a dam hold back a lake?', "Why don't skyscrapers snap in the wind?", 'How does a submarine sink on purpose?', 'Suggest topics for my channel']) await page.getByRole('button', {name: t}).waitFor();
      const row = page.locator('.recent a', {hasText: "Why don't jet engine turbine blades melt?"});
      await row.waitFor();
      assert.match(await row.innerText(), /Waiting for you · publish/);
      assert.equal(await row.getAttribute('href'), `#/${CH}/${SLUG}`);
      await page.locator('.composer .pill', {hasText: 'Claude Sonnet'}).waitFor();
      await shot(page, 'start-desktop');
    });
    it('a starter fills the box; Shift+Enter is a new line; Enter sends and opens the new video', async () => {
      await page.getByRole('button', {name: 'How does a submarine sink on purpose?'}).click();
      assert.equal(await page.locator('#msg').inputValue(), 'How does a submarine sink on purpose?');
      await page.locator('#msg').fill('How do bridges');
      await page.locator('#msg').press('Shift+Enter');
      await page.locator('#msg').pressSequentially('carry trucks?');
      assert.equal(await page.locator('#msg').inputValue(), 'How do bridges\ncarry trucks?');
      await page.locator('#notes').fill('For kids at heart.');
      await page.locator('#msg').press('Enter');
      // Claude names it first; the owner can edit the title and folder, then starts it.
      await page.getByLabel('Title').waitFor({timeout: 20000});
      assert.equal(await page.getByLabel('Title').inputValue(), 'Named: How do bridges carry trucks?');
      assert.equal(await page.locator('#vslug').inputValue(), 'named-how-do-bridges-carry-trucks');
      await page.locator('#vslug').fill('how-do-bridges-carry-trucks');
      await page.getByRole('button', {name: 'Start the video'}).click();
      await page.waitForURL(/#\/engineering-explained\/how-do-bridges-carry-trucks$/);
      await page.locator('.claude .md', {hasText: 'Fake answer to:'}).waitFor({timeout: 20000});
      const brief = readFileSync(join(chan, 'videos', 'how-do-bridges-carry-trucks', 'brief.md'), 'utf8');
      assert.match(brief, /^# Named: How do bridges carry trucks\?/);
      assert.match(brief, /For kids at heart\./);
      await idle('how-do-bridges-carry-trucks');
    });
    it('theme toggle switches and persists over a reload', async () => {
      await page.goto(`${A.url}/#/${CH}`);
      const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      assert.equal(await theme(), 'dark');
      await page.getByRole('button', {name: 'Switch to light theme'}).click();
      assert.equal(await theme(), 'light');
      await page.reload();
      await page.getByRole('heading', {name: 'What should the next video explain?'}).waitFor();
      assert.equal(await theme(), 'light');
      await shot(page, 'start-light');
      await page.getByRole('button', {name: 'Switch to dark theme'}).click();
      assert.equal(await theme(), 'dark');
    });
    it('channel switcher lists channels and New channel; Escape closes it', async () => {
      await page.getByRole('button', {name: /Engineering explained/}).click();
      const menu = page.getByRole('menu');
      await menu.waitFor();
      await menu.getByRole('menuitem', {name: /Engineering explained/}).waitFor();
      assert.equal(await menu.getByRole('menuitem', {name: /New channel/}).getAttribute('href'), '#/_new');
      await menu.getByRole('menuitem', {name: /Engineering explained/}).focus();
      await page.keyboard.press('Escape');
      await menu.waitFor({state: 'detached'});
    });
    it('[BUG-09] the channel menu closes when you click elsewhere', async () => {
      await page.getByRole('button', {name: /Engineering explained/}).click();
      await page.getByRole('menu').waitFor();
      await page.getByRole('heading', {name: 'What should the next video explain?'}).click();
      const open = await page.getByRole('menu').count();
      if (open) await page.getByRole('button', {name: /Engineering explained/}).click();
      assert.equal(open, 0);
    });
  });

  describe('UI: hash routes and reloads', () => {
    it('each route survives a reload; unknown video shows "Video not found"', async () => {
      for (const [hash, text] of [[`#/_setup/${CH}`, 'Setup'], [`#/_analytics/${CH}`, 'Analytics · Engineering explained'], ['#/_new', 'New channel'], [`#/${CH}/${SLUG}`, null]]) {
        await page.goto(`${A.url}/${hash}`);
        await page.reload();
        if (text) await page.getByRole('heading', {level: 1, name: text}).waitFor();
        else await page.locator('.rail .step').first().waitFor();
        assert.equal(new URL(page.url()).hash, hash);
      }
      assert.equal(await page.title(), "Why don't jet engine turbine blades melt? · Studio");
      await page.goto(`${A.url}/#/${CH}/no-such-video`);
      await page.getByRole('heading', {name: 'Video not found'}).waitFor();
      await page.goto(`${A.url}/#/nope-channel`);
      await page.getByRole('heading', {name: 'What should the next video explain?'}).waitFor();
    });
  });

  describe('UI: a video', () => {
    it('image board in the page: "Review the images" when they wait for you; one row per shot with its still and layers', async () => {
      const pf = join(chan, 'videos', SLUG, 'picks.json'), before = readFileSync(pf, 'utf8'), picks = JSON.parse(before);
      delete picks.images; writeFileSync(pf, JSON.stringify(picks));
      try {
        await page.goto(`${A.url}/#/${CH}/${SLUG}`);
        await page.locator('.board-cta button', {hasText: 'Review the images'}).click();
        const dlg = page.getByRole('dialog', {name: 'Review the images'});
        await dlg.waitFor();
        const n = JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'shots.json'), 'utf8')).shots.length;
        assert.equal(await dlg.locator('.board-shot').count(), n);
        assert.ok(await dlg.locator('.board-shot').first().locator('.layer img').count() >= 1);
        await dlg.getByRole('button', {name: 'Change this'}).first().click();
        await dlg.getByRole('button', {name: 'Repaint'}).waitFor();
        await page.keyboard.press('Escape');
        await dlg.waitFor({state: 'detached'});
      } finally { writeFileSync(pf, before); await page.reload(); }
    });
    it('rail: 14 steps with states from the files; the waiting step has the red dot; "You pick"/"Auto" labels', async () => {
      await page.goto(`${A.url}/#/${CH}/${SLUG}`);
      await page.locator('.rail .step').first().waitFor();
      const steps = page.locator('.rail .step');
      assert.equal(await steps.count(), 14);
      const api_ = await video();
      for (let i = 0; i < 14; i++) assert.match(await steps.nth(i).getAttribute('class'), new RegExp(`\\b${api_.steps[i].state}\\b`));
      const pub = steps.filter({hasText: 'Publish'});
      assert.equal(await pub.getAttribute('aria-current'), 'step');
      await pub.getByLabel('waiting for you').waitFor();
      assert.match(await steps.filter({hasText: 'Facts'}).innerText(), /AUTO|Auto/i);
      assert.match(await steps.filter({hasText: 'Story'}).innerText(), /YOU PICK|You pick/i);
      await shot(page, 'video-desktop');
    });
    it('clicking a step opens the step panel (the chat does not move): now, versions, made from, feeds; Redo says what it touches first', async () => {
      const y = await page.evaluate(() => scrollY);
      await page.locator('.rail .step', {hasText: 'Voice'}).click();
      const panel = page.locator('.steppanel');
      await panel.getByRole('heading', {name: 'Voice'}).waitFor();
      assert.ok(Math.abs(await page.evaluate(() => scrollY) - y) < 300, 'the chat did not jump to a card');
      assert.equal(await page.locator('.lane[aria-label="Running for you"]').isVisible(), false);
      await panel.getByText('Earlier versions').waitFor();
      assert.match(await panel.innerText(), /Made from\s+Shots/i);
      assert.match(await panel.innerText(), /Feeds\s+Build/i);
      await panel.getByRole('button', {name: 'Redo this step'}).click();
      assert.match(await panel.innerText(), /redone after it, in order: Build, Review, Audit, Publish, Shorts/);
      await panel.getByRole('button', {name: 'Cancel'}).click();
      await panel.getByRole('button', {name: 'Close the step'}).click();
      await page.locator('.lane[aria-label="Running for you"]').waitFor();
      // the right panel: 400 px by default, resized by dragging (or arrow keys on) its edge, and remembered
      const lane = page.locator('.lane[aria-label="Running for you"]');
      assert.equal(Math.round((await lane.boundingBox()).width), 400);
      const grip = page.getByRole('separator', {name: 'Resize the right panel'});
      const g = await grip.boundingBox();
      await page.mouse.move(g.x + 4, g.y + 200); await page.mouse.down(); await page.mouse.move(g.x - 116, g.y + 200, {steps: 5}); await page.mouse.up();
      assert.equal(Math.round((await lane.boundingBox()).width), 520);
      await grip.focus(); await page.keyboard.press('ArrowRight');
      assert.equal(Math.round((await lane.boundingBox()).width), 496);
      await page.reload(); await lane.waitFor();
      assert.equal(Math.round((await lane.boundingBox()).width), 496, 'the width is remembered');
      await grip.dblclick();
      assert.equal(Math.round((await lane.boundingBox()).width), 400);
    });
    it('markdown: bold, lists, tables, headings under the page outline; raw HTML is text; only web links', async () => {
      const md = page.locator('.claude .md').first();
      assert.equal(await md.locator('strong', {hasText: 'Bold words'}).count(), 1);
      assert.equal(await md.locator('li').count(), 2);
      assert.equal(await md.locator('table').count(), 1);
      assert.equal(await md.locator('h4', {hasText: 'A heading'}).count(), 1, '# becomes h4');
      assert.equal(await md.locator('img').count(), 0, 'raw <img> not rendered');
      assert.equal(await md.locator('script').count(), 0);
      assert.equal(await page.evaluate(() => window.__xss), undefined);
      assert.match(await md.innerText(), /<img src=x onerror=/);
      assert.equal(await md.locator('a', {hasText: 'web link'}).getAttribute('href'), 'https://example.com');
      assert.equal(await md.locator('a', {hasText: 'file link'}).getAttribute('href'), '#');
      assert.equal(await md.locator('a', {hasText: 'js link'}).getAttribute('href'), '#');
    });
    it('message kinds: yours with the moment, studio notes, Claude answers', async () => {
      await page.locator('.you', {hasText: 'slower here'}).locator('.at', {hasText: '0:42'}).waitFor();
      await page.locator('.studio-note', {hasText: 'A note from the studio.'}).waitFor();
    });
    it('show block: pictures load, the video plays from the file API, a picture opens a lightbox', async () => {
      const show = page.locator('.show').first();
      const img = show.locator('img');
      await img.scrollIntoViewIfNeeded();
      await waitFor('image loaded', () => img.evaluate((el) => el.complete && el.naturalWidth > 0));
      assert.match(await img.getAttribute('src'), /file\?path=videos%2Fturbine-blades%2Fimages%2Fplane\.png/);
      assert.match(await show.locator('video').getAttribute('src'), /path=out%2Fturbine-blades%2Fen%2Fturbine-blades-en\.mp4/);
      assert.equal(await show.locator('figcaption').innerText(), 'shot 1');
      await img.click();
      await page.getByRole('dialog', {name: 'Picture'}).waitFor();
      await page.getByRole('dialog', {name: 'Picture'}).click();
      await page.getByRole('dialog', {name: 'Picture'}).waitFor({state: 'detached'});
    });
    it('[BUG-10] the lightbox closes with Escape and pictures open from the keyboard', async () => {
      const img = page.locator('.show img').first();
      await img.click();
      await page.keyboard.press('Escape');
      const stillOpen = await page.getByRole('dialog', {name: 'Picture'}).count();
      if (stillOpen) await page.getByRole('dialog', {name: 'Picture'}).click();
      assert.equal(stillOpen, 0, 'Escape did not close the lightbox');
      assert.ok(await img.evaluate((el) => el.tabIndex >= 0 || !!el.closest('button,a')), 'picture is not focusable');
    });
    it('the picture viewer pages through the pictures next to it: previous / next buttons, arrow keys, a count', async () => {
      const pics = page.locator('[data-step="look"] .pic img');
      const n = await pics.count();
      assert.ok(n >= 2, `look card set has ${n} pictures`);
      const srcs = await pics.evaluateAll((els) => els.map((e) => e.getAttribute('src')));
      await pics.first().click();
      const dlg = page.getByRole('dialog', {name: 'Picture'});
      const big = dlg.locator('img');
      assert.equal(await big.getAttribute('src'), srcs[0]);
      assert.match(await dlg.locator('.lb-count').innerText(), new RegExp(`^1 / ${n}`));
      await dlg.getByRole('button', {name: 'Next picture'}).click();
      assert.equal(await big.getAttribute('src'), srcs[1], 'Next shows the second picture (and does not close)');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await big.getAttribute('src'), srcs[0]);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await big.getAttribute('src'), srcs[n - 1], 'it wraps around');
      await dlg.getByRole('button', {name: 'Previous picture'}).click();
      assert.equal(await big.getAttribute('src'), srcs[n - 2]);
      await page.keyboard.press('Escape');
      await dlg.waitFor({state: 'detached'});
    });
    it('a picked card shows "picked", dims the others and has no buttons', async () => {
      const card = page.locator('[data-step="look"]');
      assert.match(await card.locator('.card.chosen').innerText(), /B · recommended · picked/i);
      assert.equal(await card.locator('.card.dim').count(), 2);
      // pictures are buttons that open the lightbox; no pick buttons are left
      assert.equal(await card.getByRole('button', {name: /^(Pick this|Approve|Sending…)$/}).count(), 0);
    });
    it('a paid voice option says so and asks first; dismissing sends nothing', async () => {
      const card = page.locator('[data-step="voice"]');
      assert.equal(await card.getByText('Picking makes the full voice (paid)').count(), 3);
      assert.match(await card.locator('.card').first().getByRole('button').getAttribute('class'), /\bred\b/, 'recommended is the red button');
      let asked = '';
      page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
      const sent = [];
      const onReq = (r) => { if (/\/pick$/.test(r.url())) sent.push(r.url()); };
      page.on('request', onReq);
      await card.getByRole('button', {name: 'Pick this'}).first().click();
      await page.waitForTimeout(500);
      page.off('request', onReq);
      assert.match(asked, /Make the full voice with "Brian"\? This uses your ElevenLabs credits\./);
      assert.deepEqual(sent, []);
      assert.equal(JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'picks.json'), 'utf8')).voice.title, 'Brian');
      assert.equal((await video()).jobs.some((j) => j.label === 'Full voice'), false);
    });
    it('going back: a changed script marks the voice out of date; "Make the voice again" asks first', async () => {
      const vj = join(chan, 'videos', SLUG, 'voice', 'voice.json');
      assert.equal(existsSync(vj), false);
      writeFileSync(vj, JSON.stringify({voice: 'nPczCjzI2devNBz1zQrb', chars: 3, script: '3-0'}));
      const st = (await video()).steps.find((s) => s.id === 'voice');
      assert.equal(st.stale, true);
      assert.equal(st.state, 'now');
      assert.equal((await video()).voice.name, 'Brian');
      await page.reload();
      const box = page.locator('.lane .job', {hasText: 'Voice out of date'});
      await box.waitFor();
      let asked = '';
      page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
      await box.getByRole('button', {name: 'Make the voice again'}).click();
      await page.waitForTimeout(500);
      assert.match(asked, /Make the full voice again with "Brian"\? This uses your ElevenLabs credits\./);
      assert.equal((await video()).jobs.some((j) => j.label === 'Full voice'), false);
      rmSync(vj);
      assert.equal((await video()).steps.find((s) => s.id === 'voice').stale, undefined);
    });
    it('picking in the app: recommended button is red, the pick is recorded and the card is marked', async () => {
      const card = page.locator('.group', {has: page.locator('.q', {hasText: 'Which?'})});
      const btns = card.getByRole('button', {name: 'Pick this'});
      assert.equal(await btns.count(), 2);
      assert.match(await btns.nth(1).getAttribute('class'), /\bred\b/);
      assert.doesNotMatch(await btns.nth(0).getAttribute('class'), /\bred\b/);
      await btns.nth(1).click();
      await card.locator('.card.chosen', {hasText: 'picked'}).waitFor({timeout: 15000});
      assert.equal(await card.getByRole('button').count(), 0);
      assert.equal(JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'picks.json'), 'utf8')).publish.title, 'Two');
      await idle();
    });
    it('publish card: fields, counter, thumbnails, Upload only with a title and asks first (dismissed)', async () => {
      const pub = page.locator('.pub');
      await pub.scrollIntoViewIfNeeded();
      assert.equal(await pub.locator('#pt').inputValue(), "Why Don't Jet Engine Turbine Blades Melt?");
      assert.match(await pub.locator('label[for=pt]').innerText(), /41\/100/);
      assert.equal(await pub.locator('#pt').getAttribute('maxlength'), '100');
      assert.equal(await pub.locator('#pg').inputValue(), 'jet engine, turbine');
      assert.equal(await pub.locator('#pd').inputValue(), 'Chapters\n0:00 The puzzle');
      const thumbs = pub.locator('.thumbs button');
      assert.equal(await thumbs.count(), 2);
      assert.equal(await thumbs.nth(0).getAttribute('aria-pressed'), 'true');
      await thumbs.nth(1).click();
      assert.equal(await thumbs.nth(1).getAttribute('aria-pressed'), 'true');
      assert.equal(await thumbs.nth(0).getAttribute('aria-pressed'), 'false');
      const upload = pub.getByRole('button', {name: 'Upload'});
      assert.equal(await upload.isEnabled(), true);
      await pub.locator('#pt').fill('   ');
      assert.equal(await upload.isEnabled(), false);
      await pub.locator('#pt').fill('A new title');
      assert.match(await pub.locator('label[for=pt]').innerText(), /11\/100/);
      let asked = '';
      page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
      await upload.click();
      await page.waitForTimeout(300);
      assert.equal(asked, 'Upload to YouTube now, as a private video?');
      await pub.locator('#pw').fill('2030-01-02T10:00');
      page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
      await upload.click();
      await page.waitForTimeout(300);
      assert.match(asked, /^Upload to YouTube now, public at /);
      assert.deepEqual(guarded, [], 'no upload request left the page');
      assert.equal((await video()).jobs.some((j) => /Upload/.test(j.label)), false);
    });
    it('Running for you: jobs with their last log lines, the video player, contact sheet, tools, Shorts (Upload asks first)', async () => {
      const lane = page.getByRole('complementary', {name: 'Running for you'});
      await lane.locator('.job', {hasText: 'Build a draft'}).first().waitFor();
      await lane.locator('.job', {hasText: 'Publish dry run'}).first().waitFor();
      await lane.locator('.player video').waitFor();
      assert.equal(await lane.locator('.player .h b').innerText(), 'The video');
      assert.equal(await lane.locator('.player track').count(), 1, 'captions track');
      await lane.getByRole('button', {name: 'Contact sheet'}).click();
      await page.getByRole('dialog', {name: 'Picture'}).click();
      for (const b of ['Draft', 'Build', 'Cut Shorts']) await lane.getByRole('button', {name: b, exact: true}).waitFor();
      const shorts = lane.locator('.job', {hasText: 'Shorts'}).last();
      assert.equal(await shorts.getByText('Not cut yet').count(), 2);
      let asked = '';
      page.once('dialog', (d) => { asked = d.message(); void d.dismiss(); });
      await shorts.getByRole('button', {name: 'Upload'}).click();
      await page.waitForTimeout(300);
      assert.equal(asked, 'Upload "The cooling air is 400 °C" to YouTube as a private Short?');
      assert.deepEqual(guarded, []);
      assert.match(await lane.locator('.files a').getAttribute('href'), /path=videos%2Fturbine-blades%2Fbrief\.md/);
    });
    it('"Comment at this moment" puts the time on the next message', async () => {
      const lane = page.getByRole('complementary', {name: 'Running for you'});
      await lane.locator('.player video').evaluate(async (v) => { v.muted = true; await new Promise((r) => { if (v.readyState >= 1) r(); else v.onloadedmetadata = r; }); v.currentTime = 42.5; await new Promise((r) => { v.onseeked = r; }); });
      await lane.getByRole('button', {name: 'Comment at this moment'}).click();
      await page.locator('.composer .about', {hasText: 'At 0:42'}).waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'msg');
      await page.locator('#msg').fill('the label is too small');
      await page.locator('#msg').press('Enter');
      await page.locator('.you', {hasText: 'the label is too small'}).locator('.at', {hasText: '0:42'}).waitFor();
      await idle();
      assert.match(fakeRuns().at(-1).prompt, /^\[at 0:42(, (shot [\w-]+|the end card))?\] the label is too small/);
      assert.equal(await page.locator('.composer .about').count(), 0, 'cleared after sending');
    });
    it('the Draft button starts a draft build shown under Running for you', async () => {
      const lane = page.getByRole('complementary', {name: 'Running for you'});
      const n = (await video()).jobs.length;
      await lane.getByRole('button', {name: 'Draft', exact: true}).click();
      await waitFor('a new job', async () => (await video()).jobs.length > n);
      await lane.locator('.job', {hasText: 'Build a draft'}).first().locator('.mono', {hasText: /Running|Done/}).waitFor();
      await waitFor('draft done', async () => (await video()).jobs[0].status !== 'running', 180000, 1000);
      await idle();
    });
    it('More for this video: QA, YouTube and Costs panels; YouTube shows dry run and Upload (never clicked); Escape closes', async () => {
      await page.reload();
      const lane = page.getByRole('complementary', {name: 'Running for you'});
      for (const t of ['QA', 'YouTube', 'Costs']) await lane.locator('.panel-list').getByRole('button', {name: t}).waitFor();
      await lane.locator('.panel-list').getByRole('button', {name: 'YouTube'}).click();
      const sheet = page.getByRole('dialog', {name: 'YouTube'});
      await sheet.waitFor();
      await sheet.getByRole('button', {name: 'Publish dry run'}).waitFor();
      await sheet.getByRole('button', {name: 'Upload as private'}).waitFor();
      assert.equal(await sheet.getByRole('button', {name: 'Pull analytics'}).isDisabled(), true);
      await shot(page, 'video-panel-youtube');
      await sheet.getByRole('button', {name: 'Publish dry run'}).click();
      await page.locator('.toast', {hasText: 'Started: Publish dry run'}).waitFor();
      await page.keyboard.press('Escape');
      await sheet.waitFor({state: 'detached'});
      await lane.locator('.panel-list').getByRole('button', {name: 'Costs'}).click();
      await page.getByRole('dialog', {name: 'Costs'}).locator('.stat').first().waitFor();
      await page.getByRole('dialog', {name: 'Costs'}).getByRole('button', {name: 'Close'}).click();
      await idle();
    });
  });

  describe('UI: talking in the message box (ChatGPT-style, our own speech-to-text)', () => {
    // Chrome's fake mic records a tone; the studio turns it into text with "whisper" (a stand-in that checks it was
    // handed a 16 kHz wav by ffmpeg and answers "make the title shorter"). The browser's own speech service is never used.
    let p;
    const sent = [];
    const transcribes = [];
    before(async () => {
      p = await newPage();
      await p.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = class { constructor() { throw new Error('browser speech used'); } }; });
      await p.route('**/api/transcribe**', (r) => { transcribes.push(r.request().headers()['content-type']); r.continue(); });
      // the chat POST is answered here, so no Claude starts; a 409 checks that a refused message stays in the box
      await p.route('**/videos/*/chat', (r) => r.request().method() === 'POST'
        ? (sent.push(JSON.parse(r.request().postData()).text), r.fulfill({status: 409, contentType: 'application/json', body: '{"error":"e2e: not sent"}'}))
        : r.continue());
      await p.goto(`${A.url}/#/${CH}/${SLUG}`);
      await p.locator('#msg').waitFor();
    });
    after(async () => { await p?.context().close(); });
    const buttons = () => p.locator('.composer-r button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
    const talk = async (ms = 1500) => { await p.locator('.composer-r').getByRole('button', {name: 'Talk'}).click(); await p.locator('.rec-bar .rec-time').waitFor(); await p.waitForTimeout(ms); };
    it('GET /api/dictation: ready, whisper.cpp on this computer', async () => {
      const r = await api('GET', '/api/dictation');
      assert.equal(r.json.ready, true); assert.equal(r.json.engine, 'whisper.cpp');
    });
    it('POST /api/transcribe: junk audio is a clear error, empty is 400, no x-vp-studio is refused', async () => {
      assert.equal((await fetch(`${A.url}/api/transcribe`, {method: 'POST', headers: {'x-vp-studio': '1'}, body: ''})).status, 400);
      const j = await fetch(`${A.url}/api/transcribe`, {method: 'POST', headers: {'x-vp-studio': '1'}, body: 'not audio at all'});
      assert.equal(j.status, 500); assert.match((await j.json()).error, /could not read the recording/);
      assert.equal((await fetch(`${A.url}/api/transcribe`, {method: 'POST', body: 'x'})).status, 403);
    });
    it('an empty box has one main button: the mic', async () => {
      await p.locator('#msg').fill('');
      assert.deepEqual(await buttons(), ['Talk']);
    });
    it('talking shows a timer, the live mic wave and the words so far, and only Cancel and Send', async () => {
      await talk(800);
      assert.deepEqual(await buttons(), ['Cancel talking', 'Send']);
      assert.equal(await p.locator('.wave i').count(), 64);
      await waitFor('live words', async () => (await p.locator('#msg').inputValue()) === 'Make the title shorter', 8000);
      assert.match(await p.locator('.rec-time').innerText(), /^0:0\d$/);
    });
    it('Send stops the mic, transcribes on the studio computer and sends in one tap; a refused message stays in the box', async () => {
      await p.getByRole('button', {name: 'Send'}).click();
      await waitFor('sent', async () => sent.length === 1, 15000);
      assert.equal(sent[0], 'Make the title shorter');
      assert.match(transcribes[0] ?? '', /^audio\//);
      await waitFor('box restored', async () => (await p.locator('#msg').inputValue()) === 'Make the title shorter', 3000);
      assert.deepEqual(await buttons(), ['Talk', 'Send'], 'text in the box: mic and Send');
    });
    it('Cancel drops the recording without transcribing it', async () => {
      await p.locator('#msg').fill('');
      const n = transcribes.length;
      await talk(500);
      await p.getByRole('button', {name: 'Cancel talking'}).click();
      await waitFor('mic off', async () => (await buttons()).join() === 'Talk', 3000);
      assert.equal(await p.locator('#msg').inputValue(), '');
      assert.equal(transcribes.length, n);
    });
    it('tapping the words stops the mic and keeps them to edit; Enter sends', async () => {
      await talk();
      await p.locator('#msg').click();
      await waitFor('mic off, words kept', async () => (await buttons()).join() === 'Talk,Send', 15000);
      assert.equal(await p.locator('#msg').inputValue(), 'Make the title shorter');
      await p.locator('#msg').press('End');
      await p.keyboard.type(' please');
      await p.locator('#msg').press('Enter');
      await waitFor('sent again', async () => sent.length === 2, 5000);
      assert.equal(sent[1], 'Make the title shorter please');
    });
  });

  describe('Channel onboarding with Claude (fake Claude)', () => {
    it('channel-draft: too short is 400; a brief becomes name, audience and instructions', async () => {
      assert.equal((await api('POST', '/api/channel-draft', {brief: 'bridges'})).status, 400);
      const r = await api('POST', '/api/channel-draft', {brief: 'um so a channel about how everyday machines work, for curious adults in India, no engineering background'});
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.equal(r.json.draft.name, 'Machines Up Close');
      assert.equal(r.json.draft.country, 'IN');
      assert.equal(r.json.draft.handle, '@machinesupclose');
      assert.match(r.json.draft.instructions, /Start from the real object/);
      assert.match(fakeRuns().at(-1).args.join(' '), /--disallowedTools [^ ]*Write/, 'drafts run read-only');
    });
    it('vp style add <file>: contact sheets, a guide, the Style references line; the video itself is deleted', async () => {
      const root = chan;
      const clip = join(tmp, 'example.mp4');
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=12', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', clip]);
      const r = spawnSync(process.execPath, [join(REPO, 'cli', 'vp.mjs'), '--channel', root, 'style', 'add', clip, '--id', 'example'],
        {cwd: root, encoding: 'utf8', env: {...process.env, STUDIO_CLAUDE_BIN: FAKE_CLAUDE, FAKE_CLAUDE_LOG: fakeLog, STUDIO_WHISPER_BIN: FAKE_WHISPER, STUDIO_WHISPER_MODEL: FAKE_WHISPER}, timeout: 180000});
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const d = join(root, 'style', 'example');
      assert.match(readFileSync(join(d, 'style.md'), 'utf8'), /A fake study of the example/);
      assert.ok(readdirSync(d).some((f) => /^sheet-\d+\.jpg$/.test(f)));
      assert.equal(existsSync(join(d, 'video.mp4')), false, 'the downloaded or copied video is deleted');
      assert.match(readFileSync(join(root, 'CLAUDE.md'), 'utf8'), /## Style references/);
      assert.match(fakeRuns().at(-1).prompt, /^STYLE_GUIDE/);
    });
    it('settings list the guide; instructions-draft folds it in under "How this channel explains"', async () => {
      const st = (await api('GET', `/api/channels/${CH}/settings`)).json;
      assert.deepEqual(st.style.guides.map((g) => g.id), ['example']);
      const r = await api('POST', `/api/channels/${CH}/instructions-draft`, {});
      assert.equal(r.status, 200, JSON.stringify(r.json));
      assert.match(r.json.text, /## How this channel explains\n\n### Who it is for\nRewritten from the style guides\./);
      assert.deepEqual(r.json.sources.styles, ['example']);
      assert.match(fakeRuns().at(-1).prompt, /<style_guide from="example">/);
    });
    it('upload an example video from the browser (Setup): studied like a link; the uploaded file is deleted', async () => {
      const clip = join(tmp, 'my clip.mp4');
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=500:duration=8', '-shortest', '-c:v', 'libx264', '-c:a', 'aac', clip]);
      assert.equal((await fetch(`${A.url}/api/channels/${CH}/style-upload?name=notes.txt`, {method: 'PUT', headers: {'x-vp-studio': '1'}, body: 'x'.repeat(2000)})).status, 400);
      const p = await newPage();
      await p.goto(`${A.url}/#/_setup/${CH}`);
      await p.locator('.style-row').waitFor();
      await p.locator('.style-row input[type=file]').setInputFiles(clip);
      await waitFor('the uploaded video studied', async () => existsSync(join(chan, 'style', 'my-clip', 'style.md')), 120000);
      await waitFor('the job done', async () => (await api('GET', `/api/channels/${CH}/panels`)).json.jobs.some((j) => j.command.includes('--remove-source') && j.status === 'done'), 30000);
      assert.deepEqual(readdirSync(join(chan, 'style', '_uploads')), [], 'the upload is deleted after the study');
      await p.locator('.style-row a', {hasText: 'my-clip'}).or(p.locator('.style-row a', {hasText: 'my clip'})).first().waitFor({timeout: 15000});
      await p.context().close();
    });
    it('style: a bad link is 400; reading YouTube needs the connection (409)', async () => {
      assert.equal((await api('POST', `/api/channels/${CH}/style`, {url: 'not a link'})).status, 400);
      const y = await api('POST', `/api/channels/${CH}/style`, {youtube: true});
      assert.ok([409].includes(y.status), JSON.stringify(y.json));
    });
  });

  describe('UI: Setup', () => {
    it('instructions save to CLAUDE.md (Save is off until you change something)', async () => {
      await page.goto(`${A.url}/#/_setup/${CH}`);
      const ta = page.locator('#instr');
      await ta.waitFor();
      const save = page.getByRole('button', {name: 'Save instructions'});
      assert.equal(await save.isDisabled(), true);
      await ta.fill('# Channel rules\nAlways start from the real object.');
      await save.click();
      await page.locator('.toast', {hasText: 'Instructions saved'}).waitFor();
      assert.equal(readFileSync(join(chan, 'CLAUDE.md'), 'utf8'), '# Channel rules\nAlways start from the real object.\n');
      assert.equal(await save.isDisabled(), true);
    });
    it('model selects save channel.yaml explainer: company, then its model', async () => {
      const yaml = () => parseYaml(readFileSync(join(chan, 'channel.yaml'), 'utf8')).explainer;
      await page.getByLabel('Lead (the chat): model').selectOption('haiku');
      await waitFor('chat saved', () => yaml().chat === 'haiku');
      await page.getByLabel('Research and facts: company').selectOption('codex');
      await waitFor('research on codex', () => /^codex:/.test(yaml().research));
      await page.getByLabel('Research and facts: model').selectOption('gpt-6-luna');
      await waitFor('research model', () => yaml().research === 'codex:gpt-6-luna');
      await page.getByLabel('Images', {exact: true}).selectOption('agy');
      await waitFor('images saved', () => yaml().images === 'agy');
      assert.equal(yaml().chat, 'haiku');
      assert.deepEqual(await page.getByLabel('Lead (the chat): company').locator('option').allInnerTexts(), ['Claude', 'ChatGPT', 'Gemini'], 'any company can lead');
      assert.ok(await page.locator('.acct', {hasText: 'Used by: Research and facts'}).count(), 'accounts say which jobs use a company');
    });
    it('[BUG-16] two quick model changes both stick', async () => {
      const yaml = () => parseYaml(readFileSync(join(chan, 'channel.yaml'), 'utf8')).explainer;
      await page.getByLabel('Second opinion: model').selectOption('opus');
      await page.getByLabel('Images', {exact: true}).selectOption('codex');
      await waitFor('images saved', () => yaml().images === 'codex').catch(() => {});
      await sleep(1000);
      assert.deepEqual([yaml().critic, yaml().images], ['opus', 'codex']);
    });
    it('add a (fake) key: password field, "Key added", value never shown again', async () => {
      const row = page.locator('.kv', {hasText: 'ElevenLabs API key'});
      await row.getByRole('button', {name: 'Add key'}).click();
      const input = row.getByLabel('ElevenLabs API key');
      assert.equal(await input.getAttribute('type'), 'password');
      await input.fill(FAKE_KEY);
      await row.getByRole('button', {name: 'Save'}).click();
      await row.getByText('Key added').waitFor();
      assert.equal(await page.content().then((h) => h.includes(FAKE_KEY)), false);
      await page.reload();
      await page.locator('.kv', {hasText: 'ElevenLabs API key'}).getByText('Key added').waitFor();
      assert.equal(await page.content().then((h) => h.includes(FAKE_KEY)), false);
      await api('PUT', `${B()}/keys/ELEVENLABS_API_KEY`, {value: ''});
    });
    it('this computer: checks with their state; phones and tablets: local only', async () => {
      await page.locator('.check', {hasText: 'Claude Code installed'}).waitFor({timeout: 20000});
      assert.match(await page.locator('.check', {hasText: 'Claude Code installed'}).innerText(), /9\.9\.9/);
      await page.getByText('Only this computer can open the studio now').waitFor();
      await shot(page, 'setup-desktop');
    });
  });

  describe('UI: Analytics', () => {
    it('numbers match the ledger; a row opens its breakdown; Channel tools tabs switch', async () => {
      await page.goto(`${A.url}/#/_analytics/${CH}`);
      await page.getByRole('heading', {name: 'Analytics · Engineering explained'}).waitFor();
      const stat = (n) => page.locator('.stat', {hasText: n}).locator('b');
      assert.equal(await stat('Views, 28 days').innerText(), '12.3k');
      assert.equal(await stat('Avg watched').innerText(), '41%');
      assert.equal(await stat('Spent this month').innerText(), '$0.30');
      const row = page.locator('table.t tbody tr', {hasText: "Why don't jet engine turbine blades melt?"});
      assert.match(await row.innerText(), /\$5\.30 so far/);
      await row.click();
      await page.getByRole('heading', {name: "Why don't jet engine turbine blades melt?: where the money went"}).waitFor();
      assert.match(await page.locator('.kv', {hasText: 'ElevenLabs voice'}).innerText(), /\$5\.30/);
      const tabs = page.getByRole('tab');
      assert.deepEqual(await tabs.allInnerTexts().then((t) => t.map((x) => x.toLowerCase())), ['assets', 'queue', 'youtube', 'costs']);
      for (const t of ['Queue', 'YouTube', 'Costs', 'Assets']) {
        await page.getByRole('tab', {name: t}).click();
        assert.equal(await page.getByRole('tab', {name: t}).getAttribute('aria-selected'), 'true');
        await page.waitForTimeout(300);
        assert.equal(await page.locator('.panel .failed').count(), 0, `${t} panel error`);
      }
      assert.equal(await page.getByRole('button', {name: 'Check drafts'}).isDisabled(), true);
      await page.getByRole('tab', {name: 'YouTube'}).click();
      await page.getByRole('button', {name: 'Check YouTube sign-in'}).click();
      await page.locator('.toast', {hasText: 'Started: Check YouTube sign-in'}).waitFor();
      await page.locator('.job', {hasText: 'Check YouTube sign-in'}).first().waitFor({timeout: 15000});
      await shot(page, 'analytics-desktop');
    });
  });

  describe('UI: phones and tablets, keyboard', () => {
    for (const [w, h, tag] of [[375, 812, 'phone'], [768, 1024, 'tablet']]) {
      it(`${tag} ${w}px: nothing overflows sideways on any page; key controls are reachable`, async () => {
        const p = await newPage({width: w, height: h});
        // Setup at phone width is checked on its own below (BUG-17: a long workspace path).
        for (const hash of [`#/${CH}`, `#/${CH}/${SLUG}`, ...(w > 400 ? [`#/_setup/${CH}`] : []), `#/_analytics/${CH}`, '#/_new']) {
          await p.goto(`${A.url}/${hash}`);
          await p.waitForTimeout(hash.includes('_setup') ? 2500 : 1200);
          const o = await overflowX(p);
          assert.equal(o.scrollWidth, o.width, `${hash}: ${o.bad.join(', ')}`);
          assert.deepEqual(o.bad, [], hash);
          if (hash === `#/${CH}/${SLUG}`) {
            for (const loc of [p.locator('.rail .step', {hasText: 'Publish'}), p.locator('.composer-r .round.inv'),  // the box's main button (the mic when empty, Send with words)
 p.getByRole('complementary', {name: 'Running for you'}).getByRole('button', {name: 'Draft', exact: true}),
              p.getByRole('button', {name: 'Comment at this moment'}), p.locator('.panel-list').getByRole('button', {name: 'YouTube'})]) {
              await loc.scrollIntoViewIfNeeded();
              const b = await loc.boundingBox();
              assert.ok(b && b.x >= 0 && b.x + b.width <= w + 1 && b.height >= 24, `reachable: ${await loc.innerText().catch(() => '?')} ${JSON.stringify(b)}`);
            }
            await shot(p, `video-${tag}`);
          }
          if (hash === `#/${CH}`) await shot(p, `start-${tag}`);
        }
        for (const n of ['Videos', 'Analytics', 'Setup']) assert.ok(await p.getByRole('link', {name: n}).isVisible());
        assert.ok(await p.getByRole('button', {name: /theme/}).isVisible());
        assert.deepEqual(p.errors, []);
        await p.context().close();
      });
    }
    it('[BUG-17] Setup at 375 px: a long workspace path wraps instead of widening the page', async () => {
      const p = await newPage({width: 375, height: 812});
      await p.goto(`${A.url}/#/_setup/${CH}`);
      await p.locator('.check').first().waitFor({timeout: 20000});
      const o = await overflowX(p);
      await shot(p, 'setup-phone');
      await p.context().close();
      assert.deepEqual(o.bad, []);
      assert.equal(o.scrollWidth, o.width);
    });
    it('keyboard: Tab reaches the header controls, each with a visible focus ring', async () => {
      await page.goto(`${A.url}/#/${CH}`);
      await page.getByRole('heading', {name: 'What should the next video explain?'}).waitFor();
      await page.locator('a.brand').focus();
      await page.keyboard.press('Shift+Tab');
      const seen = [];
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press('Tab');
        seen.push(await page.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return {t: (e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 30), ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0}; }));
      }
      for (const name of ['Studio', 'Videos', 'Analytics', 'Setup', 'Engineering explained', 'Switch to light theme']) {
        const hit = seen.find((x) => x.t.includes(name));
        assert.ok(hit, `${name} reachable by Tab (${JSON.stringify(seen.map((x) => x.t))})`);
        assert.ok(hit.ring, `${name} has a focus ring`);
      }
    });
    it('[BUG-11] the message box shows where the keyboard focus is', async () => {
      await page.locator('#msg').focus();
      const s = await page.evaluate(() => { const e = document.activeElement; const c = getComputedStyle(e); const box = getComputedStyle(e.closest('.composer')); return {outline: c.outlineStyle, width: c.outlineWidth, boxBorder: box.borderColor, shadow: box.boxShadow}; });
      await page.locator('#notes').focus();
      const unfocusedBorder = await page.evaluate(() => getComputedStyle(document.querySelector('.composer')).borderColor);
      assert.ok(s.outline !== 'none' || s.boxBorder !== unfocusedBorder || s.shadow !== 'none', JSON.stringify(s));
    });
    it('keyboard: the steps, pick buttons and Analytics rows are buttons/focusable', async () => {
      await page.goto(`${A.url}/#/${CH}/${SLUG}`);
      await page.locator('.rail .step').first().waitFor();
      assert.equal(await page.locator('.rail button.step').count(), 13);
      await page.goto(`${A.url}/#/_analytics/${CH}`);
      const row = page.locator('table.t tbody tr').first();
      await row.waitFor();
      assert.equal(await row.getAttribute('tabindex'), '0');
    });
  });

  describe('vp CLI (free commands) on the copy', () => {
    const vp = (...a) => spawnSync(process.execPath, [VP, '--channel', chan, ...a], {cwd: chan, encoding: 'utf8', env: {...process.env, ELEVENLABS_API_KEY: ''}, timeout: 180000});
    it('explainer status / check / sheet / times', () => {
      const st = vp('explainer', 'status', SLUG);
      assert.equal(st.status, 0);
      assert.match(st.stdout, /→ Publish/);
      const ck = vp('explainer', 'check', SLUG);
      assert.equal(ck.status, 0, ck.stderr);
      assert.match(ck.stdout, /ok: 16 shots/);
      assert.equal(vp('explainer', 'check', 'no-such-video').status, 1);
      assert.equal(vp('explainer', 'status', '../../etc').status, 1);
      const sh = vp('explainer', 'sheet', SLUG);
      assert.equal(sh.status, 0, sh.stderr);
      assert.ok(existsSync(join(chan, 'out', SLUG, 'en', 'sheet.png')));
      const t = vp('explainer', 'times', SLUG);
      assert.equal(t.status, 0, t.stderr);
      assert.match(t.stdout, /16 shots timed/);
    });
    it('explainer music: the library with licences; --use sets the soundtrack; a track with no licence note says so; --make is paid', () => {
      const l = vp('explainer', 'music', SLUG);
      assert.equal(l.status, 0, l.stderr);
      assert.match(l.stdout, /calm\.wav\s+0:04\s+YouTube Audio Library, no attribution/);
      assert.match(l.stdout, /unknown\.wav\s+0:03\s+\(licence not noted/);
      const u = vp('explainer', 'music', SLUG, '--use', 'calm.wav');
      assert.equal(u.status, 0, u.stderr);
      const mj = JSON.parse(readFileSync(join(chan, 'videos', SLUG, 'music.json'), 'utf8'));
      assert.equal(mj.file, 'music/calm.wav');
      assert.equal(mj.licence, 'YouTube Audio Library, no attribution');
      utimesSync(join(chan, 'videos', SLUG, 'music.json'), 1e9, 1e9);
      assert.equal(vp('explainer', 'music', SLUG, '--use', '../channel.yaml').status, 1);
      const m = vp('explainer', 'music', SLUG, '--make', 'calm piano');
      assert.equal(m.status, 1);
      assert.match(m.stdout + m.stderr, /paid: add --confirm/);
    });
    it('explainer scenes: a shot\'s Remotion scene renders to frames (props: duration and the shot\'s words), and the build plays them as the shot\'s picture', {timeout: 300000}, () => {
      const shotsF = join(chan, 'videos', SLUG, 'shots.json'), before = readFileSync(shotsF, 'utf8');
      const proj = join(chan, 'scenes');
      mkdirSync(join(proj, 'node_modules', '.bin'), {recursive: true}); mkdirSync(join(proj, 'src'), {recursive: true});
      writeFileSync(join(proj, 'package.json'), '{"name": "scenes", "private": true}');
      writeFileSync(join(proj, 'src', 'index.ts'), '// fake');
      // A stand-in remotion: records its arguments, writes 3 pure red frames.
      writeFileSync(join(proj, 'node_modules', '.bin', 'remotion'), `#!/bin/sh\necho "$@" > "${join(proj, 'args.txt')}"\ncase "$(basename "$4")" in *.*) echo "Error: The output directory of the image sequence cannot have an extension." >&2; exit 1;; esac\nmkdir -p "$4"\nfor i in 0 1 2; do ffmpeg -v error -y -f lavfi -i color=c=red:s=1920x1080 -frames:v 1 "$4/element-$i.png"; done\n`, {mode: 0o755});
      try {
        const sh = JSON.parse(before);
        assert.equal(vp('explainer', 'scenes', SLUG).status, 1, 'no shot has a scene yet');
        sh.shots[0].scene = 'spin';
        writeFileSync(shotsF, JSON.stringify(sh));
        const r = vp('explainer', 'scenes', SLUG);
        assert.equal(r.status, 0, r.stderr + r.stdout);
        assert.match(r.stdout, /3 frames -> videos\/turbine-blades\/scenes\/spin/);
        const args = readFileSync(join(proj, 'args.txt'), 'utf8');
        assert.match(args, /^render src\/index\.ts spin \S+scenes\/spin-rendering --sequence/);
        const props = JSON.parse(args.match(/--props=(\{.*\})/)[1]);
        assert.equal(props.shot, sh.shots[0].id);
        assert.ok(props.duration > 0 && props.words.length > 1 && props.words.every(([w, t]) => typeof w === 'string' && t >= 0 && t < props.duration));
        const b = vp('explainer', 'build', SLUG, '--draft');
        assert.equal(b.status, 0, b.stderr);
        const px = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', join(chan, 'out', SLUG, 'en', `${SLUG}-en-draft.mp4`), '-frames:v', '1', '-vf', 'crop=8:8:0:0,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
        assert.ok(px[0] > 200 && px[1] < 60 && px[2] < 60, `the first shot plays the red scene, got ${[...px]}`);
        sh.shots[0].scene = 'nope';
        writeFileSync(shotsF, JSON.stringify(sh));
        assert.match(vp('explainer', 'build', SLUG, '--draft').stderr, /scene nope is not rendered yet/);
      } finally {
        writeFileSync(shotsF, before);
        rmSync(proj, {recursive: true, force: true}); rmSync(join(chan, 'videos', SLUG, 'scenes'), {recursive: true, force: true});
        rmSync(join(chan, 'out', SLUG, 'en', `${SLUG}-en-draft.mp4`), {force: true});
      }
    });
    it('explainer voice is refused without --confirm (nothing spent)', () => {
      const r = vp('explainer', 'voice', SLUG, '--voice', 'nPczCjzI2devNBz1zQrb');
      assert.equal(r.status, 1);
      assert.match(r.stdout + r.stderr, /add --confirm/);
    });
    it('publish is a dry run without --upload', () => {
      const r = vp('publish', SLUG);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /dry run \(nothing is sent; add --upload\)/);
      assert.equal(existsSync(join(chan, 'videos', SLUG, 'publish', 'youtube.json')), false);
    });
    it('explainer shorts --only 3 renders that Short', {timeout: 240000}, () => {
      const r = vp('explainer', 'shorts', SLUG, '--only', '3');
      assert.equal(r.status, 0, r.stderr);
      assert.ok(existsSync(join(chan, 'out', SLUG, 'shorts', `${SLUG}-short-3.mp4`)));
    });
    it('[BUG-25] explainer status of an unknown video fails', () => {
      const r = vp('explainer', 'status', 'no-such-video');
      assert.notEqual(r.status, 0);
    });
    it('[BUG-12] explainer shorts --only <missing id> says the cut does not exist', () => {
      const r = vp('explainer', 'shorts', SLUG, '--only', '99');
      assert.notEqual(r.status, 0, `exit ${r.status}, output: ${(r.stdout + r.stderr).trim() || '(none)'}`);
    });
  });

  describe('error state: the server stops', () => {
    it('[BUG-13] an open page says so when the studio server stops', async () => {
      const p = await newPage();
      const S2 = await startStudio(chan, {STUDIO_CLAUDE_BIN: FAKE_CLAUDE, FAKE_CLAUDE_LOG: fakeLog, ELEVENLABS_API_KEY: ''});
      await p.goto(`${S2.url}/#/${CH}/${SLUG}`);
      await p.locator('.rail .step').first().waitFor();
      await S2.stop();
      await p.waitForTimeout(10000);
      const text = await p.locator('body').innerText();
      await p.context().close();
      assert.match(text, /not answering|not reachable|cannot reach|offline/i);
    });
  });
});

// ===================================================================== first run: an empty workspace
describe('vp studio e2e: empty workspace, New channel', {skip: !pw ? 'playwright not found' : false}, () => {
  let dir, E, eapi, b, p;
  before(async () => {
    dir = mkdtempSync(join(tmpdir(), 'vp-studio-e2e-empty-'));
    E = await startStudio(dir, {STUDIO_CLAUDE_BIN: join(dir, 'no-claude-here'), ELEVENLABS_API_KEY: ''});
    eapi = mkApi(E.url);
    b = await launch();
  }, {timeout: 120000});
  after(async () => { await b?.close(); await E?.stop(); if (!process.env.KEEP_E2E) rmSync(dir, {recursive: true, force: true}); });

  it('no channel: the start page offers New channel', async () => {
    assert.deepEqual((await eapi('GET', '/api/workspace')).json.channels, []);
    const c = await b.newContext({viewport: {width: 1280, height: 800}, deviceScaleFactor: 1, serviceWorkers: 'block'});
    p = await c.newPage();
    await p.goto(E.url);
    await p.getByRole('heading', {name: 'Set up your first channel'}).waitFor();
    await p.getByText('Claude Code is not set up').count();
    await p.getByRole('link', {name: 'New channel'}).click();
    await p.getByRole('heading', {name: 'New channel'}).waitFor();
    await shot(p, 'new-channel');
  });
  it('New channel starts as a conversation; without Claude Code the draft says why and keeps the words', async () => {
    await p.locator('#msg').fill('A channel about bridges and how they stand up, for curious adults in India.');
    await p.locator('#msg').press('Enter');
    await p.locator('.toast.err', {hasText: /Claude Code is not signed in/}).waitFor();
    assert.match(await p.locator('#msg').inputValue(), /bridges/);
    await p.getByRole('button', {name: 'Fill it in myself'}).click();
  });
  it('validation: the button needs a name; a bad country is refused with a message', async () => {
    const make = p.getByRole('button', {name: 'Make the channel'});
    assert.equal(await make.isDisabled(), true);
    await p.getByLabel('Name', {exact: true}).fill('Bridges Explained');
    await p.getByLabel('Country (2 letters, optional)').fill('USA');
    await make.click();
    await p.locator('.toast.err', {hasText: /country/}).waitFor();
    assert.equal(existsSync(join(dir, 'workspace.yaml')), false);
  });
  it('makes the channel: folder, channel.yaml, CLAUDE.md with the instructions, git repo, workspace.yaml; opens it', async () => {
    await p.getByLabel('Country (2 letters, optional)').fill('in');
    await p.getByLabel('YouTube handle (optional)').fill('bridges-explained');
    await p.getByLabel('What it explains').fill('how bridges stand up');
    await p.getByLabel('Channel instructions · every video starts from these').fill('Open on a puzzle.');
    await p.getByRole('button', {name: 'Make the channel'}).click();
    await p.waitForURL(/#\/bridges-explained$/, {timeout: 60000});
    await p.getByRole('heading', {name: 'What should the next video explain?'}).waitFor();
    const root = join(dir, 'bridges-explained');
    const y = parseYaml(readFileSync(join(root, 'channel.yaml'), 'utf8'));
    assert.equal(y.name, 'Bridges Explained');
    assert.equal(y.handle, '@bridges-explained');
    assert.equal(y.audience.country, 'IN');
    assert.equal(y.audience.niche, 'how bridges stand up');
    assert.match(readFileSync(join(root, 'CLAUDE.md'), 'utf8'), /## How this channel explains\n\nOpen on a puzzle\./);
    assert.ok(existsSync(join(root, '.git')));
    assert.match(readFileSync(join(dir, 'workspace.yaml'), 'utf8'), /- bridges-explained/);
    assert.equal((await eapi('POST', '/api/channels', {name: 'Bridges Explained'})).status, 409);
  });
  it('a new video while Claude Code is missing: the video is made and the chat says why Claude did not start', async () => {
    await p.locator('#msg').fill('Why do bridges sway?');
    await p.locator('#msg').press('Enter');
    await p.locator('.toast.err', {hasText: /Claude Code is not signed in/}).waitFor();
    await p.locator('.studio-note', {hasText: 'Claude could not start'}).waitFor();
  });
  it('the channel is still there after a restart', async () => {
    await E.stop();
    E = await startStudio(dir, {STUDIO_CLAUDE_BIN: join(dir, 'no-claude-here')});
    eapi = mkApi(E.url);
    assert.deepEqual((await eapi('GET', '/api/workspace')).json.channels.map((c) => c.id), ['bridges-explained']);
  });
  it('[BUG-14] a channel made from a studio started inside a channel repo survives a restart', async () => {
    // "Inside a channel repo, npx vp studio works without a workspace": --workspace pointing at the channel itself.
    const lone = join(dir, 'bridges-explained');
    const L = await startStudio(lone, {STUDIO_CLAUDE_BIN: join(dir, 'no-claude-here')});
    const lapi = mkApi(L.url);
    const r = await lapi('POST', '/api/channels', {name: 'Second Channel'});
    assert.equal(r.status, 200);
    await L.stop();
    const L2 = await startStudio(lone, {STUDIO_CLAUDE_BIN: join(dir, 'no-claude-here')});
    const ids = (await mkApi(L2.url)('GET', '/api/workspace')).json.channels.map((c) => c.id);
    await L2.stop();
    assert.ok(ids.includes('second-channel'), `channels after restart: ${ids.join(', ')}`);
  });
  it('[BUG-15] two channels with non-Latin names get their own folders', async () => {
    const r1 = await eapi('POST', '/api/channels', {name: 'Мосты'});
    const r2 = await eapi('POST', '/api/channels', {name: 'Туннели'});
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200, `second: ${r2.json.error}`);
  });
});
