/**
 * The store's data model: zod schemas and key builders for every item type, the map from today's channel-repo files
 * to items (FILE_MAP), and the two version helpers. One table, DynamoDB-style: a partition key (pk) groups what is
 * read together, a sort key (sk) orders it. docs/store.md has the picture.
 *
 *   CH#<ch>               / META                          Channel
 *                         / DOC#<kind>#<key>[#V#<n>]      Doc (playbook, lessons, …) and its versions
 *                         / VID#<slug>                    Video (with the editing lease)
 *                         / JOB#<queue>#<job>             Job
 *                         / COST#<yyyy-mm>#<iso>          CostEntry
 *                         / IDEA#<id>, SERIES#<id>        Idea, Series
 *   VID#<ch>#<slug>       / ART#<kind>#<lang|_>#<key>[#V#<n>]   Artifact and its versions
 *                         / PICK#<step>#<iso>, RENDER#<lang>#<iso>, PUB#<lang>#<iso>, MSG#<iso>
 *   BLOB#<sha256>         / META                          Blob meta + licence
 *
 * Node only (sha256 via node:crypto). The helpers take a Stores and work with any adapter.
 */
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {ConditionFailed, isConditionFailed, SHA256, SPILL_BYTES, type Item, type Stores} from './types';

// ---------- key parts ----------

/** A key segment: no "#" (the separator) and no "/" . */
const SEG = /^[A-Za-z0-9._-]+$/;
/** ISO time segments also allow ":" (2026-12-19T00:09:11.000Z). */
const ISO_SEG = /^[0-9TZ:.+-]+$/;
const seg = (what: string, v: string, re = SEG) => {
  if (!re.test(v)) throw new Error(`bad ${what} "${v}" for a store key: letters, digits, . _ - only`);
  return v;
};
const iso = (v: string) => seg('time', v, ISO_SEG);
/** Version numbers are zero-padded so sk order = number order. */
export const padVersion = (n: number) => {
  if (!Number.isInteger(n) || n < 1 || n > 999_999) throw new Error(`bad version ${n}`);
  return String(n).padStart(6, '0');
};
const NO_LANG = '_';

