import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, relative, sep} from 'node:path';
import {openLocalStore} from '../src/store/local';
import {keys} from '../src/store/model';
import {fileTarget, pull} from '../src/store/sync';
import {verifyStore} from '../src/store/admin';
import {importChannel} from '../src/store/import';

const tmp = () => mkdtempSync(join(tmpdir(), 'vp-import-'));
const write = (root: string, rel: string, data: string | Uint8Array) => { const f = join(root, ...rel.split('/')); mkdirSync(join(f, '..'), {recursive: true}); writeFileSync(f, data); };
const files = (d: string): string[] => readdirSync(d, {withFileTypes: true}).flatMap((e) => (e.isDirectory() ? (e.name === '.git' ? [] : files(join(d, e.name))) : [join(d, e.name)]));

const makeRepo = (root: string) => {
  const r = join(root, 'my-channel-repo');
  write(r, 'channel.yaml', 'name: "Demo"\nlanguages: [en]\n');
  write(r, 'package.json', '{"name": "demo"}');
  write(r, 'videos/alpha/story.md', '# Alpha\n');
  write(r, 'videos/alpha/images/a.png', new Uint8Array([137, 80, 78, 71, 9, 9]));
  write(r, 'videos/alpha/scenes/s/element-00.png', 'derived');
  write(r, 'videos/alpha/video.json', JSON.stringify({series: 'intro', episode: 2, done: true}));
  write(r, 'videos/alpha/picks.json', JSON.stringify({story: {title: 'Option C', option: 'c', at: '2026-12-15T16:18:25.034Z'}}));
  write(r, 'videos/alpha/picks-history.json', JSON.stringify({story: [{title: 'Option A', at: '2026-12-15T15:00:00.000Z'}, {title: 'Option C', at: '2026-12-15T16:18:25.034Z'}]}));
  write(r, 'videos/alpha/publish/youtube.json', JSON.stringify({version: 1, uploads: {en: {videoId: 'abc', privacy: 'private', uploadedAt: '2026-12-16T10:00:00.000Z'}}}));
  write(r, 'videos/beta/video.json', JSON.stringify({dropped: {at: '2026-12-17T21:23:17.475Z', reason: 'test'}}));
  write(r, 'out/studio/chat/alpha.json', JSON.stringify({version: 2, slug: 'alpha', session: 's1', messages: [
    {id: 'm1', role: 'you', at: '2026-12-15T10:00:00.000Z', text: 'make it shorter'},
    {id: 'm2', role: 'claude', at: '2026-12-15T10:00:00.000Z', text: 'Done.', costUsd: 0.1}]}));
  write(r, 'out/studio/chat/gone.json', JSON.stringify({messages: [{role: 'studio', at: '2026-12-14T10:00:00.000Z', text: 'old video'}]}));
  write(r, 'out/queue/q1/queue.json', JSON.stringify({version: 1, id: 'q1', title: 'render', createdAt: '2026-12-16T22:06:34.092Z', jobs: [{id: 'alpha.en.render', args: ['render', 'alpha'], slot: 'render', slug: 'alpha'}]}));
  write(r, 'out/queue/q1/jobs/alpha.en.render.json', JSON.stringify({id: 'alpha.en.render', status: 'done', attempts: 1}));
  write(r, 'out/alpha/en/alpha-en.mp4', 'video bytes');
  write(r, 'ledger/voice-credits.jsonl', ['{"at":"2026-12-15T14:38:19.824Z","provider":"anthropic","apiEquivalentUsd":0.6}', '{"at":"2026-12-15T14:38:19.824Z","provider":"elevenlabs","usd":0.2}', 'not json', ''].join('\n'));
  write(r, 'ideas/ideas.json', JSON.stringify({version: 1, ideas: [{id: 'idea-1', title: 'An idea', score: 7}], runs: []}));
  write(r, 'series/intro/series.yaml', 'title: Intro\n');
  write(r, 'series/intro/bible.md', '# Intro\n');
  write(r, 'node_modules/x/index.js', 'x');
  const git = (...a: string[]) => spawnSync('git', ['-C', r, ...a], {encoding: 'utf8'});
  git('init', '-q'); git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  write(r, 'videos/alpha/facts.md', 'uncommitted\n');
  return {r, commit: git('rev-parse', 'HEAD').stdout.trim()};
};

