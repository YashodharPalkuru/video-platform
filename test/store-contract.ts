/**
 * The store contract: every DocStore/BlobStore adapter must pass this suite (the local files today, DynamoDB + S3 in
 * phase 2). test/store.test.ts runs it against the local adapters in a temp folder.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {isConditionFailed, SPILL_BYTES, type Stores} from '../src/store/types';

export type ContractEnv = {
  stores: Stores;
  /** Run `writers` separate processes against the same store, each doing `perWriter` conditional increments. */
  concurrentWriters?: (writers: number, perWriter: number) => Promise<void>;
  /** Optional: what the adapter wrote (local: file paths relative to its db folder), to check names are portable. */
  storedNames?: () => string[];
  cleanup: () => void;
};

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

export const storeContract = (adapter: string, make: () => ContractEnv) => {
  const t = (name: string, fn: (e: ContractEnv) => Promise<void>, opts?: {timeout?: number}) =>
    test(`store contract (${adapter}): ${name}`, opts ?? {}, async () => {
      const e = make();
      try { await fn(e); } finally { e.cleanup(); }
    });

  t('put/get round-trips; _v starts at 1 and goes up by 1; caller _v is ignored', async ({stores: {docs}}) => {
    assert.equal(await docs.get('P#1', 'A'), undefined);
    const a = await docs.put({pk: 'P#1', sk: 'A', title: 'one', n: [1, 2], nested: {x: true}});
    assert.equal(a._v, 1);
    assert.deepEqual(await docs.get('P#1', 'A'), {pk: 'P#1', sk: 'A', title: 'one', n: [1, 2], nested: {x: true}, _v: 1});
    const b = await docs.put({...a, title: 'two', _v: 99});
    assert.equal(b._v, 2);
    assert.equal((await docs.get('P#1', 'A'))?.title, 'two');
  });

  t('query: sorted by sk bytes, prefix, limit, reverse; partitions are separate', async ({stores: {docs}}) => {
    for (const sk of ['MSG#2026-12-19T10:00:00Z', 'ART#story#_#main', 'MSG#2026-12-18T09:00:00Z', 'ART#image#_#a', 'Z', 'ART#image#_#B'])
      await docs.put({pk: 'VID#c#s', sk});
    await docs.put({pk: 'VID#c#other', sk: 'MSG#x'});
    const all = (await docs.query('VID#c#s')).map((i) => i.sk);
    assert.deepEqual(all, ['ART#image#_#B', 'ART#image#_#a', 'ART#story#_#main', 'MSG#2026-12-18T09:00:00Z', 'MSG#2026-12-19T10:00:00Z', 'Z']);
    assert.deepEqual((await docs.query('VID#c#s', {skPrefix: 'MSG#'})).map((i) => i.sk), ['MSG#2026-12-18T09:00:00Z', 'MSG#2026-12-19T10:00:00Z']);
    assert.deepEqual((await docs.query('VID#c#s', {skPrefix: 'MSG#', reverse: true, limit: 1})).map((i) => i.sk), ['MSG#2026-12-19T10:00:00Z']);
    assert.deepEqual((await docs.query('VID#c#s', {limit: 2})).map((i) => i.sk), ['ART#image#_#B', 'ART#image#_#a']);
    assert.deepEqual(await docs.query('VID#none'), []);
  });

  t('conditions: ifNotExists and ifVersion throw ConditionFailed and change nothing', async ({stores: {docs}}) => {
    await docs.put({pk: 'P', sk: 'x', a: 1}, {ifNotExists: true});
    await assert.rejects(docs.put({pk: 'P', sk: 'x', a: 2}, {ifNotExists: true}), (e) => isConditionFailed(e));
    await assert.rejects(docs.put({pk: 'P', sk: 'x', a: 3}, {ifVersion: 2}), (e) => isConditionFailed(e));
    await assert.rejects(docs.put({pk: 'P', sk: 'y', a: 3}, {ifVersion: 1}), (e) => isConditionFailed(e));
    assert.equal((await docs.get('P', 'x'))?.a, 1);
    assert.equal(await docs.get('P', 'y'), undefined);
    assert.equal((await docs.put({pk: 'P', sk: 'x', a: 4}, {ifVersion: 1}))._v, 2);
    await docs.put({pk: 'P', sk: 'z'}, {ifVersion: 0});
    await assert.rejects(docs.delete('P', 'x', {ifVersion: 1}), (e) => isConditionFailed(e));
    assert.equal(await docs.delete('P', 'x', {ifVersion: 2}), true);
    assert.equal(await docs.delete('P', 'x'), false);
    assert.equal(await docs.get('P', 'x'), undefined);
  });

  t('two processes writing one item: no lost updates', async (e) => {
    if (!e.concurrentWriters) return;
    await e.concurrentWriters(2, 40);
    const c = await e.stores.docs.get('P#race', 'counter');
    assert.equal(c?.count, 80);
    assert.equal(c?._v, 80);
    assert.equal((await e.stores.docs.query('P#race', {skPrefix: 'own#'})).length, 80);
  }, {timeout: 60_000});

  t('blobs: content-addressed, idempotent, buffers and streams agree', async ({stores: {blobs}}) => {
    const bytes = new Uint8Array(200_000).map((_, i) => (i * 31) % 251);
    const a = await blobs.put(bytes);
    assert.deepEqual(a, {sha256: sha(bytes), bytes: 200_000});
    const b = await blobs.put(Readable.from([bytes.slice(0, 7), bytes.slice(7)]));
    assert.deepEqual(b, a);
    assert.deepEqual(await blobs.get(a.sha256), bytes);
    assert.equal(await blobs.has(a.sha256), true);
    assert.deepEqual(await blobs.stat(a.sha256), a);
    const none = '0'.repeat(64);
    assert.equal(await blobs.has(none), false);
    assert.equal(await blobs.get(none), undefined);
    assert.equal(await blobs.stat(none), undefined);
    const empty = await blobs.put(new Uint8Array());
    assert.equal(empty.bytes, 0);
    assert.deepEqual(await blobs.get(empty.sha256), new Uint8Array());
  });

  t(`an item over ${SPILL_BYTES / 1024} KB spills to a blob and reads back whole`, async ({stores}) => {
    const big = 'x'.repeat(SPILL_BYTES + 10);
    const it = await stores.docs.put({pk: 'P', sk: 'big', big, small: 1});
    assert.equal(it._v, 1);
    const back = await stores.docs.get('P', 'big');
    assert.equal(back?.big, big);
    assert.equal(back?.small, 1);
    assert.equal(back?._v, 1);
    assert.equal((await stores.docs.query('P'))[0].big, big);
    assert.equal((await stores.docs.put({pk: 'P', sk: 'big', small: 2}, {ifVersion: 1}))._v, 2);
    assert.equal((await stores.docs.get('P', 'big'))?.big, undefined);
  });

  t('keys: case, unicode, "/", "#", ":", dots and device names stay distinct and portable', async (e) => {
    const {docs} = e.stores;
    const sks = ['ART#story#_#main', 'art#story#_#main', 'a/b\\c', 'CON', 'con', 'nul.txt', '.hidden', 'end.', '..', 'తెలుగు', 'MSG#2026-12-19T00:09:11.000Z', 'x*?"<>|'];
    for (const sk of sks) await docs.put({pk: 'CH#Mixed/Case', sk, v: sk});
    const got = (await docs.query('CH#Mixed/Case')).map((i) => i.v as string);
    assert.deepEqual([...got].sort(), [...sks].sort());
    for (const sk of sks) assert.equal((await docs.get('CH#Mixed/Case', sk))?.v, sk);
    const paths = e.storedNames?.() ?? [];
    const lower = paths.map((n) => n.toLowerCase());
    assert.equal(new Set(lower).size, lower.length, 'two names differ only by case');
    for (const n of new Set(paths.flatMap((p) => p.split('/')))) {
      assert.doesNotMatch(n, /[<>:"\\|?*\u0000-\u001f]/, `not Windows-safe: ${n}`);
      assert.doesNotMatch(n, /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i, `Windows device name: ${n}`);
      assert.doesNotMatch(n, /(^\.)|(\.$)|( $)/, `leading/trailing dot or space: ${n}`);
    }
  });
};
