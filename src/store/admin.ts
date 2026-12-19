/** vp store init | status | verify | plan, as functions (Node only, local store). */
import {createHash} from 'node:crypto';
import {createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync} from 'node:fs';
import {join, relative, sep} from 'node:path';
import type {LocalBlobStore, LocalDocStore} from './local';
import {fileTarget, MANIFEST} from './sync';
import type {Item} from './types';

type Local = {root: string; docs: LocalDocStore; blobs: LocalBlobStore};

/** Make the store folders and its marker file. Safe to run again. */
export const initStore = (s: Local) => {
  mkdirSync(join(s.root, 'db'), {recursive: true});
  mkdirSync(join(s.root, 'blobs'), {recursive: true});
  const marker = join(s.root, 'store.json');
  const created = !existsSync(marker);
  if (created) writeFileSync(marker, JSON.stringify({version: 1, layout: 'db/<pk>/<sk>.json + blobs/<sha[0:2]>/<sha256>', created_at: new Date().toISOString()}, null, 2) + '\n');
  return {root: s.root, created};
};

const allItems = async (s: Local) => {
  const out: Item[] = [];
  for (const pk of await s.docs.partitions()) out.push(...(await s.docs.query(pk)));
  return out;
};

export type StoreStatus = {root: string; channels: string[]; items: Record<string, number>; blobs: number; blobBytes: number;
  leases: {video: string; holder: string; until: string; expired: boolean}[]};

export const storeStatus = async (s: Local, now = Date.now()): Promise<StoreStatus> => {
  const items = await allItems(s);
  const count: Record<string, number> = {};
  for (const i of items) count[String(i.type ?? 'other')] = (count[String(i.type ?? 'other')] ?? 0) + 1;
  const {blobs} = await s.blobs.list();
  let blobBytes = 0;
  for (const b of blobs) blobBytes += (await s.blobs.stat(b))?.bytes ?? 0;
  return {
    root: s.root,
    channels: [...new Set(items.filter((i) => String(i.pk).startsWith('CH#')).map((i) => String(i.pk).slice(3)))].sort(),
    items: count, blobs: blobs.length, blobBytes,
    leases: items.filter((i) => i.type === 'Video' && i.lease_holder).map((i) => ({video: `${i.ch}/${i.slug}`, holder: String(i.lease_holder), until: String(i.lease_until), expired: Date.parse(String(i.lease_until)) <= now})),
  };
};

const hashFile = (f: string) => new Promise<string>((res, rej) => {
  const h = createHash('sha256');
  createReadStream(f).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
});

/** Check every blob's hash, every pointer (version -> blob, head -> version, spilled item -> blob) and leftovers. */
export const verifyStore = async (s: Local) => {
  const problems: string[] = [];
  let checked = 0;
  const {blobs, temp} = await s.blobs.list();
  for (const b of blobs) {
    const got = await hashFile(s.blobs.path(b));
    if (got !== b) problems.push(`blob ${b}: content hashes to ${got} (damaged)`);
  }
  for (const t of temp) problems.push(`blobs/${t}: leftover temp file (an interrupted write; safe to delete)`);
  for (const pk of await s.docs.partitions()) {
    let items: Item[];
    try { items = await s.docs.query(pk); } catch (e) { problems.push(`${pk}: ${(e as Error).message}`); continue; }
    const bySk = new Map(items.map((i) => [i.sk, i]));
    for (const i of items) {
      checked++;
      if (i.type === 'Version' && typeof i.blob_sha256 === 'string' && !(await s.blobs.has(i.blob_sha256))) problems.push(`${pk} / ${i.sk}: blob ${i.blob_sha256} is missing`);
      if (i.type === 'Doc' || i.type === 'Artifact') {
        const v = bySk.get(`${i.sk}#V#${String(i.current).padStart(6, '0')}`);
        if (!v) problems.push(`${pk} / ${i.sk}: current version ${i.current} is missing`);
        else if (v.sha256 !== i.sha256) problems.push(`${pk} / ${i.sk}: head sha256 differs from version ${i.current}`);
      }
      if (i.type === 'Blob' && !(await s.blobs.has(String(i.sha256)))) problems.push(`${pk}: blob meta for a missing blob`);
    }
    const dir = s.docs.dir(pk);
    for (const f of existsSync(dir) ? readdirSync(dir) : []) if (/\.(tmp|lock)$/.test(f)) problems.push(`${pk}: leftover ${f} (an interrupted write; safe to delete when nothing runs)`);
  }
  return {items: checked, blobs: blobs.length, problems};
};

export type PlanRow = {class: string; files: number; bytes: number};
/**
 * Dry run of an import: what each file of a channel folder would become, with sizes. Reads only.
 * Classes: <Item>:<kind> for synced files, local/generated/never/Render/Job, unmapped.
 */
export const planImport = (channelDir: string, ch = 'channel') => {
  const rows = new Map<string, PlanRow>();
  const perVideo = new Map<string, Map<string, PlanRow>>();
  const unmapped: {path: string; bytes: number}[] = [];
  const add = (m: Map<string, PlanRow>, k: string, bytes: number) => { const r = m.get(k) ?? {class: k, files: 0, bytes: 0}; r.files++; r.bytes += bytes; m.set(k, r); };
  const walk = (d: string): void => {
    for (const e of readdirSync(d, {withFileTypes: true})) {
      const f = join(d, e.name);
      if (e.isDirectory()) { if (e.name === 'node_modules' || e.name === '.git') { add(rows, `local (${e.name})`, 0); continue; } walk(f); continue; }
      if (!e.isFile()) continue;
      const rel = relative(channelDir, f).split(sep).join('/');
      if (rel === MANIFEST) continue;
      const bytes = statSync(f).size;
      const t = fileTarget(ch, rel);
      const cls = t.sync ? `${t.rule.item}:${t.rule.kind ?? '-'}` : t.rule ? t.rule.item : t.why;
      const tier = t.sync ? 'stored' : t.rule ? t.rule.item : 'unmapped';
      add(rows, cls, bytes);
      if (!t.rule || t.rule.pattern === '**') unmapped.push({path: rel, bytes}); // no rule, or only the catch-all
      const slug = /^videos\/([^/]+)\//.exec(rel)?.[1];
      if (slug) { const m = perVideo.get(slug) ?? new Map(); add(m, tier, bytes); if (cls !== tier) add(m, cls, bytes); perVideo.set(slug, m); }
    }
  };
  walk(channelDir);
  return {
    classes: [...rows.values()].sort((a, b) => b.bytes - a.bytes),
    videos: Object.fromEntries([...perVideo].map(([k, m]) => [k, [...m.values()].sort((a, b) => b.bytes - a.bytes)])),
    unmapped,
  };
};
