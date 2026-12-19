/**
 * vp import: a channel repo -> the store (Node only). Reads the repo in place and never writes to it.
 *
 *   1. every file FILE_MAP stores becomes a versioned head with its exact bytes (as vp push would), note = source commit
 *   2. structured items are added from those files: Channel, Video (video.json, archived.json), Message (studio chat),
 *      Pick (picks.json + picks-history.json), CostEntry (ledger lines), Job (queue history), Idea, Series, Publication
 *   3. an Import item records where it came from: repo path, git commit, branch, uncommitted files, counts, time
 *
 * Once a channel is in the store, the store is the truth: a second import is refused unless force (the repo wins:
 * changed files become new versions). It never takes a lease another editor holds, and its own leases last 10 min.
 * Structured items have stable keys (an entry with no usable time gets a fixed one), so a re-import rewrites them in
 * place and never duplicates costs, messages or picks.
 */
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parse} from 'yaml';
import {keys} from './model';
import {planImport} from './admin';
import {acquireLease, leaseState, push, releaseLease} from './sync';
import {isConditionFailed, type ItemInput, type Stores} from './types';

const SAFE = /^[A-Za-z0-9._-]+$/;
const HOLDER = 'vp-import';
const IMPORT_LEASE_MS = 10 * 60 * 1000;

export type Provenance = {repo: string; commit?: string; branch?: string; remote?: string; dirty: number; dirtyFiles: string[]};

export const provenance = (repo: string): Provenance => {
  const git = (...a: string[]) => {
    const r = spawnSync('git', ['-C', repo, ...a], {encoding: 'utf8'});
    return r.status === 0 ? r.stdout.trim() : undefined;
  };
  const dirtyFiles = (git('status', '--porcelain') ?? '').split('\n').filter(Boolean).map((l) => l.slice(3));
  return {repo: resolve(repo), commit: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), remote: git('remote', 'get-url', 'origin'), dirty: dirtyFiles.length, dirtyFiles: dirtyFiles.slice(0, 200)};
};

const readJson = <T = unknown>(f: string): T | undefined => { try { return JSON.parse(readFileSync(f, 'utf8')) as T; } catch { return undefined; } };
/** An entry with no usable time gets this fixed one (its key stays the same on every import; the n suffix tells them apart). */
export const NO_TIME = '1970-01-01T00:00:00.000Z';
/** Any time Date can read (with Z or an offset), as UTC ISO; else NO_TIME. Never the import time: keys must not change. */
const isoOr = (v: unknown, _unused?: string) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return NO_TIME;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : NO_TIME;
};
const ROLE: Record<string, string> = {you: 'owner', owner: 'owner', user: 'owner', claude: 'claude', assistant: 'claude', studio: 'system', system: 'system', tool: 'tool'};

