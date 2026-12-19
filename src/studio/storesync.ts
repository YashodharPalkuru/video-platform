/**
 * The studio on the store (workspace.yaml `store: true`): channels are the cache folders ~/StudioCache/<id>
 * (VP_CACHE_DIR) of the local store ~/StudioData (VP_STORE_DIR), and the studio keeps them in step with the store:
 *
 *   start         every channel is pulled (a channel with unpushed edits is left as it is and pushed on next activity)
 *   open a video  (the owner opens it, a job starts, Claude answers) its lease is taken; a video newly leased is pulled
 *   after work    (a job ends, Claude's answer ends) the video's changes and the channel's own files are pushed
 *   every 15 min  leases of videos in use are renewed; a video idle for 30 min is pushed and its lease given back
 *   stop          everything is pushed and every lease given back
 *
 * One operation at a time per channel. Errors are logged, never thrown into the studio: a refused push (someone
 * else's lease, a moved base) leaves the files in the cache for the next try or for `vp push` by hand.
 */
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {ensureRuntime} from '../store/runtime';
import {acquireLease, cacheRoot, holderId, leaseState, LeaseError, MANIFEST, pull, push, releaseLease, renewLease, RENEW_MS} from '../store/sync';
import {keys} from '../store/model';
import type {Stores} from '../store/types';

export const IDLE_MS = 30 * 60 * 1000;

export type StoreSyncOpts = {
  stores: Stores;
  cache?: string;
  holder?: string;
  log?: (msg: string) => void;
  idleMs?: number;
  renewMs?: number;
  now?: () => number;
  /** false: no platform runtime in the cache folders (tests). */
  runtime?: boolean;
};

type By = 'owner' | 'claude' | 'tool';

export class StoreSync {
  readonly cache: string;
  readonly holder: string;
  private active = new Map<string, number>();
  private chains = new Map<string, Promise<unknown>>();
  private timer?: ReturnType<typeof setInterval>;
  private log: (m: string) => void;
  private now: () => number;

  constructor(private o: StoreSyncOpts) {
    this.cache = o.cache ?? cacheRoot();
    this.holder = o.holder ?? holderId();
    this.log = o.log ?? ((m) => console.log(`store: ${m}`));
    this.now = o.now ?? Date.now;
  }

  get stores() { return this.o.stores; }
  /** Where a channel lives in the studio. */
  root = (ch: string) => join(this.cache, ch);

  /** One operation at a time per channel; a failure is logged and does not stop the next. */
  private run<T>(ch: string, what: string, fn: () => Promise<T>): Promise<T | undefined> {
    const p = (this.chains.get(ch) ?? Promise.resolve()).then(fn).catch((e) => { this.log(`${ch}: ${what}: ${(e as Error).message.split('\n').join(' | ')}`); return undefined; });
    this.chains.set(ch, p);
    return p;
  }

  /** Wait until every queued operation has finished. */
  async idle() { await Promise.all([...this.chains.values()]); }

  /** Pull every channel (before the studio reads them) and give each the platform runtime. */
  async prepare(chs: string[]) {
    await Promise.all(chs.map((ch) => this.run(ch, 'pull', async () => {
      const fresh = !existsSync(join(this.root(ch), MANIFEST));
      const r = await pull(this.o.stores, {cache: this.cache, ch, holder: this.holder, now: this.now()});
      if (this.o.runtime !== false) ensureRuntime(r.dir);
      if (fresh || r.written.length || r.removed.length) this.log(`${ch}: pulled ${r.written.length} file(s), removed ${r.removed.length}`);
    })));
  }

  /** A video is in use: take its lease (and pull it when the lease is new). */
  open(ch: string, slug: string) {
    this.active.set(`${ch}|${slug}`, this.now());
    return this.run(ch, `open ${slug}`, async () => {
      const k = keys.video(ch, slug);
      const v = await this.o.stores.docs.get(k.pk, k.sk);
      const st = leaseState(v, this.holder, this.now());
      if (st === 'mine') return;
      if (st === 'held') { this.log(`${ch}/${slug}: ${v!.lease_holder} is editing it until ${v!.lease_until}; changes here are not pushed until they give it back`); return; }
      await acquireLease(this.o.stores, ch, slug, {holder: this.holder, now: this.now(), steal: st === 'expired' && v?.lease_holder === this.holder ? 'expired' : undefined});
      if (v) await pull(this.o.stores, {cache: this.cache, ch, video: slug, holder: this.holder, now: this.now()}).catch((e) => this.log(`${ch}/${slug}: not pulled: ${(e as Error).message}`));
    });
  }

  /** Push a video's changes (when slug) and the channel's own files. Keeps the lease. */
  save(ch: string, slug?: string, by: By = 'tool') {
    if (slug) this.active.set(`${ch}|${slug}`, this.now());
    return this.run(ch, `push${slug ? ` ${slug}` : ''}`, () => this.pushNow(ch, slug, by));
  }

  private async pushNow(ch: string, slug: string | undefined, by: By) {
    let n = 0;
    if (slug) {
      try {
        const k = keys.video(ch, slug);
        const st = leaseState(await this.o.stores.docs.get(k.pk, k.sk), this.holder, this.now());
        if (st !== 'mine' && st !== 'free') throw new LeaseError(`no lease (${st}): kept in the cache`);
        if (st === 'free') await acquireLease(this.o.stores, ch, slug, {holder: this.holder, now: this.now()});
        n += (await push(this.o.stores, {cache: this.cache, ch, video: slug, holder: this.holder, keepLease: true, createdBy: by, now: this.now()})).versions;
      } catch (e) { this.log(`${ch}/${slug}: not pushed: ${(e as Error).message.split('\n').join(' | ')}`); }
    }
    n += (await push(this.o.stores, {cache: this.cache, ch, holder: this.holder, channelOnly: true, keepLease: true, createdBy: by, now: this.now()})).versions;
    if (n) this.log(`${ch}${slug ? `/${slug}` : ''}: pushed ${n} version(s)`);
    return n;
  }

  /** Renew the leases in use; push and release videos idle for IDLE_MS. */
  async tick() {
    const now = this.now();
    for (const [key, at] of [...this.active]) {
      const [ch, slug] = key.split('|');
      if (now - at > (this.o.idleMs ?? IDLE_MS)) {
        this.active.delete(key);
        await this.run(ch, `close ${slug}`, async () => {
          await this.pushNow(ch, slug, 'tool');
          await releaseLease(this.o.stores, ch, slug, this.holder);
        });
      } else await this.run(ch, `renew ${slug}`, () => renewLease(this.o.stores, ch, slug, {holder: this.holder, now}));
    }
  }

  start() {
    this.timer = setInterval(() => { void this.tick(); }, this.o.renewMs ?? RENEW_MS);
    this.timer.unref?.();
  }

  /** Push everything in use and give the leases back (the studio stopping). */
  async close() {
    if (this.timer) clearInterval(this.timer);
    const open = [...this.active.keys()];
    this.active.clear();
    for (const key of open) {
      const [ch, slug] = key.split('|');
      await this.run(ch, `close ${slug}`, async () => { await this.pushNow(ch, slug, 'tool'); await releaseLease(this.o.stores, ch, slug, this.holder); });
    }
    await this.idle();
  }
}
