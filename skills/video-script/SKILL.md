---
name: video-script
description: Write a YouTube explainer script for any channel (length, audience and voice from channel.yaml and its playbook) with claims, a beat sheet for video-visuals and a quality checklist, from a topic brief and research.
---

# Video script writer

Input: a topic brief (`videos/<slug>/brief.md`) and research (`videos/<slug>/research.md`, from video-research; if missing, run that first). Optional: target length, angle.
Output, in order:
1. **Claims**: every fact, number, date and name the script uses, each with its claim id from research. Use only VERIFIED and ESTIMATE rows (WEAK only with its hedge). Mark any new fact `[VERIFY]`; it must pass video-research fact-check mode before voicing.
2. **Script** `videos/<slug>/script.md`: narration only, section headers in brackets, length from `factcheck.targetMinutes` (default 5-8 min) at `factcheck.wpm.target` (default 155 wpm).
3. **Beat sheet** `videos/<slug>/beats.md`: one row per planned scene, handed to video-visuals, which plans the shots and writes the storyboard JSON.
4. **Checklist result**: pass/fail per line.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/script.md` if present (channel rules; they override defaults below), then `lessons/script.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

## Voice and style

The channel playbook defines the voice (who is talking to whom), the style blend (which reference channels give what, and what to leave), units, and any extra banned words. Without a playbook use this default: curious expert explaining to a smart friend; "you" for the viewer, "we" for walking through steps; neutral, wonder over verdicts; units per `channel.yaml units` (English default US, metric in brackets only if it helps).

## Story block (required, before anything else)

Open `script.md` with this block. The studio checks it at Script (story gate) and sends the script back if it fails.

```
## Story
- Question: the one question the viewer feels in the first 5 s (a paradox on a real thing)
- Wrong intuition: what most people would guess, which the video breaks
- Running example: one concrete thing (an object, a sentence, a person) named in the first beat and the last
- Reveal: the moment the answer clicks, shown on the running example
- Payoff: the last beat answers the question on the same example and image
```

- **One idea.** Every beat serves the question. Cut history, side facts and second topics unless they are the
  answer. A 60-120 s reel has at most 3 beats of explanation.
- **Few numbers.** At most 3 different numbers spoken (2 a minute in longer videos). Say the rest in words: "about a
  million", "decades", "twice as fast".
- **Short reels (under 2 min).** Skip the history section unless the history is the answer.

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

## Style and format (when the video has them)

When the video folder has `format.json` + `format.md` and `style.json` + `style.md` (platform `docs/styles.md`), read them before writing. The **format** sets the sections, their share of the length and the pace (`pace.wpm`, the most seconds a picture stays still, how many breaths); its sections replace the skeleton above, and the channel's `factcheck.sections` and playbook still win where they differ. The **style** decides how each line looks, so the script never names a look, a colour or a camera move.

- **Write each line for its intent.** Every shot is for one thing: establish (where we are), focus (look at this part), reveal (what was hidden), context (how big, where it fits), cause (this leads to that), compare (two things side by side), count (one, two, three), punchline (the one hard hit), breath (let it land), section (a new part begins). The format's section lists the intents it uses most. A count line names the items in order; a compare line names both sides in parallel words; a reveal line holds back the answer until its last words; a punchline is short and comes once; a breath line is short or silent, right after a big moment.
- **Leave room for the style's signature moments.** Read the style's `signatures` (each with the content it fits, e.g. one big word or number said aloud, two things to compare). Give at least one line the shape a signature needs, and keep a breath after the punchline.
- **On-screen words obey the format's reading rules** (`format.text`): a piece of text holds at least its characters / `cps` + `hold` seconds, subtitles at least `minimum` s and the spoken line + 0.6 s, titles `title` s. If a keyword cannot hold that long inside its line, shorten the keyword or lengthen the line. Only words and numbers from the line or the claims go on screen.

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

## Beat sheet (hand-off to video-visuals)

Write for the picture: every clause names something that can be shown changing (an object, a number, a movement, a comparison). Cut or rewrite clauses that are pure talk with nothing to show. Pace (platform `docs/standard.md`; the channel's `standard.doc` wins where it differs): one big visual beat per clause, a big change at least every 2.8 s, nothing frozen for more than 1.5 s, so a clause runs about 1-2.5 s of speech; split long sentences. On-screen keywords render large, so keep each to 1-3 words.

The beat sheet is the narration's source of truth: the Voice step reads it straight after Script (voice first), seeds `storyboard.json` from it and speaks it, and Visuals plans on that timing. Write every line as it should be spoken. A slot the owner will write is a row whose narration is in brackets only, such as `(owner writes this line; about 8 s)`: it is not spoken. Put `{#marker}` tokens in the narration right before the word a visual lands on, one per clause. Then one table row per scene (3-15 s, roughly one scene per one or two narration sentences):

| Column | What goes in it |
|---|---|
| Scene id | Section prefix (`cold-`, `primer-`, `problem-`, `mech-`, `hist-`, `twist-`, `big-`, `close-`) + two digits; publish builds chapters from them |
| Narration | The line with its markers. Physical numbers as `{q:key}` (each language speaks its own units, `channel.yaml units`) |
| Picture | The idea the picture must show |
| Intent | When the video has a format: the shot's `intent`, from its section's list (`src/styles/intents.ts`) |
| On-screen text | ≤ `factcheck.screenWords` (default 6) words, never a copy of the narration; quantities show both unit systems when the channel's languages differ |
| Claim | Claim id behind any number |

List the quantities once under the table (`key: value unit, claim id`). Stop there: video-visuals plans the shots, checks gaps, gets style frames approved and writes `storyboard.json`. Narration must match the picture: never name a colour or object the scene won't show.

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
| 12 | Beat sheet: every narration sentence covered; one marker per clause and every clause picturable; scene ids carry section prefixes; on-screen text within the word limit, both unit systems where needed |
| 13 | With a format and style: sections and pace from the format; every row has an intent; a line shaped for at least one style signature; on-screen text within `format.text` holds |

## Human gate

The script is a draft. The owner rewrites the hook and adds their own view before voicing (YouTube inauthentic-content policy), then runs `vp approve <slug> script`. When the channel has approved scripts in `playbook/examples/`, read them first; they override the default voice.