export const keys = {
  channel: (ch: string) => ({pk: `CH#${seg('channel', ch)}`, sk: 'META'}),
  doc: (ch: string, kind: string, key: string) => ({pk: `CH#${seg('channel', ch)}`, sk: `DOC#${seg('kind', kind)}#${seg('key', key)}`}),
  video: (ch: string, slug: string) => ({pk: `CH#${seg('channel', ch)}`, sk: `VID#${seg('slug', slug)}`}),
  job: (ch: string, queue: string, job: string) => ({pk: `CH#${seg('channel', ch)}`, sk: `JOB#${seg('queue', queue)}#${seg('job', job)}`}),
  /** n > 0 tells apart entries with the same time. */
  cost: (ch: string, at: string, n = 0) => ({pk: `CH#${seg('channel', ch)}`, sk: `COST#${at.slice(0, 7)}#${iso(at)}${n ? `#${String(n).padStart(3, '0')}` : ''}`}),
  import: (ch: string, at: string) => ({pk: `CH#${seg('channel', ch)}`, sk: `IMPORT#${iso(at)}`}),
  idea: (ch: string, id: string) => ({pk: `CH#${seg('channel', ch)}`, sk: `IDEA#${seg('idea', id)}`}),
  series: (ch: string, id: string) => ({pk: `CH#${seg('channel', ch)}`, sk: `SERIES#${seg('series', id)}`}),
  /** Partition of everything about one video. */
  videoPk: (ch: string, slug: string) => `VID#${seg('channel', ch)}#${seg('slug', slug)}`,
  artifact: (ch: string, slug: string, kind: string, lang: string | undefined, key = 'main') =>
    ({pk: keys.videoPk(ch, slug), sk: `ART#${seg('kind', kind)}#${lang ? seg('lang', lang) : NO_LANG}#${seg('key', key)}`}),
  pick: (ch: string, slug: string, step: string, at: string) => ({pk: keys.videoPk(ch, slug), sk: `PICK#${seg('step', step)}#${iso(at)}`}),
  render: (ch: string, slug: string, lang: string, at: string) => ({pk: keys.videoPk(ch, slug), sk: `RENDER#${seg('lang', lang)}#${iso(at)}`}),
  publication: (ch: string, slug: string, lang: string, at: string) => ({pk: keys.videoPk(ch, slug), sk: `PUB#${seg('lang', lang)}#${iso(at)}`}),
  message: (ch: string, slug: string, at: string, n = 0) => ({pk: keys.videoPk(ch, slug), sk: `MSG#${iso(at)}#${String(n).padStart(3, '0')}`}),
  blob: (sha256: string) => ({pk: `BLOB#${seg('sha256', sha256, SHA256)}`, sk: 'META'}),
  /** The version item of a versioned head (Doc or Artifact). */
  version: (head: {pk: string; sk: string}, n: number) => ({pk: head.pk, sk: `${head.sk}#V#${padVersion(n)}`}),
};

// ---------- schemas ----------

const Key = {pk: z.string(), sk: z.string(), _v: z.number().int().optional()};
const Iso = z.string().regex(ISO_SEG);
const Sha = z.string().regex(SHA256);
export const CreatedBy = z.enum(['owner', 'claude', 'tool']);

/** What a versioned head (Doc or Artifact) points at. */
const Head = {
  current: z.number().int().min(1),
  sha256: Sha,
  bytes: z.number().int().min(0),
  updated_at: Iso,
  /** Its file in a channel folder, e.g. videos/<slug>/story.md: where vp pull writes it. */
  path: z.string().optional(),
  /** Deleted by a vp push (the versions stay); vp pull removes the file. */
  deleted_at: Iso.optional(),
};

export const Channel = z.object({...Key, type: z.literal('Channel'), ch: z.string().regex(SEG), title: z.string(),
  /** channel.yaml as parsed (the platform's Channel schema validates it, not this). */
  config: z.record(z.string(), z.unknown()), created_at: Iso});

export const Doc = z.object({...Key, type: z.literal('Doc'), ch: z.string(), kind: z.string().regex(SEG), key: z.string().regex(SEG), ...Head});

export const Video = z.object({...Key, type: z.literal('Video'), ch: z.string(), slug: z.string().regex(SEG), title: z.string().optional(),
  status: z.enum(['idea', 'making', 'done', 'published', 'dropped', 'archived']).default('making'),
  series: z.string().optional(), episode: z.number().int().optional(),
  base_lang: z.string().optional(), langs: z.array(z.string()).default([]),
  /** One editor per video at a time (vp pull/push, step 3): who holds it and until when. */
  lease_holder: z.string().optional(), lease_until: Iso.optional(),
  created_at: Iso, updated_at: Iso,
  /** Extra video.json fields kept as they are (dropped, done, archived …). */
  extra: z.record(z.string(), z.unknown()).optional()});

export const Artifact = z.object({...Key, type: z.literal('Artifact'), ch: z.string(), slug: z.string(), kind: z.string().regex(SEG),
  lang: z.string().optional(), key: z.string().regex(SEG), media_type: z.string(), ...Head});

/** One version of a Doc or an Artifact. Text up to INLINE_MAX is inline; bigger text and all binary is a blob. */
export const ArtifactVersion = z.object({...Key, type: z.literal('Version'), n: z.number().int().min(1),
  content: z.string().optional(), blob_sha256: Sha.optional(), text: z.boolean(),
  sha256: Sha, bytes: z.number().int().min(0), media_type: z.string(),
  created_by: CreatedBy, job_id: z.string().optional(),
  /** When the item was written (wall clock), unlike created_at which an import can set to the file's history. */
  written_at: z.string().optional(),
  /** The version this one was made from (an edit of n-1, or a revert to an older one). */
  parent: z.number().int().min(1).optional(),
  note: z.string().optional(), created_at: Iso,
}).refine((v) => (v.content === undefined) !== (v.blob_sha256 === undefined), 'a version has inline content or a blob, not both');

export const Pick = z.object({...Key, type: z.literal('Pick'), step: z.string(), choice: z.unknown(), options: z.array(z.unknown()).optional(),
  by: CreatedBy, at: Iso, note: z.string().optional()});

export const Render = z.object({...Key, type: z.literal('Render'), lang: z.string(), at: Iso, kind: z.enum(['draft', 'final', 'short']),
  /** Every input as it was: artifact sk -> version n, so a render can be made again exactly. */
  input_versions: z.record(z.string(), z.number().int()), platform_version: z.string(),
  /** The mp4 stays on the Mac (out/); only its hash and size are recorded. */
  output_sha256: Sha.optional(), bytes: z.number().int().optional(), duration_s: z.number().optional(),
  score: z.number().optional(), job_id: z.string().optional()});

export const Publication = z.object({...Key, type: z.literal('Publication'), lang: z.string(), at: Iso, platform: z.literal('youtube').default('youtube'),
  kind: z.enum(['video', 'short']).default('video'), video_id: z.string().optional(), url: z.string().optional(),
  render_sk: z.string().optional(), visibility: z.string().optional(), record: z.record(z.string(), z.unknown()).optional()});

export const Message = z.object({...Key, type: z.literal('Message'), at: Iso, role: z.enum(['owner', 'claude', 'tool', 'system']),
  text: z.string(), session: z.string().optional(), job_id: z.string().optional(), refs: z.array(z.string()).optional()});

export const Job = z.object({...Key, type: z.literal('Job'), queue: z.string(), job: z.string(), args: z.array(z.string()),
  slot: z.string().optional(), status: z.enum(['pending', 'running', 'done', 'failed', 'skipped', 'stopped']),
  attempts: z.number().int().default(0), slug: z.string().optional(), started_at: Iso.optional(), ended_at: Iso.optional(), exit: z.number().int().optional()});

export const CostEntry = z.object({...Key, type: z.literal('CostEntry'), at: Iso, provider: z.string(), slug: z.string().optional(),
  usd: z.number().optional(), inr: z.number().optional(), units: z.number().optional(), unit: z.string().optional(),
  job_id: z.string().optional(), line: z.record(z.string(), z.unknown()).optional()});

export const Licence = z.object({source: z.string(), url: z.string().optional(), author: z.string().optional(),
  licence: z.string(), attribution: z.string().optional(), checked_at: Iso.optional()});
export const BlobMeta = z.object({...Key, type: z.literal('Blob'), sha256: Sha, bytes: z.number().int(), media_type: z.string(),
  original_name: z.string().optional(), licence: Licence.optional(), created_at: Iso});

export const Idea = z.object({...Key, type: z.literal('Idea'), id: z.string(), title: z.string(), status: z.string().optional(),
  score: z.number().optional(), data: z.record(z.string(), z.unknown()).optional(), created_at: Iso.optional()});

export const Series = z.object({...Key, type: z.literal('Series'), id: z.string(), title: z.string(),
  /** series.yaml as parsed. The bible is a Doc (kind series-bible, key = id). */
  config: z.record(z.string(), z.unknown()), created_at: Iso.optional()});

export const ITEM_SCHEMAS = {Channel, Doc, Video, Artifact, Version: ArtifactVersion, Pick, Render, Publication, Message, Job, CostEntry, Blob: BlobMeta, Idea, Series};
export type ItemType = keyof typeof ITEM_SCHEMAS;

// ---------- versions ----------

/** Text this size or less is kept inline in its version item; the rest (and all binary) goes to the BlobStore. */
export const INLINE_MAX = SPILL_BYTES - 16 * 1024;

export type VersionMeta = {created_by: z.infer<typeof CreatedBy>; job_id?: string; parent?: number; note?: string; media_type?: string; at?: string;
  /** Refuse (ConditionFailed) unless the head is at this version now (0 = no head, or a deleted one). For sync pushes. */
  expectCurrent?: number};
export type HeadKey = {pk: string; sk: string};
/** The head's own fields for a new head (type, ch, kind …); kept on later versions. */
export type HeadInit = Record<string, unknown> & {type: 'Doc' | 'Artifact'};

const sha256Of = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/**
 * Store content as the next version of a Doc or Artifact and move its head to it. Same bytes as the current version:
 * nothing new is written and the current version is returned. Safe with several writers (conditional puts, retried);
 * with meta.expectCurrent, a head that moved is a ConditionFailed instead of a retry. Writing to a deleted head
 * (deleted_at) brings it back.
 */
export const newVersion = async (s: Stores, head: HeadKey, content: string | Uint8Array, meta: VersionMeta, init?: HeadInit) => {
  const text = typeof content === 'string';
  const bytes = text ? Buffer.from(content, 'utf8') : content;
  const sha256 = sha256Of(bytes);
  const at = meta.at ?? new Date().toISOString();
  for (let attempt = 0; attempt < 20; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, Math.random() * 10 * attempt));
    const cur = await s.docs.get(head.pk, head.sk);
    if (!cur && !init) throw new Error(`no ${head.sk} in ${head.pk}: pass init to create it`);
    const have = cur && !cur.deleted_at ? (cur.current as number) : 0;
    if (meta.expectCurrent !== undefined && have !== meta.expectCurrent) throw new ConditionFailed(head.pk, head.sk, `current version ${meta.expectCurrent || 'none'}`, have);
    if (cur?.sha256 === sha256 && !cur.deleted_at) return (await s.docs.get(keys.version(head, cur.current as number).pk, keys.version(head, cur.current as number).sk))!;
    const n = ((cur?.current as number | undefined) ?? 0) + 1;
    const vk = keys.version(head, n);
    const inline = text && bytes.byteLength <= INLINE_MAX;
    const blob = inline ? undefined : (await s.blobs.put(bytes)).sha256;
    const media_type = meta.media_type ?? (cur?.media_type as string | undefined) ?? (text ? 'text/plain' : 'application/octet-stream');
    let version: Item;
    try {
      version = await s.docs.put({...vk, type: 'Version', n, ...(inline ? {content} : {blob_sha256: blob}), text, sha256, bytes: bytes.byteLength, media_type,
        created_by: meta.created_by, parent: meta.parent ?? (cur ? n - 1 : undefined), job_id: meta.job_id, note: meta.note, created_at: at,
        written_at: new Date().toISOString()}, {ifNotExists: true});
    } catch (e) {
      if (!isConditionFailed(e)) throw e;
      await dropOrphan(s, head, vk); // a writer that died between its two writes left n behind
      continue; // another writer took n: read again (expectCurrent is checked at the top)
    }
    try {
      const {_v, ...rest} = cur ?? {};
      await s.docs.put({...(cur ? rest : init), ...head, current: n, sha256, bytes: bytes.byteLength, media_type, updated_at: at, deleted_at: undefined}, {ifVersion: cur?._v ?? 0});
      return version;
    } catch (e) {
      // head moved (or the write failed): drop our version so it never blocks n, then retry or give up
      await s.docs.delete(vk.pk, vk.sk, {ifVersion: version._v}).catch(() => undefined);
      if (!isConditionFailed(e)) throw e;
    }
  }
  throw new Error(`could not write a new version of ${head.pk} / ${head.sk}: too many concurrent writers`);
};

