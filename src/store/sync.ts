/**
 * Cache sync (Node only): the store <-> a channel folder in today's exact layout, so every existing tool (vp, Remotion,
 * the studio, Claude) keeps working on plain files.
 *
 *   vp pull <ch> [video]   current versions -> <cache>/<ch>/ (VP_CACHE_DIR, default ~/StudioCache); takes the video's lease
 *   vp push <ch> [video]   changed files -> new versions; refused without the lease or when the base version moved
 *
 * <cache>/<ch>/.vp-sync.json records the version each file was pulled at (the base of the next push). Every file is a
 * versioned head (Doc in CH#<ch>, Artifact in VID#<ch>#<slug>) holding the exact bytes, so pull -> push is a no-op.
 * Which files sync comes from FILE_MAP: local, generated, never, Render and Job files stay out.
 */
import {createHash, randomBytes} from 'node:crypto';
import {closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync, writeSync} from 'node:fs';
import {homedir, hostname, userInfo} from 'node:os';
import {dirname, join, relative, sep} from 'node:path';
import {currentVersion, keys, mapPath, newVersion, type FileRule, type HeadInit, type HeadKey} from './model';
import {pidAlive} from '../queue/store';
import {GENERATED, readGenerated} from './runtime';
import {ConditionFailed, isConditionFailed, type Item, type Stores} from './types';

export const cacheRoot = (env: NodeJS.ProcessEnv = process.env) => env.VP_CACHE_DIR || join(homedir(), 'StudioCache');
export const MANIFEST = '.vp-sync.json';
export const LEASE_MS = 2 * 60 * 60 * 1000;
export const RENEW_MS = 15 * 60 * 1000;

/** Who is editing: VP_HOLDER, else user@host. */
export const holderId = (env: NodeJS.ProcessEnv = process.env) => env.VP_HOLDER || `${(() => { try { return userInfo().username; } catch { return 'user'; } })()}@${hostname()}`;

const SAFE = /^[A-Za-z0-9._-]+$/;
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const atomicWrite = (file: string, data: Uint8Array | string) => {
  mkdirSync(dirname(file), {recursive: true});
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.vp-tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, file);
};

// ---------- files -> heads ----------

/** Placements that never sync (FILE_MAP item). */
const NOT_SYNCED = new Set(['local', 'generated', 'never', 'Render', 'Job']);

/** A path as a key segment: readable, and a short hash when characters had to change (so it stays unique). */
export const pathKey = (p: string) => {
  let k = p.replace(/[^A-Za-z0-9._-]/g, '-');
  if (k.length > 80) k = k.slice(0, 80);
  return k === p ? k : `${k}-${sha256(Buffer.from(p)).slice(0, 8)}`;
};

export type FileTarget =
  | {sync: true; rel: string; rule: FileRule; head: HeadKey; init: HeadInit; slug?: string}
  | {sync: false; rel: string; rule?: FileRule; why: 'unmapped' | 'not-synced' | 'unsafe'};

/** Where a channel-folder file lives in the store (or why it does not). rel uses "/" on every system. */
export const fileTarget = (ch: string, relPath: string): FileTarget => {
  const rel = relPath.split(sep).join('/');
  if (rel.split('/').some((p) => p === '..' || p === '' || p === '.') || rel === MANIFEST || rel === SYNC_LOCK || rel === GENERATED) return {sync: false, rel, why: 'unsafe'};
  const m = mapPath(rel);
  if (!m) return {sync: false, rel, why: 'unmapped'};
  if (NOT_SYNCED.has(m.rule.item)) return {sync: false, rel, rule: m.rule, why: 'not-synced'};
  const kind = m.rule.kind ?? `file-${m.rule.item.toLowerCase()}`;
  const slug = m.params.slug;
  if (slug && SAFE.test(slug)) {
    const inner = rel.startsWith(`videos/${slug}/`) ? rel.slice(`videos/${slug}/`.length) : 'chat';
    const key = pathKey(inner);
    return {sync: true, rel, rule: m.rule, slug, head: keys.artifact(ch, slug, kind, undefined, key), init: {type: 'Artifact', ch, slug, kind, key, path: rel}};
  }
  if (slug) return {sync: false, rel, rule: m.rule, why: 'unsafe'};
  const key = pathKey(rel);
  return {sync: true, rel, rule: m.rule, head: keys.doc(ch, kind, key), init: {type: 'Doc', ch, kind, key, path: rel}};
};