/** The structured items a repo holds (derived from its files). Pure apart from reading files. */
export const structuredItems = (repo: string, ch: string, at: string) => {
  const items: ItemInput[] = [];
  const skipped: string[] = [];
  const videosDir = join(repo, 'videos');
  const slugs = existsSync(videosDir) ? readdirSync(videosDir, {withFileTypes: true}).filter((d) => d.isDirectory() && SAFE.test(d.name)).map((d) => d.name) : [];

  for (const slug of slugs) {
    const v = join(videosDir, slug);
    // Pick: picks.json {step: {title, option, at}} and picks-history.json {step: [{title, at}]}
    const picks = readJson<Record<string, {title?: string; option?: string; at?: string}>>(join(v, 'picks.json'));
    for (const [step, p] of Object.entries(picks ?? {})) {
      if (!SAFE.test(step) || !p) continue;
      items.push({...keys.pick(ch, slug, step, isoOr(p.at, at)), type: 'Pick', step, choice: {option: p.option, title: p.title}, by: 'owner', at: isoOr(p.at, at), current: true});
    }
    const hist = readJson<Record<string, {title?: string; option?: string; at?: string}[]>>(join(v, 'picks-history.json'));
    for (const [step, list] of Object.entries(hist ?? {})) {
      if (!SAFE.test(step) || !Array.isArray(list)) continue;
      for (const p of list) {
        const k = keys.pick(ch, slug, step, isoOr(p.at, at));
        if (items.some((i) => i.pk === k.pk && i.sk === k.sk)) continue; // the current pick wins
        items.push({...k, type: 'Pick', step, choice: {option: p.option, title: p.title}, by: 'owner', at: isoOr(p.at, at)});
      }
    }
    // Publication: publish/youtube.json {uploads: {lang: {...}}} and youtube-short-N.json
    const yt = readJson<{uploads?: Record<string, Record<string, unknown>>}>(join(v, 'publish', 'youtube.json'));
    for (const [lang, u] of Object.entries(yt?.uploads ?? {})) {
      if (!SAFE.test(lang)) continue;
      const when = isoOr(u.uploadedAt ?? u.at ?? u.publishAt, at);
      items.push({...keys.publication(ch, slug, lang, when), type: 'Publication', lang, at: when, platform: 'youtube', kind: 'video',
        video_id: u.videoId, visibility: u.privacy, record: u});
    }
    for (const f of existsSync(join(v, 'publish')) ? readdirSync(join(v, 'publish')).filter((x) => /^youtube-short-\d+\.json$/.test(x)) : []) {
      const r = readJson<Record<string, unknown> & {uploads?: Record<string, Record<string, unknown>>}>(join(v, 'publish', f));
      for (const [lang, u] of Object.entries(r?.uploads ?? {})) {
        if (!SAFE.test(lang)) continue;
        const when = isoOr(u.uploadedAt ?? u.at ?? u.publishAt, at);
        items.push({...keys.publication(ch, slug, lang, when), sk: `${keys.publication(ch, slug, lang, when).sk}#${f.replace(/\.json$/, '')}`, type: 'Publication', lang, at: when,
          platform: 'youtube', kind: 'short', video_id: u.videoId, visibility: u.privacy, record: u});
      }
    }
  }

  // Message: <out>/studio/chat/<slug>.json {messages: [{id, role, at, text, …}]}
  const chatDir = join(repo, 'out', 'studio', 'chat');
  for (const f of existsSync(chatDir) ? readdirSync(chatDir).filter((x) => x.endsWith('.json')) : []) {
    const slug = f.slice(0, -5);
    if (!SAFE.test(slug)) { skipped.push(`out/studio/chat/${f}`); continue; }
    const c = readJson<{messages?: {id?: string; role?: string; at?: string; text?: string; session?: string; job?: string}[]; session?: string}>(join(chatDir, f));
    const seen = new Map<string, number>();
    for (const m of c?.messages ?? []) {
      const when = isoOr(m.at, at);
      const n = seen.get(when) ?? 0;
      seen.set(when, n + 1);
      const {id, role, at: _a, text, session, job, ...rest} = m;
      items.push({...keys.message(ch, slug, when, n), type: 'Message', at: when, role: ROLE[role ?? ''] ?? 'system', text: text ?? '', id,
        session: session ?? c?.session, job_id: job, data: rest});
    }
  }

  // CostEntry: every ledger line (paths.ledger and any other jsonl in ledger/)
  const ledgerDir = join(repo, 'ledger');
  const used = new Map<string, number>();
  for (const f of existsSync(ledgerDir) ? readdirSync(ledgerDir).filter((x) => x.endsWith('.jsonl')) : []) {
    for (const [i, line] of readFileSync(join(ledgerDir, f), 'utf8').split('\n').entries()) {
      if (!line.trim()) continue;
      let e: Record<string, unknown>;
      try { e = JSON.parse(line); } catch { skipped.push(`ledger/${f}:${i + 1}`); continue; }
      const when = isoOr(e.at, at);
      const n = used.get(when) ?? 0;
      used.set(when, n + 1);
      items.push({...keys.cost(ch, when, n), type: 'CostEntry', at: when, provider: String(e.provider ?? 'unknown'), slug: e.slug,
        usd: typeof e.usd === 'number' ? e.usd : typeof e.apiEquivalentUsd === 'number' ? e.apiEquivalentUsd : undefined, job_id: e.job, line: e, source: `ledger/${f}`});
    }
  }

  // Job: <out>/queue/<id>/queue.json + jobs/<job>.json
  const qDir = join(repo, 'out', 'queue');
  for (const q of existsSync(qDir) ? readdirSync(qDir).filter((x) => SAFE.test(x)) : []) {
    const spec = readJson<{jobs?: {id: string; args?: string[]; slot?: string; slug?: string}[]; createdAt?: string; title?: string}>(join(qDir, q, 'queue.json'));
    for (const j of spec?.jobs ?? []) {
      if (!SAFE.test(j.id)) continue;
      const st = readJson<{status?: string; attempts?: number; startedAt?: string; endedAt?: string; exitCode?: number; reason?: string}>(join(qDir, q, 'jobs', `${j.id}.json`)) ?? {};
      items.push({...keys.job(ch, q, j.id), type: 'Job', queue: q, job: j.id, args: j.args ?? [], slot: j.slot, slug: j.slug,
        status: st.status ?? 'pending', attempts: st.attempts ?? 0, started_at: st.startedAt, ended_at: st.endedAt, exit: st.exitCode, reason: st.reason,
        queue_title: spec?.title, queue_created_at: spec?.createdAt});
    }
  }

  // Idea: ideas/ideas.json {ideas: [{id, title, …}]}
  const ideas = readJson<{ideas?: (Record<string, unknown> & {id?: string; title?: string; status?: string; score?: number})[]}>(join(repo, 'ideas', 'ideas.json'));
  for (const i of ideas?.ideas ?? []) {
    if (!i.id || !SAFE.test(i.id)) { skipped.push(`ideas/ideas.json: ${i.id}`); continue; }
    items.push({...keys.idea(ch, i.id), type: 'Idea', id: i.id, title: String(i.title ?? i.id), status: i.status, score: typeof i.score === 'number' ? i.score : undefined, data: i});
  }

  // Series: series/<id>/series.yaml
  const sDir = join(repo, 'series');
  for (const id of existsSync(sDir) ? readdirSync(sDir).filter((x) => SAFE.test(x) && existsSync(join(sDir, x, 'series.yaml'))) : []) {
    let cfg: Record<string, unknown> = {};
    try { cfg = (parse(readFileSync(join(sDir, id, 'series.yaml'), 'utf8')) ?? {}) as Record<string, unknown>; } catch { skipped.push(`series/${id}/series.yaml`); continue; }
    const title = cfg.title ?? cfg.name;
    items.push({...keys.series(ch, id), type: 'Series', id, title: typeof title === 'string' ? title : typeof title === 'object' && title ? String(Object.values(title)[0]) : id, config: cfg});
  }
  return {items, slugs, skipped};
};

