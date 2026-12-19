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
import {acquireLease, cacheRoot, holderId, leaseState, MANIFEST, pull, push, releaseLease, renewLease, RENEW_MS, syncStatus} from '../store/sync';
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
  /** A job or a Claude answer is running on this video (its files are being written). */
  busy?: (ch: string, slug: string) => boolean;
};

type By = 'owner' | 'claude' | 'tool';
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n').join(' | ');
const NOTE_EVERY_MS = 10 * 60 * 1000;

export class StoreSync {
  readonly cache: string;
  readonly holder: string;
  private active = new Map<string, number>();
  private chains = new Map<string, Promise<unknown>>();
  private channels = new Set<string>();
  private noted = new Map<string, number>();
  private timer?: ReturnType<typeof setInterval>;
  private log: (m: string) => void;
  private now: () => number;
  private closed = false;

  constructor(private o: StoreSyncOpts) {
    this.cache = o.cache ?? cacheRoot();
    this.holder = o.holder ?? holderId();
    this.log = o.log ?? ((m) => console.log(`store: ${m}`));
    this.now = o.now ?? Date.now;
  }

  get stores() { return this.o.stores; }
  /** Where a channel lives in the studio. */
  root = (ch: string) => join(this.cache, ch);
  private busy = (ch: string, slug: string) => { try { return !!this.o.busy?.(ch, slug); } catch { return false; } };
  /** A repeated message (a poll every few seconds) is logged once per 10 min. */
  private note(key: string, m: string) {
    const last = this.noted.get(key) ?? 0;
    if (this.now() - last < NOTE_EVERY_MS) return;
    this.noted.set(key, this.now());
    this.log(m);
  }

  /** One operation at a time per channel; a failure is logged and does not stop the next. */
  private run<T>(ch: string, what: string, fn: () => Promise<T>): Promise<T | undefined> {
    this.channels.add(ch);
    const p = (this.chains.get(ch) ?? Promise.resolve()).then(fn).catch((e) => { this.log(`${ch}: ${what}: ${msg(e)}`); return undefined; });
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

  /**
   * Take the video's lease if this holder does not have it: free, or this holder's own that ran out (a sleep, a
   * crash). A lease someone else holds, or theirs that ran out, is left to them (vp pull --steal takes it by hand).
   * Returns whether the lease is ours now.
   */
  private async ensureLease(ch: string, slug: string, pullIfNew: boolean) {
    const k = keys.video(ch, slug);
    const v = await this.o.stores.docs.get(k.pk, k.sk);
    const st = leaseState(v, this.holder, this.now());
    if (st === 'mine') return true;
    if (v?.lease_holder && v.lease_holder !== this.holder) {
      this.note(`held|${ch}|${slug}`, `${ch}/${slug}: ${v.lease_holder} ${st === 'held' ? `is editing it until ${v.lease_until}` : `left a lease that ran out at ${v.lease_until} (vp pull ${ch} ${slug} --steal takes it)`}; changes here stay in the cache`);
      return false;
    }
    await acquireLease(this.o.stores, ch, slug, {holder: this.holder, now: this.now(), steal: st === 'expired' ? 'expired' : undefined});
    if (pullIfNew && v && !this.busy(ch, slug))
      await pull(this.o.stores, {cache: this.cache, ch, video: slug, holder: this.holder, now: this.now()}).catch((e) => this.log(`${ch}/${slug}: not pulled: ${msg(e)}`));
    return true;
  }

  /**
   * A video is in use: take its lease (and pull it when the lease is new). touch false (the page polling): take the
   * lease but do not count as activity, so an open tab alone does not hold a lease forever.
   */
  open(ch: string, slug: string, o: {touch?: boolean} = {}) {
    if (this.closed) return Promise.resolve(undefined);
    const key = `${ch}|${slug}`;
    if (o.touch !== false || !this.active.has(key)) this.active.set(key, this.now());
    return this.run(ch, `open ${slug}`, async () => { await this.ensureLease(ch, slug, true); });
  }

  /**
   * Push a video's changes (when slug) and the channel's own files. Keeps the lease. A video another job or answer is
   * still writing is not pushed now (half-written files): the end of that one pushes it.
   */
  save(ch: string, slug?: string, by: By = 'tool') {
    if (slug) this.active.set(`${ch}|${slug}`, this.now());
    return this.run(ch, `push${slug ? ` ${slug}` : ''}`, () => this.pushNow(ch, slug, by));
  }

  private async pushNow(ch: string, slug: string | undefined, by: By, release = false) {
    let n = 0;
    if (slug) {
      if (this.busy(ch, slug)) { this.log(`${ch}/${slug}: still being written (a job or an answer): pushed when it ends`); slug = undefined; }
      else {
        try {
          if (await this.ensureLease(ch, slug, false)) {
            n += (await push(this.o.stores, {cache: this.cache, ch, video: slug, holder: this.holder, keepLease: !release, createdBy: by, now: this.now()})).versions;
          }
        } catch (e) { this.log(`${ch}/${slug}: not pushed: ${msg(e)}`); }
      }
    }
    n += (await push(this.o.stores, {cache: this.cache, ch, holder: this.holder, channelOnly: true, keepLease: true, createdBy: by, now: this.now()})).versions;
    if (n) this.log(`${ch}${slug ? `/${slug}` : ''}: pushed ${n} version(s)`);
    return n;
  }

  /** Renew the leases in use; push and release videos idle for IDLE_MS (never one a job or an answer is writing). */
  async tick() {
    const now = this.now();
    for (const [key, at] of [...this.active]) {
      const [ch, slug] = key.split('|');
      if (this.busy(ch, slug)) { this.active.set(key, now); await this.run(ch, `renew ${slug}`, () => this.renew(ch, slug, now)); continue; }
      if (now - at > (this.o.idleMs ?? IDLE_MS)) {
        this.active.delete(key);
        await this.run(ch, `close ${slug}`, () => this.closeVideo(ch, slug));
      } else await this.run(ch, `renew ${slug}`, () => this.renew(ch, slug, now));
    }
  }

  private async renew(ch: string, slug: string, now: number) {
    if (await this.ensureLease(ch, slug, false)) await renewLease(this.o.stores, ch, slug, {holder: this.holder, now});
  }

  /** Push a video and give its lease back, only when everything was pushed (else the lease keeps it ours). */
  private async closeVideo(ch: string, slug: string) {
    await this.pushNow(ch, slug, 'tool');
    if (this.busy(ch, slug)) return;
    const left = syncStatus({cache: this.cache, ch, video: slug, holder: this.holder}).changes.length;
    if (left) { this.log(`${ch}/${slug}: ${left} change(s) not pushed: the lease is kept`); return; }
    await releaseLease(this.o.stores, ch, slug, this.holder);
  }

  start() {
    this.timer = setInterval(() => { void this.tick(); }, this.o.renewMs ?? RENEW_MS);
    this.timer.unref?.();
  }

  /** Push everything in use and the channels' own files, and give the leases back (the studio stopping). */
  async close() {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    const open = [...this.active.keys()];
    this.active.clear();
    for (const key of open) {
      const [ch, slug] = key.split('|');
      await this.run(ch, `close ${slug}`, () => this.closeVideo(ch, slug));
    }
    for (const ch of this.channels) await this.run(ch, 'push channel files', () => this.pushNow(ch, undefined, 'tool'));
    await this.idle();
  }
}