const MEDIA: Record<string, string> = {md: 'text/markdown', json: 'application/json', yaml: 'text/yaml', yml: 'text/yaml', tsv: 'text/tab-separated-values', csv: 'text/csv', txt: 'text/plain',
  jsonl: 'application/jsonl', py: 'text/x-python', ts: 'text/typescript', tsx: 'text/typescript', js: 'text/javascript', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', srt: 'application/x-subrip'};
const mediaType = (rel: string) => MEDIA[rel.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
const TEXT = /^(text\/|application\/(json|jsonl|x-subrip)|image\/svg)/;

// ---------- manifest ----------

export type ManifestFile = {pk: string; sk: string; n: number; sha256: string};
export type Manifest = {version: 1; ch: string; holder: string; pulled_at: string; files: Record<string, ManifestFile>};

export const readManifest = (dir: string, ch: string): Manifest => {
  try {
    const m = JSON.parse(readFileSync(join(dir, MANIFEST), 'utf8')) as Manifest;
    if (m.ch !== ch) throw new Error(`${join(dir, MANIFEST)} belongs to channel ${m.ch}, not ${ch}`);
    return m;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {version: 1, ch, holder: '', pulled_at: '', files: {}};
    throw e;
  }
};
const writeManifest = (dir: string, m: Manifest) => {
  const files = Object.fromEntries(Object.entries(m.files).sort(([a], [b]) => (a < b ? -1 : 1)));
  atomicWrite(join(dir, MANIFEST), JSON.stringify({...m, files}, null, 2) + '\n');
};

/**
 * One pull or push at a time per cache folder (the studio and the CLI can share one): <dir>/.vp-sync.lock, created
 * with O_EXCL. A lock whose process is gone (same host) is taken over; otherwise wait up to 30 s, then refuse.
 */
export const SYNC_LOCK = '.vp-sync.lock';
export const withCacheLock = async <T>(dir: string, fn: () => Promise<T>): Promise<T> => {
  mkdirSync(dir, {recursive: true});
  const f = join(dir, SYNC_LOCK);
  const started = Date.now();
  for (;;) {
    try {
      const fd = openSync(f, 'wx');
      try { writeSync(fd, JSON.stringify({pid: process.pid, host: hostname(), at: new Date().toISOString()})); } finally { closeSync(fd); }
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      let l: {pid?: number; host?: string} | undefined;
      try { l = JSON.parse(readFileSync(f, 'utf8')); } catch { l = undefined; }
      if (l?.host === hostname() && l.pid && !pidAlive(l.pid)) { rmSync(f, {force: true}); continue; }
      if (Date.now() - started > 30_000) throw new Error(`another vp pull/push is running in ${dir}${l?.pid ? ` (pid ${l.pid} on ${l.host})` : ''}; delete ${SYNC_LOCK} if none is`);
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 100));
    }
  }
  try { return await fn(); } finally { rmSync(f, {force: true}); }
};

// ---------- leases ----------

export class LeaseError extends Error {}
export type LeaseState = 'free' | 'mine' | 'held' | 'expired';
export const leaseState = (video: Item | undefined, holder: string, now = Date.now()): LeaseState => {
  if (!video?.lease_holder) return 'free';
  if (video.lease_holder === holder) return Date.parse(video.lease_until as string) > now ? 'mine' : 'expired';
  return Date.parse(video.lease_until as string) > now ? 'held' : 'expired';
};

export type LeaseOpts = {holder: string; now?: number; ms?: number;
  /** 'expired': take over a lease that ran out; 'force': take one that is still held (the CLI confirms first). */
  steal?: 'expired' | 'force'};

