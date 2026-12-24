# Style: Lamp Hall

For exercises on a tala: brass lamps are the beats, and the notes sung on each beat stand under its lamp. Every shot is a code scene from the design-studio style library (video-core/styles, style `lamp-hall`), drawn from `voice/notes.json`.

## Essence, and what it is not
- Brass oil lamps hang in an arc in a dark temple hall, one for each beat of the tala. The beat walks from lamp to lamp; the notes sung on it stand under its lamp, so the second and third speeds are seen as more letters under the same lamps.
- It is not a metronome (no numbers, no ticking) and not decoration: every lamp is one beat of the tala.

## Order
Topic → `vp explainer sing <slug> <recording>` (voice, notes and shots in one step) → Scenes → Build → Review → Publish. No facts, script, look, images or soundtrack.

## The look
- Finish: grain, a deep vignette, warm light only from the lamps.
- Text sizes at 1080p: letters 150, 98 or 66 px, English names 44 or 36 px, the hand action 40 px, the speed 66 px.
- Hero: the arc of lamps, 1,570 px wide.
- Colour roles (one meaning each):
  - ground (#1a0d0d): the dark hall.
  - ground2 (#4a2620): its pillars and floor.
  - ink (#fffdf2): the note being sung.
  - fill (#ffdf9e): notes already sung on this beat.
  - mute (#8d6424): brass and cords.
  - accent (#ff9a3c) means one thing only: the beat now: its flame, its glow and the name of the hand action.

## The singer
- The singer is cut out and stands in the middle under the arc, smaller than in other styles, so the lamps stay free. With only a voice the hall is empty.

## Motion
- The pulse is even, so the light changes on the beat and never between beats. Letters pop in 0.15 s: at the third speed four of them share a beat.
- Letters hold for at least 1 s once they have been sung.

## Camera
- The lamps hold still and the light walks one lamp a beat, so the pulse is the only movement.
- The whole arc of lamps from the first frame, unlit, so the beats are seen before they start.
- Transitions: the next speed starts with only its first lamp lit; the name of the speed changes on the plate on the first beat.

## Sound
- Sync: every picture change starts on the start of its note, within 0.2 s.
- None added: a click would hide whether the singer keeps the beat.
- Levelled to about -14 LUFS. Silences stay as sung.

## Library scenes
Drawn by design-studio, never in video-platform: beat-lamps, all-lit. They take only the song; `vp explainer scenes` passes it.

## Demo film
Sarali 1 in three speeds sung by a computer voice, with a drawn stand-in for the teacher: 22 s and an end card, made with `vp explainer sing --lesson three-speeds`. In demo/lamp-hall.mp4.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-7.1 s | lamp-hall/beat-lamps: one note under each lamp | locked | beat-lamps |
| 2 | 7.1-13.4 s | lamp-hall/beat-lamps: two under each | locked | beat-lamps |
| 3 | 13.4-22 s | lamp-hall/beat-lamps: four under each, on the same beat | locked | beat-lamps |

## Hard rules
- Only what was sung, at the time it was sung.
- Every letter stays inside the frame; names and labels at least 40 px, except under the third speed's letters.
- One accent colour with one meaning.
- Nothing else on screen: no captions, no logo.

## Pitfalls
- A song without a steady beat: the lamps would lie; use Star Path or Palm Leaf.
- More than 4 notes on a beat: the letters get smaller than 40 px.
- A wrong tala: the hand actions are taken from it, so check it with the teacher.