test('import: files byte-identical through pull, structured items, provenance, the repo untouched, re-import makes no versions', async () => {
  const root = tmp();
  try {
    const {r, commit} = makeRepo(root);
    const before = files(r).map((f) => [f, readFileSync(f).toString('base64')]);
    const s = openLocalStore(join(root, 'store'));

    const dry = await importChannel({repo: r, ch: 'demo', stores: s, dryRun: true});
    assert.equal(dry.dryRun, true);
    assert.equal(existsSync(join(root, 'store')), false, 'dry run writes nothing');

    const res = await importChannel({repo: r, ch: 'demo', stores: s});
    assert.equal(res.provenance.commit, commit);
    assert.equal(res.provenance.dirty, 1);
    assert.deepEqual(res.files.unmapped, []);
    assert.equal(res.files.versions, res.files.stored);
    assert.deepEqual(res.items, {Pick: 2, Publication: 1, Message: 3, CostEntry: 2, Job: 1, Idea: 1, Series: 1});
    assert.deepEqual(res.skipped, ['ledger/voice-credits.jsonl:3']);
    assert.deepEqual(files(r).map((f) => [f, readFileSync(f).toString('base64')]), before, 'the repo is not changed');

    const ch = await s.docs.get(keys.channel('demo').pk, 'META');
    assert.equal((ch?.imported_from as {commit: string}).commit, commit);
    const alpha = await s.docs.get(keys.video('demo', 'alpha').pk, keys.video('demo', 'alpha').sk);
    assert.deepEqual([alpha?.status, alpha?.series, alpha?.episode, alpha?.lease_holder], ['published', 'intro', 2, undefined]);
    assert.equal((await s.docs.get(keys.video('demo', 'beta').pk, keys.video('demo', 'beta').sk))?.status, 'dropped');
    const msgs = await s.docs.query(keys.videoPk('demo', 'alpha'), {skPrefix: 'MSG#'});
    assert.deepEqual(msgs.map((m) => [m.role, m.text, m.sk.slice(-3)]), [['owner', 'make it shorter', '000'], ['claude', 'Done.', '001']]);
    const picks = await s.docs.query(keys.videoPk('demo', 'alpha'), {skPrefix: 'PICK#story#'});
    assert.deepEqual(picks.map((p) => [(p.choice as {title: string}).title, p.current ?? false]), [['Option A', false], ['Option C', true]]);
    assert.equal((await s.docs.query('CH#demo', {skPrefix: 'COST#2026-12#'})).length, 2);
    assert.equal((await s.docs.query('CH#demo', {skPrefix: 'IMPORT#'})).length, 1);
    const story = await s.docs.query(keys.videoPk('demo', 'alpha'), {skPrefix: 'ART#story#_#story.md#V#'});
    assert.equal(story[0].created_by, 'tool');
    assert.match(String(story[0].note), new RegExp(`^import ${commit} \\+1 uncommitted$`));

    // Pull into a cache: every stored file comes back byte for byte; nothing else appears.
    const cache = join(root, 'cache');
    await pull(s, {cache, ch: 'demo', holder: 'me'});
    const stored = files(r).map((f) => relative(r, f).split(sep).join('/')).filter((p) => fileTarget('demo', p).sync).sort();
    const got = files(join(cache, 'demo')).map((f) => relative(join(cache, 'demo'), f).split(sep).join('/')).filter((p) => p !== '.vp-sync.json').sort();
    assert.deepEqual(got, stored);
    for (const p of stored) assert.ok(readFileSync(join(r, p)).equals(readFileSync(join(cache, 'demo', p))), p);
    assert.ok(stored.includes('out/studio/chat/gone.json') && !stored.includes('out/alpha/en/alpha-en.mp4') && !stored.includes('videos/alpha/scenes/s/element-00.png'));

    const again = await importChannel({repo: r, ch: 'demo', stores: s});
    assert.equal(again.files.versions, 0);
    assert.equal(again.files.unchanged, res.files.stored);
    write(r, 'videos/alpha/story.md', '# Alpha v2\n');
    assert.equal((await importChannel({repo: r, ch: 'demo', stores: s})).files.versions, 1);
    assert.deepEqual((await verifyStore(s)).problems, []);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('import: refuses a folder without channel.yaml and a bad channel id', async () => {
  const root = tmp();
  try {
    const s = openLocalStore(join(root, 'store'));
    await assert.rejects(importChannel({repo: root, ch: 'demo', stores: s}), /no channel.yaml/);
    await assert.rejects(importChannel({repo: root, ch: 'bad id', stores: s}), /bad channel id/);
  } finally { rmSync(root, {recursive: true, force: true}); }
});
