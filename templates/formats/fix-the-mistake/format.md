# Format: fix the mistake

One common mistake, sung wrong and then right, with the gap between them to see. There is no script: the recording decides everything.

`vp explainer sing <slug> <recording> --lesson fix-the-mistake --piece <id>` follows the voice through the notes, cuts the shots and places the singer.

**Use it when** the owner shows a mistake learners make: one note sung too low or too high.
**Do not use it when** several things are wrong at once. One video, one mistake.

## What to ask for
- One recording: the short line up to the wrong note, sung wrong, then right, then the whole line.
- Which line it is (`vp notes pieces`; `first-five` for the first five notes).
- The voice alone, or with a tanpura. A video of the singer, or only the sound.

## Sections
| Section | Share | What happens |
|---|---|---|
| The mistake | 35% | The teacher sings the note off its step and the gap is shown. |
| The right way | 30% | The same notes, right. |
| The whole line | 35% | The line sung through. |

## Rules
- The mistake has to be heard: at least a third of a semitone. `sing` stops when it finds none.
- Be kind: say what to do, never that someone is bad at it.
- The notes come from the list (`vp notes pieces`); the recording gives their timing. A piece that is not on the list goes in the channel's `pieces/` folder first, checked by the teacher.
- Watch the draft with the sound before showing it, and say every `CHECK` line of `sing` to the owner.
- No narrator and no sound effects: the voice is the lesson.
- Letters: Telugu with English under them. `--letters te` or `--letters en` for one of them.
