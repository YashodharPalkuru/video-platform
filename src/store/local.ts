/**
 * Local adapters for the store (Node only): plain files under one root folder, so phase 1 needs no cloud and no
 * database server. Phase 2 replaces them with DynamoDB + S3 behind the same interfaces (src/store/types.ts).
 *
 *   <root>/db/<key(pk)>/<key(sk)>.json     one item per file, written to a temp file and renamed (never half a file)
 *   <root>/blobs/<sha[0:2]>/<sha256>       content-addressed bytes, written once, never overwritten
 *
 * Root: VP_STORE_DIR, default ~/StudioData. Conditional writes are safe across processes: every put/delete of an item
 * holds that item's lock file (<item>.json.lock, created with O_EXCL; a lock left by a dead process is taken over).
 */
import {createHash, randomBytes} from 'node:crypto';
import {createReadStream, createWriteStream, mkdirSync} from 'node:fs';
import {link, open, readdir, readFile, rename, rm, stat, utimes} from 'node:fs/promises';
import {homedir, hostname} from 'node:os';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {pidAlive} from '../queue/store';
import {
  ConditionFailed, SHA256, SPILL_BYTES,
  type BlobStat, type BlobStore, type DeleteOptions, type DocStore, type Item, type ItemInput, type PutOptions,
  type QueryOptions, type Stores,
} from './types';

/** The store's root folder: VP_STORE_DIR, else ~/StudioData. */
export const storeRoot = (env: NodeJS.ProcessEnv = process.env) => env.VP_STORE_DIR || join(homedir(), 'StudioData');

// ---------- file names ----------

const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/; // Windows device names (any case, any extension)
const hex = (b: number) => `%${b.toString(16).padStart(2, '0')}`;

/**
 * A key as one file name that is safe on Windows, macOS and Linux and unique on case-insensitive disks (APFS and
 * NTFS by default): a-z 0-9 _ - stay; A-Z become ^ + the lower-case letter; every other byte becomes %xx (lower-case
 * hex). A leading or trailing "." and the first letter of a Windows device name are %-encoded too. Reversible.
 */
export const encodeKey = (key: string): string => {
  if (!key) throw new Error('a key must not be empty');
  let out = '';
  for (const b of Buffer.from(key, 'utf8')) {
    const c = String.fromCharCode(b);
    if (/[a-z0-9_-]/.test(c)) out += c;
    else if (/[A-Z]/.test(c)) out += `^${c.toLowerCase()}`;
    else if (c === '.') out += '.';
    else out += hex(b);
  }
  if (out.startsWith('.')) out = hex(46) + out.slice(1);
  if (out.endsWith('.')) out = out.slice(0, -1) + hex(46);
  if (RESERVED.test(out.split('.')[0])) out = hex(out.charCodeAt(0)) + out.slice(1);
  if (out.length > 200) throw new Error(`key too long for a file name (${out.length} > 200 characters encoded): ${key.slice(0, 60)}…`);
  return out;
};
export const decodeKey = (name: string): string => {
  const bytes: number[] = [];
  for (let i = 0; i < name.length; i++) {
    const c = name[i];
    if (c === '^') bytes.push(name.charCodeAt(++i) - 32);
    else if (c === '%') { bytes.push(parseInt(name.slice(i + 1, i + 3), 16)); i += 2; }
    else bytes.push(name.charCodeAt(i));
  }
  return Buffer.from(bytes).toString('utf8');
};

// ---------- small helpers ----------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tmpName = (file: string) => `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
const errno = (e: unknown) => (e as NodeJS.ErrnoException).code;
/** Windows: a file another process has open can refuse rename/read for a moment (EPERM, EACCES, EBUSY). Retry those. */
const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY']);
const retrying = async <T>(fn: () => Promise<T>): Promise<T> => {
  for (let i = 0, wait = 5; ; i++, wait = Math.min(wait * 2, 200)) {
    try { return await fn(); } catch (e) {
      if (process.platform !== 'win32' || !TRANSIENT.has(errno(e) ?? '') || i >= 30) throw e;
      await sleep(wait + Math.random() * wait);
    }
  }
};
/** Write bytes to a new file and flush them to disk, so a crash right after the rename never leaves an empty item. */
const writeDurable = async (file: string, data: string | Uint8Array) => {
  const h = await open(file, 'wx');
  try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
};
/**
 * Put tmp at dest only if dest does not exist (atomic, never replaces). Hard link where the disk has them; on one
 * without (exFAT, some network or cloud-sync folders) fall back to exclusive create + copy, then rename-free.
 */
