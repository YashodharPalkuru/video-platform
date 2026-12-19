import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalStore} from '../src/store/local';
import {currentVersion, keys} from '../src/store/model';
import {acquireLease, fileTarget, leaseState, push} from '../src/store/sync';
import {StoreSync} from '../src/studio/storesync';
import {Workspace} from '../src/studio/workspace';

const CH = 'demo';
const write = (root: string, rel: string, data: string) => { const f = join(root, ...rel.split('/')); mkdirSync(join(f, '..'), {recursive: true}); writeFileSync(f, data); };

/** A store with one channel in it (pushed from a seed folder), and a studio sync on an empty cache. */
const setup = async (o: {busy?: (ch: string, slug: string) => boolean} = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'vp-studio-sync-'));
  const s = openLocalStore(join(root, 'data'));
  const seed = join(root, 'seed');
  write(join(seed, CH), 'channel.yaml', 'name: demo\nlanguages: [en]\n');
  write(join(seed, CH), 'playbook/script.md', '# rules\n');
  write(join(seed, CH), 'videos/alpha/story.md', '# Alpha\n');
  write(join(seed, CH), 'videos/beta/story.md', '# Beta\n');
  for (const v of ['alpha', 'beta']) await acquireLease(s, CH, v, {holder: 'seed'});
  await push(s, {cache: seed, ch: CH, holder: 'seed'});
  let t = Date.parse('2026-12-19T06:00:00Z');
  const logs: string[] = [];
  const sync = new StoreSync({stores: s, cache: join(root, 'cache'), holder: 'studio@mac', log: (m) => logs.push(m), now: () => t, runtime: false, busy: o.busy});
  const lease = async (slug: string) => leaseState(await s.docs.get(keys.video(CH, slug).pk, keys.video(CH, slug).sk), 'studio@mac', t);
  const story = (slug: string) => { const tg = fileTarget(CH, `videos/${slug}/story.md`); assert.ok(tg.sync); return currentVersion(s, tg.head); };
  return {root, s, sync, logs, lease, story, dir: join(root, 'cache', CH), advance: (ms: number) => { t += ms; }, cleanup: () => rmSync(root, {recursive: true, force: true})};
};

test('studio store: start pulls every channel; opening a video takes its lease', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    assert.equal(readFileSync(join(e.dir, 'videos', 'alpha', 'story.md'), 'utf8'), '# Alpha\n');
    assert.equal(await e.lease('alpha'), 'free');
    await e.sync.open(CH, 'alpha');
    assert.equal(await e.lease('alpha'), 'mine');
    assert.equal(await e.lease('beta'), 'free');
  } finally { e.cleanup(); }
});

test('studio store: after work, the video and the channel files are pushed; the lease is kept', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    await e.sync.open(CH, 'alpha');
    write(e.dir, 'videos/alpha/story.md', '# Alpha v2\n');
    write(e.dir, 'out/studio/chat/alpha.json', '{"messages": []}\n');
    write(e.dir, 'playbook/script.md', '# rules v2\n');
    write(e.dir, 'videos/beta/story.md', '# Beta edited without a lease\n');
    await e.sync.save(CH, 'alpha', 'claude');
    assert.equal((await e.story('alpha'))?.content, '# Alpha v2\n');
    assert.equal((await e.story('alpha'))?.version.created_by, 'claude');
    const pb = fileTarget(CH, 'playbook/script.md'); assert.ok(pb.sync);
    assert.equal((await currentVersion(e.s, pb.head))?.content, '# rules v2\n');
    const chat = fileTarget(CH, 'out/studio/chat/alpha.json'); assert.ok(chat.sync);
    assert.ok(await currentVersion(e.s, chat.head));
    assert.equal((await e.story('beta'))?.content, '# Beta\n', 'another video is not pushed by this one');
    assert.equal(await e.lease('alpha'), 'mine');
  } finally { e.cleanup(); }
});

test('studio store: leases in use are renewed; an idle video is pushed and its lease given back', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    await e.sync.open(CH, 'alpha');
    e.advance(100 * 60 * 1000); // past the 2 h lease? no: 100 min, still inside it
    await e.sync.open(CH, 'alpha'); // used again
    e.advance(25 * 60 * 1000);
    await e.sync.tick(); // renewed: now valid for 2 h from here
    e.advance(110 * 60 * 1000);
    assert.equal(await e.lease('alpha'), 'mine');
    write(e.dir, 'videos/alpha/story.md', '# Alpha late\n');
    await e.sync.tick(); // idle for more than 30 min: pushed and released
    assert.equal((await e.story('alpha'))?.content, '# Alpha late\n');
    assert.equal(await e.lease('alpha'), 'free');
  } finally { e.cleanup(); }
});

test('studio store: a video someone else is editing is not pushed; the edit stays in the cache and nothing throws', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    await acquireLease(e.s, CH, 'alpha', {holder: 'mac-b'});
    await e.sync.open(CH, 'alpha');
    assert.ok(e.logs.some((l) => /mac-b is editing it/.test(l)));
    write(e.dir, 'videos/alpha/story.md', '# studio edit\n');
    write(e.dir, 'playbook/script.md', '# rules v3\n');
    await e.sync.save(CH, 'alpha');
    assert.equal((await e.story('alpha'))?.content, '# Alpha\n');
    assert.equal(readFileSync(join(e.dir, 'videos', 'alpha', 'story.md'), 'utf8'), '# studio edit\n');
    const pb = fileTarget(CH, 'playbook/script.md'); assert.ok(pb.sync);
    assert.equal((await currentVersion(e.s, pb.head))?.content, '# rules v3\n', 'the channel files still go');
    assert.ok(e.logs.some((l) => /changes here stay in the cache/.test(l)));
  } finally { e.cleanup(); }
});

