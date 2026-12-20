# Style: Hand-Drawn

A video in this style is a lesson drawn live: a real hand holds a black felt-tip marker and draws the idea on clean
white paper while the voice explains, letters the labels by hand, and picks up an orange marker only for what matters
right now. It is made from code scenes in the design-studio style library (`sketch-board`); the hand is one fixed
cut-out picture of the style (a hand holding a marker) that every scene reuses, so a video needs no generated images
and skips the look and images steps.

## Essence, and what it is not
- White paper with a real surface: faint fibre and grain, soft light from the upper left, a slight shadow under the hand.
- Thick black marker strokes (9-12 px at 1080p) that wobble a little, bleed softly into the paper and pool ink where
  the pen lands and lifts; lines are drawn in the order a person would draw them, at a sped-up writing pace.
- A real hand rides the pen point of every stroke and every word, lifts between strokes, and leaves the frame up and to
  the right when a drawing is done, so the finished page holds uncovered.
- Hand lettering for every word; one orange marker for the one thing the voice is pointing at.
- It is not Line Art (line-art): that is even, flat off-white lines on a dark ground with monospace labels and no hand;
  here the page is white paper, the line is a wobbling marker, the words are handwritten and a hand makes it all.
- It is not a chalkboard (grey dusty chalk on dark slate) and not a children's doodle (faces on objects, rainbow fills):
  this is how an engineer sketches for a colleague.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → Scenes → Build → Review → Audit → Publish. No look or images
step: the paper, the marker and the hand are the style's own. The Shots step decides, per clause, what the hand draws
and which one thing gets orange.

## The look
- Finish: the paper is a fibre-noise and grain layer over warm white with a soft key light from the upper left and a
  falloff to the lower right; ink runs through a filter that roughens its edge by a few px, adds a 1.6 px bleed and the
  faint streaks of a felt tip, and multiplies onto the paper so crossings darken. The hand is a photographed cut-out
  with a soft drop shadow that grows when it lifts.
