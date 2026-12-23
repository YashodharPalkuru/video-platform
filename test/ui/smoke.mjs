/**
 * The studio's screens in a real browser, on every pull request: they open, nothing throws, and nothing runs off a phone.
 * A made-up channel and a stand-in for Claude: no plan quota, no paid call, no upload. The long run on a full channel is
 * test/e2e/studio.e2e.mjs.
 *   npm run studio:build && node --test test/ui/smoke.mjs        (about 20 s)
 * Playwright: `npm i --no-save playwright-core` or any installed one (PLAYWRIGHT_MODULE=<folder>); its own Chromium or Chrome.
 */
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const repo = fileURLToPath(new URL('../..', import.meta.url)), ws = mkdtempSync(join(tmpdir(), 'vp-ui-')), root = join(ws, 'chan'), v = join(root, 'videos', 'spoon');
const require = createRequire(import.meta.url);
const playwright = () => {
  for (const m of [process.env.PLAYWRIGHT_MODULE, 'playwright-core', 'playwright']) { try { if (m) return require(m); } catch { /* the next one */ } }
  throw new Error('Playwright is not installed: npm i --no-save playwright-core');
};
let server, browser, base;
const errors = [];

before(async () => {
  cpSync(join(repo, 'examples/minimal'), root, {recursive: true});
  writeFileSync(join(ws, 'workspace.yaml'), 'version: 1\nchannels: [chan]\n');
  mkdirSync(v, {recursive: true});
  const put = (name, text, minute) => { writeFileSync(join(v, name), text); utimesSync(join(v, name), minute * 60, minute * 60); };
  put('brief.md', '# Why a metal spoon gets hot\n', 1); put('story.md', 'A spoon.\n', 3);
  put('facts.md', '1. Copper conducts. https://example.org/a\n', 9); // after the story: "look at this"
  put('shots.json', JSON.stringify({shots: [{id: '1', line: 'Why does a spoon get hot?', image: 'grid'}]}), 10);
  server = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), 'studio', '--workspace', ws, '--port', '0', '--no-open'], {
    env: {...process.env, STUDIO_CLAUDE_BIN: join(repo, 'test/e2e/fake-claude.mjs'), ELEVENLABS_API_KEY: '', HARNESS_PLATFORM_STORE: join(ws, 'every')}, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32'});
  let out = '';
  base = await new Promise((ok, no) => {
    const see = (b) => { out += b; const m = out.match(/http:\/\/(?:localhost|127\.0\.0\.1):\d+/); if (m) ok(m[0]); };
    server.stdout.on('data', see); server.stderr.on('data', see);
    server.on('close', () => no(new Error(`the studio stopped:\n${out}`)));
    setTimeout(() => no(new Error(`the studio did not start:\n${out}`)), 30_000).unref();
  });
  const {chromium} = playwright();
  browser = await chromium.launch().catch(() => chromium.launch({channel: 'chrome'}));
});
after(async () => {
  await browser?.close();
  // the studio and what it started write until they are gone: the folder goes after them
  if (server?.pid) { const gone = new Promise((ok) => server.once('close', ok)); try { process.kill(process.platform === 'win32' ? server.pid : -server.pid); } catch { /* gone */ } await Promise.race([gone, new Promise((ok) => setTimeout(ok, 5000))]); }
  rmSync(ws, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
});

/** A lesson the video's lead proposes, through the harness tools as its engine would. */
const propose = (text) => new Promise((ok, no) => {
  const kid = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), '--channel', root, 'harness', 'serve', '--run', 'lead-spoon'], {stdio: ['pipe', 'pipe', 'inherit'], env: {...process.env, HARNESS_PLATFORM_STORE: join(ws, 'every')}});
  const say = (m) => kid.stdin.write(`${JSON.stringify({jsonrpc: '2.0', ...m})}\n`);
  let out = '';
  kid.stdout.on('data', (b) => { out += b; if (out.includes('waits for the owner')) kid.stdin.end(); });
  kid.on('close', () => (out.includes('waits for the owner') ? ok() : no(new Error(out))));
  say({method: 'initialize', id: 0, params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'test', version: '1'}}});
  say({method: 'notifications/initialized'});
  say({method: 'tools/call', id: 1, params: {name: 'memory_propose', arguments: {text, source: 'spoon'}}});
});

const open = async (path, viewport = {width: 1280, height: 860}) => {
  const page = await browser.newPage({viewport});
  page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
  await page.goto(`${base}/#${path}`);
  return page;
};

