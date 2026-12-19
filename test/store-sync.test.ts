import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {hostname, tmpdir} from 'node:os';
import {join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openLocalStore} from '../src/store/local';
import {keys, listVersions} from '../src/store/model';
import {acquireLease, fileTarget, LeaseError, leaseState, MANIFEST, pathKey, planImport, pull, push, readManifest, releaseLease, renewLease, storeStatus, syncStatus, SYNC_LOCK, verifyStore} from '../src/store';

const repo = fileURLToPath(new URL('../', import.meta.url));
const VP = join(repo, 'cli', 'vp.mjs');
const CH = 'demo';
const tmp = () => mkdtempSync(join(tmpdir(), 'vp-sync-'));
const files = (d: string): string[] => readdirSync(d, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const snapshot = (d: string) => Object.fromEntries(files(d).filter((f) => !f.endsWith(MANIFEST)).map((f) => [relative(d, f).split(sep).join('/'), readFileSync(f).toString('base64')]));
const write = (root: string, rel: string, data: string | Uint8Array) => { const f = join(root, ...rel.split('/')); mkdirSync(join(f, '..'), {recursive: true}); writeFileSync(f, data); };

/** A temp store and cache with one channel folder pushed in: two videos plus channel files. */
const setup = async () => {
  const root = tmp();
  const s = openLocalStore(join(root, 'data'));
  const cache = join(root, 'cache');
  const dir = join(cache, CH);
  const png = new Uint8Array(4000).map((_, i) => (i * 7) % 256);
  write(dir, 'channel.yaml', 'name: demo\nlanguages: [en, te]\n');
  write(dir, 'playbook/script.md', '# Script rules\n');
  write(dir, 'videos/alpha/story.md', '# Alpha\nతెలుగు line\n');
  write(dir, 'videos/alpha/shots.json', '{"shots": []}\n');
  write(dir, 'videos/alpha/images/shot 01 (final).png', png);
  write(dir, 'videos/alpha/voice/voice.mp3', new Uint8Array([0xff, 0xfb, 0x90, 0x00, 1, 2, 3]));
  write(dir, 'videos/alpha/scenes/s1/element-00.png', png); // derived: never stored
  write(dir, 'videos/beta/brief.md', 'beta brief\n');
  write(dir, 'out/alpha/en/alpha-en.mp4', 'not stored');
  write(dir, 'out/studio/chat/alpha.json', '{"turns": []}\n');
  write(dir, 'node_modules/x/index.js', 'x');
  const o = {cache, ch: CH, holder: 'mac-a'};
  for (const v of ['alpha', 'beta']) await acquireLease(s, CH, v, {holder: 'mac-a'});
  const r = await push(s, o);
  return {root, s, cache, dir, o, png, first: r, cleanup: () => rmSync(root, {recursive: true, force: true})};
};

test('sync: first push stores every synced file once; derived, render and node_modules files stay out', async () => {
  const e = await setup();
  try {
    assert.equal(e.first.versions, 8);
    assert.deepEqual(e.first.unmapped, []);
    assert.deepEqual(e.first.released.sort(), ['alpha', 'beta']);
    const m = readManifest(e.dir, CH);
    assert.deepEqual(Object.keys(m.files).sort(), ['channel.yaml', 'out/studio/chat/alpha.json', 'playbook/script.md', 'videos/alpha/images/shot 01 (final).png',
      'videos/alpha/shots.json', 'videos/alpha/story.md', 'videos/alpha/voice/voice.mp3', 'videos/beta/brief.md']);
    const v = await e.s.docs.get(keys.videoPk(CH, 'alpha'), keys.artifact(CH, 'alpha', 'image', undefined, pathKey('images/shot 01 (final).png')).sk);
    assert.equal(v?.path, 'videos/alpha/images/shot 01 (final).png');
    assert.equal((await verifyStore(e.s)).problems.length, 0);
  } finally { e.cleanup(); }
});

test('sync: pull into an empty cache, then push: byte-identical and 0 new versions', async () => {
  const e = await setup();
  try {
    const before = snapshot(e.dir);
    const cache2 = join(e.root, 'cache2');
    const p = await pull(e.s, {...e.o, cache: cache2});
    assert.equal(p.written.length, 8);
    const after = snapshot(join(cache2, CH));
    for (const [rel, b64] of Object.entries(after)) assert.equal(b64, before[rel], rel);
    assert.equal(Object.keys(after).length, 8);
    await pull(e.s, {...e.o, cache: cache2, video: 'alpha'});
    const r = await push(e.s, {...e.o, cache: cache2, video: 'alpha'});
    assert.equal(r.versions, 0);
    assert.equal(r.changes.length, 0);
    const again = await pull(e.s, {...e.o, cache: cache2});
    assert.equal(again.written.length, 0);
    assert.equal(again.same, 8);
  } finally { e.cleanup(); }
});

test('sync: one edit makes exactly one version, with parent and created_by', async () => {
  const e = await setup();
  try {
    await pull(e.s, {...e.o, video: 'alpha'});
    write(e.dir, 'videos/alpha/story.md', '# Alpha v2\n');
    assert.deepEqual(syncStatus(e.o).changes.map((c) => `${c.kind} ${c.rel}`), ['edit videos/alpha/story.md']);
    const r = await push(e.s, {...e.o, video: 'alpha', createdBy: 'claude', jobId: 'q1/story'});
    assert.equal(r.versions, 1);
    const head = keys.artifact(CH, 'alpha', 'story', undefined, 'story.md');
    const vs = await listVersions(e.s, head);
    assert.deepEqual(vs.map((v) => [v.n, v.parent, v.created_by, v.job_id]), [[1, undefined, 'owner', undefined], [2, 1, 'claude', 'q1/story']]);
    assert.equal(leaseState(await e.s.docs.get(keys.video(CH, 'alpha').pk, keys.video(CH, 'alpha').sk), 'mac-a'), 'free', 'push gives the lease back');
  } finally { e.cleanup(); }
});

test('sync: push without the lease, or with a stale base, is refused and writes nothing', async () => {
  const e = await setup();
  try {
    const a = join(e.root, 'cache-a'), b = join(e.root, 'cache-b');
    await pull(e.s, {...e.o, cache: a, video: 'alpha'});
    await pull(e.s, {...e.o, cache: b, holder: 'mac-b'}); // read-only pull of the whole channel
    write(join(b, CH), 'videos/alpha/story.md', 'B edit\n');
    await assert.rejects(push(e.s, {...e.o, cache: b, holder: 'mac-b'}), /mac-a holds the lease/);
    // A edits and pushes; then B takes the lease, but its base is old.
    write(join(a, CH), 'videos/alpha/story.md', 'A edit\n');
    assert.equal((await push(e.s, {...e.o, cache: a, video: 'alpha'})).versions, 1);
    await acquireLease(e.s, CH, 'alpha', {holder: 'mac-b'});
    await assert.rejects(push(e.s, {...e.o, cache: b, holder: 'mac-b', video: 'alpha'}), /changed in the store since your pull \(version 1 -> 2\)/);
    assert.equal((await listVersions(e.s, keys.artifact(CH, 'alpha', 'story', undefined, 'story.md'))).length, 2);
    // Pulling would overwrite B's edit: refused unless --force.
    await assert.rejects(pull(e.s, {...e.o, cache: b, holder: 'mac-b', video: 'alpha'}), /overwrite 1 edited file/);
    await pull(e.s, {...e.o, cache: b, holder: 'mac-b', video: 'alpha', force: true});
    assert.equal(readFileSync(join(b, CH, 'videos', 'alpha', 'story.md'), 'utf8'), 'A edit\n');
  } finally { e.cleanup(); }
});

test('sync: two pushes racing on one base: exactly one wins', async () => {
  const e = await setup();
  try {
    const a = join(e.root, 'cache-a'), b = join(e.root, 'cache-b');
    await pull(e.s, {...e.o, cache: a, video: 'alpha'});
    await pull(e.s, {...e.o, cache: b}); // same holder, second folder (e.g. a script)
    write(join(a, CH), 'videos/alpha/shots.json', '{"a": 1}\n');
    write(join(b, CH), 'videos/alpha/shots.json', '{"b": 1}\n');
    const rs = await Promise.allSettled([push(e.s, {...e.o, cache: a, keepLease: true}), push(e.s, {...e.o, cache: b, keepLease: true})]);
    assert.equal(rs.filter((r) => r.status === 'fulfilled').length, 1);
    assert.match(String((rs.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason), /changed in the store|current version/);
    assert.equal((await listVersions(e.s, keys.artifact(CH, 'alpha', 'shots', undefined, 'shots.json'))).length, 2);
  } finally { e.cleanup(); }
});

/** The store, but run `once` (another machine acting) right after the first new version this push writes. */
const hooked = (s: ReturnType<typeof openLocalStore>, once: () => Promise<unknown>) => {
  let fired = false;
  const docs = Object.assign(Object.create(Object.getPrototypeOf(s.docs)), s.docs);
  docs.put = async (it: {type?: string}, o?: object) => {
    const r = await s.docs.put(it as never, o);
    if (it.type === 'Version' && !fired) { fired = true; await once(); }
    return r;
  };
  return {...s, docs};
};

test('sync: a delete re-checks its base at write time: another machine\'s newer edit is never deleted', async () => {
  const e = await setup();
  try {
    const a = join(e.root, 'cache-a'), b = join(e.root, 'cache-b');
    await pull(e.s, {...e.o, cache: a});
    await pull(e.s, {...e.o, cache: b, holder: 'mac-b'});
    write(join(a, CH), 'channel.yaml', 'name: demo2\n'); // pushed first
    rmSync(join(a, CH, 'playbook', 'script.md')); // deleted second
    const other = async () => { write(join(b, CH), 'playbook/script.md', '# B rules\n'); await push(e.s, {...e.o, cache: b, holder: 'mac-b'}); };
    await assert.rejects(push(hooked(e.s, other), {...e.o, cache: a}), /current version 1 \(your pull\) to delete playbook\/script.md/);
    const t = fileTarget(CH, 'playbook/script.md');
    assert.ok(t.sync);
    const h = await e.s.docs.get(t.head.pk, t.head.sk);
    assert.equal(h?.deleted_at, undefined);
    assert.equal(h?.current, 2);
    assert.equal(readManifest(join(a, CH), CH).files['channel.yaml'].n, 2); // what was written is recorded
  } finally { e.cleanup(); }
});

test('sync: a lease taken away mid-push stops the push before the next file of that video', async () => {
  const e = await setup();
  try {
    const a = join(e.root, 'cache-a');
    await pull(e.s, {...e.o, cache: a, video: 'alpha'});
    write(join(a, CH), 'videos/alpha/shots.json', '{"a": 1}\n');
    write(join(a, CH), 'videos/alpha/story.md', 'A edit\n');
    const steal = () => acquireLease(e.s, CH, 'alpha', {holder: 'mac-b', steal: 'force'});
    await assert.rejects(push(hooked(e.s, steal), {...e.o, cache: a}), /mac-b took the lease/);
    const versions = (await listVersions(e.s, keys.artifact(CH, 'alpha', 'shots', undefined, 'shots.json'))).length + (await listVersions(e.s, keys.artifact(CH, 'alpha', 'story', undefined, 'story.md'))).length;
    assert.equal(versions, 3); // one of the two edits, not both
    assert.equal(leaseState(await e.s.docs.get(keys.video(CH, 'alpha').pk, keys.video(CH, 'alpha').sk), 'mac-b'), 'mine');
  } finally { e.cleanup(); }
});

test('sync: a refused pull takes no lease; one pull/push at a time per cache folder', async () => {
  const e = await setup();
  try {
    const b = join(e.root, 'cache-b');
    await pull(e.s, {...e.o, cache: b, holder: 'mac-b'});
    write(join(b, CH), 'videos/alpha/story.md', 'B edit\n');
    await pull(e.s, {...e.o, video: 'alpha'});
    write(e.dir, 'videos/alpha/story.md', 'A edit\n');
    await push(e.s, {...e.o, video: 'alpha'}); // releases alpha
    await assert.rejects(pull(e.s, {...e.o, cache: b, holder: 'mac-b', video: 'alpha'}), /overwrite 1 edited file/);
    assert.equal(leaseState(await e.s.docs.get(keys.video(CH, 'alpha').pk, keys.video(CH, 'alpha').sk), 'mac-b'), 'free');
    // a live sync lock (this process) makes a pull wait; a dead one is taken over
    const lock = join(b, CH, SYNC_LOCK);
    writeFileSync(lock, JSON.stringify({pid: process.pid, host: hostname()}));
    let done = false;
    const p = pull(e.s, {...e.o, cache: b, holder: 'mac-b', force: true}).then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(done, false);
    rmSync(lock);
    await p;
    writeFileSync(lock, JSON.stringify({pid: 999_999, host: hostname()}));
    await pull(e.s, {...e.o, cache: b, holder: 'mac-b'});
    assert.equal(existsSync(lock), false);
  } finally { e.cleanup(); }
});

test('sync: leases: held is refused, expired needs --steal, force takes a live one, renew and release', async () => {
  const e = await setup();
  try {
    const t0 = Date.parse('2026-12-19T10:00:00Z');
    await acquireLease(e.s, CH, 'beta', {holder: 'mac-a', now: t0});
    await assert.rejects(acquireLease(e.s, CH, 'beta', {holder: 'mac-b', now: t0 + 60_000}), (x) => x instanceof LeaseError && /being edited by mac-a/.test(x.message));
    await assert.rejects(pull(e.s, {...e.o, holder: 'mac-b', video: 'beta', now: t0 + 3 * 3600_000}), /ran out/);
    const stolen = await pull(e.s, {...e.o, cache: join(e.root, 'c2'), holder: 'mac-b', video: 'beta', now: t0 + 3 * 3600_000, steal: 'expired'});
    assert.equal(stolen.lease, new Date(t0 + 5 * 3600_000).toISOString());
    await assert.rejects(acquireLease(e.s, CH, 'beta', {holder: 'mac-a', now: t0 + 3 * 3600_000, steal: 'expired'}), /being edited by mac-b/);
    await acquireLease(e.s, CH, 'beta', {holder: 'mac-a', now: t0 + 3 * 3600_000, steal: 'force'});
    await assert.rejects(renewLease(e.s, CH, 'beta', {holder: 'mac-b'}), /do not hold/);
    const r = await renewLease(e.s, CH, 'beta', {holder: 'mac-a', now: t0 + 4 * 3600_000});
    assert.equal(r.lease_until, new Date(t0 + 6 * 3600_000).toISOString());
    assert.equal(await releaseLease(e.s, CH, 'beta', 'mac-b'), false);
    assert.equal(await releaseLease(e.s, CH, 'beta', 'mac-a'), true);
  } finally { e.cleanup(); }
});

test('sync: delete and bring back; pull removes a deleted file', async () => {
  const e = await setup();
  try {
    const c2 = join(e.root, 'c2');
    await pull(e.s, {...e.o, cache: c2});
    await pull(e.s, {...e.o, video: 'beta'});
    rmSync(join(e.dir, 'videos', 'beta', 'brief.md'));
    const r = await push(e.s, {...e.o, video: 'beta'});
    assert.deepEqual(r.changes.map((c) => c.kind), ['delete']);
    const p = await pull(e.s, {...e.o, cache: c2});
    assert.deepEqual(p.removed, ['videos/beta/brief.md']);
    assert.equal(existsSync(join(c2, CH, 'videos', 'beta', 'brief.md')), false);
    await pull(e.s, {...e.o, video: 'beta'});
    write(e.dir, 'videos/beta/brief.md', 'back\n');
    assert.equal((await push(e.s, {...e.o, video: 'beta'})).versions, 1);
    await pull(e.s, {...e.o, cache: c2});
    assert.equal(readFileSync(join(c2, CH, 'videos', 'beta', 'brief.md'), 'utf8'), 'back\n');
  } finally { e.cleanup(); }
});

test('sync: Windows-safe paths: platform-separator paths map the same, ".." is refused, keys are file-name safe', () => {
  const a = fileTarget(CH, 'videos/alpha/images/shot 01 (final).png');
  const b = fileTarget(CH, ['videos', 'alpha', 'images', 'shot 01 (final).png'].join(sep));
  assert.ok(a.sync && b.sync);
  assert.deepEqual(a.head, b.head);
  assert.equal(fileTarget(CH, 'videos/../etc/passwd').sync, false);
  assert.equal(fileTarget(CH, 'videos/bad#slug/story.md').sync, false);
  assert.equal(fileTarget(CH, MANIFEST).sync, false);
  for (const p of ['images/shot 01 (final).png', 'a/b/c.md', 'x:y*z?.txt', 'తెలుగు.md']) assert.match(pathKey(p), /^[A-Za-z0-9._-]+$/);
  assert.notEqual(pathKey('a/b.png'), pathKey('a-b.png'));
  assert.equal(pathKey('story.md'), 'story.md');
});

test('store admin: status, verify finds a damaged blob and a dangling pointer, plan classifies a folder', async () => {
  const e = await setup();
  try {
    const st = await storeStatus(e.s);
    assert.deepEqual(st.channels, [CH]);
    assert.equal(st.items.Version, 8);
    assert.equal(st.items.Video, 2);
    const img = readManifest(e.dir, CH).files['videos/alpha/voice/voice.mp3'];
    const v = (await e.s.docs.get(img.pk, `${img.sk}#V#000001`))!;
    writeFileSync(e.s.blobs.path(v.blob_sha256 as string), 'damaged');
    rmSync(e.s.blobs.path((await e.s.docs.get(readManifest(e.dir, CH).files['videos/alpha/images/shot 01 (final).png'].pk, `${readManifest(e.dir, CH).files['videos/alpha/images/shot 01 (final).png'].sk}#V#000001`))!.blob_sha256 as string));
    const r = await verifyStore(e.s);
    assert.equal(r.problems.filter((p) => /damaged/.test(p)).length, 1);
    assert.equal(r.problems.filter((p) => /is missing/.test(p)).length, 1);
    write(e.dir, 'weird.bin', 'x');
    const p = planImport(e.dir, CH);
    assert.deepEqual(p.unmapped.map((u) => u.path), ['weird.bin']);
    assert.ok(p.classes.find((c) => c.class === 'local')!.files >= 1);
    assert.ok(p.videos.alpha.find((c) => c.class === 'stored')!.bytes >= 4000);
  } finally { e.cleanup(); }
});

test('vp pull / push / store from the command line (temp store and cache)', async () => {
  const e = await setup();
  try {
    const env = {...process.env, VP_STORE_DIR: e.s.root, VP_CACHE_DIR: join(e.root, 'cli-cache'), VP_HOLDER: 'cli'};
    const vp = (...a: string[]) => spawnSync(process.execPath, [VP, ...a], {cwd: e.root, encoding: 'utf8', env});
    let r = vp('pull', CH, 'alpha');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /pulled demo\/alpha -> .*: 5 written.*lease until/);
    writeFileSync(join(e.root, 'cli-cache', CH, 'videos', 'alpha', 'story.md'), 'cli edit\n');
    r = vp('push', CH, 'alpha', '--dry-run');
    assert.match(r.stdout, /edit   videos\/alpha\/story.md/);
    r = vp('push', CH, 'alpha', '--by', 'claude');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 new version.*lease given back/);
    r = vp('store', 'verify');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    r = vp('store', 'status', CH);
    assert.match(r.stdout, /channels: demo/);
    r = vp('push', CH, 'alpha', '--by', 'robot');
    assert.equal(r.status, 2);
    assert.ok(statSync(join(e.root, 'cli-cache', CH, MANIFEST)).isFile());
  } finally { e.cleanup(); }
});
