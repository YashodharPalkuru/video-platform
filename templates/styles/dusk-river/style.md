# Style: Dusk River

For a singing lesson or a song with the singer in the picture. The voice draws a line of light over a temple tank at dusk, and each note's letter stands on it as it is sung. Every shot is a code scene from the design-studio style library (video-core/styles, style `dusk-river`), drawn from the notes in `voice/notes.json`.

## Essence, and what it is not
- one line of warm light: the pitch of the voice, measured, never drawn by hand.
- the letter of each note on the line, Telugu with English under it.
- a still place (temple, palms, sun) with moving water, lamps and rings.
- It is not Muggu (a floor drawing seen from above, for a voice with nobody on screen) and not a map or a story world: nothing happens here except the song.

## Order
Topic → `vp explainer sing <slug> <recording>` (voice, notes, shots and the singer's places in one step) → Scenes → Build → Review → Publish. No facts, script, look, images or soundtrack.

## The look
- Finish: light grain and a soft vignette over the painted scene; no camera drift, because the singer stands in it.
- Colour roles (one meaning each):
  - ground (#171038): the night end of the sky.
  - ground2 (#b23f5c): the dusk band behind the notes.
  - ink (#fffaf0): the letter of the note being sung.
  - mute (#3a1846): the temple and the palms.
  - fill (#ffc078): the horizon and its light on the water.
  - accent (#ffb040) means one thing only: the voice, now. The line, the glow and the rings are the only things in it.
- Text sizes at 1080p: the note being sung 176 px, notes already sung 112 px, coming notes 92 px, English under them 40-46 px; a held note 470 px with 84 px English.
- Hero: the singer, cut out of their own background, and the line behind them.

## Motion
- The line runs at one even speed for the whole song, between 250 and 430 px a second, faster when the notes are short.
- A letter pops up in 0.3 s when its note starts, then stays readable for at least 1.5 s.
- The water and the lamps move with the loudness of the voice. The temple, the sky and the palms never move.

## Camera
- Locked in every shot; the line does the moving. The held scene pushes in by 2% over 4 s.
- Framing: the waterline sits 71% down the frame, the notes above it, the singer on the right.
- Between shots the singer glides to their next place in 0.6 s while the line runs on.

## Sound
- Sync: every letter lands on the start of its note, within 0.2 s.
- The recording is the only sound, levelled to about -14 LUFS. Silences stay as sung.

## Library scenes
Drawn by design-studio, never in video-platform: river-line, held-note. Both take only the song; `vp explainer scenes` passes it.

## Demo film
A swara line up and down, sung by a computer voice with a drawn singer: 27 s and an end card, made with `vp explainer sing` from a plain room recording. In demo/dusk-river.mp4. The singer was cut out with a hand-made matte, because the cut-out tool only finds real people.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-5 s | dusk-river/river-line: the voice climbs, the singer in front | locked | river-line |
| 2 | 5-11 s | dusk-river/river-line: it comes down, the singer in the round corner | locked | river-line |
| 3 | 11-18.4 s | dusk-river/river-line: up to the high Sa, the singer in front | locked | river-line |
| 4 | 18.4-23.8 s | dusk-river/river-line: down again, the singer in the side panel | locked | river-line |
| 5 | 23.3-27 s | dusk-river/held-note: the last Sa, the singer close | push 2% | held-note |

## Hard rules
- Only the notes that were heard, at the time they were heard.
- Nothing off screen: every letter stays inside the frame while it is sung.
- Labels at least 40 px; the line at least 6 px.
- One accent colour with one meaning: the voice.
- Nothing else on screen: no titles over the line, no captions, no logo.

## Pitfalls
- Notes that were not sung: fix the reading (Sa, the recording), never the picture.
- The singer over the letters: keep them in the places the lesson gives.
- Extra music under it: record the voice alone or with a tanpura.
