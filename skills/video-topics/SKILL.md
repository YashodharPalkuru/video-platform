---
name: video-topics
description: Find and rank video topics for any channel (niche and audience from channel.yaml) with demand, competition and angle evidence, and write topic briefs for research and scripting.
---

# Video topic picker

Input: number of candidates (default 10), optional news window (default 14 days), optional seed topics. Niche, lanes and audience come from the channel.
Output:
1. **Ranked table** of candidates with scores and evidence.
2. **Topic briefs** for the top 3: `videos/<slug>/brief.md`. video-research and video-explainer read these.
3. **Notes**: assumptions, what could not be measured, confidence.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/topics.md` if present (channel rules; they override defaults below), then `lessons/topic.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

The playbook holds the channel's reference channels and what they teach (selection logic only), its lanes (default below), the evergreen/pegged mix, and its demand reference points. Read `topics/log.md` (picked or rejected) and skip repeats.

## Core rules

| # | Rule |
|---|---|
| 1 | Evergreen mechanism first: still searched in 2 years. |
| 2 | A news peg is the hook, never the whole topic. Default mix ~70% evergreen, ~30% pegged while the channel is under 100K subs. |
| 3 | Hidden machinery of something huge or everyday. |
| 4 | One giant checkable number or a paradox. |
| 5 | Strong question shapes: "How does X actually work?", "Did X fail?", "Why does X exist?" |
| 6 | Drop: interviews, how-to masterclasses, abstract futurism, "who will win", partisan or gore angles, tragedy as bait. |

## Step 1: harvest 30+ raw candidates (default lanes; the playbook may replace them)

| Lane | Source |
|---|---|
| A. Under-the-product | Things the audience touches daily |
| B. News peg | Web search, last 14 days: recalls, directives, launches, outages, failures |
| C. Outlier mining | YouTube search in the audience's country: videos with views ≥ 3× the channel's subs, or ≥ 100K on channels under 100K subs, last 24 months |
| D. Big number / paradox | Megaprojects, failures, extreme machines |
| E. Calendar | Anniversaries, launches, events in the next 4-8 weeks |
| F. Origin | Why a standard or design exists |
| G. Saved ideas | `vp ideas list` (the studio's ideas page, `ideas/ideas.json`) and the next episode of a series (`vp series`) |

## Step 2: hard gates (fail any = drop)
1. A mechanism drawable as 3-5 diagram steps with the channel's components (no live footage needed). Explainer default; the playbook may replace this gate.
2. At least 3 credible primary sources.
3. Explainable in the channel's target length.
4. Relevant to `audience.country`.
5. Our angle differs from every top-10 search result's.
6. Not in `topics/log.md`.

## Step 3: demand and competition

If the sandbox can't reach YouTube, Google or Wikipedia, use the built-in browser. Add `gl=<audience.country>&hl=<lang>` to YouTube searches (the browser's own location otherwise wins).

| Signal | How | Record |
|---|---|---|
| Search demand | `youtube.com/results?search_query=<q>&gl=<CC>&hl=<base>` (`<base>` = `channel.yaml baseLanguage`); read result rows or `ytInitialData` | Top 10: views, age, channel; count > 1M in 24 months |
| Outlier ratio | Channel pages (`"<n> subscribers"`) | Best views/subs among top 10 |
| Evergreen interest | Wikimedia pageviews API, monthly, 12 months (≤10 calls a run) | Median, last month, max |
| Spike | Last month vs median | Ratio; > 1.5 = live interest |
| News peg | Web search, window | Date, outlet, primary source |
| Competition | Top-10 channels > 1M subs with the same angle, 24 months | Count, titles, what they leave out |

## Step 4: score (100)

| Factor | Pts | 0 | Max |
|---|---|---|---|
| Search demand | 25 | No result > 100K | Several > 1M in 24 months |
| Outlier proof | 15 | Only big channels win | A < 100K-sub channel ≥ 3× subs |
| Evergreen interest | 10 | Wiki median < 3K/mo | > 30K/mo |
| Timeliness | 10 | No peg | Peg in window or event in 8 weeks |
| Gap | 20 | Same angle done well by a 1M+ channel this year | Clear untaken angle |
| Visual fit | 10 | Needs footage/faces | Pure diagram, numbers, timeline |
| Research ease | 10 | Thin or contested sources | Regulator/agency/paper sources |

Penalty -10: the hook depends on fear, tragedy or a political side. Ties: prefer evergreen.

## Step 5: angle and working titles
Three working titles per top candidate, different shapes (time-boxed concept, actually works, did it fail, hidden dependency, big number, origin). ≤60 chars, sentence case, no hype words. No title from any reference channel or top-10 result.

## Brief format (`videos/<slug>/brief.md`)
```markdown
# <slug>
- Working titles: 1) ... 2) ... 3) ...
- Promise (one line): by the end you'll understand ...
- Lane; Evergreen or Pegged; Score: NN/100
- Peg: <date, event, primary source URL> or none
- Viewer question (what they'd type): ...
- Core mechanism (3-5 steps)
- Running example
- Big number or paradox [VERIFY]
- Human/history beat candidate [VERIFY]
- Twist candidate
- Claims to verify (each with the primary source type)
- Visuals
- Style fit: top 3 from `vp styles suggest "<the topic in plain words>"`, with the channel's base style (`playbook/visuals.md`) first when it fits, and any moment that wants a guest style (a place, numbers, the inside of a machine)
- Competition: top 3 videos (channel, subs, views, age) and what each leaves out
- Demand evidence with dates
- Risks
- Length
```
Facts in briefs are leads: mark `[VERIFY]`. The same slug is used everywhere.

## Report
1. One line: recommended pick and why.
2. Ranked table: rank, topic, lane, score, demand, outlier, wiki, peg, gap, title idea.
3. Rejected list with the gate each failed.
4. Assumptions, confidence, data date.

## After the owner picks
Append to `topics/log.md`: date, slug, picked/rejected, reason. The owner picks; never start research without the pick.
