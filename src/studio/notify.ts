/**
 * Notifications to the owner's browsers and phones (Web Push): who gets them, and which waiting videos were already
 * told or read. The push itself goes through the browser's own service (Google, Apple, Mozilla, Microsoft), encrypted
 * for that one browser. Kept in <workspace>/.vp-studio/notify.json. Without a device nothing is ever sent. Node-only.
 */
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import type {NotifyView, VideoNeed} from './api-types';
import {writeJson} from './json';

export type Subscription = {endpoint: string; keys: {p256dh: string; auth: string}};
export type Waiting = {channel: string; slug: string; title: string; need: VideoNeed};
export type Push = {title: string; body: string; tag: string; url: string};
type Keys = {publicKey: string; privateKey: string};
type Device = {id: string; name: string; at: string; sub: Subscription};
type State = {keys?: Keys; devices: Device[]; /** Per video, the last need that was told. Absent: the studio never looked yet. */ told?: Record<string, {id: string; read?: true}>};
/** Sends one push. Rejects with `statusCode` when the push service refused it. */
export type Send = (sub: Subscription, push: Push, keys: Keys) => Promise<unknown>;

export const notifyFile = (ws: string) => join(ws, '.vp-studio', 'notify.json');
export const videoKey = (channel: string, slug: string) => `${channel}/${slug}`;

/** The push services browsers use. The address comes from the page, so the studio posts to nothing else. */
const SERVICES = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
export const isSubscription = (s: unknown): s is Subscription => {
  const x = s as Subscription | undefined;
  if (typeof x?.endpoint !== 'string' || x.endpoint.length > 2000 || typeof x.keys?.p256dh !== 'string' || typeof x.keys.auth !== 'string') return false;
  try { const u = new URL(x.endpoint); return u.protocol === 'https:' && !u.port && SERVICES.some((r) => r.test(u.hostname)); } catch { return false; }
};
export const deviceId = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex').slice(0, 16);

/** Someone who looked at a video this recently is still there. The page says so every 15 s (studio-ui/src/notify.ts). */
const HERE_MS = 40_000;
/** A push that could not leave (no network) is tried again on the next looks, this often. */
const TRIES = 20;

export class Notifier {
  private s: State;
  private here = new Map<string, number>();
  /** Seen waiting on the last look, not told yet: the lead may go on by itself a moment later. */
  private fresh = new Map<string, string>();
  private owed: {device: string; key: string; need: string; push: Push; tries: number}[] = [];
  constructor(private o: {file: string; send: Send; makeKeys: () => Promise<Keys>; now?: () => number}) {
    let s: State | undefined;
    try { if (existsSync(o.file)) s = JSON.parse(readFileSync(o.file, 'utf8')); } catch { /* damaged: start again, the pages sign up again by themselves */ }
    this.s = {...s, devices: Array.isArray(s?.devices) ? s.devices : []};
  }
  private now = () => (this.o.now ?? Date.now)();
  private save() { mkdirSync(dirname(this.o.file), {recursive: true}); writeJson(this.o.file, this.s, 0o600); }

  private making?: Promise<Keys>;
  private async keys(): Promise<Keys> {
    if (this.s.keys) return this.s.keys;
    // Two pages asking at once get the same keys.
    this.making ??= this.o.makeKeys().then((k) => { this.s.keys = k; this.save(); return k; }).finally(() => { this.making = undefined; });
    return this.making;
  }
  async view(): Promise<NotifyView> { return {key: (await this.keys()).publicKey, devices: this.s.devices.map(({id, name, at}) => ({id, name, at}))}; }

  add(sub: Subscription, name: string) {
    const id = deviceId(sub.endpoint), was = this.s.devices.find((d) => d.id === id);
    this.s.devices = [...this.s.devices.filter((d) => d.id !== id), {id, name: name.slice(0, 60) || 'A browser', at: was?.at ?? new Date(this.now()).toISOString(), sub: {endpoint: sub.endpoint, keys: {p256dh: sub.keys.p256dh, auth: sub.keys.auth}}}];
    this.save();
    return id;
  }
  remove(id: string) { this.s.devices = this.s.devices.filter((d) => d.id !== id); this.save(); }

  /** The owner has this video open and is using it: what it says now is read. */
  look(channel: string, slug: string) {
    const k = videoKey(channel, slug);
    this.here.set(k, this.now());
    const t = this.s.told?.[k];
    if (t && !t.read) { t.read = true; this.save(); }
  }
  /** Told and not opened since. */
  unread(channel: string, slug: string, need: VideoNeed) { const t = this.s.told?.[videoKey(channel, slug)]; return t?.id === need.id && !t.read; }

  /** One look at everything that waits: a video that newly waits on two looks in a row is told once. */
  async tick(waiting: Waiting[]) {
    const byKey = new Map(waiting.map((w) => [videoKey(w.channel, w.slug), w]));
    if (!this.s.told) {
      // The first look ever: what already waited is not news.
      this.s.told = Object.fromEntries([...byKey].map(([k, w]) => [k, {id: w.need.id, read: true as const}]));
      return this.save();
    }
    const told = this.s.told, news: {key: string; w: Waiting}[] = [];
    for (const k of this.fresh.keys()) if (!byKey.has(k)) this.fresh.delete(k);
    for (const [key, w] of byKey) {
      if (told[key]?.id === w.need.id) continue;
      if (this.fresh.get(key) !== w.need.id) { this.fresh.set(key, w.need.id); continue; }
      this.fresh.delete(key);
      const here = this.now() - (this.here.get(key) ?? -Infinity) < HERE_MS;
      told[key] = {id: w.need.id, ...(here ? {read: true as const} : {})};
      if (!here) news.push({key, w});
    }
    const current = (key: string, need: string) => byKey.get(key)?.need.id === need && !told[key]?.read;
    const owed = this.owed.filter((x) => current(x.key, x.need));
    this.owed = [];
    // Written before sending: a studio that stops in between does not tell twice.
    if (news.length) this.save();
    const push = (w: Waiting): Push => ({title: w.title, body: w.need.text, tag: videoKey(w.channel, w.slug), url: `#/${encodeURIComponent(w.channel)}/${encodeURIComponent(w.slug)}`});
    await Promise.all([
      ...owed.map((x) => this.deliver(x)),
      ...news.flatMap(({key, w}) => this.s.devices.map((d) => this.deliver({device: d.id, key, need: w.need.id, push: push(w), tries: 0}))),
    ]);
  }
  private async deliver(x: Notifier['owed'][number]) {
    const why = await this.sendTo(x.device, x.push);
    if (why === 'later' && x.tries < TRIES) this.owed.push({...x, tries: x.tries + 1});
  }
  /** 'later': worth another try. A browser that is gone (404, 410) is forgotten. */
  private async sendTo(id: string, push: Push): Promise<'sent' | 'gone' | 'later' | 'refused'> {
    const d = this.s.devices.find((x) => x.id === id);
    if (!d) return 'gone';
    try { await this.o.send(d.sub, push, await this.keys()); return 'sent'; }
    catch (e) {
      const code = (e as {statusCode?: number}).statusCode;
      if (code === 404 || code === 410) { this.remove(id); return 'gone'; }
      console.log(`  notification to ${d.name} not sent: ${code ? `the push service answered ${code}` : (e as Error).message}`);
      return !code || code === 429 || code >= 500 ? 'later' : 'refused';
    }
  }
  /** The Send a test button. */
  test(id: string) { return this.sendTo(id, {title: 'Studio', body: 'Notifications work on this device.', tag: 'test', url: '#/'}); }
}
