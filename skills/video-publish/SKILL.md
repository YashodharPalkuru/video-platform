---
name: video-publish
description: Write the YouTube publish pack (description, chapters, sources, tags, pinned comment, end screen, cards, AI disclosure, upload checklist) for any channel's video. Never uploads.
---

# Video publish pack

Makes one file, `videos/<slug>/publish/pack.md`, that the owner copies into YouTube Studio. **Never upload, schedule or edit anything on YouTube.** (`vp publish --upload` is the owner's command.)

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/publish.md` if present (channel rules; they override defaults below), then `lessons/script.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

The playbook holds the channel's description voice and blend (which reference channels' patterns to follow), the "How this was made" line, hashtags policy, category and default language, and any series/playlist rules.

Files here: `policy.md` (YouTube rules with source URLs; **re-check URLs older than 6 months** and update its date), `chapters.py` (render `plan.json` + prefix map → chapter lines), `pack.py` (`chapters` = estimates from a storyboard before render; `check` = limits check on a finished pack).

## Inputs
| Input | Where | Used for |
|---|---|---|
| Final script | `videos/<slug>/script.md` | hook, summary, questions, chapter titles |
| Research + claims | `research.md`, `claims.json` | every number; Sources; steelman + story finds → pinned comment |
| Render plan | `out/<slug>/<lang>/plan.json` | exact chapter times |
| Storyboard | `storyboard.json` | estimated chapter times before render |
| Thumbnail pick | `thumbnails/` + the owner's pick | title (exact); line 1 must not repeat thumbnail text |
| Assets | `visuals/assets.json`, `vp media credits <slug>` | attributions |
| Music | `music.json` | the soundtrack's credit and licence |
| Style | `style.json` + `style.md` | thumbnails in the video's palette and fonts (video-thumbnail; painted styles: `vp explainer image ... --out publish/thumb-<n>.png` with the look as `--ref`) |
| Series | `vp series` | the playlist (`vp series playlist <series>`) and the episode line |
| Lessons | `lessons/*.md` | confirmed rules |

Only VERIFIED or ESTIMATE numbers (keep the hedge). If a WRONG claim is still in the script, stop and say so. The fact check in `vp publish <slug>` (dry run) must pass, or its errors go in **Blockers**. List every open item (no title pick, estimated times, unfixed claims, missing gate edits) in a **Blockers** table at the top.

## Steps
1. **Read** script, research, thumbnail pick. Note the hook, the one-line answer, the search term.
2. **Title.** Exactly the picked title. ≤100 chars (aim ≤60), no `<` `>`.
3. **Chapters.** 6-10, 2-8 words, sentence case, say what the viewer learns. Don't spoil the twist in the chapter before it.
   - After render (preferred): prefix map JSON, then `python3 <skill>/chapters.py out/<slug>/<base>/plan.json map.json`. Forces 0:00, merges chapters < 10 s, exits 1 if < 3 remain.
   - Before render: `python3 <skill>/pack.py chapters videos/<slug>/storyboard.json <titles.json> [--manifest <voice manifest>]`. Times are ESTIMATED unless every scene has voice: blocker until replaced.
   - Studio: automatic chapters off.
