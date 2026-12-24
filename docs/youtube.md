# YouTube: publish, analytics, sign-in

`vp publish` uploads a finished video **as private** (or unlisted) with its thumbnail, captions and playlist.
The owner watches it in YouTube Studio and makes it public there. `vp analytics` pulls the numbers back into the
channel repo for the video-performance skill. Both use **your own** Google OAuth client; nothing secret goes into a repo.

| Command | Does | Network |
|---|---|---|
| `vp publish <slug>` | dry run: metadata, files, steps, quota, blockers | none |
| `vp publish <slug> --upload` | upload + thumbnail + captions + playlist, private | YouTube Data API |
| `vp publish <slug> --short <id> [--upload]` | a Short from `shorts/cuts.json`: title `<cut title> #Shorts`, the pack's first paragraph, captions burned in (no track, no thumbnail); recorded in `publish/youtube-short-<id>.json` | YouTube Data API |
| `vp analytics <slug>` / `--all` | metrics, retention, traffic → `videos/<slug>/performance/`, `performance/history.csv` | Analytics + Data API (read-only) |
| `vp analytics --all --due` | the same, only for videos 3, 7, 28 or 90 days old; the studio runs it twice a day | Analytics + Data API (read-only) |
| `vp analytics notes` | where viewers left earlier videos, with the words spoken there; the Hook and Story steps read it as advice | none (files on disk) |
| `vp youtube login [--for publish\|analytics\|all]` | sign in (browser) | Google OAuth |
| `vp youtube status` / `logout [--revoke]` | what is saved / remove it | |
| `vp create-channel [folder]` | new channel repo from the template | none |

## One-time setup (about 15 minutes, per Google account)

