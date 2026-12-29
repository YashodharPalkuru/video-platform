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
  mkdirSync(join(ws, 'config')); writeFileSync(join(ws, 'config/backup.json'), JSON.stringify({at: '2026-12-23T02:00:00Z', ok: false, error: 'resource deadlock avoided', lastOk: '2026-12-22T02:00:00Z'}));
  server = spawn(process.execPath, [join(repo, 'cli/vp.mjs'), 'studio', '--workspace', ws, '--port', '0', '--no-open'], {
    env: {...process.env, VP_CONFIG_DIR: join(ws, 'config'), STUDIO_CLAUDE_BIN: join(repo, 'test/e2e/fake-claude.mjs'), ELEVENLABS_API_KEY: '', HARNESS_PLATFORM_STORE: join(ws, 'every'),
    FAKE_GOOGLE: join(ws, 'google.json'), NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${new URL('./fake-google.mjs', import.meta.url)}`}, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32'});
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

test('Home lists the videos and opens one; Ideas is a page of its own', async () => {
  const p = await open('/');
  await p.getByRole('heading', {name: 'Videos'}).waitFor();
  await p.locator('.v-row', {hasText: 'Why a metal spoon gets hot'}).waitFor();
  await p.getByRole('navigation', {name: 'Studio'}).getByRole('link', {name: 'Ideas'}).click();
  await p.getByRole('button', {name: 'Scout now'}).waitFor();
  await p.getByRole('navigation', {name: 'Studio'}).getByRole('link', {name: 'Videos'}).click();
  await p.getByRole('link', {name: /Why a metal spoon gets hot/}).click();
  await p.locator('.step', {hasText: 'Topic'}).waitFor();
  assert.equal(await p.locator('.step').count() >= 13, true);
  await p.close();
});

test('a failed backup shows on every page, with the last good copy and a way to back up now', async () => {
  const p = await open('/_settings/defaults/chan'), alert = p.getByRole('alert').filter({hasText: 'The last backup failed'});
  await alert.getByText(/Your last good copy is from .*22/).waitFor();
  assert.ok(await alert.getByRole('button', {name: 'Back up now'}).isEnabled());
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

const start = async (p, topic, slug) => {
  await p.locator('#msg').fill(topic);
  await p.keyboard.press('Enter');
  const name = p.locator('#vslug'); await name.waitFor(); await name.fill(slug);
  await p.getByRole('button', {name: 'Start the video'}).click();
  await p.waitForURL(new RegExp(`chan/${slug}`));
  const d = join(root, 'videos', slug), read = (f) => { try { return JSON.parse(readFileSync(join(d, f), 'utf8')); } catch { return {}; } };
  /** What the studio writes a moment later, in the background. */
  const until = async (ok) => { for (let i = 0; i < 80 && !ok(); i++) await p.waitForTimeout(250); };
  return {d, read, until};
};

test('files: a refused one says why, the others go with the message and stay in the video, out of git', async () => {
  const p = await open('/chan/spoon'), box = p.getByRole('list', {name: 'Files on this message'});
  await p.locator('input[type=file]').setInputFiles([{name: 'bad.exe', mimeType: 'x/y', buffer: Buffer.from('x')}, {name: 'words.txt', mimeType: 'text/plain', buffer: Buffer.from('la la')}]);
  await box.getByRole('alert').filter({hasText: 'bad.exe cannot be used here'}).waitFor();
  await p.getByRole('button', {name: 'Take off bad.exe'}).click();
  await box.getByText('1 KB').waitFor();
  await p.locator('#msg').fill('The words of the song');
  await p.keyboard.press('Enter');
  await p.locator('.you', {hasText: 'The words of the song'}).getByRole('link', {name: 'words.txt'}).waitFor();
  assert.equal(await box.count(), 0);
  assert.deepEqual([readFileSync(join(v, 'uploads/words.txt'), 'utf8'), readFileSync(join(v, 'uploads/.gitignore'), 'utf8')], ['la la', '*\n']);
  await p.close();
});

test('while it works: what it does, a draft that survives a reload, Stop, and Go on', async () => {
  const p = await open('/chan/spoon');
  await p.locator('.working').waitFor({state: 'detached', timeout: 20_000});
  await p.locator('#msg').fill('SLOW rewrite it');
  await p.keyboard.press('Enter');
  await p.locator('.working').getByText(/is working/).waitFor();
  await p.locator('#msg').fill('not sent yet');
  await p.waitForTimeout(600);
  await p.reload();
  await p.waitForFunction(() => document.querySelector('#msg')?.value === 'not sent yet');
  await p.locator('#msg').fill('');
  await p.getByRole('button', {name: /^Stop/}).first().click();
  await p.getByRole('button', {name: 'Go on'}).waitFor();
  await p.close();
});

test('the jobs show above the message box, with how far they are and Stop', async () => {
  const p = await browser.newPage({viewport: {width: 390, height: 844}}), at = new Date().toISOString();
  p.on('pageerror', (e) => errors.push(`jobs: ${e.message}`));
  await p.route(/\/api\/channels\/chan\/videos\/spoon(\?|$)/, async (r) => {
    const a = await r.fetch(), j = await a.json(), job = {slug: 'spoon', command: 'x', queuedAt: at};
    await r.fulfill({response: a, json: {...j, jobs: [{...job, id: 'j1', label: 'Build', status: 'running', startedAt: at, log: ['Rendered 12/40']}, {...job, id: 'j2', label: 'Audit', status: 'queued', log: []}]}});
  });
  await p.goto(`${base}/#/chan/spoon`);
  const bar = p.getByRole('region', {name: 'Running now'});
  await bar.getByText('Build: 12 of 40').waitFor();
  await bar.getByText('Audit: waiting for another job to end').waitFor();
  await bar.getByRole('button', {name: 'Stop: Build'}).waitFor();
  await p.close();
});

test('Settings lists what can write down talking: free Whisper is on, others say what they need', async () => {
  const p = await open('/_settings/devices/chan'), list = p.getByRole('group', {name: 'Speech to text'});
  assert.ok(await list.getByRole('radio', {name: /Whisper turbo/}).isChecked());
  assert.ok(await list.getByRole('radio', {name: /ElevenLabs/}).isDisabled());
  await list.getByText(/Your voice goes to ElevenLabs/).waitFor();
  await p.close();
});

test('a video starts from the channel\'s defaults, then the platform\'s; the Set-up suggests what fits and changes only this video', async () => {
  const p = await open('/_settings/defaults/chan');
  await p.getByLabel('Music', {exact: true}).selectOption('none');
  await p.getByLabel('Style', {exact: true}).selectOption('painted'); // no drawing kit to download
  for (let i = 0; i < 40 && !/main: painted/.test(readFileSync(join(root, 'channel.yaml'), 'utf8')); i++) await p.waitForTimeout(100);
  assert.match(readFileSync(join(root, 'channel.yaml'), 'utf8'), /music: none/);
  await p.goto(`${base}/#/_new-video/chan`);
  assert.equal(await p.getByLabel('Template', {exact: true}).count(), 0, 'nothing to decide before the video exists');
  const {d, read, until} = await start(p, 'How does a dam hold back a lake?', 'dam');
  await until(() => read('music.json').file === null && read('format.json').id);
  assert.deepEqual([read('picks.json').format.by, read('picks.json').music.by, read('format.json').id, read('music.json').file], ['platform', 'channel', 'explainer', null]);
  await p.getByRole('dialog', {name: 'Choose how to make this video'}).getByRole('button', {name: 'Keep what it has'}).click({timeout: 20_000});
  // the Set-up says who decided each part, and what fits the story better
  const panel = p.getByRole('complementary', {name: 'Set-up of this video'});
  await p.locator('.step', {hasText: 'Set-up'}).click();
  await panel.getByText("This channel's default", {exact: true}).first().waitFor();
  await panel.getByRole('button', {name: 'Use Line Art as the style'}).click({timeout: 20_000});
  await panel.getByRole('button', {name: 'Save 1 change'}).click();
  await until(() => /^style: line-art$/m.test(readFileSync(join(d, 'template.md'), 'utf8')));
  await until(() => read('picks.json').style?.at && !read('picks.json').style.by); // the studio writes it right after template.md
  assert.equal(read('picks.json').style.by, undefined, 'the owner\'s own pick');
  await until(() => read('style.json').id === 'line-art');
  assert.equal(read('style.json').id, 'line-art');
  // a template for this video keeps the owner's own style
  const template = panel.getByLabel('Template', {exact: true});
  await p.waitForFunction(() => !document.querySelector('#su-template')?.disabled, undefined, {timeout: 20_000});
  await template.selectOption('case-file');
  await until(() => read('format.json').id === 'what-went-wrong');
  assert.deepEqual([read('format.json').id, read('picks.json').format.by], ['what-went-wrong', 'template:case-file']);
  await p.close();
});

test('once the topic is known the library opens on what suits it; one is selected, made into a template and used', async () => {
  const p = await browser.newPage({viewport: {width: 390, height: 844}});
  p.on('pageerror', (e) => errors.push(`library: ${e.message}`));
  await p.goto(`${base}/#/_new-video/chan`);
  const {d, until} = await start(p, 'How does a lock lift a ship?', 'lock');
  const box = p.getByRole('dialog', {name: 'Choose how to make this video'});
  await box.getByText('The dam can grow one part at a time.').waitFor({timeout: 20_000});
  assert.ok(await box.getByLabel('The big question: preview').getAttribute('src'), 'a clip to watch');
  await box.getByRole('button', {name: 'Styles', exact: true}).click();
  await box.getByRole('button', {name: 'Select Line Art'}).click();
  await box.getByRole('button', {name: 'Create', exact: true}).click();
  await box.getByLabel('Name of the template').fill('Locks and lines');
  await box.getByRole('button', {name: 'Save template'}).click();
  await box.getByRole('button', {name: 'Select Locks and lines'}).and(box.locator('[aria-pressed=true]')).waitFor();
  assert.doesNotMatch(readFileSync(join(d, 'template.md'), 'utf8'), /^style: line-art$/m, 'nothing changes before Use');
  await box.getByRole('button', {name: 'Use for this video'}).click({timeout: 20_000});
  await box.waitFor({state: 'detached'});
  await until(() => /^style: line-art$/m.test(readFileSync(join(d, 'template.md'), 'utf8')));
  assert.equal(JSON.parse(readFileSync(join(d, 'video.json'), 'utf8')).template, 'locks-and-lines');
  await p.reload();
  await p.locator('#msg').waitFor(); await p.waitForTimeout(500);
  assert.equal(await box.count(), 0, 'it opens by itself once');
  await p.close();
});

test('a comment while watching names the shot on screen, and the lead gets it', async () => {
  const d = join(root, 'videos', 'kettle'), o = join(root, 'out', 'kettle', 'en');
  mkdirSync(join(d, 'voice'), {recursive: true}); mkdirSync(o, {recursive: true});
  writeFileSync(join(d, 'brief.md'), '# Why a kettle sings\n');
  writeFileSync(join(d, 'shots.json'), JSON.stringify({shots: ['s1', 's2'].map((id) => ({id, line: 'x', image: 'grid'}))}));
  writeFileSync(join(d, 'voice', 'shot-times.json'), '[["s1", 0.2, 4], ["s2", 4.4, 9]]');
  writeFileSync(join(o, 'kettle-en-draft.mp4'), ''); // the moment is asked of the player, not of the file
  const p = await open('/chan/kettle');
  await p.getByRole('button', {name: 'Watch the video'}).click();
  await p.locator('.watch-box video').evaluate((x) => Object.defineProperty(x, 'currentTime', {value: 4.6}));
  await p.locator('.watch-box').getByRole('button', {name: 'Comment at this moment'}).click();
  await p.locator('.composer .about', {hasText: 'At 0:04, shot s2'}).waitFor();
  await p.locator('#msg').fill('too dark'); await p.locator('#msg').press('Enter');
  await p.locator('.you', {hasText: 'too dark'}).locator('.at', {hasText: '0:04, shot s2'}).waitFor();
  await p.close();
});

test('an older video, with choices but no record of who made them, does not say they are missing', async () => {
  const p = await open('/chan/spoon'), panel = p.getByRole('complementary', {name: 'Set-up of this video'});
  await p.locator('.step', {hasText: 'Set-up'}).click();
  const row = (name) => panel.locator('.decides-row').filter({has: p.getByText(name, {exact: true})});
  await row('Host').getByText('Already set for this video', {exact: true}).waitFor();
  await row('Format').getByText('Not chosen yet: I ask you', {exact: true}).waitFor();
  await p.close();
});

test('YouTube: signs in from a phone, shows which channel it is, switches to another, signs out', async () => {
  const mine = {id: `UC${'a'.repeat(22)}`, title: 'Old Tutorials', handle: '@old-tutorials'}, right = {id: `UC${'b'.repeat(22)}`, title: 'Spoon Science', handle: '@spoonscience'};
  const picks = (c) => writeFileSync(join(ws, 'google.json'), JSON.stringify(c)), yaml = () => readFileSync(join(root, 'channel.yaml'), 'utf8');
  const token = () => { try { return JSON.parse(readFileSync(join(ws, 'config/tokens/minimal-example.json'), 'utf8')); } catch { return null; } };
  /** The page's account check may re-save the token after a sign-in: wait up to 5 s for this channel, and report the read that was checked. */
  const tokenFor = async (id) => { let got; for (let i = 0; i < 50 && (got = token()?.channelId) !== id; i++) await p.waitForTimeout(100); return got; };
  writeFileSync(join(ws, 'config/client_secret.json'), JSON.stringify({installed: {client_id: 'x.apps.googleusercontent.com', client_secret: 'y'}}));
  const before = yaml();
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  await context.route('https://accounts.google.com/**', (r) => r.fulfill({contentType: 'text/html', body: 'Google'}));
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(`youtube: ${e.message}`));
  p.on('dialog', (d) => void d.accept());
  await p.goto(`${base}/#/_settings/profile/chan`);
  /** Google's page opens; the address it ends on is pasted, as on a phone. */
  const signIn = async (button) => {
    const [tab] = await Promise.all([context.waitForEvent('page'), p.getByRole('button', {name: button}).click()]);
    await tab.waitForURL(/accounts\.google\.com/);
    const q = new URL(tab.url()).searchParams;
    assert.equal(q.get('prompt'), 'select_account consent');
    await tab.close();
    await p.getByLabel('Address of the page Google ended on').fill(`${q.get('redirect_uri')}?state=${q.get('state')}&code=c`);
    await p.getByRole('button', {name: 'Finish sign-in'}).click();
  };
  picks(mine);
  await signIn('Sign in to YouTube');
  await p.locator(`[data-youtube-account="${mine.id}"]`).getByText('Old Tutorials').waitFor();
  await p.getByRole('link', {name: /@old-tutorials/}).waitFor();
  await p.getByText('Confirmed with YouTube just now').waitFor();
  assert.equal(yaml(), before, 'no lock is made by signing in');
  // locked to a channel: only Switch channel moves the lock, a plain sign-in with the wrong one changes nothing
  writeFileSync(join(root, 'channel.yaml'), `${before.trimEnd()}\nyoutube:\n  channelId: ${mine.id}\n`);
  picks(right);
  const refused = await p.evaluate(async () => {
    const post = (path, body) => fetch(`/api/channels/chan/${path}`, {method: 'POST', headers: {'x-vp-studio': '1'}, body: JSON.stringify(body)});
    const {url} = await (await post('youtube-login', {})).json(), q = new URL(url).searchParams;
    const r = await post('youtube-finish', {url: `${q.get('redirect_uri')}?state=${q.get('state')}&code=c`});
    return [r.status, await r.text()];
  });
  assert.equal(refused[0], 409); assert.match(refused[1], /you picked \\?"Spoon Science/);
  assert.equal(await tokenFor(mine.id), mine.id);
  await signIn('Switch channel');
  await p.locator(`[data-youtube-account="${right.id}"]`).getByText('Spoon Science').waitFor();
  await p.getByLabel('Address of the page Google ended on').waitFor({state: 'detached'});
  assert.equal(await tokenFor(right.id), right.id);
  assert.match(yaml(), new RegExp(`channelId: ${right.id}`));
  if (process.env.SHOT_YOUTUBE) await p.screenshot({path: process.env.SHOT_YOUTUBE});
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the phone');
  await p.getByRole('button', {name: 'Sign out'}).click();
  await p.getByText('Not signed in').waitFor();
  assert.equal(token(), null);
  writeFileSync(join(root, 'channel.yaml'), before);
  await context.close();
});

for (const [name, path] of [['Home', '/'], ['Ideas', '/_ideas/chan'], ['New video', '/_new-video/chan'], ['Video', '/chan/spoon'], ['Styles', '/_styles'], ['Formats', '/_library/formats'], ['Hosts', '/_library/hosts'], ['Voices', '/_library/voices'], ['Templates', '/_templates'], ['A template', '/_templates/case-file'], ['YouTube', '/_youtube/chan'],
  ...['profile', 'defaults', 'instructions', 'models', 'limits', 'memory', 'accounts', 'computer', 'devices'].map((x) => [`Settings, ${x}`, `/_settings/${x}/chan`]), ['The old Setup address', '/_setup'], ['The old channel address', '/_channel/chan']]) {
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

test('on a phone the steps are one button: it opens the list, and a step opens from there', async () => {
  const p = await open('/chan/spoon', {width: 390, height: 844});
  const button = p.getByRole('button', {name: /^Step \d+ of \d+/}), list = p.getByRole('complementary', {name: 'Steps of this video'});
  await button.waitFor();
  assert.equal(await list.isVisible(), false, 'closed until asked for');
  await button.click();
  await list.getByRole('button', {name: /Story/}).waitFor();
  await p.keyboard.press('Escape');
  await list.waitFor({state: 'hidden'});
  await button.click();
  await list.getByRole('button', {name: /Story/}).click();
  await list.waitFor({state: 'hidden'});
  await p.locator('.steppanel').getByRole('heading', {name: 'Story'}).waitFor();
  await p.close();
});

test('on a phone long file names in the chat never widen the page: the header and the sheets stay on screen', async () => {
  // A phone grows the page to its widest line (isMobile), which used to push the header and every sheet off the screen.
  mkdirSync(join(root, 'out/studio/chat'), {recursive: true}); mkdirSync(join(root, 'videos/lamp'), {recursive: true});
  writeFileSync(join(root, 'videos/lamp/brief.md'), '# Why a lamp glows\n');
  const at = new Date().toISOString(), long = 'videos/lamp/shots/'.repeat(8);
  writeFileSync(join(root, 'out/studio/chat/lamp.json'), JSON.stringify({version: 2, slug: 'lamp', messages: Array.from({length: 30}, (_, i) => (i % 2
    ? {id: `s-${i}`, role: 'studio', status: 'done', at, text: `Could not read ${long}`}
    : {id: `c-${i}`, role: 'claude', status: 'done', at, text: `Look at \`${long}\`\n\n| File | Note |\n|---|---|\n| \`${long}\` | x |`}))}));
  const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await context.newPage();
  p.on('pageerror', (e) => errors.push(`long names: ${e.message}`));
  await p.goto(`${base}/#/chan/lamp`);
  await p.locator('.studio-note').first().waitFor();
  const fits = async (what, sel) => {
    const [w, box] = await p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [innerWidth, [r.left, r.top, r.right, r.bottom]]; }, sel);
    assert.equal(w, 390, `${what}: the page grew to ${w} px`);
    assert.ok(box[0] >= 0 && box[1] >= 0 && box[2] <= 391 && box[3] <= 845, `${what} is off the screen: ${box}`);
  };
  await p.evaluate(() => scrollTo(0, 900));
  await fits('the header', '.top');
  await p.getByRole('button', {name: 'More for this video'}).tap();
  await fits('the menu', '.menu-pop');
  await p.keyboard.press('Escape');
  await p.getByRole('button', {name: /^Step \d+ of \d+/}).tap();
  await fits('the steps', '.rail.open');
  await context.close();
});