export type ImportOpts = {repo: string; ch: string; stores: Stores; dryRun?: boolean; now?: number;
  /** Import into a channel that is already in the store (the repo's files win). Still never takes a live lease. */
  force?: boolean};
export type ImportResult = {ch: string; provenance: Provenance; files: {stored: number; bytes: number; versions: number; unchanged: number; unmapped: string[]};
  items: Record<string, number>; skipped: string[]; ms: number; dryRun: boolean};

export const importChannel = async (o: ImportOpts): Promise<ImportResult> => {
  const t0 = Date.now();
  if (!SAFE.test(o.ch)) throw new Error(`bad channel id "${o.ch}": letters, digits, . _ - only`);
  const repo = resolve(o.repo);
  if (!existsSync(join(repo, 'channel.yaml'))) throw new Error(`${repo} has no channel.yaml: is it a channel repo?`);
  const at = new Date(o.now ?? Date.now()).toISOString();
  const prov = provenance(repo);
  const {items, slugs, skipped} = structuredItems(repo, o.ch, at);
  const count: Record<string, number> = {};
  for (const i of items) count[String(i.type)] = (count[String(i.type)] ?? 0) + 1;
  const plan = planImport(repo, o.ch);
  const storedBytes = plan.classes.filter((c) => c.class.includes(':')).reduce((a, c) => a + c.bytes, 0);
  const storedFiles = plan.classes.filter((c) => c.class.includes(':')).reduce((a, c) => a + c.files, 0);
  const result: ImportResult = {ch: o.ch, provenance: prov, files: {stored: storedFiles, bytes: storedBytes, versions: 0, unchanged: 0, unmapped: plan.unmapped.map((u) => u.path)},
    items: count, skipped, ms: 0, dryRun: !!o.dryRun};
  if (o.dryRun) { result.ms = Date.now() - t0; return result; }

  const s = o.stores;
  const config = (parse(readFileSync(join(repo, 'channel.yaml'), 'utf8')) ?? {}) as Record<string, unknown>;
  const ck = keys.channel(o.ch);
  const prevCh = await s.docs.get(ck.pk, ck.sk);
  if (prevCh && !o.force)
    throw new Error(`${o.ch} is already in the store (imported ${(prevCh.imported_from as {at?: string} | undefined)?.at ?? 'before'}): the store is the truth now. vp import --force makes the repo's changed files new versions`);
  // Never take a lease someone holds (their unpushed edits), even with force.
  const chatDir0 = join(repo, 'out', 'studio', 'chat');
  const leased = [...new Set([...slugs, ...(existsSync(chatDir0) ? readdirSync(chatDir0).filter((x) => x.endsWith('.json')).map((x) => x.slice(0, -5)).filter((x) => SAFE.test(x)) : [])])];
  const held: string[] = [];
  for (const slug of leased) {
    const v = await s.docs.get(keys.video(o.ch, slug).pk, keys.video(o.ch, slug).sk);
    if (v?.lease_holder && v.lease_holder !== HOLDER && leaseState(v, HOLDER, o.now ?? Date.now()) === 'held') held.push(`${slug} (${v.lease_holder})`);
  }
  if (held.length) throw new Error(`import refused, nothing written: being edited: ${held.join(', ')}. Push and release those first`);
  await s.docs.put({...ck, type: 'Channel', ch: o.ch, title: String(config.name ?? o.ch), config, created_at: (prevCh?.created_at as string) ?? at,
    imported_from: {repo: prov.repo, commit: prov.commit, branch: prov.branch, remote: prov.remote, at}});

  // Files, as one push with every video's lease held by the importer (short leases: a killed import frees them soon).
  for (const slug of leased) await acquireLease(s, o.ch, slug, {holder: HOLDER, steal: 'expired', ms: IMPORT_LEASE_MS, now: o.now});
  try {
    const r = await push(s, {dir: repo, ch: o.ch, holder: HOLDER, createdBy: 'tool', jobId: 'import', note: `import ${prov.commit ?? 'no-git'}${prov.dirty ? ` +${prov.dirty} uncommitted` : ''}`,
      writeManifest: false, force: true, keepLease: true, now: o.now, leaseMs: IMPORT_LEASE_MS});
    result.files.versions = r.versions;
    result.files.unchanged = r.unchanged;
  } finally {
    for (const slug of leased) await releaseLease(s, o.ch, slug, HOLDER);
  }

  // Video attributes from video.json / archived.json (the Video items exist: the leases made them). Conditional:
  // a lease someone takes meanwhile is kept.
  for (const slug of slugs) {
    const vk = keys.video(o.ch, slug);
    const vj = readJson<Record<string, unknown>>(join(repo, 'videos', slug, 'video.json')) ?? {};
    const archived = existsSync(join(repo, 'videos', slug, 'archived.json'));
    const status = archived ? 'archived' : vj.dropped ? 'dropped' : (vj.youtube || existsSync(join(repo, 'videos', slug, 'publish', 'youtube.json'))) ? 'published' : vj.done ? 'done' : 'making';
    const {series, episode, ...extra} = vj;
    for (let attempt = 0; ; attempt++) {
      const cur = await s.docs.get(vk.pk, vk.sk);
      const {_v, ...rest} = (cur ?? {}) as Record<string, unknown>;
      try {
        await s.docs.put({...rest, ...vk, type: 'Video', ch: o.ch, slug, status, series: typeof series === 'string' ? series : undefined, episode: typeof episode === 'number' ? episode : undefined,
          langs: (rest.langs as string[] | undefined) ?? [], created_at: (rest.created_at as string) ?? at, updated_at: at,
          extra: {...extra, ...(archived ? {archived: readJson(join(repo, 'videos', slug, 'archived.json'))} : {})}}, {ifVersion: (_v as number | undefined) ?? 0});
        break;
      } catch (e) {
        if (!isConditionFailed(e) || attempt >= 10) throw e;
      }
    }
  }
  // One current pick per step: an older pick this import does not mark current stops being current.
  const currentPicks = new Set(items.filter((i) => i.type === 'Pick' && i.current).map((i) => `${i.pk}|${i.sk}`));
  for (const slug of slugs) {
    for (const p of await s.docs.query(keys.videoPk(o.ch, slug), {skPrefix: 'PICK#'})) {
      if (p.current && !currentPicks.has(`${p.pk}|${p.sk}`) && items.some((i) => i.type === 'Pick' && i.pk === p.pk && i.current && i.step === p.step)) {
        const {_v, ...rest} = p;
        await s.docs.put({...rest, current: false}, {ifVersion: _v}).catch((e) => { if (!isConditionFailed(e)) throw e; });
      }
    }
  }
  for (const i of items) await s.docs.put(i);
  await s.docs.put({...keys.import(o.ch, at), type: 'Import', provenance: prov, files: result.files, items: count, skipped});
  result.ms = Date.now() - t0;
  return result;
};