/** Take (or renew) the video's lease, creating the Video item if needed. Throws LeaseError when someone else holds it. */
export const acquireLease = async (s: Stores, ch: string, slug: string, o: LeaseOpts): Promise<Item> => {
  const k = keys.video(ch, slug);
  for (let attempt = 0; attempt < 10; attempt++) {
    const now = o.now ?? Date.now();
    const until = new Date(now + (o.ms ?? LEASE_MS)).toISOString();
    const at = new Date(now).toISOString();
    const cur = await s.docs.get(k.pk, k.sk);
    const st = leaseState(cur, o.holder, now);
    if (cur && cur.lease_holder !== o.holder) {
      if (st === 'held' && o.steal !== 'force')
        throw new LeaseError(`${ch}/${slug} is being edited by ${cur.lease_holder} until ${cur.lease_until}: wait, or take it with --steal (asks first)`);
      if (st === 'expired' && !o.steal)
        throw new LeaseError(`${ch}/${slug}: the lease of ${cur.lease_holder} ran out at ${cur.lease_until}; their unpushed edits may be lost: take it with --steal`);
    }
    try {
      if (!cur) return await s.docs.put({...k, type: 'Video', ch, slug, status: 'making', langs: [], created_at: at, updated_at: at, lease_holder: o.holder, lease_until: until}, {ifNotExists: true});
      const {_v, ...rest} = cur;
      return await s.docs.put({...rest, lease_holder: o.holder, lease_until: until, updated_at: at}, {ifVersion: _v});
    } catch (e) {
      if (!isConditionFailed(e)) throw e; // someone changed the video item: read again
    }
  }
  throw new Error(`could not take the lease on ${ch}/${slug}: the video item keeps changing`);
};

/** Renew a lease this holder has (the studio calls it every RENEW_MS while the video is open). */
export const renewLease = async (s: Stores, ch: string, slug: string, o: {holder: string; now?: number; ms?: number}) => {
  const cur = await s.docs.get(keys.video(ch, slug).pk, keys.video(ch, slug).sk);
  if (cur?.lease_holder !== o.holder) throw new LeaseError(`${ch}/${slug}: you do not hold the lease${cur?.lease_holder ? ` (${cur.lease_holder} does)` : ''}: vp pull ${ch} ${slug}`);
  return acquireLease(s, ch, slug, {...o, steal: 'expired'});
};

/** Give the lease back (on push or when the video is closed). Returns false if this holder did not have it. */
export const releaseLease = async (s: Stores, ch: string, slug: string, holder: string) => {
  const k = keys.video(ch, slug);
  for (let attempt = 0; attempt < 10; attempt++) {
    const cur = await s.docs.get(k.pk, k.sk);
    if (!cur || cur.lease_holder !== holder) return false;
    const {_v, lease_holder: _h, lease_until: _u, ...rest} = cur;
    try { await s.docs.put({...rest, updated_at: new Date().toISOString()}, {ifVersion: _v}); return true; } catch (e) {
      if (!isConditionFailed(e)) throw e;
    }
  }
  return false;
};

// ---------- pull ----------

export type SyncOpts = {cache?: string; ch: string; video?: string; holder: string; now?: number;
  /** The channel folder itself, instead of <cache>/<ch> (vp import reads a channel repo in place). */
  dir?: string;
  /** Only the channel's own files (playbook, ledger …), none of any video's (no lease needed). */
  channelOnly?: boolean};
export type PullOpts = SyncOpts & {steal?: 'expired' | 'force'; force?: boolean};
export type PullResult = {dir: string; written: string[]; same: number; removed: string[]; lease?: string};

const isHead = (i: Item) => (i.type === 'Doc' || i.type === 'Artifact') && typeof i.path === 'string';
const inVideo = (rel: string, slug: string) => rel.startsWith(`videos/${slug}/`) || rel === `out/studio/chat/${slug}.json`;

/** The heads a pull or push covers: one video's, or the whole channel's. */
const headsFor = async (s: Stores, ch: string, video?: string) => {
  if (video) return (await s.docs.query(keys.videoPk(ch, video), {skPrefix: 'ART#'})).filter(isHead);
  const chItems = await s.docs.query(keys.channel(ch).pk);
  const out = chItems.filter(isHead);
  for (const v of chItems.filter((i) => i.type === 'Video')) out.push(...(await s.docs.query(keys.videoPk(ch, v.slug as string), {skPrefix: 'ART#'})).filter(isHead));
  return out;
};

