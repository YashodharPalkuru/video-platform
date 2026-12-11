---
name: video-script
description: Write a YouTube explainer script for any channel (length, audience and voice from channel.yaml and its playbook) with claims, storyboard JSON and a quality checklist, from a topic brief and research.
---

# Video script writer

Input: a topic brief (`videos/<slug>/brief.md`) and research (`videos/<slug>/research.md`, from video-research; if missing, run that first). Optional: target length, angle.
Output, in order:
1. **Claims**: every fact, number, date and name the script uses, each with its claim id from research. Use only VERIFIED and ESTIMATE rows (WEAK only with its hedge). Mark any new fact `[VERIFY]`; it must pass video-research fact-check mode before voicing.
2. **Script** `videos/<slug>/script.md`: narration only, section headers in brackets, length from `factcheck.targetMinutes` (default 5-8 min) at `factcheck.wpm.target` (default 155 wpm).
3. **Storyboard** `videos/<slug>/storyboard.json` (English), which must pass `vp validate <slug>` and `vp check <slug>`.
4. **Checklist result**: pass/fail per line.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/script.md` if present (channel rules; they override defaults below), then `lessons/script.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

## Voice and style

The channel playbook defines the voice (who is talking to whom), the style blend (which reference channels give what, and what to leave), units, and any extra banned words. Without a playbook use this default: curious expert explaining to a smart friend; "you" for the viewer, "we" for walking through steps; neutral, wonder over verdicts; units per `channel.yaml units` (English default US, metric in brackets only if it helps).

## Skeleton (default 6-7 min; scale sections proportionally)

Section names are `factcheck.sections` when the channel sets them; these are the defaults.

| # | Section | Share | Job |
|---|---|---|---|
| 1 | cold_open | 0:00-0:45 | Concrete, checkable specific flipped within 10 s by a paradox. Stack stakes in 2-3 short beats. Withhold one element. Promise what the viewer will understand. |
| 2 | primer | ~10% | Exactly one prerequisite idea, anchored to a physical object. Introduce the running example. |
| 3 | problem | ~10-15% | Why the naive approach fails. Two numbered problems or "there was just one problem". |
| 4 | mechanism | ~30-35% | 3-5 numbered steps on the running example. Each: show it, name it, a catch that forces the next step. Toy model with round numbers, solved once on screen. |
| 5 | history | 20-60 s at ~35-55% | Who, when, what changed, one ironic or underdog detail. |
| 6 | twist | ~60-75% | A cost, limit, counter-case or skeptic's objection answered with data. Callback to the withheld element. |
| 7 | big_picture | ~10% | Scale, what it enables, open questions; widen to the viewer's own life. |
| 8 | close | last 30-45 s | Pay off the hook; 2-3 sentence recap; callback to the opening image; short sting. No calls to action in narration. |

Every 60-90 s something must turn: a catch, a question, a number reveal, a story beat.

## Sentence rules

1. ~55% of sentences ≤10 words (`factcheck.shortSentenceShare`). Follow a dense sentence with a 2-5 word punch.
2. Show the idea first, then name it. Define jargon once; never swap synonyms after.
3. A real number about every third sentence. Every big number lands twice: state it, then translate it (per second, per person, vs a familiar object). Show key arithmetic once.
4. Open sections with the question the viewer is already wondering.
5. Signpost with ordinals; close each list item before the next.
6. Plant small puzzles and pay them off within 10-20 s.
7. Hedge in one clause and name the source. Separate fact from opinion.
8. Write for the ear: no parentheses, no unexplained abbreviations, numbers as spoken.
9. One analogy per hard concept, then map each part to the real component.
10. Banned: `factcheck.banned` plus hype words, superlatives without a source, ALL-CAPS, mid-script calls to action.

## Storyboard JSON

The platform schema (`vp schema` prints it). Components and their props come from the channel registry (`channel.yaml remotion.registry`); props are strict.

```json
{
  "version": 1,
  "meta": {"slug": "how-x-works", "title": {"en": "..."}, "theme": "dark", "langs": ["en"]},
  "scenes": [
    {"id": "cold-01", "section": "cold_open", "component": "Title",
     "narration": {"en": "A {#dot}dot appears. It knows where you are to within {q:accuracy}."},
     "props": {"title": "$text.big", "at": "@dot"},
     "text": {"big": {"en": "{q:accuracy}"}},
     "sfx": [{"sound": "tick", "at": "@dot"}]}
  ],
  "quantities": {"accuracy": {"value": 4.9, "unit": "m", "source": "gps-accuracy"}}
}
```

Rules:
- **Scene ids** carry a section prefix (`cold-`, `primer-`, `problem-`, `mech-`, `hist-`, `twist-`, `big-`, `close-` + two digits) and `section` is set; publish builds chapters from them.
- **Timing**: `{#marker}` inline before the word a visual lands on. Props named `at` or ending in `At` take `"@marker"`, `"@marker+0.4"`, seconds or `"end-0.5"`. Scene length follows the voice; `duration: {padAfter: 1}` for a beat, `{fixed: n}` for a silent scene.
- **Every on-screen word** goes in `text` and is referenced as `"$text.key"`. Physical numbers go in `quantities` (with `source` = claim id) and appear as `{q:key}` so each language gets its own units.
- Other languages are left out here; video-localize adds them with the same markers.
- On-screen text ≤ `factcheck.screenWords` (default 6) and never a copy of the narration. Design frame (theme, fonts, accent rules) is in the visuals playbook.
- Narration must match the picture: never name a colour or object the scene doesn't show.
- Pace (channel visual standard wins): the picture never holds still > 1.5 s and a big change lands at least every 2.8 s. Write short clauses that each name one showable thing, with a marker on the word each lands on (about one every 1.5-2 s).
- Then run `vp validate <slug>`, `vp check <slug>`, `vp stills <slug>` and look at the contact sheet.

## Quality checklist (report pass/fail)

| # | Check |
|---|---|
| 1 | Hook flips a concrete specific within 10 s and states the payoff by 0:45 |
| 2 | One running example survives from primer to close |
| 3 | Mechanism is numbered; each step ends with a catch or result |
| 4 | Something turns at least every 90 s |
| 5 | Human/history beat present, with name and date |
| 6 | Complication or skeptic answered with data |
| 7 | Hook question paid off; ending calls back to the opening image |
| 8 | Every fact maps to a claim id; `vp check` has no errors; no `[VERIFY]` before voicing |
| 9 | Word count fits the target length |
| 10 | Short-sentence share in range; no banned words; units per channel |
| 11 | No line or distinctive phrase copied from reference channels |
| 12 | Storyboard validates; every narration sentence covered; every visual timed to a marker; on-screen text in `text` |
| 13 | Pace: a marker for every clause; after render, the motion check passes |

## Human gate

The script is a draft. The owner rewrites the hook and adds their own view before voicing (YouTube inauthentic-content policy), then runs `vp approve <slug> script`. When the channel has approved scripts in `playbook/examples/`, read them first; they override the default voice.
