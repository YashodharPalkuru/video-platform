# Style: Story Scroll

A tale told the way a village storyteller tells it with a painted cloth scroll: a long vertical scroll of stacked
panels, in the Telangana Cheriyal scroll-painting tradition, hangs from a wooden rod in a lamp-lit room; it unrolls one
panel per beat and the camera travels down it. The scroll, its bands, rod, roll and cloth are drawn as code by the
design-studio style library (`story-scroll`); each panel is a generated painting (Images step), with a code-drawn
stand-in panel when no painting is given. The Look step is skipped: the look is fixed by the tradition.

## Essence, and what it is not
- Essence: a long vertical cloth scroll of stacked painted panels (a solid deep red ground, flat bright figures in bold
  black outline with almond eyes, every gap filled with stylised trees and flowers, a floral border band between
  panels) that the storyteller unrolls one panel per beat while the camera travels down the cloth; the words are
  lettered inside the border bands.
- Traits that make one frame read as it: the solid deep red ground; flat figures in heavy black outline with profile
  faces and a full almond eye; no empty red (trees, flowers and birds crowd every gap); the black floral band with red
  teeth and a cream cartouche between panels; the cloth itself (weave, pigment blotches, hanging folds, a rolled end,
  a wooden rod).
- It is not Madhubani (no fine line-filled figures, no white or paper ground, no pen-line borders) and not Kalamkari
  (no dyed earthy browns and indigo on cream, no fine pen outlines). It is not a comic strip (no speech balloons, no
  gutters, panels stack down a cloth, one per episode) and not Indian-themed vector clip-art (every surface has the
  cloth's texture and the painter's uneven hand).

## Order
Topic → Facts → Story → Shots (one shot per episode, each episode one panel) → Voice → Soundtrack → **Images** (one
panel painting per episode, landscape 16:9, painted field in the middle 76% of the height) → Scenes → Build → Review
→ Audit → Publish. The Look step is skipped. Words for the bands (one short line per panel) are written with the shots.

## The look
- Finish: a hand-painted cotton scroll in a dim room. The cloth has a fine weave, low-frequency pigment blotches,
  vertical hanging folds (darker at both edges, light on the ridges), a soft drop shadow on the wall, slightly rippling
  side edges and a rolled bottom end that shows the plain back of the cloth with spiral layers at its ends. Code-drawn
  stand-in panels pass through a slight hand-wobble so their outlines read as brushed, not vector.