const localFile = (dir: string, rel: string) => join(dir, ...rel.split('/'));
const fileSha = (f: string) => (existsSync(f) ? sha256(readFileSync(f)) : undefined);

/** Write the current versions into the cache folder. Refuses (nothing written) when it would overwrite unpushed edits, unless force. */
export const pull = async (s: Stores, o: PullOpts): Promise<PullResult> => {
  if (!SAFE.test(o.ch)) throw new Error(`bad channel id "${o.ch}"`);
  const dir = join(o.cache ?? cacheRoot(), o.ch);
  return withCacheLock(dir, () => pullLocked(s, o, dir));
};

const pullLocked = async (s: Stores, o: PullOpts, dir: string): Promise<PullResult> => {
  const m = readManifest(dir, o.ch);
  const heads = await headsFor(s, o.ch, o.video);
  const plan: {rel: string; head: Item; action: 'write' | 'same' | 'remove'}[] = [];
  const dirty: string[] = [];
  for (const h of heads) {
    const rel = h.path as string;
    const t = fileTarget(o.ch, rel);
    if (!t.sync) continue; // a path this platform no longer syncs
    const local = fileSha(localFile(dir, rel));
    const base = m.files[rel];
    const edited = local !== undefined && local !== base?.sha256;
    if (h.deleted_at) {
      if (local === undefined) { if (base) plan.push({rel, head: h, action: 'remove'}); continue; }
      if (edited && !o.force) dirty.push(rel); else plan.push({rel, head: h, action: 'remove'});
      continue;
    }
    if (local === h.sha256) { plan.push({rel, head: h, action: 'same'}); continue; }
    if (edited && !o.force) { dirty.push(rel); continue; }
    plan.push({rel, head: h, action: 'write'});
  }
  if (dirty.length) throw new Error(`pull would overwrite ${dirty.length} edited file${dirty.length > 1 ? 's' : ''} in ${dir}: ${dirty.slice(0, 8).join(', ')}${dirty.length > 8 ? ' …' : ''}. vp push them first, or vp pull --force to drop the edits`);
  // the lease only after the checks: a refused pull takes nobody's lease
  const lease = o.video ? (await acquireLease(s, o.ch, o.video, {holder: o.holder, now: o.now, steal: o.steal})).lease_until as string : undefined;
  const r: PullResult = {dir, written: [], same: 0, removed: [], lease};
  for (const p of plan) {
    const f = localFile(dir, p.rel);
    if (p.action === 'remove') { rmSync(f, {force: true}); delete m.files[p.rel]; r.removed.push(p.rel); continue; }
    if (p.action === 'write') {
      const cur = await currentVersion(s, {pk: p.head.pk, sk: p.head.sk});
      if (!cur) throw new Error(`${p.head.pk} / ${p.head.sk} has no version ${p.head.current}: vp store verify`);
      atomicWrite(f, cur.content);
      // The file is as old as its version, not as this pull: the studio tells what is out of date from file times.
      const made = Date.parse(cur.version.created_at as string);
      if (made > 0) utimesSync(f, new Date(made), new Date(made));
      r.written.push(p.rel);
      // record the version actually written (the head may have moved since the plan)
      m.files[p.rel] = {pk: p.head.pk, sk: p.head.sk, n: cur.version.n as number, sha256: cur.version.sha256 as string};
    } else {
      r.same++;
      m.files[p.rel] = {pk: p.head.pk, sk: p.head.sk, n: p.head.current as number, sha256: p.head.sha256 as string};
    }
  }
  writeManifest(dir, {...m, holder: o.holder, pulled_at: new Date(o.now ?? Date.now()).toISOString()});
  return r;
};

// ---------- push ----------