- Colour roles (one meaning each):
  - ground (#fbfaf6): the paper.
  - ground2 (#ece8de): the paper's shaded edge and fibre.
  - ink (#1d1d20): the black marker: every drawing, every word, the arrows.
  - mute (#8e8b85): a grey marker for secondary marks only: dashed paths, hatching, hidden parts.
  - accent (#f26a1b) means one thing only: what matters right now (the key part, the outcome, the right answer, the
    number). Nothing else uses it, and it appears once per drawing.
- Text sizes at 1080p (reading text at least 40 px; Caveat runs small, so sizes are large): the big number 300-460 px,
  headings 78-96 px, labels and captions 66-80 px; Telugu and Devanagari use Noto Sans Telugu / Devanagari at the same
  sizes with no letter spacing.
- Hero subject: the real object or process the lesson is about (a light bulb, a motor, the water cycle), drawn by hand
  at 450-650 px tall, a third to a half of the frame.

## Motion
- Camera moves run continuously on an ease-out, never stop-start; no move faster than feel.maxSpeed (0.3 of the frame a
  second). The pen tip is faster by nature (about 1300 px a second while drawing, 30 letters a second): that is the
  medium, a drawing sped up to the voice; at pace 0.5 it halves.
- A key reading holds at least 1.5 s with the hand out of frame.
- Numbers: camera moves at most 0.15 of the frame a second in pans, 0.3 in the one punchline push; a reading holds 1.5-2
  s; the page never sits fully still for more than 4 s (a 2-4% drift keeps it alive); the hand leaves in 0.8 s; shots
  run 4.5-6 s.
- What moves: the pen, the hand, a slow drift of the page. What never moves: a line once drawn (ink does not slide).

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit.
- Framing: the hero drawing sits left of centre at a third to a half of the frame height, labels to its right with
  curved arrows; headings are lettered top-left; nothing within 60 px of the frame edge.
- Transitions: sheet-slide (a fresh sheet slid over), page-pan (along one long sheet, the last arrow running on),
  wipe-clean (the palm wipes the page, leaving a ghost). Never a default fade or dissolve.

## Sound
- Sync: a marker squeak lasts exactly as long as each stroke; a cap click when the orange marker comes in; a dry tap
  on each label's first letter (the catalog hits); a light swish as the hand leaves.
- Mix: the voice on top; music about 16 dB under the voice; about -14 LUFS.
- Silence: 0.4 s of room tone alone before the orange ring of the punchline; only the paper rustle may sound in it.

## Library scenes
Drawn by design-studio (video-core/styles/sketch-board.tsx), never in video-platform. Each scene is a timeline of pen
acts (strokes and written words); the hand's place is read from it, so the hand is always on the pen point. Props:
`title` (the heading, already on the page), `items`, `values`, `label`, `images` ([0] = the hand cut-out; without it a
simple code hand stands in).
- `draw-on` (6 s): a light bulb drawn stroke by stroke, the filament in orange, `items` = two labels with arrows.
- `cause-chain` (6 s): three steps left to right joined by arrows, the outcome in orange; `items` = three captions.
- `compare-columns` (6 s): two columns, an orange tick for the answer and a black cross; `items` = `"Name|line"` x2.
- `number-circle` (5.5 s): a context sketch, `values[0]` written big with `label` as its unit, circled twice in orange.

## Demo film
- A 42 s film on one hero subject: the incandescent light bulb, how it turns electricity into light. It spends every
  signature, in order. Rendered to demo/sketch-board.mp4 by design-studio.
- The look review is scored on its frames; the style stays draft until it is built and the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-5 s | The heading "How a bulb makes light" is hand lettered top-left; the hand pauses beside it | locked, 2% drift | - |
| 2 | 5-11 s | The bulb is drawn: glass, neck, screw base, supports; the filament in orange; "glass bulb" and "filament" labelled | locked, then a 1.5 s push of 15% onto the filament | draw-on |
| 3 | 11-17 s | Current heats the wire, the wire glows, the glow is light: three steps joined by arrows, "light" in orange | pan at 0.12 of the frame a second | cause-chain |
| 4 | 17-23 s | Tungsten or copper for the filament? Copper melts, tungsten holds: orange tick under tungsten | locked | compare-columns |
| 5 | 23-29 s | The filament runs at about 2500 °C: the number written big and circled twice | locked, then a 0.6 s push of 12% as the ring closes | number-circle |
| 6 | 29-36 s | Pull back to the whole page with every drawing on it; the hand adds one orange underline under the answer | 2.5 s pull of 25% | - |
| 7 | 36-42 s | Breath on the finished page; the hand slides a fresh sheet over it for the end card | drift 2%, then sheet-slide | - |

## As a guest scene
Inside another style's video it is the "let me draw it for you" moment: a mechanism or a number explained by hand in
the middle of a photographic or graphic film. It enters with paper-in (the host frame pinned to the paper) or
line-carry (a line of the host frame traced in marker) and leaves with a pull back to the sheet on a desk or a
sheet-slide.

## Hard rules
- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines 8-12 px, never thinner than 6.
- The hero fills at least a quarter of the frame; nothing off screen.
- One accent colour with one meaning: orange marks what matters right now, once per drawing.
- Every line is drawn by the hand on screen, at the pen point; nothing pops on or fades in except the heading already
  on the page.
- The hand never covers a reading during its hold: it leaves the frame before the 1.5 s hold.
- White paper, black and grey marker, one orange; no fills, gradients, shading or clip-art.

## Pitfalls
- The hand covering a reading during its hold: move it out of frame (up-right) before the hold and keep labels left
  of or below the next stroke.
- Orange used for decoration or for two meanings: it marks only what matters now; everything else is black or grey.
- Clip-art lines (perfectly even, no wobble, no ink pools): every stroke drifts off the ruler and pools at both ends.
- Too much drawing for the time: at most 20-30 strokes and 3 short labels in a 4.5-6 s scene, so the page holds 1.5 s.
- A children's doodle (faces, bright fills, rainbow colours): black line, one orange, white paper; draw real things.