test('Home lists the video and opens it', async () => {
  const p = await open('/');
  await p.getByText('Why a metal spoon gets hot').first().click();
  await p.locator('.step', {hasText: 'Topic'}).waitFor();
  assert.equal(await p.locator('.step').count() >= 13, true);
  await p.close();
});

test('a step whose source changed says so; "Still fine" keeps it', async () => {
  const p = await open('/chan/spoon'), story = p.locator('.step', {hasText: 'Story'});
  await story.getByText('The facts changed after the story').waitFor();
  await story.click();
  await p.getByRole('button', {name: 'Still fine, keep it'}).click();
  await story.getByText('Look at this').waitFor({state: 'detached'});
  assert.ok(JSON.parse(readFileSync(join(v, 'checked.json'), 'utf8')).story);
  await p.close();
});

test('a message is answered in the chat, with a card to pick from', async () => {
  const p = await open('/chan/spoon');
  await p.getByPlaceholder(/Message/).fill('Make it shorter');
  await p.keyboard.press('Enter');
  await p.getByRole('button', {name: /Pick this|Approve/}).first().waitFor({timeout: 20_000});
  await p.close();
});

test('a template decides at the start; one line changed is for that video only', async () => {
  const p = await open('/');
  await p.getByLabel('Template', {exact: true}).selectOption('big-question');
  await p.getByText("I won't stop to ask").waitFor();
  assert.equal(await p.getByLabel('Style', {exact: true}).inputValue(), 'comic');
  await p.getByLabel('Style', {exact: true}).selectOption('painted');
  await p.getByLabel('Music', {exact: true}).selectOption('none');
  await p.locator('#msg').fill('How does a dam hold back a lake?');
  await p.keyboard.press('Enter');
  const name = p.locator('#vslug'); await name.waitFor(); await name.fill('dam');
  await p.getByRole('button', {name: /^Start/}).last().click();
  await p.waitForURL(/chan\/dam/);
  const d = join(root, 'videos', 'dam'), read = (f) => { try { return JSON.parse(readFileSync(join(d, f), 'utf8')); } catch { return {}; } };
  assert.match(readFileSync(join(d, 'template.md'), 'utf8'), /^style: painted$/m);
  assert.equal(read('picks.json').format.by, 'template:big-question'); assert.equal(read('picks.json').style.by, undefined);
  for (let i = 0; i < 60 && read('music.json').file !== null; i++) await p.waitForTimeout(250);
  assert.deepEqual([read('format.json').id, read('style.json').id, read('music.json').file], ['explainer', 'painted', null]);
  // later, from the Topic step
  await p.locator('.step', {hasText: 'Topic'}).click();
  await p.getByText('Decided by the template').waitFor();
  await p.getByLabel('Format', {exact: true}).selectOption('what-went-wrong');
  await p.getByRole('button', {name: 'Change for this video'}).click();
  for (let i = 0; i < 60 && read('format.json').id !== 'what-went-wrong'; i++) await p.waitForTimeout(250);
  assert.equal(read('format.json').id, 'what-went-wrong');
  await p.close();
});

for (const [name, path] of [['Home', '/'], ['Video', '/chan/spoon'], ['Styles', '/_styles'], ['Formats', '/_library/formats'], ['Hosts', '/_library/hosts'], ['Voices', '/_library/voices'], ['Templates', '/_templates'], ['A template', '/_templates/case-file'], ['Setup', '/_setup'], ['YouTube', '/_youtube/chan'], ['Channel settings', '/_channel/chan']]) {
  test(`${name} fits a phone and throws nothing`, async () => {
    const p = await open(path, {width: 390, height: 844});
    await p.waitForLoadState('networkidle').catch(() => undefined);
    await p.waitForTimeout(500);
    assert.ok((await p.locator('body').innerText()).trim().length > 40, 'the page has content');
    const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 1, `${over} px wider than the phone`);
    await p.close();
  });
}

test('a proposed lesson: the owner picks where it counts, on a phone too', async () => {
  await propose('Say numbers in lakh and crore');
  const p = await open('/chan/spoon', {width: 390, height: 844});
  const card = p.getByRole('group', {name: 'Proposed lesson'});
  await card.waitFor();
  if (process.env.SHOT) await p.screenshot({path: process.env.SHOT});
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the phone');
  await card.getByRole('button', {name: 'All my channels'}).click();
  await card.waitFor({state: 'detached'});
  await p.close();
});

test('no screen threw an error', () => assert.deepEqual(errors, []));
