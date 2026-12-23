import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync} from 'node:fs';
import {homedir, hostname, tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {decodeKey, encodeKey, openLocalStore, storeRoot} from '../src/store/local';
import {
  Artifact, ArtifactVersion, Channel, currentVersion, FILE_MAP, INLINE_MAX, ITEM_SCHEMAS, keys, listVersions, mapPath, newVersion, ORPHAN_MS, Video,
} from '../src/store/model';
import {explainerFiles} from '../src/explainer/files';
import {storeContract} from './store-contract';

const repo = fileURLToPath(new URL('../', import.meta.url));
const WRITER = fileURLToPath(new URL('./fixtures/store-writer.ts', import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), 'vp-store-'));
const walk = (d: string): string[] => (existsSync(d) ? readdirSync(d, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? [e.name, ...walk(join(d, e.name)).map((x) => `${e.name}/${x}`)] : [e.name])) : []);

const runWriter = (root: string, n: number, tag: string) => new Promise<void>((resolve, reject) => {
  const p = spawn(process.execPath, ['--import', 'tsx', WRITER, root, String(n), tag], {cwd: repo, stdio: ['ignore', 'pipe', 'pipe']});
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`writer ${tag} exited ${code}: ${err}`))));
});

storeContract('local files', () => {
  const root = tmp();
  const s = openLocalStore(root);
  return {
    stores: s,
    concurrentWriters: async (writers, per) => { await Promise.all(Array.from({length: writers}, (_, i) => runWriter(root, per, `w${i}`))); },
    storedNames: () => walk(join(root, 'db')),
    cleanup: () => rmSync(root, {recursive: true, force: true}),
  };
});

test('store local: root is VP_STORE_DIR, else ~/StudioData', () => {
  assert.equal(storeRoot({VP_STORE_DIR: '/x/y'}), '/x/y');
  assert.equal(storeRoot({}), join(homedir(), 'StudioData'));
});

test('store local: key encoding is reversible and lower-case only', () => {
  for (const k of ['CH#Abc', 'VID#ch#my-slug', 'a b/c', '%^', 'తెలుగు', '...', 'COM1', 'lpt9.json', 'MSG#2026-12-19T00:09:11.000Z#001']) {
    const e = encodeKey(k);
    assert.equal(decodeKey(e), k);
    assert.equal(e, e.replace(/[A-Z]/g, ''), `upper case in ${e}`);
  }
  assert.equal(encodeKey('CH#a'), '^c^h%23a');
  assert.throws(() => encodeKey(''), /empty/);
  assert.throws(() => encodeKey('x'.repeat(300)), /too long/);
});

