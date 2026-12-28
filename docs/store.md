# Store

One place for all of a channel's work, so a video can be made again from the store alone, with no channel Git
repository. Phase 1 keeps it in files on the Mac. Phase 2 moves it to AWS behind the same interfaces.

| | |
|---|---|
| Code | `src/store`: `types.ts` (interfaces), `local.ts` (local adapters), `model.ts` (data model, file map, version helpers) |
| Root | `VP_STORE_DIR`, default `~/StudioData` |
| Commands | `vp pull`, `vp push`, `vp store init / status / verify / plan / lease` |
| Used by | `vp pull` / `vp push` / `vp import` / `vp store`, and the studio when workspace.yaml has `store: true` |

## Two stores

| Store | Shaped like | Holds | Calls |
|---|---|---|---|
| `DocStore` | DynamoDB table (pk + sk) | items: small JSON records | `put(item, {ifNotExists, ifVersion})`, `get(pk, sk)`, `query(pk, {skPrefix, limit, reverse})`, `delete(pk, sk, {ifVersion})` |
| `BlobStore` | S3 bucket keyed by sha256 | bytes: images, audio, big text | `put(bytes or stream) -> {sha256, bytes}`, `get`, `has`, `stat` |

- Every item has `_v`: 1 on create, +1 on every put. `ifVersion` is optimistic locking; a failed condition throws `ConditionFailed`.
- `query` sorts by the UTF-8 bytes of `sk`, as DynamoDB does.
- A blob is written once and never changed. The same bytes always give the same sha256, so a second put stores nothing.
- An item over 350 KB is stored as a blob and read back whole (DynamoDB's item limit is 400 KB).

## Local layout

```
~/StudioData/
  db/<key(pk)>/<key(sk)>.json      one item per file (temp file + rename: never half a file)
  blobs/<sha[0:2]>/<sha256>        bytes (temp file + rename; never overwritten)
```

`key()` makes a file name that works on Windows, macOS and Linux and stays unique on a case-insensitive disk (APFS
and NTFS by default): `a-z 0-9 _ - .` stay, an upper-case letter becomes `^` + the letter (`CH#a` -> `^c^h%23a`), every
other byte becomes `%xx`. Plain `encodeURIComponent` would put `ART#A` and `ART#a` in the same file on a Mac.

Writers on one Mac (the studio, `vp`, queue jobs) are safe together: a put or delete holds the item's lock file
(`<item>.json.lock`, created exclusively). A lock left by a dead process, or older than 30 s, is taken over.

## Keys

| Item | pk | sk |
|---|---|---|
| Channel | `CH#<ch>` | `META` |
| Doc (playbook, lesson, style …) | `CH#<ch>` | `DOC#<kind>#<key>` |
| Doc version | `CH#<ch>` | `DOC#<kind>#<key>#V#<000001>` |
| Video (with `lease_holder`, `lease_until`) | `CH#<ch>` | `VID#<slug>` |
| Job | `CH#<ch>` | `JOB#<queue>#<job>` |
| CostEntry | `CH#<ch>` | `COST#<yyyy-mm>#<iso>` |
| Idea / Series | `CH#<ch>` | `IDEA#<id>` / `SERIES#<id>` |
| Artifact | `VID#<ch>#<slug>` | `ART#<kind>#<lang or _>#<key>` |
| Artifact version | `VID#<ch>#<slug>` | `ART#<kind>#<lang or _>#<key>#V#<000001>` |
| Pick | `VID#<ch>#<slug>` | `PICK#<step>#<iso>` |
| Render (`input_versions`, `platform_version`) | `VID#<ch>#<slug>` | `RENDER#<lang>#<iso>` |
| Publication | `VID#<ch>#<slug>` | `PUB#<lang>#<iso>` |
| Message (video chat) | `VID#<ch>#<slug>` | `MSG#<iso>#<nnn>` |
| Blob meta + licence | `BLOB#<sha256>` | `META` |

Read patterns: one `query('CH#<ch>', {skPrefix: 'VID#'})` lists a channel's videos; one `query('VID#<ch>#<slug>')`
loads everything about a video. Key parts allow letters, digits, `. _ -` only (no `#`).

## Versions

A Doc or an Artifact is a **head** item (`current`, `sha256`, `bytes`, `media_type`) plus one item per version
(`created_by` owner, claude or tool; `job_id`; `parent`). Text up to 334 KB is inline in the version; bigger text and
every binary file is a blob (`blob_sha256`).

| Helper | Does |
|---|---|
| `newVersion(stores, head, content, meta, init?)` | writes version n+1 and moves the head; same bytes as now = no new version; safe with concurrent writers |
| `currentVersion(stores, head, n?)` | the head, the version item and its content (string or bytes) |
| `listVersions(stores, head)` | every version, oldest first |

A render records `input_versions` (artifact sk -> version) and `platform_version`, so it can be made again exactly.

## Channel files -> items

`FILE_MAP` in `src/store/model.ts`, first match wins (`mapPath(path)`). Paths are relative to the channel root.
`local` = stays on the Mac and is rebuilt; `generated` = written by the platform (step 4); `never` = never stored.
A test checks that every file of `templates/channel` and `src/explainer/files.ts` has a rule, and that this table lists
every rule.

| Path | Stored as | Kind | Note |
|---|---|---|---|
| `node_modules/**` | local |  |  |
| `**/node_modules/**` | local |  |  |
| `**/.DS_Store` | never |  |  |
| `**/__pycache__/**` | never |  | Python cache |
| `**/.venv/**` | local |  | Python environments |
| `**/venv/**` | local |  | Python environments |
| `**/dist/**` | local |  | build output |
| `**/build/**` | local |  | build output |
| `**/.env` | never |  | secrets: never stored (Keychain in the Mac app) |
| `**/.env.*` | never |  | secrets |
| `**/.*/**` | never |  | dot folders (.claude, .vscode …): local settings, may hold secrets |
| `**/.*` | never |  | dotfiles: local settings, may hold secrets |
| `**/*.swp` | never |  | editor swap files |
| `**/*.tmp` | never |  | temp files |
| `videos/<slug>/video.json` | Video |  | series, episode, dropped, done: Video attributes |
| `videos/<slug>/archived.json` | Video |  | status archived + its record in extra |
| `videos/<slug>/brief.md` | Artifact | brief |  |
| `videos/<slug>/research.md` | Artifact | research |  |
| `videos/<slug>/claims.json` | Artifact | claims |  |
| `videos/<slug>/facts.md` | Artifact | facts |  |
| `videos/<slug>/hook.md` | Artifact | hook | the opening words the owner picked |
| `videos/<slug>/hook-contest.json` | Artifact | hook-contest | how the hooks did in the blind contest |
| `videos/<slug>/title-contest.json` | Artifact | title-contest | how the titles did in the blind contest |
| `videos/<slug>/story-judge.json` | Artifact | story-judge | which story rules each script keeps, and where viewers may leave |
| `videos/<slug>/story.md` | Artifact | story | the script |
| `videos/<slug>/script.md` | Artifact | story | older name of the script |
| `videos/<slug>/drafts/*` | Artifact | draft | key = file name |
| `videos/<slug>/shots.json` | Artifact | shots |  |
| `videos/<slug>/storyboard.json` | Artifact | storyboard | all languages in one file |
| `videos/<slug>/look.json` | Artifact | look |  |
| `videos/<slug>/format.json` | Artifact | format |  |
| `videos/<slug>/format.md` | Artifact | format-rules |  |
| `videos/<slug>/style.json` | Artifact | style |  |
| `videos/<slug>/style.md` | Artifact | style-rules |  |
| `videos/<slug>/template.md` | Artifact | template |  |
| `videos/<slug>/music.json` | Artifact | music | the pick; the track is a blob |
| `videos/<slug>/overlays.py` | Artifact | overlays |  |
| `videos/<slug>/images/prompts.tsv` | Artifact | image-prompts |  |
| `videos/<slug>/images/.old/**` | never |  | replaced images: the older versions are already kept as versions |
| `videos/<slug>/images/**` | Artifact | image | bytes in a blob; key = file name |
| `videos/<slug>/photos/**` | Artifact | photo | bytes in a blob + Blob META licence |
| `videos/<slug>/visuals/**` | Artifact | style-frame | bytes in a blob |
| `videos/<slug>/host/**` | local |  | the recording of the person on screen: large and personal, stays on the Mac |
| `videos/<slug>/uploads/**` | local |  | files the owner attached in the chat: large and personal, stay on this computer |
| `videos/<slug>/scenes/**` | local |  | derived: Remotion frames that vp explainer scenes renders from the scene code + shots.json + voice timings |
| `videos/<slug>/voice/voice.mp3` | Artifact | voice | per language: lang set; bytes in a blob |
| `videos/<slug>/voice/voice.json` | Artifact | voice-meta |  |
| `videos/<slug>/voice/alignment.json` | Artifact | alignment |  |
| `videos/<slug>/voice/shot-times.json` | Artifact | shot-times |  |
| `videos/<slug>/voice/samples/**` | Artifact | voice-sample | bytes in a blob |
| `videos/<slug>/picks.json` | Pick |  | one Pick item per step |
| `videos/<slug>/picks-history.json` | Pick |  | older picks: more Pick items (sk has the time) |
| `videos/<slug>/choices.json` | Artifact | choices | every pick card with all its options: what a taste is learned from |
| `videos/<slug>/publish/pack.md` | Artifact | publish-pack |  |
| `videos/<slug>/publish/thumbnail.png` | Artifact | thumbnail | the chosen one; bytes in a blob |
| `videos/<slug>/publish/thumb-*` | Artifact | thumbnail-variant | key = n |
| `videos/<slug>/publish/youtube.json` | Publication |  | the upload record |
| `videos/<slug>/publish/youtube-short-*` | Publication |  | kind short |
| `videos/<slug>/shorts/cuts.json` | Artifact | short-cuts |  |
| `videos/<slug>/shorts/posts.md` | Artifact | short-posts |  |
| `videos/<slug>/shorts/*/voice.mp3` | Artifact | short-voice |  |
| `videos/<slug>/shorts/*/voice.json` | Artifact | short-voice-meta |  |
| `videos/<slug>/shorts/*/alignment.json` | Artifact | short-alignment |  |
| `videos/<slug>/audit/loop.json` | Artifact | audit-loop |  |
| `videos/<slug>/audit/**` | Artifact | audit | key = round + file; sheets in blobs |
| `videos/<slug>/look/**` | Artifact | look-study | look trials: frames, demo clips, scripts |
| `videos/<slug>/music/**` | Artifact | music-preview | track previews; same bytes as the channel library are stored once |
| `videos/<slug>/**` | Artifact | file | anything else in a video folder, key = its path (kept, never lost) |
| `out/studio/chat/<slug>.json` | Message |  | the video chat (today git-ignored, so not backed up): one Message per turn |
| `out/queue/**` | Job |  | queue.json + jobs/*.json; logs stay local |
| `out/<slug>/shorts/*.mp4` | Render |  | a Render record of kind short; the mp4 stays local |
| `out/<slug>/<lang>/*.mp4` | Render |  | a Render record (inputs, hash); the mp4 itself stays local |
| `out/**` | local |  | previews, stills, audit videos, caches: rebuilt from the store |
| `channel.yaml` | Channel |  | config |
| `brief.md` | Doc | channel-brief |  |
| `playbook/**` | Doc | playbook | key = path below playbook/ |
| `lessons/**` | Doc | lesson |  |
| `topics/**` | Doc | topics |  |
| `performance/**` | Doc | performance | history.csv |
| `style/_uploads/**` | local |  | downloaded reference videos (not ours): fetched again from the source URL in the style study |
| `style/**` | Doc | style | channel styles; uploads in blobs |
| `music/library.json` | Doc | music-library |  |
| `music/**` | Doc | music-track | bytes in a blob + Blob META licence |
| `public/voice/**` | local |  | voice copies for Remotion, rebuilt from voice artifacts |
| `public/**` | Doc | sound | sounds and fonts; bytes in blobs |
| `ideas/ideas.json` | Idea |  | one Idea item per idea; runs as a Doc |
| `hosts/**` | Doc | host | the channel's own hosts: which voice and pictures; bytes in blobs |
| `series/<id>/series.yaml` | Series |  |  |
| `series/<id>/bible.md` | Doc | series-bible | key = series id |
| `ledger/**` | CostEntry |  | one item per jsonl line |
| `strategy/**` | Doc | strategy | channel strategy notes and their pictures |
| `brand/**` | Doc | brand | brand and character sheets |
| `scenes/**` | Doc | scene-code | channel scene code (a Remotion project) until the platform owns it |
| `remotion/registry.*` | Doc | registry-code | the channel's component registry (the template one is written by the platform when none is stored) |
| `remotion/**` | generated |  | Remotion entry (and sample), written by the platform from channel.yaml |
| `CLAUDE.md` | generated |  |  |
| `README.md` | generated |  |  |
| `package.json` | generated |  |  |
| `package-lock.json` | generated |  |  |
| `tsconfig.json` | generated |  |  |
| `**/*.log` | local |  |  |
| `**` | never |  | catch-all: no rule above; listed as unmapped, never stored by default (add a rule to store it) |

## Sync: `vp pull` / `vp push`

Tools keep working on plain files: a pull writes a channel folder in today's exact layout, a push stores what changed.

```
~/StudioCache/<ch>/            VP_CACHE_DIR; same layout as a channel repo
  .vp-sync.json                per file: pk, sk, the version pulled (n) and its sha256 = the base of the next push
  .vp-sync.lock                held while a pull or push runs: one at a time per folder (studio and CLI share it)
```

| Command | Does |
|---|---|
| `vp pull <ch>` | every current file of the channel; no lease (reading) |
| `vp pull <ch> <video>` | that video's files, and takes its lease (2 h) |
| `vp pull … --steal` | takes a lease that ran out; a live one only after a yes (`--yes` skips the question) |
| `vp pull … --force` | overwrites edits that were not pushed (refused otherwise) |
| `vp push <ch> [video]` | changed, new and deleted files -> new versions; gives the lease back (`--keep` holds it) |
| `vp push … --by claude` | `created_by` of the new versions (or `VP_CREATED_BY`) |
| `vp push … --dry-run` | lists what would be pushed |
| `vp store lease <ch> <video> --take / --renew / --release` | the studio renews every 15 min while a video is open, and releases on close |
| `vp store init / status [ch] / verify` | make the folders; counts, leases and the cache's changes; re-hash every blob and check every pointer |
| `vp store plan <channel-dir>` | dry run of an import: what each file would become, with sizes; reads only |

Rules:
- Each file is a versioned head holding its exact bytes, so pull then push changes nothing (0 new versions).
- A push checks everything first, and writes nothing when a changed video file has no lease held by you
  (`VP_HOLDER`, default user@host), or when a file's version in the store moved since your pull.
- Two pushes on the same base: one wins, the other is refused (conditional writes).
- While it writes, a push renews each lease once and re-checks it before every file of that video: a lease taken
  away mid-push stops it there. A delete re-checks its base too, so it never deletes someone's newer version.
- A pull checks for unpushed edits before it takes the lease: a refused pull takes nobody's lease.
- A deleted file marks its head `deleted_at` (versions stay); the next pull removes the file. Writing it again brings it back.
- Text files are stored as text (inline up to 334 KB); everything else is a blob.

## Runtime: rendering a pulled channel

A pulled channel folder has no install of its own. `vp pull` (or `vp store runtime <folder>`) gives it the platform's:

| Written | What | Stored? |
|---|---|---|
| `package.json` | `{"type": "module"}` only, no dependencies | generated |
| `node_modules/` | links to the platform's packages + a shim of the platform (`@studio/video-platform` -> this checkout's `src`); marked `node_modules/.vp-runtime` | local |
| `remotion/index.tsx` | the template entry with the channel's `languages` (`vp create-channel` writes the same text) | generated |
| `remotion/registry.tsx` | the template registry, only when the channel stored none | not pushed while unchanged; once edited it is the channel's own, stored and never replaced |
| `scenes/node_modules/` | the same links, for a channel's `scenes/` project (its code is stored) | local |
| `.vp-generated.json` | each file written here with its sha256 (how push tells the template registry from the channel's) | local |

A channel.yaml without a `remotion:` section has the `.ts` defaults: the code goes in `.tsx` files beside them and the
`.ts` files re-export it (JSX does not compile in `.ts`).

A channel repo is left as it is: one with git, its own installed `node_modules`, or its own `package.json`, installed or
not. `vp explainer scenes` renders a scene project without its own Remotion through the platform's bundler and renderer
(`cli/scene-runtime.ts`, loaded only for that render), with the same `element-NNN.png` frames.

Scene libraries the platform added for this (exact pins, the versions the scene projects use): `three` 0.169.0,
`@react-three/fiber` 8.18.0, `@remotion/three` 4.0.549. `@react-three/postprocessing` and `postprocessing` are listed
in a scene project's package.json but no scene imports them, so they were not added.

Proof (a copy of the largest channel, loaded into a temp store and pulled into a temp cache):

| Render | Channel repo copy (own install) | Pulled folder (platform runtime) |
|---|---|---|
| `vp render hello --draft` (720p) | 6.0 s video | byte-identical mp4 |
| 3D scene `n1943`, 120 frames, 1080p | `remotion render … --sequence` | 116/120 frames byte-identical; PSNR min 116 dB, SSIM 1.000000 |

## Import: `vp import`

`vp import <channel-repo> --id <channel-id> [--store <dir>] [--dry-run] [--force] [--json]` reads a channel repo in place (it never
writes to it) and stores:

| What | As |
|---|---|
| every file FILE_MAP stores | versioned heads, exact bytes, `created_by: tool`, note `import <commit>` |
| `channel.yaml` | Channel item, with `imported_from` (repo, commit, branch, remote, time) |
| `video.json`, `archived.json` | Video attributes: status (making, done, published, dropped, archived), series, episode |
| `out/studio/chat/<slug>.json` | one Message per turn (`you` -> owner) |
| `picks.json`, `picks-history.json` | one Pick per step and time (`current: true` on today's pick) |
| `ledger/*.jsonl` | one CostEntry per line |
| `out/queue/<id>/` | one Job per job, with its last status |
| `ideas/ideas.json`, `series/<id>/series.yaml` | Idea and Series items |
| `publish/youtube*.json` | Publication items |
| the run | an Import item: provenance, counts, skipped lines |

Once a channel is in the store, the store is the truth: a second import is refused. `--force` imports again with the
repo winning (changed files become new versions, unchanged ones make none). It never takes a lease another editor holds
(refused, nothing written); its own leases last 10 minutes and are given back at the end. Entries with no usable time
get a fixed one (1970-01-01, told apart by order), and times with an offset are stored as UTC, so a re-import rewrites
the same Pick, Message and CostEntry items and never duplicates them; one pick per step stays current. Files no rule
covers are not stored: the import lists them as unmapped. (`--id`, not `--channel`: `vp --channel <dir>` already
means "run in that folder".)

Trial (copies of the 3 channel repos -> a trial store -> `vp pull` into a trial cache -> compared byte for byte):

| Channel | Stored files | Size | Items | Import time | Differences |
|---|---|---|---|---|---|
| largest | 508 | 639 MB | 945 (493 messages, 375 cost lines, 62 picks …) | 16 s | 0 |
| second | 36 | 67 MB | 6 | 1.3 s | 0 |
| third | 37 | 2 MB | 6 | 0.6 s | 0 |

Store on disk after dedupe: 568 MB. `vp store verify`: 2,136 items, 231 blobs, no problems.

## What is stored: one channel measured

A dry run (`vp store plan`) on a copy of the largest channel folder (1.6 GB, without node_modules):

| Class | Files | Size |
|---|---|---|
| Stored (items + blobs) | 507 | 639 MB; 516 MB after same-bytes dedupe |
| local: derived scene frames, out/ previews, reference uploads | 1,623 | 505 MB |
| Render (record only; the mp4 stays local) | 9 | 147 MB |
| never (replaced images, caches) | 4 | 4 MB |
| unmapped | 0 | |

Biggest video stored: 468 MB (look trials 151 MB, images 142 MB, music previews 100 MB, audit 32 MB, photos 29 MB).

**Scene element PNGs** (`videos/<slug>/scenes/<scene>/element-N.png`) are Remotion frames: `vp explainer scenes`
renders each shot's composition from the channel's scene code (or the video kit's style library), `shots.json` and
the voice timings. They are derived like `out/`: not stored, rendered again after a pull. The largest set is 937
frames, 249 MB, for one video. Their inputs (scene code, shots, voice) are stored.

## Backup: encrypted, off-site, daily

`src/store/backup.ts`, with [restic](https://restic.net) (encryption, dedupe, snapshots), into the folder Google Drive for Desktop
uploads. restic encrypts on this computer, so Drive only ever holds encrypted packs.

| Item | Value |
|---|---|
| Repository | `~/Library/CloudStorage/GoogleDrive-<account>/My Drive/StudioData-backup` (found automatically); `VP_BACKUP_REPO` points it anywhere restic can write (a disk, `rclone:…`, `s3:…`) |
| Password | macOS Keychain item `vp-studio-backup`, read by `security` when restic needs it. Never in the store, a file, git or a log. **Keep a copy in a password manager**: without it the backup can't be read |
| What | `db/`, `blobs/`, `store.json`, `ROLLBACK.md`, `settings/workspace.yaml`, `settings/templates`, `settings/memory` |
| Not | `settings/.studio` (tools and API keys: reinstall from Setup), `settings/.vp-studio` (remote sign-in token), logs, `~/StudioCache` (made again from the store) |
| When | Daily at 02:00 (launchd `com.video-platform.backup`; a run missed while asleep starts on wake) |
| Keep | 7 daily, 4 weekly, 12 monthly; pruned on Sundays |

```
brew install restic
brew install --cask google-drive   # then sign in to Google Drive (Stream files is fine)
vp store backup init          # first setup only: create the repository (never over a folder that has files)
vp store backup               # back up now (a repository Drive has not handed over yet is tried again, never re-created)
vp store backup schedule      # daily at 02:00   (unschedule: off)
vp store backup status        # last result + snapshots; warns on any of the last 7 nights with no backup
vp store backup check         # repository integrity (--read-data reads every pack)
vp store restore --to <empty dir> [--snapshot <id>] [--include <path>]
```

Google Drive may keep the backup's files online only. The schedule lets the nightly job fetch them (`MaterializeDatalessFiles`); a
schedule made before 23 Dec 2026 does not, and fails with "resource deadlock avoided": run `vp store backup schedule` once. When
Drive is only slow, the backup waits and tries again for about 40 minutes. When it still fails, or no backup ran for two days, the studio shows a red line on every page with **Back up now**.

Restore into a new folder, compare, then stop the studio and swap folders. Never restore over the live store.

## Phase 2: AWS

Same `DocStore` and `BlobStore` interfaces, new adapters through the AWS SDK; callers do not change.

| Local | AWS |
|---|---|
| `db/<pk>/<sk>.json` | DynamoDB table, pk + sk, on-demand |
| `put` with `ifNotExists` / `ifVersion` | `PutItem` with `attribute_not_exists(pk)` / `#v = :v` |
| `query` with `skPrefix`, `limit`, `reverse` | `Query` with `begins_with(sk, :p)`, `Limit`, `ScanIndexForward=false` |
| item over 350 KB -> blob | same rule (400 KB item limit) |
| `blobs/<sha[0:2]>/<sha256>` | S3 object `blobs/<sha256>`, `If-None-Match: *` on put |
| item lock file | not needed: DynamoDB conditions are atomic |

The contract suite (`test/store-contract.ts`) runs against each adapter. The Mac stays the only writer until
phase 2; a second computer writing at the same time needs it.

## The studio on the store

`store: true` in workspace.yaml switches the studio from the channel repos to the store (one line; remove it to go
back). Each channel in `channels` is then `~/StudioCache/<id>` (`VP_CACHE_DIR`), kept in step with `~/StudioData`
(`VP_STORE_DIR`) by `src/studio/storesync.ts`, as the studio's holder (`VP_HOLDER`, default user@host):

| When | The studio |
|---|---|
| it starts | pulls every channel and gives it the platform runtime; a channel with unpushed edits is left as it is |
| a video is opened, a job starts on it, or Claude starts an answer | takes the video's lease (and pulls it when the lease is new) |
| a job ends, or Claude's answer ends | pushes the video's changes and the channel's own files (playbook, ledger …); keeps the lease |
| every 15 min | renews the leases in use; a video idle for 30 min is pushed and its lease given back |
| it stops (page, launchd, Ctrl-C) | pushes every open video and gives the leases back (at most 15 s) |
| a new channel is made | writes it straight into its cache folder (no git repo, no folder in the workspace), puts it in the store and works on it like the others |

A video someone else holds is not pushed: the studio's edits stay in the cache (logged) until the lease comes back.
One operation at a time per channel; errors are logged in the studio log and never stop the studio.