const NO_LINKS = new Set(['ENOTSUP', 'ENOSYS', 'EXDEV', 'EOPNOTSUPP']);
const placeNew = async (tmp: string, dest: string) => {
  try { await link(tmp, dest); } catch (e) {
    if (!NO_LINKS.has(errno(e) ?? '') && !(errno(e) === 'EPERM' && process.platform !== 'win32')) throw e;
    await writeDurable(dest, await readFile(tmp)); // 'wx': EEXIST if it is there
  }
};
const readJson = async <T>(file: string): Promise<T | undefined> => {
  try { return JSON.parse(await retrying(() => readFile(file, 'utf8'))) as T; } catch (e) {
    if (errno(e) === 'ENOENT') return undefined;
    throw e;
  }
};
/** Byte order of UTF-8, as DynamoDB sorts sort keys. */
const byBytes = (a: string, b: string) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));

type LockInfo = {pid: number; host: string; at: number; token: string};
const LOCK_STALE_MS = 30_000;
const LOCK_BEAT_MS = 5_000;
const LOCK_WAIT_MS = 15_000;

/**
 * Hold <file>.lock while fn runs. The lock is written whole to a temp file and hard-linked into place (atomic, never
 * empty). The holder touches it every 5 s, so a lock is stale only when its process is dead (same host) or it has not
 * been touched for 30 s. A stale lock is taken over by renaming it aside: only one taker wins, and a taker that finds
 * it moved a live lock puts it back. Release removes the lock only if it is still ours.
 */
const withLock = async <T>(file: string, fn: () => Promise<T>): Promise<T> => {
  const f = `${file}.lock`;
  const token = randomBytes(8).toString('hex');
  const started = Date.now();
  for (let wait = 2; ; wait = Math.min(wait * 2, 25)) {
    const tmp = tmpName(f);
    await writeDurable(tmp, JSON.stringify({pid: process.pid, host: hostname(), at: Date.now(), token} satisfies LockInfo));
    try { await placeNew(tmp, f); break; } catch (e) {
      if (errno(e) !== 'EEXIST') throw e;
    } finally { await rm(tmp, {force: true}); }
    const seen = await lockState(f);
    if (seen?.stale) { await takeOver(f, seen.token); continue; }
    if (Date.now() - started > LOCK_WAIT_MS) {
      throw new Error(`store item is locked (${f}${seen?.info ? `, pid ${seen.info.pid} on ${seen.info.host}` : ''}); delete the lock file if no store user is running`);
    }
    await sleep(wait + Math.random() * wait);
  }
  const beat = setInterval(() => { const t = new Date(); utimes(f, t, t).catch(() => undefined); }, LOCK_BEAT_MS);
  beat.unref?.();
  try { return await fn(); } finally {
    clearInterval(beat);
    const l = await readJson<LockInfo>(f).catch(() => undefined);
    if (l?.token === token) await rm(f, {force: true});
  }
};

const lockState = async (f: string) => {
  let mtime: number;
  try { mtime = (await stat(f)).mtimeMs; } catch (e) {
    if (errno(e) === 'ENOENT') return undefined;
    throw e;
  }
  const info = await readJson<LockInfo>(f).catch(() => undefined);
  const dead = info !== undefined && info.host === hostname() && !pidAlive(info.pid);
  return {info, token: info?.token, stale: dead || Date.now() - mtime > LOCK_STALE_MS};
};