1. [Google Cloud console](https://console.cloud.google.com/) → new project (e.g. `my-video-uploads`).
2. **APIs & Services → Library**: enable **YouTube Data API v3**, **YouTube Analytics API** and **YouTube Reporting API**
   (the last one only for impressions and click-through rate).
3. **Google Auth Platform → Branding / Audience**: user type **External**, add your Google account under **Test users**,
   then **Publish app** (status *In production*). In *Testing*, refresh tokens expire after **7 days** and you sign in
   again weekly. Published but unverified is fine for your own account: Google shows an "unverified app" screen at
   sign-in (Advanced → Continue) and allows up to 100 users.
4. **Clients → Create client → Desktop app**. Download the JSON and save it as
   `~/.config/video-platform/youtube/client_secret.json` (or point `YOUTUBE_CLIENT_SECRET_FILE` at it). `chmod 600` it.
5. In the channel repo: `npx vp youtube login`. The browser opens; pick the account that owns the channel.
   Add the printed `youtube.channelId` to `channel.yaml`: from then on publish and analytics refuse any other channel.

From the studio (any device, a phone too): Settings › Profile lists these steps, takes the client JSON as an upload,
and has **Sign in to YouTube**. Google's last page is the studio's own loopback address: on the studio computer it
finishes by itself; on a phone that page does not load, so copy its address and paste it into Settings.
Signed in, Profile shows the YouTube channel (picture, name, @handle, link), confirmed with YouTube each time it opens
(1 quota unit). **Switch channel** signs in to another one and moves the `youtube.channelId` lock to it, if there is one.
**Sign out** deletes the sign-in from this computer; it does not revoke it at Google, where another studio channel may
use the same account.

Tokens: `~/.config/video-platform/youtube/tokens/<account>.json` (mode 600). `<account>` = `channel.yaml youtube.account`,
else the handle. `VP_CONFIG_DIR` moves the whole folder. Scopes: publish = `youtube.force-ssl` (upload, thumbnail,
captions and playlists; captions need it); analytics = `yt-analytics.readonly` + `youtube.readonly`.

## channel.yaml

```yaml
youtube:
  channelId: UC...                   # lock to this channel (vp youtube login prints it)
  defaults:
    privacy: private                 # or unlisted; never public
    category: Science & Technology   # name or id
    madeForKids: false               # no default: decide once
    containsSyntheticMedia: false    # "AI use": no default, decide once (skills/video-publish/policy.md)
    paidPromotion: false
    notifySubscribers: false
    playlists: {"*": PL...}          # per language, or * for all
paths:
  performance: performance           # history.csv
```

A video's publish pack can override any of these in a fenced yaml block under `## Settings`
(`privacy`, `category`, `madeForKids`, `containsSyntheticMedia`, `paidPromotion`, `license`, `embeddable`, `language`, `playlist`).

## What vp publish reads and checks

| Input | Default path | Gate |
|---|---|---|
| Publish pack | `videos/<slug>/publish/pack.md` (base language), `pack.<lang>.md` (others) | title ≤ 100, description ≤ 5,000 bytes, no `<` `>`, tags ≤ 500 (API count), chapters valid, no PENDING / [VERIFY] / TODO |
| Video | `out/<slug>/<lang>/<slug>-<lang>.master.mp4`, else the render (warning) | not a draft; `render.json` passed the visual standard |
| Facts | `videos/<slug>/claims.json` | the fact check has no errors (`vp publish` runs it) |
| Thumbnail | `videos/<slug>/publish/thumbnail[.<lang>].png\|jpg` | ≤ 50 MB (missing = warning) |
| Captions | `out/<slug>/<lang>/<slug>-<lang>.srt` | missing = warning |
| Decisions | pack Settings or channel defaults | made for kids and AI use must be set |

Every field is sent explicitly. That matters: since 2026-11-02 an upload with no `privacyStatus` defaults to **public**.

**Record.** `videos/<slug>/publish/youtube.json` (commit it) holds the video id, file hashes and finished steps per
language. A re-run never uploads the same file twice, resumes an interrupted upload from the byte YouTube has, and
does only missing steps. A different file for the same language is refused unless `--new-upload` (a second video).

**Scheduling.** `--schedule 2026-12-20T18:30:00+05:30 --confirm-schedule` uploads private with `publishAt`;
YouTube makes it public then. It needs the explicit confirm flag because nothing checks the video again.

## Quota (checked 2026-12-11)

| Call | Cost | Bucket |
|---|---|---|
| videos.insert | 1 | uploads: 100 calls a day |
| thumbnails.set | 50 | default: 10,000 units a day |
| captions.insert | 400 | default |
| playlistItems.insert | 50 | default |
| videos.list, channels.list | 1 | default |

One full publish = 1 upload + 500 units, so about 20 videos a day per project. Quotas reset at midnight Pacific time.

## Analytics output

| File | What |
|---|---|
| `videos/<slug>/performance/d<N>-<lang>.json` | raw: metrics, retention curve, traffic sources, 7- and 28-day windows |
| `videos/<slug>/performance/d<N>-<lang>.md` | summary table + retention drops (> 5 pts in 15 s after 0:30) mapped to scenes via `out/<slug>/<lang>/plan.json` |
| `performance/history.csv` | one row per video and language; vp fills only measured columns and keeps the rest |

Not from the API: **impressions and CTR** (only the bulk Reporting API `channel_reach_basic_a1` or a Studio export has
them; the skill reads a Studio CSV). vp never writes lessons: the video-performance skill proposes them, the owner approves.

## Sources (read 2026-12-11)

| Fact | Source |
|---|---|
| Quota costs, buckets, reset time | https://developers.google.com/youtube/v3/determine_quota_cost (updated 2026-12-03) |
| Upload cost 1,600 → ~100 (2025-12-04); separate upload bucket (2026-06-01); unverified projects no longer locked to private, missing privacyStatus = public (2026-11-02); thumbnails up to 50 MB (2026-09-14) | https://developers.google.com/youtube/v3/revision_history |
| videos.insert fields (`containsSyntheticMedia`, `selfDeclaredMadeForKids`), scopes, 256 GB max | https://developers.google.com/youtube/v3/docs/videos/insert (updated 2026-10-15) |
| Testing status: 100 test users, 7-day refresh tokens | https://developers.google.com/identity/protocols/oauth2/production-readiness/overview (updated 2026-11-18) |
| Analytics metrics (`audienceWatchRatio`, `relativeRetentionPerformance`, no thumbnail impressions) | https://developers.google.com/youtube/analytics/metrics |
| Impressions + CTR only in Reporting API `channel_reach_basic_a1` | https://developers.google.com/youtube/reporting/v1/reports/channel_reports |
| AI disclosure, made for kids, other upload rules | skills/video-publish/policy.md |
