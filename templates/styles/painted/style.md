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
Built: `demo/painted.mp4`, 22.8 s, every library scene in catalog order joined by the style's camera moves, rendered by design-studio ShowcaseStyleDemo on kit 0.22.28. Each scene plays its own sample subject; a film on one real subject comes next.

- 0-5.3 s: slow-push (slow-push): one detail the line names inside a rich picture.
- 5.3-10.7 s: two-pictures (two-pictures): before and after, then and now, two places.
- 10.7-16.3 s: reveal-by-light (reveal-by-light): the hidden thing in a scene, the answer, the one figure that matters.
- 16.3-22.8 s: wide-pan (wide-pan): a chain of events or a journey shown in one wide picture.

## Preview source
`previews/slow-push.mp4`: a 5 s slow push over "View of the Earth seen by the Apollo 17 crew traveling toward the moon"
(NASA, Apollo 17, 7 Dec 1972, image AS17-148-22727, NASA Image and Video Library). NASA imagery is not copyrighted
(public domain in the US). Grain and vignette added as the painted finish.