test('store local: layout is db/<pk>/<sk>.json and blobs/<sha[0:2]>/<sha>; no temp or lock files left', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    await s.docs.put({pk: 'CH#a', sk: 'META', title: 't'});
    const {sha256} = await s.blobs.put(Buffer.from('hello'));
    assert.deepEqual(walk(join(root, 'db')), ['^c^h%23a', '^c^h%23a/^m^e^t^a.json']);
    assert.ok(existsSync(join(root, 'blobs', sha256.slice(0, 2), sha256)));
    assert.equal(s.blobs.path(sha256), join(root, 'blobs', sha256.slice(0, 2), sha256));
    assert.deepEqual(walk(join(root, 'blobs')).filter((f) => /\.(tmp|lock)$/.test(f)), []);
    assert.deepEqual(JSON.parse(readFileSync(join(root, 'db', '^c^h%23a', '^m^e^t^a.json'), 'utf8')), {title: 't', pk: 'CH#a', sk: 'META', _v: 1});
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store local: a blob is never overwritten, even if its file was changed on disk', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    const {sha256} = await s.blobs.put(Buffer.from('original'));
    writeFileSync(s.blobs.path(sha256), 'tampered');
    await s.blobs.put(Buffer.from('original'));
    assert.equal(readFileSync(s.blobs.path(sha256), 'utf8'), 'tampered');
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store local: a lock left by a dead process is taken over', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    await s.docs.put({pk: 'P', sk: 'x'});
    writeFileSync(join(root, 'db', '^p', 'x.json.lock'), JSON.stringify({pid: 999_999, host: (await import('node:os')).hostname(), at: Date.now()}));
    assert.equal((await s.docs.put({pk: 'P', sk: 'x'}))._v, 2);
    assert.equal(existsSync(join(root, 'db', '^p', 'x.json.lock')), false);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store local: an empty or untouched lock is stale after 30 s; a live, recently touched lock is never taken', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    await s.docs.put({pk: 'P', sk: 'x'});
    const lock = join(root, 'db', '^p', 'x.json.lock');
    writeFileSync(lock, ''); // a crash between create and write (old format)
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    assert.equal((await s.docs.put({pk: 'P', sk: 'x'}))._v, 2);
    // a live holder whose start time is old but who keeps touching the lock: wait for it, do not take it
    writeFileSync(lock, JSON.stringify({pid: process.pid, host: hostname(), at: 0, token: 'live'}));
    let done = false;
    const p = s.docs.put({pk: 'P', sk: 'x'}).then((it) => { done = true; return it; });
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(done, false);
    assert.equal(JSON.parse(readFileSync(lock, 'utf8')).token, 'live');
    rmSync(lock);
    assert.equal((await p)._v, 3);
    assert.equal(existsSync(lock), false);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store local: many writers storing the same bytes at once all succeed; one blob', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    const out = await Promise.all(Array.from({length: 8}, () => s.blobs.put(Buffer.from('same bytes'))));
    assert.equal(new Set(out.map((b) => b.sha256)).size, 1);
    assert.deepEqual(walk(join(root, 'blobs')).filter((f) => f.includes('/')).length, 1);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

// ---------- model ----------

test('store model: key builders', () => {
  assert.deepEqual(keys.channel('ch1'), {pk: 'CH#ch1', sk: 'META'});
  assert.deepEqual(keys.doc('ch1', 'playbook', 'script.md'), {pk: 'CH#ch1', sk: 'DOC#playbook#script.md'});
  assert.deepEqual(keys.video('ch1', 'how-x'), {pk: 'CH#ch1', sk: 'VID#how-x'});
  assert.deepEqual(keys.artifact('ch1', 'how-x', 'story', undefined), {pk: 'VID#ch1#how-x', sk: 'ART#story#_#main'});
  assert.deepEqual(keys.artifact('ch1', 'how-x', 'voice', 'te'), {pk: 'VID#ch1#how-x', sk: 'ART#voice#te#main'});
  assert.equal(keys.version(keys.artifact('c', 's', 'story', undefined), 7).sk, 'ART#story#_#main#V#000007');
  assert.equal(keys.cost('c', '2026-12-19T00:00:00Z').sk, 'COST#2026-12#2026-12-19T00:00:00Z');
  assert.equal(keys.message('c', 's', '2026-12-19T00:00:00Z', 2).sk, 'MSG#2026-12-19T00:00:00Z#002');
  assert.equal(keys.job('c', 'q-1', 'render.en').sk, 'JOB#q-1#render.en');
  assert.equal(keys.blob('a'.repeat(64)).pk, `BLOB#${'a'.repeat(64)}`);
  assert.throws(() => keys.video('c', 'bad#slug'), /bad slug/);
  assert.throws(() => keys.artifact('c', 's', 'x/y', undefined), /bad kind/);
  assert.throws(() => keys.blob('nothex'), /bad sha256/);
});

test('store model: newVersion / currentVersion: versions, dedupe, parent, blob for big and binary content', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    const head = keys.artifact('c', 's', 'story', undefined);
    const init = {type: 'Artifact' as const, ch: 'c', slug: 's', kind: 'story', key: 'main', media_type: 'text/markdown'};
    await assert.rejects(newVersion(s, head, 'x', {created_by: 'claude'}), /pass init/);
    const v1 = await newVersion(s, head, '# one', {created_by: 'claude', job_id: 'q1/story'}, init);
    assert.equal(v1.n, 1);
    assert.equal(v1.content, '# one');
    assert.equal(v1.parent, undefined);
    const same = await newVersion(s, head, '# one', {created_by: 'owner'});
    assert.equal(same.n, 1, 'same bytes: no new version');
    const v2 = await newVersion(s, head, '# two', {created_by: 'owner'});
    assert.equal(v2.n, 2);
    assert.equal(v2.parent, 1);
    const cur = await currentVersion(s, head);
    assert.equal(cur?.content, '# two');
    assert.equal(cur?.head.current, 2);
    assert.equal(cur?.head.kind, 'story');
    assert.equal((await currentVersion(s, head, 1))?.content, '# one');
    Artifact.parse(cur!.head);
    ArtifactVersion.parse(cur!.version);

    const big = 'y'.repeat(INLINE_MAX + 1);
    const v3 = await newVersion(s, head, big, {created_by: 'tool'});
    assert.equal(v3.content, undefined);
    assert.ok(await s.blobs.has(v3.blob_sha256 as string));
    assert.equal((await currentVersion(s, head))?.content, big);

    const img = keys.artifact('c', 's', 'image', undefined, 'shot-01.png');
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const vi = await newVersion(s, img, png, {created_by: 'tool', media_type: 'image/png'}, {type: 'Artifact', ch: 'c', slug: 's', kind: 'image', key: 'shot-01.png'});
    assert.equal(vi.text, false);
    assert.deepEqual((await currentVersion(s, img))?.content, png);
    assert.deepEqual((await listVersions(s, head)).map((v) => v.n), [1, 2, 3]);
    // The video partition lists heads and versions together, heads first.
    assert.deepEqual((await s.docs.query(keys.videoPk('c', 's'), {skPrefix: 'ART#story#'})).map((i) => i.sk).slice(0, 2), ['ART#story#_#main', 'ART#story#_#main#V#000001']);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store model: concurrent newVersion calls each get their own version number', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    const head = keys.doc('c', 'playbook', 'script.md');
    await newVersion(s, head, 'v0', {created_by: 'owner'}, {type: 'Doc', ch: 'c', kind: 'playbook', key: 'script.md'});
    const out = await Promise.all(Array.from({length: 8}, (_, i) => newVersion(s, head, `edit ${i}`, {created_by: 'claude'})));
    assert.deepEqual(out.map((v) => v.n).sort((a, b) => (a as number) - (b as number)), [2, 3, 4, 5, 6, 7, 8, 9]);
    assert.equal((await s.docs.get(head.pk, head.sk))?.current, 9);
    assert.equal((await listVersions(s, head)).length, 9);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store model: a version left behind by a crashed writer does not block the head', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    const head = keys.doc('c', 'playbook', 'script.md');
    await newVersion(s, head, 'v1', {created_by: 'owner'}, {type: 'Doc', ch: 'c', kind: 'playbook', key: 'script.md'});
    const vk = keys.version(head, 2);
    const longAgo = new Date(Date.now() - 2 * ORPHAN_MS).toISOString();
    await s.docs.put({...vk, type: 'Version', n: 2, content: 'lost', text: true, sha256: 'a'.repeat(64), bytes: 4, media_type: 'text/plain', created_by: 'claude', created_at: longAgo, written_at: longAgo});
    const v = await newVersion(s, head, 'v2', {created_by: 'owner'});
    assert.equal(v.n, 2);
    assert.equal((await currentVersion(s, head))?.content, 'v2');
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store model: a failed head write removes the new version instead of leaving it behind', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(root);
    const head = keys.doc('c', 'playbook', 'script.md');
    await newVersion(s, head, 'v1', {created_by: 'owner'}, {type: 'Doc', ch: 'c', kind: 'playbook', key: 'script.md'});
    const failing = {...s, docs: Object.assign(Object.create(Object.getPrototypeOf(s.docs)), s.docs, {
      put: (it: {sk: string}, o?: object) => (it.sk === head.sk ? Promise.reject(Object.assign(new Error('disk full'), {code: 'ENOSPC'})) : s.docs.put(it as never, o)),
    })};
    await assert.rejects(newVersion(failing, head, 'v2', {created_by: 'owner'}), /disk full/);
    assert.equal(await s.docs.get(keys.version(head, 2).pk, keys.version(head, 2).sk), undefined);
    assert.equal((await newVersion(s, head, 'v2', {created_by: 'owner'})).n, 2);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('store model: schemas accept well-formed items', () => {
  assert.equal(Object.keys(ITEM_SCHEMAS).length, 14);
  Channel.parse({...keys.channel('c'), type: 'Channel', ch: 'c', title: 'C', config: {}, created_at: '2026-12-19T00:00:00Z'});
  const v = Video.parse({...keys.video('c', 's'), type: 'Video', ch: 'c', slug: 's', created_at: '2026-12-19T00:00:00Z', updated_at: '2026-12-19T00:00:00Z', lease_holder: 'mac', lease_until: '2026-12-19T01:00:00Z'});
  assert.equal(v.status, 'making');
  assert.throws(() => ArtifactVersion.parse({pk: 'p', sk: 's', type: 'Version', n: 1, text: true, sha256: 'a'.repeat(64), bytes: 1, media_type: 't', created_by: 'owner', created_at: '2026-12-19T00:00:00Z'}));
});

// ---------- file map ----------

test('store map: every explainer file maps to an item, and out/ renders to local or Render', () => {
  const f = explainerFiles('videos', 'out', 'my-video', 'te');
  const paths = Object.entries(f).flatMap(([k, v]) => (typeof v === 'function' ? [[k, (v as (x: never) => string)('3' as never)]] : [[k, v]])) as [string, string][];
  const expect: Record<string, string> = {story: 'Artifact:story', brief: 'Artifact:brief', picks: 'Pick', record: 'Publication', video: 'Render', voice: 'Artifact:voice', images: 'Artifact:file', short: 'Render', previews: 'local', auditVideo: 'local'};
  for (const [k, p] of paths) {
    if (k === 'dir') continue; // the video folder itself
    const m = mapPath(p);
    assert.ok(m, `no rule for ${k}: ${p}`);
    const got = m.rule.kind ? `${m.rule.item}:${m.rule.kind}` : m.rule.item;
    if (expect[k]) assert.equal(got, expect[k], `${k}: ${p}`);
    // The record of what each scene was rendered from lives and dies with its frames, on the computer that made them.
    if (k === 'scenesMade') { assert.equal(m.rule.item, 'local'); continue; }
    if (p.startsWith('videos/')) assert.match(m.rule.item, /^(Artifact|Pick|Publication|Video)$/, `${k} must be stored: ${p}`);
  }
  assert.deepEqual(mapPath('videos/my-video/story.md')?.params, {slug: 'my-video'});
  assert.equal(mapPath('out/studio/chat/my-video.json')?.rule.item, 'Message');
  assert.equal(mapPath('out/my-video/en/previews/a.png')?.rule.item, 'local');
});

test('store map: every file the channel template writes has a rule', () => {
  const tpl = join(repo, 'templates', 'channel');
  const files = walk(tpl).filter((p) => statSync(join(tpl, p)).isFile())
    .map((p) => p.replace(/\.tmpl$/, '').replace(/^_gitignore$/, '.gitignore').replace(/^npmrc$/, '.npmrc').replace(/^env\.example$/, '.env.example'));
  assert.ok(files.length >= 25, `found ${files.length}`);
  for (const p of files) assert.ok(mapPath(p), `no rule for template file ${p}`);
  assert.equal(mapPath('.env')?.rule.item, 'never');
  assert.equal(mapPath('channel.yaml')?.rule.item, 'Channel');
  assert.equal(mapPath('remotion/index.tsx')?.rule.item, 'generated');
  assert.equal(mapPath('node_modules/x/y.js')?.rule.item, 'local');
});

test('store map: docs/store.md lists every rule', () => {
  const md = readFileSync(join(repo, 'docs', 'store.md'), 'utf8');
  for (const r of FILE_MAP) assert.ok(md.includes(`\`${r.pattern}\``), `docs/store.md is missing ${r.pattern}`);
});
