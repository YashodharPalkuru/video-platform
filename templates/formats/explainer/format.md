# Format: explainer

One question, answered step by step. The style (style.md) decides how every shot looks and moves; this file decides
what the video does, in what order, at what pace.

## Sections
| Section | Share | Shot intents it uses most |
|---|---|---|
| Hook: the puzzle | 10% | establish, focus, punchline |
| What we need to know | 25% | context, focus, count |
| How it works | 40% | cause, reveal, compare, breath |
| The answer | 15% | reveal, punchline, breath |
| What it means | 10% | context, section |

## Shots
- Give every shot an intent (shot intents are in the platform's `src/styles/intents.ts`). The style's camera grammar
  (style.json `camera`) says which move shows that intent and how it feels in this medium.
- Camera budget: at least 4 different moves in the video, at most 1 hit (whip or crash), one signature shot, never the
  same move more than 3 shots in a row.
- At least 2 breaths: held, quiet shots right after the big moments.

## Text and pace
- Narration 140-165 words a minute. No picture stays still longer than 4 s.
- On-screen text holds at least chars / 15 + 1.5 s; subtitles at least 1.8 s and the spoken line + 0.6 s; titles 4 s.
- Only words and numbers from the shot's line or facts.md go on screen.

## Required
- A sources card for every fact, and an end screen.
