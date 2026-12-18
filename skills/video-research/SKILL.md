---
name: video-research
description: Research and fact-check a video topic or script for any channel: sourced notes, a claims sheet with statuses (research.md + claims.json for vp check), and a citation list.
---

# Video research and fact-check

Two modes:
- **Research**: input a topic brief. Output research notes, claims sheet and citation list.
- **Fact-check**: input a script or storyboard. Check every factual sentence; output the same claims with statuses and suggested rewrites.

Discipline: trace numbers to the primary document, attribute at the claim, label certainty, answer the skeptic with data. No unnamed "studies", no unsourced big numbers, no opinion as fact.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/research.md` if present (channel rules; they override defaults below), then `lessons/script.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

The playbook may name preferred source countries, units, domain sources (agencies, regulators) and the reference channels whose method this follows.

## Source tiers

| Tier | What | Examples | Can a claim rest on it alone? |
|---|---|---|---|
| T1 primary | Agency, standards body, original paper, filing, official statement, dataset | government agencies, regulators, IEEE/ISO, journal papers, filings, patents | Yes |
| T2 expert secondary | Expert explainer or reputable outlet that cites primaries | university pages, textbooks, Reuters/AP, company engineering blogs | Yes, except hero numbers: T1 or 2 independent T2 |
| T3 tertiary | Encyclopedias, aggregators | Wikipedia, Britannica summaries | No. Use only to find the primary |
| T4 | Blogs, content farms, AI summaries, YouTube videos, social posts | - | Never cited |

Prefer sources from `audience.country` and its units. Web-search every number that can change. Fetch the page; never cite from a snippet or memory.

## Process

1. **Scope**: 3-5 questions the viewer would ask (hook, mechanism, history, strongest objection, what it means for them).
2. **Read list**: 1-3 sources per question, T1 first. Title, publisher, URL, published/updated, accessed.
3. **Notes**: per question, bullets tagged `[S3]`. Copy exact figure, unit, definition, as-of date. Note conflicts.
4. **Claims**: one row per atomic claim. Give a spoken rounding and a translation for big numbers; the translation is a claim too, arithmetic shown.
5. **Verify** each row (checks below) and set status.
6. **Steelman**: the strongest objection and one data point that answers it.
7. **Story finds**: 2-4 human/history beats and surprising specifics, each sourced.
8. **Report**: status counts, every WEAK/STALE/WRONG/UNVERIFIED row with its fix, open questions. Problems first.

## Verification checks (every row)

| # | Check | Fail → |
|---|---|---|
| 1 | Source is T1, or 2 independent T2 agree | WEAK |
| 2 | Opened the page; figure, unit, definition match exactly | WRONG or rewrite |
| 3 | As-of date stated; changing figures ≤ `factcheck.maxSourceAgeDays` old or re-checked today | STALE |
| 4 | Spoken rounding stays honest (≤10% off, direction stated) | rewrite |
| 5 | Derived numbers: inputs sourced, arithmetic shown | WRONG |
| 6 | Analogy or translation is physically true | rewrite |
| 7 | Superlatives and "first" claims: search for a counter-example | WEAK |
| 8 | Causal claims: the source states the cause | rewrite with hedge |
| 9 | Contested or surprising: second independent source | WEAK |

## Status and how the script must speak it

| Status | Meaning | Script use |
|---|---|---|
| VERIFIED | Passed all checks | State plainly; name the source for hero numbers |
| ESTIMATE | Range, estimate or simplification | "about", "roughly", "engineers estimate" |
| WEAK | Only T3, single T2 for a hero number, or sources disagree | Hedge in the same clause and name the source, or cut |
| STALE | Older than the channel's limit | Re-check, or "as of <year>" |
| WRONG | Source contradicts the claim | Use the rewrite |
| UNVERIFIED | No acceptable source | Cut. Never ships |

## Output

1. `videos/<slug>/research.md` (human notes):
```
# Research: <topic>
Date: <YYYY-MM-DD>. Mode: research|fact-check.
## Summary            | Status | Count |
## Fixes for the script   (fact-check: id | script says | change to | why)
## Research questions
## Notes              (bullets with [S#], grouped by question)
## Story finds
## Steelman
## Claims sheet       | id | Claim (as spoken) | Source figure (exact, unit, as-of) | Source | Tier | Status | Fix / hedge | On-screen cite |
## Citation list      | S# | Title | Publisher | URL | Published/updated | Accessed | Tier |
```
2. `videos/<slug>/claims.json` (what `vp check` reads; schema: `vp facts schema`). One claim per research row: `id` kebab-case, `ref` = C#, `text`, `kind`, `values` (every number the narration or a chart uses, including years), `phrases` for numberless claims ("billions of switches"), `scenes` (once a storyboard exists), `sources` (url, title, publisher, type primary|secondary|tertiary, quote), `checked`, `confidence`, `status`, `onScreenCite`. **`verified` stays false**: only a person sets it, with `verifiedBy`.
   With a storyboard: `vp facts init <slug>` stubs every unsourced number; fill them, then `vp check <slug>` must show no NUMBER_UNSOURCED / DATA_UNSOURCED.
3. Quantities in the storyboard take `source` = the claim id. Numbers a shot will draw (a chart, a count, a date stamp: a library scene's `values`) are claims too, each in `values` with its source.

## Handoff

video-script uses only VERIFIED or ESTIMATE rows, or WEAK with its hedge. Before voicing, run fact-check mode on the final script and `vp check <slug> --stage voice`.

## Rules

- Every row needs a URL fetched in this session.
- Never cite a YouTube video, a reference channel or an AI answer.
- "Studies show" is banned: name the study or cut.
- Fact and opinion apart; on live debates give both sides with sources, no verdicts.
- Quote sources only in short fragments.
- Report terse: tables, counts, fixes.