4. **Description** (aim 1,500-3,500 chars; max 5,000; no `<` `>`):
   | Part | Rule |
   |---|---|
   | Hook | Lines 1-2 < 150 chars. Line 1 = the cold open's paradox; line 2 = answer hint + main keyword. No links, no channel name. |
   | Summary | 2-4 sentences: the mechanism step by step, ending on the twist. |
   | In this video | 3 numbered questions; the last is the twist. |
   | Chapters | From step 3. |
   | Sources | Every source the script relies on, in order of use (`claims.json` or `facts.md`). |
   | A note on sources | Simplifications, rounded estimates with the source figure, "as of Month YYYY". |
   | Credits | Asset attributions from `assets.json` (OSM, CC BY...). |
   | How this was made | One honest line from the playbook (AI's role, who researched and edited, narrator type). |
   | Corrections | Invite corrections with a source; later ones go as a `Correction:` line after the chapters. |
   | Hashtags | Exactly 3, last line (unless the playbook says otherwise). |
   No CAPS, "!!!", hype words, sponsor/social/affiliate walls, keyword dumps. Own words; never copy any channel's lines.
5. **Tags.** 10-20: search terms, viewer questions, concepts. ≤500 chars by the API count (`pack.py` counts). No other channels' names.
6. **Settings.** Category, language and audience from the playbook (default Science & Technology; `channel.yaml` main language, or the video's own when it is spoken in another: a Telugu video on an English channel is `te`; not made for kids). Captions: the render's `.srt` per language. Paid promotion No unless sponsored. AI use per the table below. Write the decisions also as a fenced `yaml` block under `## Settings` so `vp publish` uses them (keys: `category`, `madeForKids`, `containsSyntheticMedia`, `paidPromotion`, `privacy` private|unlisted, `playlist`, `language`; leave out what `channel.yaml youtube.defaults` already says).
7. **Pinned comment.** ≤3 short paragraphs, no links: one extra fact from story finds, the steelman answered, one question that invites real answers. No "like and subscribe".
8. **End screen and cards.** End screen in the last 20 s (min 5 s, ≤4 elements): Subscribe + one video. The render's end card (the last 12 s by default) already leaves marked places for them: in YouTube Studio, put the video element on the left frame and Subscribe on the right circle, from the card's first second to the end. End screens can't be set through the API, so this stays an owner step on the checklist. Cards (max 5): own videos only, at the chapter where the topic comes up.
9. **Shorts** (if the playbook asks): make them as the video-explainer skill's Shorts section says (each asks one question and answers it; `vp explainer check <slug> --shorts` clean), then `vp explainer shorts <slug>`; list each Short (title, hook, file) under Open questions for the owner.
10. **Upload checklist** (below) and **self-check**, then `python3 <skill>/pack.py check videos/<slug>/publish/pack.md` until PASS.
11. **Dry run.** `vp publish <slug>` (no upload; add `--lang <l>` for `pack.<l>.md`). Put any `BLOCK` line in **Blockers**. The owner runs `vp publish <slug> --upload` (private), then schedules or publishes from the studio (Manage on YouTube, YouTube › Releases); never run `--upload` yourself.

## AI use / altered or synthetic content
Rule (support.google.com/youtube/answer/14328491, `policy.md`): disclose **realistic** altered or synthetic content.
| Video contains | Toggle |
|---|---|
| Animation, diagrams, text; AI-assisted script, title, thumbnail; synthetic narrator not imitating a real person | **No** is correct; the owner may choose Yes for transparency |
| Realistic AI footage or images of real places or events, or a realistic scene that never happened | **Yes** |
| A voice or likeness of a real person other than the owner | **Yes**, and only with rights |
| Realistic AI music as the main focus | **Yes** |
Unsure → Yes. The "How this was made" line always stays.

Inauthentic content (YPP, answer/1311392): faceless + AI voice + one template is what it watches. Before every upload confirm the owner's gate edits (script rewrite, own view) are in and the video isn't a reskin of the last one. Record it in the pack.

## Pack layout (`pack.py check` reads the fenced block or first line under each heading)
```
# Publish pack: <title>
Inputs table
## Blockers before upload
## Title
## Description (...)     ← one fenced block
## Chapters
## Tags                  ← one fenced, comma-separated line + count
## Settings            ← notes, plus one fenced yaml block for vp publish
## Pinned comment
## End screen and cards
## Upload checklist
## Self-check
## Open questions
```

## Upload checklist (copy into each pack)
- [ ] Video = final render (`vp master` applied, `vp master --check` ok), `vp qa <slug>` passes (0 errors; warnings read), watched fully; SRT matches
- [ ] Its render passed the channel's visual standard (`out/<slug>/<lang>/render.json` ok, or the review page shows PASS)
- [ ] Title = thumbnail pick; thumbnail uploaded; optional Test & compare
- [ ] Description pasted; chapter times from the real plan.json, first `0:00`
- [ ] Every source URL opens
- [ ] Tags ≤500 in Studio
- [ ] Category, language, captions per language
- [ ] Audience: not made for kids
- [ ] AI use set per table
- [ ] Paid promotion set
- [ ] End screen on the end card (video on the left frame, Subscribe on the right circle, card start to end); cards if a related video exists
- [ ] `vp publish <slug>` dry run clean; owner runs `--upload` (private), checks chapters, then schedules or publishes from the studio (YouTube › Releases)
- [ ] Pin the comment after publishing

## Self-check (pass/fail)
| # | Check |
|---|---|
| 1 | Title = picked variant; ≤100 chars |
| 2 | Hook 2 lines < 150 chars; main keyword in them; no link |
| 3 | Chapters: 0:00 first, ≥3, ascending, each ≥10 s; estimates marked |
| 4 | Every number in the description is in `claims.json`; the `vp publish` dry run's fact check clean or listed |
| 5 | Sources complete with URLs; attributions present |
| 6 | Description ≤5,000; no `<` `>`; hashtags per policy |
| 7 | Tags ≤500 by the API count |
| 8 | Made for kids = No; AI toggle decided with a reason |
| 9 | No hype, CAPS or clickbait the video doesn't pay off |
| 10 | `pack.py check` PASS; nothing uploaded or changed on YouTube |
