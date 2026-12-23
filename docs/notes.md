# Notes: a singing recording becomes a music lesson

Give one recording of a person singing. The notes are read from the voice and shown, as they are sung, behind the
singer (or on their own, when there is only the sound). Nobody types anything.

| Command | What it does | Cost |
| --- | --- | --- |
| `vp explainer sing <slug> <recording>` | the video's voice, notes, shots, style and singer in one step | free, this computer |
| `vp notes <recording> [--sa <Hz>] [--out notes.json]` | only the notes and their times | free |
| `vp notes setup` | installs the note reader now (it also installs itself on first use) | free, about 150 MB once |

After `sing`: `vp explainer scenes <slug>`, then `vp explainer build <slug> --draft`.

## What it needs
- **The voice alone, or with a tanpura.** Drums, a violin or a second voice give wrong notes.
- **For the singer in the picture:** one person, face and shoulders, an even background, good light. Sideways or upright.

## Two looks
| Style | When | One phrase | A held note |
| --- | --- | --- | --- |
| Dusk River (`dusk-river`) | a video of the singer | `river-line`: the voice as a line of light over a temple tank | `held-note`: one big letter, rings on the water |
| Muggu (`muggu`) | only the sound | `petals`: one petal of a floor drawing for each note | `bloom`: rings of petals open while it is held |

`--style` picks the other one, `--letters te|en|both` the letters.

## How it works
1. `cli/notes.py` (SwiftF0, MIT licence) reads pitch and loudness every 16 ms.
2. `src/notes/read.ts` finds the tuning, a tanpura under the voice, Sa and the scale, and cuts the line into notes. It
   keeps slides and oscillations inside the note they belong to.
3. `src/notes/lesson.ts` cuts shots where phrases end (3 to 11 s) and places the singer: in front when the tune climbs,
   in the round corner when it falls, in a side panel when it stays, close on a held note and at the end.
4. `src/explainer/sing.ts` writes the video's files. `voice/notes.json` is what the scenes draw from.
5. `cli/matte.py` cuts the singer out of their background (MediaPipe, Apache 2.0). With nobody found, they are shown in
   the panel instead.

## When it is wrong
- **It says it is not sure which note is Sa**, or every note is off by the same step: `--again --sa <Hz>`.
- **A note is missing or extra**: usually a second sound in the recording. Record again, closer to the voice.

## Measured
On 23 Dec 2026, with a computer voice singing 6 known lines (`test/notes.test.ts`): Sa and the scale right in all 6; every
note right in 4; over a tanpura, one of 2 lines had a note missing and the other a note too many. Notes start within
0.25 s. A real singer with deep gamakas is not measured yet.

A new look: one entry in `SONG_STYLES` and its scenes in design-studio (marked `song: true` in the catalogue).
