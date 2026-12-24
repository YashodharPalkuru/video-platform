# Style: Old Radio

For practice: an old valve radio whose needle follows the voice over the notes on its dial. It turns green when it is the learner's turn to sing. Every shot is a code scene from the design-studio style library (video-core/styles, style `old-radio`), drawn from `voice/notes.json`.

## Essence, and what it is not
- An old wooden radio fills the frame. The voice moves the red needle along a lit dial that carries the notes; the singer sits in the round speaker; the phrase is on an enamel plate; on the learner's turn the plate and the needle turn green.
- It is not a music player on a screen (no buttons, no waveform) and not a karaoke line: the dial shows how far apart the notes are.

## Order
Topic → `vp explainer sing <slug> <recording>` (voice, notes and shots in one step) → Scenes → Build → Review → Publish. No facts, script, look, images or soundtrack.

## The look
- Finish: grain and a warm vignette over a wooden cabinet, a lit glass dial and brass.
- Text sizes at 1080p: notes on the dial 78 px, on the plate 140 px and 185 px while sung, their English names 46 px, whose turn it is 72 px.
- Hero: the dial, 1,620 px wide.
- Colour roles (one meaning each):
  - ground (#17211f): the dark room behind the radio.
  - ground2 (#6b3216): the wood of the cabinet.
  - ink (#4a1d0c): notes that have been sung, on the plate.
  - fill (#f6c670): the lit dial.
  - mute (#5a2a10): the scale and the notes at rest.
  - accent (#d0200f) means one thing only: the voice now: the needle and the note being sung (green in its place on the learner's turn).

## The singer
- The singer sits in the round speaker, 430 px wide, on the left. With only a voice the speaker cloth is seen and rings leave it as they sing.

## Motion
- The needle is the voice: it moves only when the voice does. Letters pop in 0.25 s and then stand still. The radio itself moves at most 5%, once a turn.
- Letters hold for at least 1.5 s once they have been sung.

## Camera
- The dial holds still and only the needle moves, by as much as the voice moves, so a step in pitch is a distance.
- The radio 5% closer while the teacher sings, so her phrase is the thing to listen to.
- Transitions: the plate, the needle and the ring change to green in one frame as the learner's turn starts; the next phrase starts on an empty plate, in the rest before it.

## Sound
- Sync: every picture change starts on the start of its note, within 0.2 s.
- A soft tanpura at the singer's Sa runs under the learner's turns, made by the platform; nothing else is added.
- Levelled to about -14 LUFS. Silences stay as sung.

## Library scenes
Drawn by design-studio, never in video-platform: dial, tuned-in. They take only the song; `vp explainer scenes` passes it.

## Demo film
Two lines of a scale sung by a computer voice, with a drawn stand-in for the teacher: 15 s and an end card, made with `vp explainer sing --lesson repeat-after-me`. In demo/old-radio.mp4.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-7.2 s | old-radio/dial: four notes, then the same four with the ring counting the learner's turn | locked | dial |
| 2 | 7.2-14.6 s | old-radio/dial: the upper four, and the turn after them | locked | dial |

## Hard rules
- Only what was sung, at the time it was sung.
- Every letter stays inside the frame; names and labels at least 40 px, except under the third speed's letters.
- One accent colour with one meaning.
- Nothing else on screen: no captions, no logo.

## Pitfalls
- Phrases of more than 8 notes: the plate shows them in rows, but a learner cannot hold that many; choose shorter phrases.
- Text beside the radio: everything is said on the plate and in the line under it.
- A tala: this style does not show beats; use Lamp Hall.