test('studio store: close pushes every open video and gives the leases back; a restart keeps unpushed edits', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    await e.sync.open(CH, 'alpha');
    await e.sync.open(CH, 'beta');
    write(e.dir, 'videos/beta/story.md', '# Beta v2\n');
    await e.sync.close();
    assert.equal((await e.story('beta'))?.content, '# Beta v2\n');
    assert.deepEqual([await e.lease('alpha'), await e.lease('beta')], ['free', 'free']);
    // An edit made while the studio was down (not pushed) survives the next start.
    write(e.dir, 'videos/alpha/story.md', '# offline edit\n');
    await e.sync.prepare([CH]);
    assert.equal(readFileSync(join(e.dir, 'videos', 'alpha', 'story.md'), 'utf8'), '# offline edit\n');
    assert.ok(e.logs.some((l) => /pull: pull would overwrite/.test(l)));
    await e.sync.save(CH, 'alpha');
    assert.equal((await e.story('alpha'))?.content, '# offline edit\n');
  } finally { e.cleanup(); }
});

test('studio store: a video a job is still writing is not pushed or idle-closed; the end of the job pushes it', async () => {
  const running = new Set<string>(['alpha']);
  const e = await setup({busy: (_ch, slug) => running.has(slug)});
  try {
    await e.sync.prepare([CH]);
    await e.sync.open(CH, 'alpha');
    write(e.dir, 'videos/alpha/story.md', '# half written');
    await e.sync.save(CH, 'alpha', 'claude'); // Claude's answer ended, but a job it started is writing
    assert.equal((await e.story('alpha'))?.content, '# Alpha\n');
    assert.ok(e.logs.some((l) => /still being written/.test(l)));
    e.advance(3 * 60 * 60 * 1000); // a long job: past the idle time and the lease
    await e.sync.tick();
    assert.equal(await e.lease('alpha'), 'mine', 'renewed while the job runs, never released');
    write(e.dir, 'videos/alpha/story.md', '# Alpha final\n');
    running.delete('alpha');
    await e.sync.save(CH, 'alpha', 'tool'); // the job ended
    assert.equal((await e.story('alpha'))?.content, '# Alpha final\n');
  } finally { e.cleanup(); }
});

test('studio store: its own lease that ran out (a sleep, a crash) is taken again and the push goes', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    await e.sync.open(CH, 'alpha');
    e.advance(5 * 60 * 60 * 1000); // the Mac slept for 5 h
    assert.equal(await e.lease('alpha'), 'expired');
    write(e.dir, 'videos/alpha/story.md', '# after sleep\n');
    await e.sync.save(CH, 'alpha');
    assert.equal((await e.story('alpha'))?.content, '# after sleep\n');
    assert.equal(await e.lease('alpha'), 'mine');
  } finally { e.cleanup(); }
});

test('studio store: the page polling takes the lease but does not keep the video active; held-lease notes are not repeated', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    await e.sync.open(CH, 'alpha', {touch: false});
    assert.equal(await e.lease('alpha'), 'mine');
    for (let i = 0; i < 40; i++) { e.advance(60 * 1000); await e.sync.open(CH, 'alpha', {touch: false}); }
    await e.sync.tick();
    assert.equal(await e.lease('alpha'), 'free', 'idle for 40 min with only polling: released');
    await acquireLease(e.s, CH, 'beta', {holder: 'mac-b'});
    for (let i = 0; i < 5; i++) await e.sync.open(CH, 'beta', {touch: false});
    assert.equal(e.logs.filter((l) => /mac-b is editing/.test(l)).length, 1);
  } finally { e.cleanup(); }
});

test('studio store: close pushes the channel files even with no video open', async () => {
  const e = await setup();
  try {
    await e.sync.prepare([CH]);
    write(e.dir, 'playbook/script.md', '# rules at close\n');
    await e.sync.close();
    const pb = fileTarget(CH, 'playbook/script.md'); assert.ok(pb.sync);
    assert.equal((await currentVersion(e.s, pb.head))?.content, '# rules at close\n');
  } finally { e.cleanup(); }
});

test('studio store: workspace.yaml store flag', () => {
  assert.equal(Workspace.parse({version: 1, channels: ['a']}).store, undefined);
  assert.equal(Workspace.parse({version: 1, channels: ['a'], store: true}).store, true);
  assert.equal(existsSync(join(process.cwd(), 'src', 'studio', 'storesync.ts')), true);
});

test('studio store: a new channel written straight into its cache folder (no git) goes into the store and stays clean', async () => {
  const e = await setup();
  try {
    const {importChannel} = await import('../src/store/import');
    const {syncStatus} = await import('../src/store/sync');
    const dir = e.sync.root('fresh');
    write(dir, 'channel.yaml', 'name: fresh\nlanguages: [en]\n');
    write(dir, 'CLAUDE.md', '# Fresh\n');
    await importChannel({repo: dir, ch: 'fresh', stores: e.s});
    await e.sync.prepare(['fresh']);
    assert.equal(existsSync(join(dir, '.git')), false);
    assert.equal(readFileSync(join(dir, 'channel.yaml'), 'utf8'), 'name: fresh\nlanguages: [en]\n');
    const st = syncStatus({cache: join(e.root, 'cache'), ch: 'fresh', holder: 'studio@mac'});
    assert.deepEqual(st.changes, []);
    assert.ok(await e.s.docs.get(keys.channel('fresh').pk, keys.channel('fresh').sk));
  } finally { e.cleanup(); }
});
