# Style: Star Path

For a raga: the twelve note places are stars, and only the raga's own notes burn and join into its shape. Every shot is a code scene from the design-studio style library (video-core/styles, style `star-path`), drawn from `voice/notes.json`.

## Essence, and what it is not
- A night sky over a temple town. The twelve places of the octave are small stars; the raga's own notes burn as they are first sung, and the voice, a comet, joins them into the raga's shape.
- It is not a map of the real sky and not a decoration behind a song: the distance between two stars is the distance between two notes.

## Order
Topic → `vp explainer sing <slug> <recording>` (voice, notes and shots in one step) → Scenes → Build → Review → Publish. No facts, script, look, images or soundtrack.

## The look
- Finish: grain, a soft vignette, a band of light across the sky, hills and a small temple at the bottom.
- Text sizes at 1080p: letters 86 px and 140 px while sung, English names 42-54 px, the raga's name 104 px, the line under it 46 px.
- Hero: the path of stars, 1,030 px wide beside a singer.
- Colour roles (one meaning each):
  - ground (#060a22): the night.
  - ground2 (#3a3a78): dusk near the hills.
  - ink (#eef3ff): stars that have been sung and the lines between them.
  - fill (#ffe3a8): the letters of the raga's notes.
  - mute (#a9c0ff): stars that wait.
  - accent (#ffd27a) means one thing only: the note being sung and the voice itself.

## The singer
- The singer is cut out and stands on the right. With only a voice the path takes the middle of the sky.

## Motion
- Stars never move. A star opens in 0.28 s when its note starts; a line between two stars takes 0.28 s to draw. The comet is the voice, with no easing.
- Letters hold for at least 2 s once they have been sung.

## Camera
- 2% closer as the voice comes down again, eased over 1.4 s.
- The whole path from the first frame, every place marked, so what is missing can be seen too.
- Transitions: the finished shape stays on screen from one part to the next; only the line under the name changes; a held note's star opens in 0.4 s over the same sky.

## Sound
- Sync: every picture change starts on the start of its note, within 0.2 s.
- None added; a tanpura in the recording stays as it is.
- Levelled to about -14 LUFS. Silences stay as sung.

## Library scenes
Drawn by design-studio, never in video-platform: raga-shape, one-star. They take only the song; `vp explainer scenes` passes it.

## Demo film
Mohana up, down and in a short tune, sung by a computer voice, with a drawn stand-in for the teacher: 17 s and an end card, made with `vp explainer sing --lesson meet-the-raga`. In demo/star-path.mp4.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-5.6 s | star-path/raga-shape: the stars light as the scale climbs | locked | raga-shape |
| 2 | 5.6-10.2 s | star-path/raga-shape: and back down | push | raga-shape |
| 3 | 10.2-17 s | star-path/raga-shape: a tune walks along the same stars | push | raga-shape |

## Hard rules
- Only what was sung, at the time it was sung.
- Every letter stays inside the frame; names and labels at least 40 px, except under the third speed's letters.
- One accent colour with one meaning.
- Nothing else on screen: no captions, no logo.

## Pitfalls
- A raga whose way up and way down use different notes in a twisted order (vakra): the picture shows the notes, not their order.
- Naming a raga that was not checked: the name is the claim of the video.
- Stars as decoration: every bright star is a note of the raga.
