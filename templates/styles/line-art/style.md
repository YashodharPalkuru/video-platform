# Style: Line Art

Every shot is a flat drawing made of thick, even lines on a dark ground, written as Remotion code and timed to the
voice. Objects are drawn, never photographed or painted, so the Look and Images steps are skipped. The look is quiet
on purpose: the drawing carries the explanation, the camera only helps the eye.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Scenes come after the voice: every line, label and count lands on a spoken word.

## Scenes
Drawing code lives in the design-studio video kit, never in this repo. Until the kit has this style's scenes, a shot
in Line Art cannot be rendered from the library: ask design-studio for them first (list below).

### Scenes to request from design-studio
1. `draw-on`: an object outline drawn from one end at an even rate, then its parts one by one, each with a label and
   leader that draw after the part settles. Props: the parts (path data or simple shapes), their labels, word times.
2. `you-dot`: an accent dot moving along a drawn path through 3-6 labelled stages, stopping at each for at least the
   hold. Props: path, stages, labels, word times.
3. `pair-compare`: one object centred, a second arriving with an eased reflow to an even pair, a dimension line and
   its reading. Props: the two objects, the reading and unit(s).
4. `counter-land`: a monospace counter in a fixed slot rolling to a sourced value, with the accent underline. Props:
   value, unit(s), label.
5. `line-carry` and `draw-off` transitions as entry/exit wrappers, and the shared pieces: ground, line, label with
   leader, counter, accent dot, and a camera helper that keeps the feel's speed and hold.

When they land: set `library` in style.json (`{"style": "<kit id>", "scenes": [...]}`) and render a 5 s preview of
`draw-on` into `previews/`.

## The look
- Ground: near-black (`ground`), flat. An optional very faint second tone (`ground2`) for a panel, never a gradient.
- Lines: off-white (`ink`), even width, round caps. Lines that carry meaning are 8-12 px at 1080p; nothing that
  matters is under 6 px. Hidden or secondary parts in `mute`.
- Fills: flat `fill` only, to make a shape read as solid. No shading, glows or textures.
- Labels: Space Mono capitals, 40-45 px at 1080p, beside the object with a leader line, never over it. Numbers in
  Space Grotesk. Noto Sans Devanagari / Noto Sans Telugu for Indic text at the same sizes. Both unit systems when a
  measurement matters.
- One accent colour (`accent`, a per-channel token: replace it with the channel's own). It marks the subject the story
  follows ("you", the message, the parcel) and nothing else, in every shot of the video.
- Framing: the subject in the middle of the frame, at least a quarter of the frame height in close shots and no more
  than about 40%. Keep the outer 5% at the sides and 7% at top and bottom clear. A keyword sits top-centre or right
  beside its object, never in a corner.

## Motion
- One change per spoken clause, landing on its word. Never two moves at once.
- Lines draw from one end at a steady rate; labels draw with their leaders; counters roll and land.
- The camera is calm and even (feel: in-out, at most 0.12 of the frame a second). A push or pull is one eased move;
  the subject never leaves the frame.
- Every reading, count or label stays still for at least `feel.hold` seconds before anything replaces it.
- A lone object sits centred; when a partner arrives both reflow with an eased move. Never hold a half-empty frame
  waiting for the next element.

## As a guest scene
- Good for one mechanism inside a video in another style: how a part works, a path through a system.
- Enter on `line-match` (a host line or circle becomes the first line) or `screen-trace` (inside a host screen).
  Exit with `draw-off`, leaving the accent mark where the next host shot needs it.

## Hard rules
- On screen: only words and numbers in the shot's line or the video's facts.md.
- One accent meaning per video. Lines that matter ≥ 8 px, nothing under 6 px. Labels 40-45 px.
- No text over the subject; nothing off screen; no gradients or glows.
