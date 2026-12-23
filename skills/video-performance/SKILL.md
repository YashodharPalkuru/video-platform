---
name: video-performance
description: After a channel's video is published, read its YouTube metrics, compare with own and reference benchmarks, diagnose drops, and write lessons into the channel's lessons folder.
---

# Video performance loop

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/performance.md` if present (channel rules; they override defaults below), then `lessons/*.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

Channel files: `playbook/performance/benchmarks.md` (reference channels' public numbers and early-phase medians), `performance/history.csv` (one row per video), `videos/<slug>/inputs/` (Studio CSV exports), `videos/<slug>/report-d<N>.md`, `lessons/{topic,script,thumbnail}.md` (output). Files here: `diagnosis.md` (stages and thresholds).

## When to run

| Mode | Trigger | What it does |
|---|---|---|
| A. Pre-launch | Channel has < 3 long-form videos, or before publishing | Title, thumbnail and hook against benchmarks and the script checklist. No metrics. |
| B. Day 2 | 48 h after publish | Packaging: impressions, CTR, 0:30 retention. Fast thumbnail/title swap decision. |
| C. Day 7 | 7 days after | Full report and lessons. |
| D. Day 28 | 28 days after | Update `history.csv`; long tail (search, suggested). |
| E. Monthly | Every 4 weeks | Re-pull benchmarks; promote or retire lessons. |

## Data access

| Data | Public | Studio export (manual) | API (OAuth) |
|---|---|---|---|
| Views, likes, comments, length, date | yes | yes | YouTube Data API v3 |
| Impressions, CTR | no | yes (Advanced mode, Export) | YouTube Reporting API |
| AVD, avg % viewed, subs gained | no | yes | YouTube Analytics API |
| Retention curve | no | yes | Analytics API `audienceWatchRatio`, `relativeRetentionPerformance` |
| Traffic sources | no | yes | Analytics API `insightTrafficSourceType` |

Default: **Studio export** (the owner downloads CSVs into `videos/<slug>/inputs/`). API path: if the owner has signed in (`vp youtube status` shows analytics yes), run `vp analytics <slug>`: it writes `videos/<slug>/performance/d<N>-<lang>.{json,md}` (metrics, retention, drops mapped to scenes, traffic) and updates `performance/history.csv`. Impressions and CTR still come from the Studio export. Settings is the owner's (docs/youtube.md in the platform): **never sign in or create a Google Cloud project yourself**. Tokens never go in the repo.

## Steps (modes B-D)

1. **Collect**: `vp analytics <slug>` when signed in, plus the Studio CSVs. Date, video age, source of each number. Missing metric: n/a, never estimate.
2. **Baseline**: own median from `history.csv` (videos 7+ days old). Under 5 own videos: early-phase reference numbers from `benchmarks.md` for views; absolute lines in `diagnosis.md` for CTR and 0:30 retention.
3. **Diagnose**: `diagnosis.md` stages in order. Root cause = first failing stage; later ones are secondary.
4. **Locate**: map each retention dip > 5 pts to a scene id with `out/<slug>/<base>/plan.json` (`<base>` = `channel.yaml baseLanguage`) (frames → seconds) or the voice manifest. Quote the narration.
5. **Look at the dips**: `vp watch <slug> --scenes <ids>` makes timestamped sheets with the narration for each dip's scenes; look at them before naming a cause. The render's own checks are evidence too: `vp qa <slug>` (frozen frames, gaps between visual beats, camera motion) and `vp film <slug>` (new pictures a minute, calm between changes, dead air). A cause in the video's style (a move too fast, a hold too short) names the style id; a fix for the style itself goes to video-style (`vp styles audit <id>`), never into one channel's copy.
6. **Compare**: one table vs own median and the reference early median.
7. **Lessons**: max 3 per video: finding, evidence (metric + scene), proposed rule, target area (topic/script/thumbnail/visuals), confidence. Append to `lessons/<area>.md` as `candidate`; promote to `confirmed` per the confidence table.
8. **Write** `videos/<slug>/report-d<N>.md` (with the video's cost from `vp ledger --by slug`) and append to `performance/history.csv`.
9. **Gate**: show the owner. Confirmed lessons change the channel's playbook only after the owner approves; never edit these platform skills for one channel's lesson. A confirmed `visuals` lesson about a style that would hold on any channel (not this audience's taste) may also be proposed for the platform's `lessons/styles.md`, as a change the owner approves.

## history.csv columns
`slug,publish_date,format,length_s,topic_type(evergreen|news),views_7d,views_28d,impressions_7d,ctr_7d,ret_30s,avd_s,avg_pct,rel_retention,subs_7d,top_traffic_source,thumbnail_variant,notes,lang`
One row per video and language. `vp analytics` fills the measured columns and keeps every other cell; fill format, topic_type, impressions, CTR, thumbnail_variant and notes yourself.

## Report template
```
# <title> — day <N> report (<date>)
Verdict: <hit / on par / under, and the first failing stage>

| Metric | This video | Own median | Reference early median | Status |
|---|---|---|---|---|
| Views (7d) | | | | |
| Impressions | | | n/a | |
| CTR | | | n/a | |
| Retention @0:30 | | | n/a | >=50% |
| AVD / avg % | | | n/a | |
| Subs per 1K views | | | n/a | |

Retention dips: | time | scene | narration | likely cause |
Lessons (max 3): | finding | evidence | rule | area | confidence |
Next action: <thumbnail swap? title change? none>
```

## Mode A checklist (pre-launch)
| # | Check |
|---|---|
| 1 | Topic is an evergreen mechanism, not news only |
| 2 | Title promises a mechanism and a time-box or a number |
| 3 | Thumbnail ≤3-5 words, one object, one accent, readable at 168×94 px; doesn't repeat the title |
| 4 | Hook passes script checklist rows 1 and 7 |
| 5 | Length fits the channel target |
| 6 | Shorts plan (if any) per playbook |

## Rules
- Never compare our CTR/retention to other channels' (not public).
- Small numbers lie: respect the confidence table.
- One packaging change per video, so the cause is readable.
- Lessons are patterns, never copied lines or designs.
