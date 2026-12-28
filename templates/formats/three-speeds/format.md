# Format: three speeds

One exercise at one, two and four notes a beat, with the beats of the tala to see. There is no script: the recording decides everything.

`vp explainer sing <slug> <recording> --lesson three-speeds --piece <id>` follows the voice through the notes, cuts the shots and places the singer.

**Use it when** the owner sings an exercise in three speeds on a tala.
**Do not use it when** the beat is free. Use `music-lesson`.

## What to ask for
- One recording of all three speeds, one after another, at a steady beat, without stopping.
- Which exercise it is (`vp notes pieces`).
- The voice alone, or with a tanpura. A video of the singer, or only the sound.

## Sections
| Section | Share | What happens |
|---|---|---|
| First speed | 40% | One note on each beat. |
| Second speed | 30% | Two notes on each beat. |
| Third speed | 30% | Four notes on each beat. |

## Rules
- The beats are found from the notes that were sung. When the lamps do not match the hand, the wrong exercise was named.
- The notes come from the list (`vp notes pieces`); the recording gives their timing. A piece that is not on the list goes in the channel's `pieces/` folder first, checked by the teacher.
- Watch the draft with the sound before showing it, and say every `CHECK` line of `sing` to the owner.
- No narrator and no sound effects: the voice is the lesson.
- Letters: Telugu with English under them. `--letters te` or `--letters en` for one of them.
