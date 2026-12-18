# Style: painted pictures

The platform's default image-led explainer: pick a look (Look step), paint one image per shot (Images step, then the
image board), and the build moves the camera over each picture with the labels and overlays on top. Optional 3D or
comic scenes for some shots, when the channel has a scenes project. Pick it when the story needs what code cannot
draw well: real people and faces, rich materials, a painted world.

## Order
Topic → Facts → Story → Shots → Voice → **Look** → Soundtrack → **Images** (then the image board) → optional 3D →
Build → Review → Audit → Publish.
The look is picked on the opening shot before any other image is painted, so every picture shares one hand. Labels
are placed in Build, after the images exist, on the quietest part of each picture.

## The look
- **Essence.** One painted picture per shot, explored by a slow camera like a canvas on a wall, with only clean
  labels and one accent laid on top. Everything the viewer sees is in the painting; nothing is drawn as code.
- **What it is not.** It is not a moving ink-and-paper print travelled in one unbroken glide (no knife-cut lines, no
  single take, every shot is its own picture), and not a photographic documentary (no photographs passed off as
  paintings, no stock footage). It is also not a slideshow: every shot moves, and every label lands on a word.
- **The picture.** Its colours come from the picked look; the style does not repaint them. Keep one light direction
  and one colour temperature per section so cuts do not jump.
- **Overlays.** Labels sit on a `plate` (#14161a, about 80% opaque, rounded 12 px) in `label` (#f4efe6) text, joined to
  the detail by a `leader` (#d9d2c5) line 8 px wide. `shade` (#0b0c0e) is the dim of reveal-by-light and the edge
  vignette, never above 70% opaque.
- **The accent.** `accent` (#f2b134) is the one accent and means only "this is the thing the line names": the count
  rings, the underline of the key word, the light of reveal-by-light. One accent, one meaning; it never colours a
  label plate or a title.
- **Type, sizes per role at 1080p.** Section titles: Fraunces 96-120 px, set inside the picture's sky or wall. The one
  big number of a shot: Fraunces 110 px. Labels: Inter 44 px, one line, on the plate. Small source notes and dates
  under a label: Inter 40 px. Indic text uses Noto Serif Devanagari / Noto Serif Telugu for titles and Noto Sans
  Devanagari / Noto Sans Telugu for labels, at the same sizes.
- **Framing.** The detail a shot is about fills at least a quarter of the frame height when it is named; labels sit
  in the quietest third of the picture, never on a face.

## Motion
- Slow and even: one move per shot, eased in and out over 3-4 s, at most 0.08 of the frame a second (the punchline's
  0.5 s push is the one exception). Stop zooming at about 140% of the picture, where the brushwork still reads.
- A label lands only after the move settles (0.5 s) and stays for at least 2.5 s. Labels at least 40 px, on a quiet
  part of the picture, one new label per beat.
- No picture sits fully still for more than 4 s; a breath shot drifts 1-2%.
- Dissolves take 0.8 s; a tilt into a section title takes 2.5 s.

## Sound
- **Sync.** A soft air move under each camera move, a small paper tick when each label lands, a swell under each
  dissolve, a low felt hit on the punchline.
- **Mix.** Music (piano, strings, pads) about 12 dB under the voice, rising to about 6 dB under in breath shots. The
  painted place's own ambience sits low under everything. The punchline hit is the loudest moment.
- **Silence.** A 0.4 s music drop-out before the punchline and before a reveal-by-light, so the hit or the light
  arrives in near silence.

## As a guest scene
- For one moment another style cannot draw: a real person, a crowd, a historical scene, a rich place. Run at least 5 s.
- Enter on `frame-dissolve` (the painting appears in a frame on the host's ground and the camera pushes through) or
  `shape-match` (a host shape sits where the same shape is in the painting). Leave the same way in reverse. The
  label plate and accent stay in the guest shot; the host's own type never lands on the painting.

## Hard rules
- On screen: only words and numbers in the shot's line or facts.md; diagrams are overlays, never painted.
- Labels at least 40 px, leaders at least 8 px, one new label per beat, held at least 2.5 s.
- Nothing off screen: labels, leaders and the named detail stay inside the frame's 5% safe area through the whole move.
- One accent, one meaning. No move faster than 0.08 of the frame a second, the punchline excepted.

## Pitfalls
- Wrong science in a generated picture: draw diagrams as overlays instead.
- The same push on every shot: give each section its own camera path.
- Labels on busy parts of the picture: move them to the quietest third, on the plate, with a leader.
- Zooming so far in that the painting turns to mush: stop at about 140%.
- A photograph standing in for a painting (as in the current preview): paint it in the picked look, or give it a
  paint treatment, so the film never mixes the two.
- The same person looking different from shot to shot: reuse one description and reference for every image of them.

## Demo film
A 45 s piece on how a 19th-century lighthouse keeper kept the lamp lit through one night, painted in one look, the
signatures spent in order. Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-5 s | The lighthouse on its rock at dusk, pull out from the lamp room to the whole coast | establish | title in the sky, 2.5 s |
| 5-11 s | Slow push to the keeper winding the clockwork in the lamp room | slow-push | label "clockwork: every 4 hours" |
| 11-18 s | One wide painting of the night: oil carried up the stairs, the wick trimmed, the lens turning | wide-pan | three labels, one per stop |
| 18-25 s | Two paintings side by side: the old open flame and the new lens, same scale, divider | two-pictures | "visible 4 km" vs "visible 30 km" |
| 25-32 s | Storm painting dimmed; drop-out; light grows over a ship's sails far out | reveal-by-light | the ship that saw the light |
| 32-36 s | A 0.5 s push to the lens, low hit | punchline | the range, held 2.5 s |
| 36-45 s | Dawn over the rock, a slow drift, no labels | breath | end |

## Preview source
`previews/slow-push.mp4`: a 5 s slow push over "View of the Earth seen by the Apollo 17 crew traveling toward the moon"
(NASA, Apollo 17, 7 Dec 1972, image AS17-148-22727, NASA Image and Video Library). NASA imagery is not copyrighted
(public domain in the US). Grain and vignette added as the painted finish.