/** Move a stale lock aside. If what we moved is not the lock we judged stale, a live holder owns it: put it back. */
const takeOver = async (f: string, token: string | undefined) => {
  const aside = tmpName(`${f}.stale`);
  try { await rename(f, aside); } catch (e) {
    if (errno(e) === 'ENOENT' || TRANSIENT.has(errno(e) ?? '')) return; // another taker won
    throw e;
  }
  const moved = await readJson<LockInfo>(aside).catch(() => undefined);
  if (moved?.token !== token) await placeNew(aside, f).catch(() => undefined); // EEXIST: someone holds it now anyway
  await rm(aside, {force: true});
};

// ---------- blobs ----------

export class LocalBlobStore implements BlobStore {
  constructor(readonly root: string) {}

  /** The file a blob lives in (for tools that need a path, such as the renderer). */
  path(sha256: string) {
    if (!SHA256.test(sha256)) throw new Error(`bad sha256 "${sha256}"`);
    return join(this.root, sha256.slice(0, 2), sha256);
  }

  async put(data: Uint8Array | AsyncIterable<Uint8Array>): Promise<BlobStat> {
    mkdirSync(this.root, {recursive: true});
    const tmp = tmpName(join(this.root, 'incoming'));
    const hash = createHash('sha256');
    let bytes = 0;
    try {
      if (data instanceof Uint8Array) {
        hash.update(data); bytes = data.byteLength;
        await writeDurable(tmp, data);
      } else {
        const out = createWriteStream(tmp);
        await pipeline(data, async function* (src: AsyncIterable<Uint8Array>) {
          for await (const chunk of src) { hash.update(chunk); bytes += chunk.byteLength; yield chunk; }
        }, out);
        const h = await open(tmp, 'r+');
        try { await h.sync(); } finally { await h.close(); }
      }
      const sha256 = hash.digest('hex');
      const dest = this.path(sha256);
      if (!(await this.has(sha256))) {
        mkdirSync(join(this.root, sha256.slice(0, 2)), {recursive: true});
        try { await placeNew(tmp, dest); } catch (e) { // never replaces: a blob is written once
          if (errno(e) !== 'EEXIST') throw e;
        }
      }
      await rm(tmp, {force: true});
      return {sha256, bytes};
    } catch (e) {
      await rm(tmp, {force: true});
      throw e;
    }
  }

  async get(sha256: string) {
    try { return new Uint8Array(await retrying(() => readFile(this.path(sha256)))); } catch (e) {
      if (errno(e) === 'ENOENT') return undefined;
      throw e;
    }
  }
  /** The bytes as a stream (for big media). */
  stream(sha256: string) { return createReadStream(this.path(sha256)); }
  /** Every blob, with leftover temp files (for vp store verify). */
  async list(): Promise<{blobs: string[]; temp: string[]}> {
    const out = {blobs: [] as string[], temp: [] as string[]};
    let dirs: string[];
    try { dirs = await readdir(this.root); } catch (e) { if (errno(e) === 'ENOENT') return out; throw e; }
    for (const d of dirs) {
      if (d.endsWith('.tmp')) { out.temp.push(d); continue; }
      if (!/^[0-9a-f]{2}$/.test(d)) continue;
      for (const f of await readdir(join(this.root, d))) (SHA256.test(f) ? out.blobs : out.temp).push(SHA256.test(f) ? f : `${d}/${f}`);
    }
    return out;
  }
  async has(sha256: string) { return (await this.stat(sha256)) !== undefined; }
  async stat(sha256: string): Promise<BlobStat | undefined> {
    try { return {sha256, bytes: (await stat(this.path(sha256))).size}; } catch (e) {
      if (errno(e) === 'ENOENT') return undefined;
      throw e;
    }
  }
}

// ---------- items ----------

/** Stored form of an item whose attributes were too big for one item: they live in a blob (JSON). */
type Spilled = {pk: string; sk: string; _v: number; _spill: string};

export class LocalDocStore implements DocStore {
  constructor(readonly root: string, readonly blobs: BlobStore, readonly spillBytes = SPILL_BYTES) {}

  /** The folder of a partition. */
  dir(pk: string) { return join(this.root, encodeKey(pk)); }
  private file(pk: string, sk: string) { return join(this.dir(pk), `${encodeKey(sk)}.json`); }