/** A version item no live writer will finish: older than this, and the head still points below it. */
export const ORPHAN_MS = 30_000;
const dropOrphan = async (s: Stores, head: HeadKey, vk: HeadKey) => {
  const v = await s.docs.get(vk.pk, vk.sk);
  const h = await s.docs.get(head.pk, head.sk);
  if (!v || ((h?.current as number | undefined) ?? 0) >= (v.n as number)) return;
  const written = Date.parse((v.written_at as string | undefined) ?? (v.created_at as string | undefined) ?? '');
  if (!(Date.now() - written > ORPHAN_MS)) return; // probably a writer between its two writes: let it finish
  await s.docs.delete(vk.pk, vk.sk, {ifVersion: v._v}).catch(() => undefined);
};

/** The head's current version and its content (string for text, bytes for binary), or undefined if there is none. */
export const currentVersion = async (s: Stores, head: HeadKey, n?: number) => {
  const h = await s.docs.get(head.pk, head.sk);
  if (!h) return undefined;
  const vk = keys.version(head, n ?? (h.current as number));
  const v = await s.docs.get(vk.pk, vk.sk);
  if (!v) return undefined;
  let content: string | Uint8Array;
  if (typeof v.content === 'string') content = v.content;
  else {
    const b = await s.blobs.get(v.blob_sha256 as string);
    if (!b) throw new Error(`version ${vk.sk} points to a missing blob ${v.blob_sha256}`);
    content = v.text ? Buffer.from(b).toString('utf8') : b;
  }
  return {head: h, version: v, content};
};

