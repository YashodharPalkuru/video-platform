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
- Question: the everyday puzzle the viewer has felt themselves, in the first 5 s (not a topic, not a fact)
- Character: one curious person with a problem and something at stake, present from the first beat to the last
- Wrong intuition: the common belief the viewer agrees with, which the video breaks
- Running example: one concrete thing (an object, a sentence, a person) followed all the way, named in the first beat and the last
- Clues: clue → wrong guess → test → answer, one scene each; the test is shown, not just said
- Reveal: the moment the answer clicks, shown on the running example
- Payoff: the last beat answers the question on the same example and image, then the recap and the at-home test
```

**Fast fail.** The script is the first thing that can fail, so it fails here, before anything visual runs: score it
with the story critic (`story-critic.md`) and rewrite until the median overall is at least 7. A weak story never
reaches Voice or Visuals.

### Mystery framing (the default shape)

Tell the explanation as an investigation the viewer joins (14 Dec 2026: the same microwave facts scored 4 as a fact
sequence and 6 as a mystery with three blind critics; the two reference explainers measured, both 6.5-7, score 8 on
their running example).

1. **Open on a felt puzzle.** Something the viewer has lived through: one bite burning and the next cold, a phone
   that dies at 20%. Never a premise viewers do not feel: if the everyday experience contradicts it (a bowl "barely
   warm" after two minutes), it reads as wrong.
2. **One character with a problem.** Named, curious, with stakes (late for school, a burnt tongue, a lost bet). They
   are on screen or addressed in every section, and they change by the end (they now do something differently).
3. **Clue → wrong guess → test → answer.** One scene per clue. The wrong guess is the one the viewer holds, said out
   loud, then broken by a test the picture shows (a heat map, a thermometer, a side-by-side). "Let's test that" with
   no test is worse than none.
4. **The discovery as the character's clue.** A history beat (a melted chocolate bar, a lucky accident) enters as a
   clue to the character's puzzle and ties back in one line ("the same waves are in your microwave"). It is never a
   detour that drops the character. Unconfirmed stories are told as stories ("the story goes").
5. **Frame words need setup.** "Case closed" pays off only if the opening set up a case.

### 7 → 9 craft (check each line)

- **Stakes:** say what the character loses if the puzzle stays unsolved.
- **Break a belief:** state the common wrong belief so the viewer nods, then break it with the test.
- **Twist at about 60%:** a second turn that changes the answer the viewer just accepted (the waves reach only so deep).
- **Open loop:** ask one question early ("hold on to that cold spoonful") and answer it late.
- **Effect first, name second:** show the hot spot, then call it a hot spot; show the lag, then call it heat.
- **One metaphor, reused:** pick one image for the hard idea (a crowd shoved back and forth, bumping into each other)
  and come back to it; never two metaphors for one idea.
- **One idea per beat:** split a beat that carries two mechanisms (hot spots and depth are two scenes).
- **Rhythm:** short lines, a planned pause before each reveal, one light joke.
- **Callback ending:** the last shot mirrors the first; answer the opening puzzle on it.
- **Recap that teaches:** tie each fix to its cause ("stir, because of the spots; let it stand, because of the
  middle"), not a list of facts read back.
- **A 10-second at-home test** the viewer can try.
- **One or two numbers** that change the viewer's mind; everything else in words.

- **One idea.** Every beat serves the question. Cut side facts and second topics unless they are the answer. A
  60-120 s reel has at most 3 clues.
- **Few numbers.** At most 3 different numbers spoken (2 a minute in longer videos); aim for 1-2. Say the rest in
  words: "about a million", "decades", "twice as fast".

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

## Beat sheet (hand-off to video-visuals)

Write for the picture: every clause names something that can be shown changing (an object, a number, a movement, a comparison). Cut or rewrite clauses that are pure talk with nothing to show. Pace (platform `docs/standard.md`; the channel's `standard.doc` wins where it differs): one big visual beat per clause, a big change at least every 2.8 s, nothing frozen for more than 1.5 s, so a clause runs about 1-2.5 s of speech; split long sentences. On-screen keywords render large, so keep each to 1-3 words.

The beat sheet is the narration's source of truth: the Voice step reads it straight after Script (voice first), seeds `storyboard.json` from it and speaks it, and Visuals plans on that timing. Write every line as it should be spoken. A slot the owner will write is a row whose narration is in brackets only, such as `(owner writes this line; about 8 s)`: it is not spoken. Put `{#marker}` tokens in the narration right before the word a visual lands on, one per clause. Then one table row per scene (3-15 s, roughly one scene per one or two narration sentences):

| Column | What goes in it |
|---|---|
| Scene id | Section prefix (`cold-`, `primer-`, `problem-`, `mech-`, `hist-`, `twist-`, `big-`, `close-`) + two digits; publish builds chapters from them |
| Narration | The line with its markers. Physical numbers as `{q:key}` (each language speaks its own units, `channel.yaml units`) |
| Picture | The idea the picture must show |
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
| 5 | Human/history beat present, with name and date, entering as the character's clue |
| 6 | Complication or skeptic answered with data |
| 7 | Hook question paid off; ending calls back to the opening image |
| 8 | Every fact maps to a claim id; `vp check` has no errors; no `[VERIFY]` before voicing |
| 9 | Word count fits the target length |
| 10 | Short-sentence share in range; no banned words; units per channel |
| 11 | No line or distinctive phrase copied from reference channels |
| 12 | Beat sheet: every narration sentence covered; one marker per clause and every clause picturable; scene ids carry section prefixes; on-screen text within the word limit, both unit systems where needed |
| 13 | Story critic: median overall of 3 blind critics at least 7 (`story-critic.md`), scored before Voice |
| 14 | Mystery shape: felt puzzle, one character present throughout, clue → wrong guess → shown test → answer, callback ending with recap and at-home test |

## Human gate

The script is a draft. The owner rewrites the hook and adds their own view before voicing (YouTube inauthentic-content policy), then runs `vp approve <slug> script`. When the channel has approved scripts in `playbook/examples/`, read them first; they override the default voice.
