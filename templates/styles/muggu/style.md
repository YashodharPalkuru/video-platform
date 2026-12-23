# Style: Muggu

For a singing lesson or a song when there is only a voice. Each note sung draws one petal of a rice-flour muggu on red earth, with its letter, until the phrase is a full pattern. Every shot is a code scene from the design-studio style library (video-core/styles, style `muggu`), drawn from the notes in `voice/notes.json`.

## Essence, and what it is not
- a floor drawing seen straight from above, in white rice flour with coloured powder.
- one petal for each note; it takes as long to draw as the note takes to sing.
- the letters stay inside the petals, so the finished pattern is the phrase, written down.
- It is not Dusk River (a place seen from the side, made to have the singer stand in it) and not a decoration behind words: the drawing is the song.

## Order
Topic → `vp explainer sing <slug> <recording>` (voice, notes and shots in one step) → Scenes → Build → Review → Publish. No facts, script, look, images or soundtrack.

## The look
- Finish: grain and a warm vignette over the earth, four clay lamps in the corners.
- Colour roles (one meaning each):
  - ground (#7d3220): the red earth.
  - ground2 (#3a0f0a): the dark at the edges, beyond the lamps.
  - ink (#fff7e6): the rice flour and the letters.
  - fill (#f2b632): the first of the four powder colours, with red, green and pink after it.
  - mute (#2f9e8f): the green powder, the quiet one between the warm ones.
  - accent (#ffd890) means one thing only: the hand that is drawing now, and so the note being sung.
- Text sizes at 1080p: the note being sung 165 px in the middle with 46 px English, letters in the petals up to 80 px, a held note 250 px.
- Hero: the pattern itself, 960 px high.

## Motion
- A petal takes as long as its note. Its colour fills in the last 30% of the note.
- A letter pops up in 0.35 s, then holds until the phrase ends, at least 1.5 s.
- The view starts 18% closer and eases back over the phrase. The earth never moves.

## Camera
- One slow pull for each phrase; locked on the finished pattern. A held note swells by 2.5% with the voice.
- Framing: the pattern in the middle, lamps in the four corners.
- Transitions: a clean floor for each phrase, cut in the breath between two phrases.

## Sound
- Sync: every petal starts on the start of its note, within 0.2 s.
- The recording is the only sound, levelled to about -14 LUFS. Silences stay as sung.

## Library scenes
Drawn by design-studio, never in video-platform: petals, bloom. Both take only the song; `vp explainer scenes` passes it.

## Demo film
A pentatonic line sung by a computer voice, only the sound: 12 s and an end card, made with `vp explainer sing`. In demo/muggu.mp4.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-5.7 s | muggu/petals: twelve quick notes, two rings | pull | petals |
| 2 | 5.7-11.7 s | muggu/petals: eight notes, one ring, and the border closes | pull | petals |

## Hard rules
- Only the notes that were heard, at the time they were heard.
- Nothing off screen: every letter stays inside the frame while it is sung.
- Labels at least 40 px; lines of flour at least 6 px.
- One accent colour with one meaning: the note now.
- Nothing else on screen: no titles, no captions, no logo.

## Pitfalls
- Very long phrases: let the lesson cut them at 11 s.
- Clean vector lines: keep the grain of the flour.
- A singer on screen over the pattern: use Dusk River.