/** All versions of a head, oldest first. */
export const listVersions = (s: Stores, head: HeadKey) => s.docs.query(head.pk, {skPrefix: `${head.sk}#V#`});

// ---------- files -> items ----------

/** Where a channel-repo file goes. Item types are stored; the rest say why not. */
export type Placement = ItemType | 'local' | 'generated' | 'never';
export type FileRule = {pattern: string; item: Placement; kind?: string; note: string};

/**
 * Every file a channel repo holds today (templates/channel, src/explainer/files.ts and the skills' files), first match
 * wins. Paths are relative to the channel root, with the default paths (videos/, out/, ledger/ …). <slug>, <lang>,
 * <id>, <n>: one path segment; *: any name in one folder; **: anything below.
 */
export const FILE_MAP: FileRule[] = [
  // --- anywhere: installs and caches never sync ---
  {pattern: 'node_modules/**', item: 'local', note: ''},
  {pattern: '**/node_modules/**', item: 'local', note: ''},
  {pattern: '**/.DS_Store', item: 'never', note: ''},
  {pattern: '**/__pycache__/**', item: 'never', note: 'Python cache'},
  {pattern: '**/.venv/**', item: 'local', note: 'Python environments'},
  {pattern: '**/venv/**', item: 'local', note: 'Python environments'},
  {pattern: '**/dist/**', item: 'local', note: 'build output'},
  {pattern: '**/build/**', item: 'local', note: 'build output'},
  {pattern: '**/.env', item: 'never', note: 'secrets: never stored (Keychain in the Mac app)'},
  {pattern: '**/.env.*', item: 'never', note: 'secrets'},
  {pattern: '**/.*/**', item: 'never', note: 'dot folders (.claude, .vscode …): local settings, may hold secrets'},
  {pattern: '**/.*', item: 'never', note: 'dotfiles: local settings, may hold secrets'},
  {pattern: '**/*.swp', item: 'never', note: 'editor swap files'},
  {pattern: '**/*.tmp', item: 'never', note: 'temp files'},
  // --- per video: videos/<slug>/ ---
  {pattern: 'videos/<slug>/video.json', item: 'Video', note: 'series, episode, dropped, done: Video attributes'},
  {pattern: 'videos/<slug>/archived.json', item: 'Video', note: 'status archived + its record in extra'},
  {pattern: 'videos/<slug>/brief.md', item: 'Artifact', kind: 'brief', note: ''},
  {pattern: 'videos/<slug>/research.md', item: 'Artifact', kind: 'research', note: ''},
  {pattern: 'videos/<slug>/claims.json', item: 'Artifact', kind: 'claims', note: ''},
  {pattern: 'videos/<slug>/facts.md', item: 'Artifact', kind: 'facts', note: ''},
  {pattern: 'videos/<slug>/hook.md', item: 'Artifact', kind: 'hook', note: 'the opening words the owner picked'},
  {pattern: 'videos/<slug>/hook-contest.json', item: 'Artifact', kind: 'hook-contest', note: 'how the hooks did in the blind contest'},
  {pattern: 'videos/<slug>/title-contest.json', item: 'Artifact', kind: 'title-contest', note: 'how the titles did in the blind contest'},
  {pattern: 'videos/<slug>/story-judge.json', item: 'Artifact', kind: 'story-judge', note: 'which story rules each script keeps, and where viewers may leave'},
  {pattern: 'videos/<slug>/story.md', item: 'Artifact', kind: 'story', note: 'the script'},
  {pattern: 'videos/<slug>/script.md', item: 'Artifact', kind: 'story', note: 'older name of the script'},
  {pattern: 'videos/<slug>/drafts/*', item: 'Artifact', kind: 'draft', note: 'key = file name'},
  {pattern: 'videos/<slug>/shots.json', item: 'Artifact', kind: 'shots', note: ''},
  {pattern: 'videos/<slug>/storyboard.json', item: 'Artifact', kind: 'storyboard', note: 'all languages in one file'},
  {pattern: 'videos/<slug>/look.json', item: 'Artifact', kind: 'look', note: ''},
  {pattern: 'videos/<slug>/format.json', item: 'Artifact', kind: 'format', note: ''},
  {pattern: 'videos/<slug>/format.md', item: 'Artifact', kind: 'format-rules', note: ''},
  {pattern: 'videos/<slug>/style.json', item: 'Artifact', kind: 'style', note: ''},
  {pattern: 'videos/<slug>/style.md', item: 'Artifact', kind: 'style-rules', note: ''},
  {pattern: 'videos/<slug>/template.md', item: 'Artifact', kind: 'template', note: ''},
  {pattern: 'videos/<slug>/music.json', item: 'Artifact', kind: 'music', note: 'the pick; the track is a blob'},
  {pattern: 'videos/<slug>/overlays.py', item: 'Artifact', kind: 'overlays', note: ''},
  {pattern: 'videos/<slug>/images/prompts.tsv', item: 'Artifact', kind: 'image-prompts', note: ''},
  {pattern: 'videos/<slug>/images/.old/**', item: 'never', note: 'replaced images: the older versions are already kept as versions'},
  {pattern: 'videos/<slug>/images/**', item: 'Artifact', kind: 'image', note: 'bytes in a blob; key = file name'},
  {pattern: 'videos/<slug>/photos/**', item: 'Artifact', kind: 'photo', note: 'bytes in a blob + Blob META licence'},
  {pattern: 'videos/<slug>/visuals/**', item: 'Artifact', kind: 'style-frame', note: 'bytes in a blob'},
  {pattern: 'videos/<slug>/host/**', item: 'local', note: 'the recording of the person on screen: large and personal, stays on the Mac'},
  {pattern: 'videos/<slug>/uploads/**', item: 'local', note: 'files the owner attached in the chat: large and personal, stay on this computer'},
  {pattern: 'videos/<slug>/scenes/**', item: 'local', note: 'derived: Remotion frames that vp explainer scenes renders from the scene code + shots.json + voice timings'},
  {pattern: 'videos/<slug>/voice/voice.mp3', item: 'Artifact', kind: 'voice', note: 'per language: lang set; bytes in a blob'},
  {pattern: 'videos/<slug>/voice/voice.json', item: 'Artifact', kind: 'voice-meta', note: ''},
  {pattern: 'videos/<slug>/voice/alignment.json', item: 'Artifact', kind: 'alignment', note: ''},
  {pattern: 'videos/<slug>/voice/shot-times.json', item: 'Artifact', kind: 'shot-times', note: ''},
  {pattern: 'videos/<slug>/voice/samples/**', item: 'Artifact', kind: 'voice-sample', note: 'bytes in a blob'},
  {pattern: 'videos/<slug>/picks.json', item: 'Pick', note: 'one Pick item per step'},
  {pattern: 'videos/<slug>/picks-history.json', item: 'Pick', note: 'older picks: more Pick items (sk has the time)'},
  {pattern: 'videos/<slug>/choices.json', item: 'Artifact', kind: 'choices', note: 'every pick card with all its options: what a taste is learned from'},
  {pattern: 'videos/<slug>/publish/pack.md', item: 'Artifact', kind: 'publish-pack', note: ''},
  {pattern: 'videos/<slug>/publish/thumbnail.png', item: 'Artifact', kind: 'thumbnail', note: 'the chosen one; bytes in a blob'},
  {pattern: 'videos/<slug>/publish/thumb-*', item: 'Artifact', kind: 'thumbnail-variant', note: 'key = n'},
  {pattern: 'videos/<slug>/publish/youtube.json', item: 'Publication', note: 'the upload record'},
  {pattern: 'videos/<slug>/publish/youtube-short-*', item: 'Publication', note: 'kind short'},
  {pattern: 'videos/<slug>/shorts/cuts.json', item: 'Artifact', kind: 'short-cuts', note: ''},
  {pattern: 'videos/<slug>/shorts/posts.md', item: 'Artifact', kind: 'short-posts', note: 'a caption per Short and network'},
  {pattern: 'videos/<slug>/shorts/*/voice.mp3', item: 'Artifact', kind: 'short-voice', note: "key = Short id: a written Short's own voice; bytes in a blob"},
  {pattern: 'videos/<slug>/shorts/*/voice.json', item: 'Artifact', kind: 'short-voice-meta', note: 'key = Short id'},
  {pattern: 'videos/<slug>/shorts/*/alignment.json', item: 'Artifact', kind: 'short-alignment', note: 'key = Short id'},
  {pattern: 'videos/<slug>/audit/loop.json', item: 'Artifact', kind: 'audit-loop', note: ''},
  {pattern: 'videos/<slug>/audit/**', item: 'Artifact', kind: 'audit', note: 'key = round + file; sheets in blobs'},
  {pattern: 'videos/<slug>/look/**', item: 'Artifact', kind: 'look-study', note: 'look trials: frames, demo clips, scripts'},
  {pattern: 'videos/<slug>/music/**', item: 'Artifact', kind: 'music-preview', note: 'track previews; same bytes as the channel library are stored once'},
  {pattern: 'videos/<slug>/**', item: 'Artifact', kind: 'file', note: 'anything else in a video folder, key = its path (kept, never lost)'},
  // --- out/: renders and working files stay on the Mac ---
  {pattern: 'out/studio/chat/<slug>.json', item: 'Message', note: 'the video chat (today git-ignored, so not backed up): one Message per turn'},
  {pattern: 'out/queue/**', item: 'Job', note: 'queue.json + jobs/*.json; logs stay local'},
  {pattern: 'out/<slug>/shorts/*.mp4', item: 'Render', note: 'a Render record of kind short; the mp4 stays local'},
  {pattern: 'out/<slug>/<lang>/*.mp4', item: 'Render', note: 'a Render record (inputs, hash); the mp4 itself stays local'},
  {pattern: 'out/**', item: 'local', note: 'previews, stills, audit videos, caches: rebuilt from the store'},
  // --- channel level ---
  {pattern: 'channel.yaml', item: 'Channel', note: 'config'},
  {pattern: 'brief.md', item: 'Doc', kind: 'channel-brief', note: ''},
  {pattern: 'playbook/**', item: 'Doc', kind: 'playbook', note: 'key = path below playbook/'},
  {pattern: 'lessons/**', item: 'Doc', kind: 'lesson', note: ''},
  {pattern: 'topics/**', item: 'Doc', kind: 'topics', note: ''},
  {pattern: 'performance/**', item: 'Doc', kind: 'performance', note: 'history.csv'},
  {pattern: 'style/_uploads/**', item: 'local', note: 'downloaded reference videos (not ours): fetched again from the source URL in the style study'},
  {pattern: 'style/**', item: 'Doc', kind: 'style', note: 'channel styles; uploads in blobs'},
  {pattern: 'music/library.json', item: 'Doc', kind: 'music-library', note: ''},
  {pattern: 'music/**', item: 'Doc', kind: 'music-track', note: 'bytes in a blob + Blob META licence'},
  {pattern: 'public/voice/**', item: 'local', note: 'voice copies for Remotion, rebuilt from voice artifacts'},
  {pattern: 'public/**', item: 'Doc', kind: 'sound', note: 'sounds and fonts; bytes in blobs'},
  {pattern: 'ideas/ideas.json', item: 'Idea', note: 'one Idea item per idea; runs as a Doc'},
  {pattern: 'hosts/**', item: 'Doc', kind: 'host', note: 'the channel\'s own hosts: which voice and pictures; bytes in blobs'},
  {pattern: 'series/<id>/series.yaml', item: 'Series', note: ''},
  {pattern: 'series/<id>/bible.md', item: 'Doc', kind: 'series-bible', note: 'key = series id'},
  {pattern: 'ledger/**', item: 'CostEntry', note: 'one item per jsonl line'},
  {pattern: 'strategy/**', item: 'Doc', kind: 'strategy', note: 'channel strategy notes and their pictures'},
  {pattern: 'brand/**', item: 'Doc', kind: 'brand', note: 'brand and character sheets'},
  {pattern: 'scenes/**', item: 'Doc', kind: 'scene-code', note: 'channel scene code (a Remotion project) until the platform owns it'},
  // --- made by the platform (step 4), so not stored ---
  {pattern: 'remotion/registry.*', item: 'Doc', kind: 'registry-code', note: 'the channel\'s component registry (the template one is written by the platform when none is stored)'},
  {pattern: 'remotion/**', item: 'generated', note: 'Remotion entry (and sample), written by the platform from channel.yaml'},
  {pattern: 'CLAUDE.md', item: 'generated', note: ''},
  {pattern: 'README.md', item: 'generated', note: ''},
  {pattern: 'package.json', item: 'generated', note: ''},
  {pattern: 'package-lock.json', item: 'generated', note: ''},
  {pattern: 'tsconfig.json', item: 'generated', note: ''},
  {pattern: '**/*.log', item: 'local', note: ''},
  // --- anything else at channel level: not stored until a rule says so (vp store plan / vp import list these) ---
  {pattern: '**', item: 'never', note: 'catch-all: no rule above; listed as unmapped, never stored by default'},
];

const compile = (p: string) => new RegExp('^' + p.split(/(<[a-z]+>|\*\*\/|\*\*|\*)/).map((t) =>
  t === '**/' ? '(?:.*/)?' : t === '**' ? '.*' : t === '*' ? '[^/]*' : /^<[a-z]+>$/.test(t) ? `(?<${t.slice(1, -1)}>[^/]+)` : t.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('') + '$');
const COMPILED = FILE_MAP.map((r) => ({...r, re: compile(r.pattern)}));

/** The rule for a path relative to the channel root (first match), with the slug/lang/id it names. */
export const mapPath = (rel: string) => {
  const p = rel.replace(/\\/g, '/').replace(/^\.\//, '');
  for (const r of COMPILED) {
    const m = r.re.exec(p);
    if (m) return {rule: {pattern: r.pattern, item: r.item, kind: r.kind, note: r.note} as FileRule, params: {...m.groups}};
  }
  return undefined;
};