export type PushOpts = SyncOpts & {createdBy?: 'owner' | 'claude' | 'tool'; jobId?: string; keepLease?: boolean;
  /** Length of the lease the push renews (default LEASE_MS). */
  leaseMs?: number;
  /** A note on every new version (vp import: the source commit). */
  note?: string;
  /** false: do not write .vp-sync.json into the folder (vp import leaves the source repo untouched). */
  writeManifest?: boolean;
  /** The folder is the source of truth (vp import): no base check; files equal to the store's are skipped. */
  force?: boolean};
export type Change = {rel: string; kind: 'new' | 'edit' | 'delete'; target: Extract<FileTarget, {sync: true}>; sha256?: string};
export type SyncStatus = {dir: string; changes: Change[]; unchanged: number; unmapped: string[]; notSynced: number};
export type PushResult = SyncStatus & {versions: number; released: string[]};

const SKIP_DIRS = new Set(['node_modules', '.git']);
const walkFiles = (root: string, d = root): string[] => (existsSync(d) ? readdirSync(d, {withFileTypes: true}).flatMap((e) => {
  if (e.isDirectory()) return SKIP_DIRS.has(e.name) ? [] : walkFiles(root, join(d, e.name));
  if (!e.isFile() || e.name.endsWith('.vp-tmp')) return [];
  return [relative(root, join(d, e.name)).split(sep).join('/')];
}) : []);

/** What a push would do: changed, new and deleted files against the manifest (no store reads). */
export const syncStatus = (o: SyncOpts): SyncStatus => {
  const dir = o.dir ?? join(o.cache ?? cacheRoot(), o.ch);
  const m = readManifest(dir, o.ch);
  const st: SyncStatus = {dir, changes: [], unchanged: 0, unmapped: [], notSynced: 0};
  const seen = new Set<string>();
  const generated = readGenerated(dir);
  for (const rel of walkFiles(dir)) {
    if (rel === MANIFEST || rel === SYNC_LOCK || rel === GENERATED) continue;
    if (o.video && !inVideo(rel, o.video)) continue;
    const t = fileTarget(o.ch, rel);
    if (o.channelOnly && t.sync && t.slug) continue;
    if (!t.sync) { if (t.why === 'unmapped' || t.why === 'unsafe' || t.rule?.pattern === '**') st.unmapped.push(rel); else st.notSynced++; continue; }
    const sha = sha256(readFileSync(localFile(dir, rel)));
    if (generated[rel] === sha && !m.files[rel]) { st.notSynced++; continue; } // written by vp store runtime, unchanged
    seen.add(rel);
    const base = m.files[rel];
    if (base?.sha256 === sha) st.unchanged++;
    else st.changes.push({rel, kind: base ? 'edit' : 'new', target: t, sha256: sha});
  }
  for (const rel of Object.keys(m.files)) {
    if (seen.has(rel) || (o.video && !inVideo(rel, o.video))) continue;
    const t = fileTarget(o.ch, rel);
    if (t.sync && o.channelOnly && t.slug) continue;
    if (t.sync) st.changes.push({rel, kind: 'delete', target: t});
  }
  return st;
};

/**
 * Store the cache's changes as new versions. Checks everything first and writes nothing if any video file lacks
 * this holder's lease or any base version moved since the pull. Gives the lease back unless keepLease.
 */
export const push = async (s: Stores, o: PushOpts): Promise<PushResult> =>
  o.writeManifest === false ? pushLocked(s, o) // a folder that is not a cache (vp import's repo): no manifest, no lock file in it
    : withCacheLock(o.dir ?? join(o.cache ?? cacheRoot(), o.ch), () => pushLocked(s, o));

