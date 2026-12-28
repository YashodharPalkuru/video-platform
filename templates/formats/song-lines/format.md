# Format: a song, line by line

A song with its words, its notes and what each line means, one line at a time. There is no script: the recording decides everything.

`vp explainer sing <slug> <recording> --lesson song-lines --piece <id>` follows the voice through the notes, cuts the shots and places the singer.

**Use it when** the owner sings a geetham, keerthana or bhajan whose words and notes are known.
**Do not use it when** the words are not on the list yet. Add them first (docs/notes.md), or use `music-lesson`.

## What to ask for
- One recording of the song, line after line, clearly.
- Which song it is. When it is new: its words, notes and meaning from the teacher, for the channel's `pieces/` folder.
- The voice alone, or with a tanpura. A video of the singer, or only the sound.

## Sections
| Section | Share | What happens |
|---|---|---|
| A line | all | Each word appears as it is sung, with its note; the meaning follows after a second. |

## Rules
- Never write a meaning yourself and publish it unchecked. When `sing` says something was not checked, show it to the owner and ask.
- The notes come from the list (`vp notes pieces`); the recording gives their timing. A piece that is not on the list goes in the channel's `pieces/` folder first, checked by the teacher.
- Watch the draft with the sound before showing it, and say every `CHECK` line of `sing` to the owner.
- No narrator and no sound effects: the voice is the lesson.
- Letters: Telugu with English under them. `--letters te` or `--letters en` for one of them.
