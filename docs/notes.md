# Notes: a singing recording becomes a music lesson

Give one recording of a person singing. The notes are shown, as they are sung, around the singer (or on their own, when
there is only the sound). Nobody types them: they are read from the voice, or, for a known exercise, raga or song, taken
from the list of pieces, and the voice only says when each one is sung.

| Command | What it does | Cost |
| --- | --- | --- |
| `vp explainer sing <slug> <recording>` | the video's voice, notes, shots, style and singer in one step | free, this computer |
| `vp explainer sing <slug> <recording> --lesson <kind> --piece <id>` | one of the lessons below, from a known piece | free |
| `vp notes pieces` | the known pieces, and what each is for | free |
| `vp notes <recording> [--sa <Hz>] [--out notes.json]` | only the notes and their times | free |
| `vp notes setup` | installs the note reader now (it also installs itself on first use) | free, about 150 MB once |

After `sing`: `vp explainer scenes <slug>`, then `vp explainer build <slug> --draft`.

## What it needs
- **The voice alone, or with a tanpura.** Drums, a violin or a second voice give wrong notes.
- **For the singer in the picture:** one person, face and shoulders, an even background, good light. Sideways or upright.

## Kinds of lesson
| `--lesson` | What the teacher sings | Style |
| --- | --- | --- |
| `music-lesson` (when none is named) | anything | Dusk River (video), Muggu (only sound) |
| `repeat-after-me` | an exercise, line by line. **No gaps needed:** a silent turn as long as the line is put in after each, over a soft tanpura | Old Radio |
| `song-lines` | a song with its words in the list | Palm Leaf |
| `three-speeds` | an even exercise with a tala, at 1, 2 and 4 notes a beat | Lamp Hall |
| `meet-the-raga` | the scale up, the scale down, then any short tune in it | Star Path |
| `fix-the-mistake` | a short line with one note wrong, the same part right, then the whole line | Paper Steps |

`--style` picks another style that can draw the lesson, `--letters te|en|both` the letters. Every style has two scenes:
one for a phrase and one for a note held long (`SONG_STYLES` in `src/notes/lesson.ts`).

## The words of a song
`--lyrics <file>` shows the song's words under the notes, a line at a time (style Dusk River). One row for each phrase sung,
in order: `Telugu | English letters`. Write a repeated line again; `-` is a phrase without words. `sing` lists the phrases
with their times, so run it once without lyrics first. They are kept as the video's `lyrics.txt`.

The tool does not hear words. Take them from the owner or a source, and have someone who knows the song check them. The
words of a modern song belong to their writer: ask before a video with them is published.

## Known pieces
`templates/pieces/<id>.json`, and a channel's own in `<channel>/pieces/` (the same id wins). Notes are written
`S R1 G3:2 P, S'`: the number says which step, `'` or `,` another octave, `:2` two beats. Words go one to a note; `-`
carries the word before. `unchecked` lists what nobody who knows the piece has confirmed: `sing` says so every time.

With a piece the notes on screen are always the written ones, and Sa is found far more surely. Without one, they are read
from the pitch.

**The singer's Sa** is kept in `<channel>/singer.json` the first time it is sure, and tried first in every later video.
`--sa <Hz>` corrects it.

## How it works
1. `cli/notes.py` (SwiftF0, MIT licence) reads pitch and loudness every 16 ms.
2. `src/notes/read.ts` finds the tuning, a tanpura under the voice, Sa and the scale, and cuts the line into notes. It
   keeps slides and oscillations inside the note they belong to.
3. With a piece, `src/notes/follow.ts` instead lays the written notes along the voice: it tries every Sa and every place each
   note could begin, and keeps the cheapest. `src/notes/lessons.ts` names the parts (listen, second speed, going up...), and
   `src/notes/turns.ts` puts in the learner's turns.
4. `src/notes/lesson.ts` cuts shots where phrases end (3 to 11 s) and places the singer: in front when the tune climbs,
   in the round corner when it falls, in a side panel when it stays, close on a held note and at the end.
5. `src/explainer/sing.ts` writes the video's files. `voice/notes.json` is what the scenes draw from.
6. `cli/matte.py` cuts the singer out of their background (MediaPipe, Apache 2.0). With nobody found, they are shown in
   the style's round window or the panel instead.

## When it is wrong
- **It says it is not sure which note is Sa**, or every note is off by the same step: `--again --sa <Hz>`.
- **"This does not sound like ..."**: the recording is another piece. A `CHECK:` line names the moments to listen to, or asks
  whether it is the right piece.
- **A note is missing or extra**: usually a second sound in the recording. Record again, closer to the voice.

## Measured
On 23 Dec 2026, with a computer voice singing 6 known lines (`test/notes.test.ts`): Sa and the scale right in all 6; every
note right in 4; over a tanpura, one of 2 lines had a note missing and the other a note too many. Notes start within
0.25 s.

On 24 Dec 2026, with 5 more lines (one for each new lesson), alone and over a tanpura, 10 readings:

| | Read from the pitch | With a known piece |
| --- | --- | --- |
| Sa right | 7 of 10 | 10 of 10 |
| Lines with every note right | 2 of 10 | 10 of 10, as they are the written ones; 208 of 210 start within 0.16 s |

On 28 Dec 2026, with the first real singer (96 s, voice alone, no piece named): Sa was found on the note every closing phrase
rests on. The shakes first gave 11 places in the octave; when more than seven are heard, the nearest parent scale is now
taken. 166 of 176 notes then sit within a semitone of what was sung. **No musician has checked the names yet**, and two
swaras side by side (Ri and Ga sung flat) are where to look first.

A new lesson: one entry in `LESSONS` (`src/notes/lessons.ts`), a format of the same id, and a template. A new look: one entry in `SONG_STYLES` and its scenes in design-studio (marked `song: true` in the catalogue).