- Colour roles (one meaning each):
  - red (#a3221a): the painted ground of every panel and the teeth in the bands; the colour of the scroll itself.
  - room (#1c120d): the dark wall behind the scroll, warmed by a lamp glow at the centre; nothing is placed on it.
  - ink (#161012): every outline (8-10 px), the band base, the panel frames (18 px) and the tag outline.
  - cream (#f2e2bd): lettering in the bands, the band rules and the caption tag's cloth.
  - wood (#7a5534): the rod, its finials and cord, and the plain back of the cloth on the roll.
  - blue (#2e62ad): the skin of gods and kings in the stand-in panels, as the tradition paints them.
  - ochre (#df9b33): crowns, canopies and the skin of everyday people in the stand-ins.
  - leaf (#357a3a): trees, the vine in the bands, grass floors.
  - accent (#ffc531, turmeric) means one thing only: "this is what the teller is telling now": the diamonds beside the
    band in use and the pointer from the caption tag to the named figure. Nothing else uses it.
- Text sizes at 1080p (reading text at least 40 px): the title in the top band 62 px in the scene (about 62 px on
  screen at 100%), chapter titles 46 px in the band at 150% (about 68 px on screen), band captions 54 px at 90% (about
  49 px), the caption tag 50 px, chapter sub lines 28 px at 150% (about 42 px). Latin in Alegreya SC (band titles) and
  Alegreya Sans (tag, subs); Telugu and Hindi in Noto Sans Telugu / Noto Sans Devanagari at the same sizes, never
  letter-spaced.
- Hero subject: the episode's figures in the painted panel (a king receiving a messenger, women carrying water past a
  banyan, two horsemen meeting with swords). A panel is at least a quarter of the frame (about 26% in the travel, 39%
  in the unroll, the whole frame in a focus).

## Motion
- Camera moves run continuously, each one sine-eased curve; no move faster than 0.3 of the frame a second (the glide
  between panels and the unroll both peak at 0.3; the push is a log zoom peaking near 0.3).
- A key reading (a band caption, a title, the tag) holds at least 1.5 s before the next move.
- Numbers: a glide takes 3.1 s per panel; an unroll 2.9 s; a push 3.2 s to 200% at most; a band paints on in 1.5 s; the
  tag rises in 0.45 s and the pointer reaches in 0.4 s; shots run 4.5-6 s; the frame never sits still (the cloth sways
  about 0.1 degree and drifts 2%).
- What moves: the camera, the roll, the band painting on, the tag and the pointer. What never moves: the painted
  figures (a scroll does not animate its figures) and the words once they have landed.

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit.
- Framing: the scroll is always centred; the cloth's 1240-unit width fills 58-75% of the frame width, a lamp-lit wall
  either side. A panel's band caption is always on screen while its panel is the subject. The caption tag sits in the
  lower-left 120 px in from the edges; nothing important within 5% of the frame edge.
- Transitions: `unroll` (the roll descends to reveal the next panel), `band-wipe` (glide past a full-frame band and cut
  under it), `roll-up` (the cloth winds back toward the rod to leave). Never a default fade or dissolve.

## Sound
- Sync: a cloth rustle and a rod creak start with each unroll; a finger-cymbal tick on each band title painting on and
  on the caption tag; the diamonds light on the word that names the episode; one dholak stroke on the punchline push.
- Mix: the voice on top; the storyteller's ensemble (dholak, harmonium drone, tambura, finger cymbals) about 14 dB
  under the voice, 8 dB under in breath shots; lamp-lit room ambience very low; about -14 LUFS.
- Silence: 0.5 s of near silence before the punchline stroke, with only the harmonium drone left under it.

## Library scenes
Drawn by design-studio (video-core/styles `story-scroll`), never in video-platform. Panels come in through `images`
(landscape 16:9 paintings, in story order; the scenes crop the top and bottom 12% so a painting's own border bands do
not double the scroll's); without them each panel is a code-drawn stand-in in the same manner (court, village,
battle).
- `story-scroll/unroll` (5.5 s): `title` in the top band, `sub` in the band under the first panel, `images[0]` the
  first panel. Recipe: style.json signature `unroll`.
- `story-scroll/scroll-travel` (6 s): `items` are the band captions above each panel (3), `images[0..2]` the panels;
  the glide goes from the first panel to the second, the third peeks in. Recipe: signature `scroll-travel`.
- `story-scroll/panel-focus` (5.5 s): `title` (band above the panel), `label` (caption tag), `values` = [focus x, focus
  y, pointer x, pointer y] as shares of the panel, `images[0]` the panel. Recipe: signature `panel-focus`.
- `story-scroll/border-title` (4.5 s): `title` and `sub` lettered in the band between `images[1]` (above) and
  `images[2]` (below). Recipe: signature `border-title`.

## Demo film
- A 44 s film on one hero tale: a king of Warangal receives a messenger, the village hears the news, the king rides
  out to the battle at the river. Painted panels: the court, the village, the battle. It spends every signature, in
  order. Rendered to demo/story-scroll.mp4 by design-studio.
- The look review is scored on its frames; the style stays draft until it is built and the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-5.5 s | The rolled scroll on its rod in the lamp-lit room unrolls to the court panel; title "The King and the Messenger" in the top band | pull 130% to 100% with the roll, 2.9 s, peak 0.3 | unroll |
| 2 | 5.5-11 s | Push into the king and the messenger; tag "The messenger brings word", pointer to the letter | push to 200% over 3.2 s | panel-focus |
| 3 | 11-17 s | Glide down from the court to the village panel; band "Meanwhile, in the village" lights | tilt down one panel, 3.1 s, peak 0.3 | scroll-travel |
| 4 | 17-22 s | Hold on the village: the women with water pots under the banyan, the ploughman with his bullocks | drift 2%, held 5 s | - (breath) |
| 5 | 22-26.5 s | The band between village and battle paints on: "Chapter Two: The Battle" | slow drift at 150%, 4.5 s | border-title |
| 6 | 26.5-32 s | Glide down into the battle panel; band "The battle at the river" lights | tilt down one panel, 3.1 s | scroll-travel |
| 7 | 32-37.5 s | Push to the two horsemen meeting; tag "The two kings meet"; one dholak stroke | push to 200%, 3.2 s | panel-focus |
| 8 | 37.5-44 s | Pull back to the whole battle panel, then the roll winds up toward the rod | pull 200% to 90%, 3 s; roll-up 2 s | - (roll-up) |

## As a guest scene
For one episode of a tale inside another style's video (a legend in a history explainer, a 'meanwhile' in a folk
story), at least 5 s. Enter on `unroll-in` (the host darkens to the lamp-lit wall where the rod hangs and the scroll
unrolls) or `band-cut` (a full-frame band glides up to the panel); leave by `roll-up` or by gliding into the next band
and cutting on it. The guest keeps its own bands, accent and fonts; the host's type never lands on the cloth.

## Hard rules
- Labels and on-screen text at least 40 px on screen (credits may be smaller); meaningful lines 8-12 px (outlines 8-10
  px in panel units at 100%, panel frames 18 px), never thinner than 6; the weave and blotches are texture.
- The hero panel fills at least a quarter of the frame; nothing off screen; the band caption of the panel in view is
  always on screen.
- One accent colour with one meaning: turmeric = what the teller is telling now (band diamonds, pointer).
- Words live only in the border bands and on the caption tag: never painted on the figures or the red ground.
- Every panel painting has a solid deep red ground, flat bright figures in bold black outline and no empty red.
- No move faster than 0.3 of the frame a second; a reading holds at least 1.5 s; the painted figures never animate.
- The tradition (Cheriyal) may be named; no living painter, workshop or outside style source is ever named.

## Pitfalls
- Panels that drift into clip-art or another folk tradition (fine line-filled figures, white ground): put "solid deep
  red ground, flat bright figures in bold black outline, almond eyes, every gap filled with trees and flowers" in every
  panel prompt and reject panels without it.
- A painting with its own border bands doubling the scroll's band: keep the painted field in the middle 76% of the
  height; the scene crops 12% top and bottom.
- Words painted on the figures or the ground: words go only in the bands and on the tag.
- Band text too long to fit: one short line per band, about 28 letters at most (sub lines about 40).
- Gliding past panels too fast to read: one glide per beat (3.1 s), then a 1.5 s hold; never two glides back to back.
- Pushing so far that the painting turns soft: stop at 200%.