const pushLocked = async (s: Stores, o: PushOpts): Promise<PushResult> => {
  const st = syncStatus(o);
  const m = readManifest(st.dir, o.ch);
  const now = o.now ?? Date.now();
  const problems: string[] = [];
  const slugs = new Set(st.changes.map((c) => c.target.slug).filter((x): x is string => !!x));
  if (o.video) slugs.add(o.video);
  for (const slug of slugs) {
    const v = await s.docs.get(keys.video(o.ch, slug).pk, keys.video(o.ch, slug).sk);
    const ls = leaseState(v, o.holder, now);
    if (ls !== 'mine' && st.changes.some((c) => c.target.slug === slug))
      problems.push(`${slug}: ${ls === 'held' ? `${v!.lease_holder} holds the lease` : ls === 'expired' && v?.lease_holder === o.holder ? 'your lease ran out' : 'you do not hold the lease'}: vp pull ${o.ch} ${slug}`);
  }
  for (const c of o.force ? [] : st.changes) {
    const h = await s.docs.get(c.target.head.pk, c.target.head.sk);
    const have = h && !h.deleted_at ? (h.current as number) : 0;
    const base = m.files[c.rel]?.n ?? 0;
    if (have !== base) problems.push(`${c.rel}: changed in the store since your pull (version ${base || 'none'} -> ${have || 'deleted'}): vp pull, then edit again`);
  }
  if (problems.length) throw new Error(`push refused, nothing written:\n  ${problems.join('\n  ')}`);
  const r: PushResult = {...st, versions: 0, released: []};
  const by = o.createdBy ?? 'owner';
  // renew each lease once (a long push must not outlive it), then check it is still ours before every write
  for (const slug of slugs) if (st.changes.some((c) => c.target.slug === slug)) await renewLease(s, o.ch, slug, {holder: o.holder, now: o.now, ms: o.leaseMs});
  const stillMine = async (slug: string) => {
    const v = await s.docs.get(keys.video(o.ch, slug).pk, keys.video(o.ch, slug).sk);
    if (leaseState(v, o.holder, o.now ?? Date.now()) !== 'mine')
      throw new LeaseError(`push stopped at videos/${slug}: ${v?.lease_holder && v.lease_holder !== o.holder ? `${v.lease_holder} took the lease` : 'your lease ran out'}. ${r.versions} version${r.versions === 1 ? '' : 's'} were written and are recorded; vp pull ${o.ch} ${slug}`);
  };
  for (const c of st.changes) {
    const base = m.files[c.rel]?.n ?? 0;
    if (c.target.slug) await stillMine(c.target.slug);
    if (c.kind === 'delete') {
      const h = await s.docs.get(c.target.head.pk, c.target.head.sk);
      const have = h && !h.deleted_at ? (h.current as number) : 0;
      if (have !== base) throw new ConditionFailed(c.target.head.pk, c.target.head.sk, `current version ${base} (your pull) to delete ${c.rel}`, have);
      const {_v, ...rest} = h!;
      await s.docs.put({...rest, deleted_at: new Date(now).toISOString()}, {ifVersion: _v});
      delete m.files[c.rel];
      writeManifest(st.dir, m);
      continue;
    }
    if (o.force) {
      const h = await s.docs.get(c.target.head.pk, c.target.head.sk);
      if (h && !h.deleted_at && h.sha256 === c.sha256) {
        r.unchanged++;
        m.files[c.rel] = {pk: h.pk, sk: h.sk, n: h.current as number, sha256: h.sha256 as string};
        continue;
      }
    }
    const bytes = readFileSync(localFile(st.dir, c.rel));
    const media_type = mediaType(c.rel);
    const content = TEXT.test(media_type) && isUtf8(bytes) ? bytes.toString('utf8') : new Uint8Array(bytes);
    const v = await newVersion(s, c.target.head, content, {created_by: by, job_id: o.jobId, note: o.note, media_type, expectCurrent: o.force ? undefined : base, at: new Date(now).toISOString()},
      {...c.target.init, media_type});
    r.versions++;
    m.files[c.rel] = {pk: c.target.head.pk, sk: c.target.head.sk, n: v.n as number, sha256: v.sha256 as string};
    if (o.writeManifest !== false) writeManifest(st.dir, m); // after each file: a stopped push resumes where it was
  }
  if (o.writeManifest !== false) writeManifest(st.dir, m);
  if (!o.keepLease) for (const slug of slugs) if (await releaseLease(s, o.ch, slug, o.holder)) r.released.push(slug);
  return r;
};

const isUtf8 = (b: Buffer) => Buffer.from(b.toString('utf8'), 'utf8').equals(b);