  private async load(file: string): Promise<Item | undefined> {
    const raw = await readJson<Item | Spilled>(file);
    if (!raw || typeof raw._spill !== 'string') return raw as Item | undefined;
    const bytes = await this.blobs.get(raw._spill);
    if (!bytes) throw new Error(`item ${raw.pk} / ${raw.sk} points to a missing blob ${raw._spill}`);
    return {...JSON.parse(Buffer.from(bytes).toString('utf8')), pk: raw.pk, sk: raw.sk, _v: raw._v};
  }

  async put(input: ItemInput, opts: PutOptions = {}): Promise<Item> {
    const {pk, sk} = input;
    if (typeof pk !== 'string' || typeof sk !== 'string') throw new Error('an item needs string pk and sk');
    const file = this.file(pk, sk);
    mkdirSync(this.dir(pk), {recursive: true});
    return withLock(file, async () => {
      const cur = await readJson<{_v: number}>(file);
      const v = cur?._v ?? 0;
      if (opts.ifNotExists && cur) throw new ConditionFailed(pk, sk, 'no item', v);
      if (opts.ifVersion !== undefined && opts.ifVersion !== v) throw new ConditionFailed(pk, sk, `version ${opts.ifVersion || 'none'}`, v);
      const {_v: _ignored, ...attrs} = input as ItemInput & {_v?: unknown};
      const item = {...attrs, pk, sk, _v: v + 1} as Item;
      let body = JSON.stringify(item);
      if (Buffer.byteLength(body) > this.spillBytes) {
        const {sha256} = await this.blobs.put(Buffer.from(JSON.stringify(attrs)));
        body = JSON.stringify({pk, sk, _v: item._v, _spill: sha256} satisfies Spilled);
      }
      const tmp = tmpName(file);
      try {
        await writeDurable(tmp, body + '\n');
        await retrying(() => rename(tmp, file)); // readers never see half a file
      } finally { await rm(tmp, {force: true}); }
      return item;
    });
  }

  async get(pk: string, sk: string) { return this.load(this.file(pk, sk)); }

  /** Every partition key (a full scan, for vp store status / verify; DynamoDB: Scan). */
  async partitions(): Promise<string[]> {
    try { return (await readdir(this.root, {withFileTypes: true})).filter((e) => e.isDirectory()).map((e) => decodeKey(e.name)).sort(byBytes); } catch (e) {
      if (errno(e) === 'ENOENT') return [];
      throw e;
    }
  }

  async query(pk: string, opts: QueryOptions = {}): Promise<Item[]> {
    let names: string[];
    try { names = await readdir(this.dir(pk)); } catch (e) {
      if (errno(e) === 'ENOENT') return [];
      throw e;
    }
    let sks = names.filter((n) => n.endsWith('.json')).map((n) => decodeKey(n.slice(0, -5)));
    if (opts.skPrefix) sks = sks.filter((s) => s.startsWith(opts.skPrefix!));
    sks.sort(byBytes);
    if (opts.reverse) sks.reverse();
    const out: Item[] = [];
    for (const sk of sks) {
      if (opts.limit !== undefined && out.length >= opts.limit) break;
      const it = await this.load(this.file(pk, sk));
      if (it) out.push(it); // deleted since readdir
    }
    return out;
  }

  async delete(pk: string, sk: string, opts: DeleteOptions = {}) {
    const file = this.file(pk, sk);
    mkdirSync(this.dir(pk), {recursive: true});
    return withLock(file, async () => {
      const cur = await readJson<{_v: number}>(file);
      const v = cur?._v ?? 0;
      if (opts.ifVersion !== undefined && opts.ifVersion !== v) throw new ConditionFailed(pk, sk, `version ${opts.ifVersion || 'none'}`, v);
      if (!cur) return false;
      await retrying(() => rm(file, {force: true}));
      return true;
    });
  }
}

/** The local store under root (default storeRoot()): items in <root>/db, blobs in <root>/blobs. */
export const openLocalStore = (root = storeRoot()): Stores & {root: string; docs: LocalDocStore; blobs: LocalBlobStore} => {
  const blobs = new LocalBlobStore(join(root, 'blobs'));
  return {root, blobs, docs: new LocalDocStore(join(root, 'db'), blobs)};
};