test('the bell lists what waits; a push shows a notification; on a phone too', async () => {
  // A chat that waits for a pick: the bell counts it on every page.
  mkdirSync(join(root, 'out/studio/chat'), {recursive: true}); mkdirSync(join(root, 'videos/bridge'), {recursive: true});
  writeFileSync(join(root, 'videos/bridge/brief.md'), '# Why a bridge hums\n');
  writeFileSync(join(root, 'out/studio/chat/bridge.json'), JSON.stringify({version: 2, slug: 'bridge', messages: [{id: 'c-1', role: 'claude', status: 'done', at: new Date().toISOString(), text: 'Two hooks.', blocks: [{kind: 'pick', question: 'Which hook?', options: [{id: 'a', title: 'A'}, {id: 'b', title: 'B'}]}]}]}));
  const context = await browser.newContext({viewport: {width: 390, height: 844}, permissions: ['notifications']});
  const p = await context.newPage();
  p.on('pageerror', (e) => errors.push(`bell: ${e.message}`));
  await p.goto(`${base}/#/_settings/devices/chan`);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.getByRole('heading', {name: 'Notifications'}).waitFor();
  const bell = p.getByRole('button', {name: /waiting for you/});
  await bell.click();
  const list = p.getByRole('dialog', {name: 'Waiting for you'});
  await list.getByText('Your pick: Which hook?').waitFor({timeout: 15_000}); // the page asks every 8 s
  if (process.env.SHOT_BELL) await p.screenshot({path: process.env.SHOT_BELL});
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the phone');
  const opens = async () => { await list.getByText('Your pick: Which hook?').click(); await p.waitForURL(/chan\/bridge/); };
  // Playwright's small headless build never shows a notification; Chrome (on GitHub) does.
  if (await p.evaluate(() => Notification.permission) !== 'granted') { await opens(); await context.close(); return; }
  // The browser's push service is not there in a test: the message is handed to the service worker as it would.
  const cdp = await context.newCDPSession(p), regs = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => regs.push(...e.registrations));
  await cdp.send('ServiceWorker.enable');
  for (let i = 0; i < 40 && !regs.length; i++) await p.waitForTimeout(100);
  await cdp.send('ServiceWorker.deliverPushMessage', {origin: base, registrationId: regs[0].registrationId, data: JSON.stringify({title: 'Why a bridge hums', body: 'Your pick: Which hook?', tag: 'chan/bridge', url: '#/chan/bridge'})});
  const shown = () => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.data.url]));
  for (let i = 0; i < 40 && !(await shown()).length; i++) await p.waitForTimeout(100);
  assert.deepEqual(await shown(), [['Why a bridge hums', 'Your pick: Which hook?', '#/chan/bridge']]);
  // Opening the video from the bell reads it: its notification goes.
  await opens();
  for (let i = 0; i < 40 && (await shown()).length; i++) await p.waitForTimeout(100);
  assert.deepEqual(await shown(), []);
  await context.close();
});

test('no screen threw an error', () => assert.deepEqual(errors, []));
