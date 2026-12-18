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
- **Essence.** A mechanism explained as a clean drawing: thick, even off-white lines on a near-black ground, parts
  named in monospace, and one colour that always means the thing the story follows.
- **What it is not.** It is not a technical blueprint (no grid paper, no hairline construction lines, no hidden-line
  dashes everywhere, no title block) and not a glowing hologram display (no glow, no bloom, no scan lines, no
  wireframe spin). It is also not a whiteboard doodle: lines are even and machine-straight, never wobbly.
- **Ground.** `ground` (#111111), flat, edge to edge. `ground2` (#1c1c1c) only for a panel that groups parts (a box
  around a subsystem), never as a gradient.
- **Ink.** `ink` (#f2f2ee) is every line that carries meaning: 8-12 px at 1080p, round caps, even width. Hidden or
  secondary parts and leaders in `mute` (#8c8c88), 6 px. Nothing that matters is under 6 px.
- **Fill.** `fill` (#2b2b2b) only to make a shape read as solid (a casing, a wall). No shading, glows or textures.
- **The accent.** `accent` (#ff5438, a per-channel token: replace it with the channel's own) is the subject the story
  follows ("you", the message, the parcel) and nothing else, in every shot: one accent, one meaning. It is never a
  highlight, an arrow colour or decoration.
- **Type, sizes per role at 1080p.** The one big number of a shot: Space Grotesk 120-150 px, in a fixed slot beside
  the object. Section label: Space Grotesk 64 px, top-centre. Part labels: Space Mono capitals 40-45 px, beside the
  object with a leader, never over it. Units and the second unit system: Space Mono 40 px under the number. Indic text
  uses Noto Sans Devanagari / Noto Sans Telugu at the same sizes.
- **Framing.** The subject in the middle, a quarter to 40% of the frame height in close shots. Keep the outer 5% at
  the sides and 7% at top and bottom clear. A keyword sits top-centre or right beside its object, never in a corner.

## Motion
- One change per spoken clause, landing on its word. Never two moves at once.
- Lines draw from one end at a steady rate (about a frame width every 1.5 s); a label and its leader draw in 0.4 s,
  0.3 s after the part settles; counters roll for 1 s and land.
- The camera is calm and even: in-out easing, at most 0.12 of the frame a second; a push or pull is one eased move of
  1.5-3 s, and the subject never leaves the frame.
- Every reading, count or label stays still for at least 1.5 s before anything replaces it; the frame may sit fully
  still for at most 4 s (a breath drifts 1-2% instead).
- A lone object sits centred; when a partner arrives both reflow in 0.8 s. Never hold a half-empty frame waiting for
  the next element.

## Sound
- **Sync.** A pen scratch exactly as long as each line draws; a dry tick when each label lands; one click per counted
  item; a low muted thump when the accent lands and on the punchline.
- **Mix.** Voice leads: music (felt piano, synth pulse, sub bass) about 14 dB under it. The punchline thump is the
  loudest moment of the video; drawing sounds stay well under the voice.
- **Silence.** Room tone only for 0.5 s before the punchline, so the thump lands in silence; a breath shot keeps only
  the pulse.

## As a guest scene
- Good for one mechanism inside a video in another style: how a part works, a path through a system.
- Enter on `line-match` (a host line or circle becomes the first line) or `screen-trace` (inside a host screen).
  Exit with `draw-off`, leaving the accent mark where the next host shot needs it.

## Hard rules
- On screen: only words and numbers in the shot's line or the video's facts.md.
- One accent, one meaning per video. Lines that matter at least 8 px, nothing under 6 px. Labels at least 40 px.
- No text over the subject; nothing off screen (labels, leaders and the subject stay inside the safe margins); no
  gradients or glows.

## Pitfalls
- A wobbly, hand-drawn line creeps in from a drawing helper: draw with straight segments and true arcs only.
- Leaders crossing each other or the object: route each leader to the nearest clear side; move the label, not the part.
- Too many parts named at once: at most 5 labels on screen; draw off the old ones before naming more.
- The accent dot hidden behind a line it travels along: draw the dot on top, 1.5 times the line width.
- A long number that will not fit the counter slot: size the slot for the final value before the roll starts.

## Demo film
A 40 s piece on how a letter travels through the post (a real process), the signatures spent in order. Render under
`demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-6 s | A post box draws itself outline first, then its slot, door and collection plate, each on its word | draw-on | three part labels, held 2 s |
| 6-9 s | Even pull to the whole system: box, van, sorting centre, van, door | context | section label top-centre |
| 9-19 s | The accent dot (the letter) travels the path, stopping at each of 5 stages for 1.5 s | you-dot | each stage's label on its word |
| 19-26 s | A first-class and a second-class route drawn side by side, reflowed to a pair; a dimension line of days | pair-compare | "1 day" vs "3 days", held 2.5 s |
| 26-32 s | Counter beside the sorting centre rolls to the letters it handles per hour | counter-land | the sourced number with the accent underline |
| 32-36 s | Room tone, then a 0.4 s push onto the dot at the door, thump | punchline | the letter arrives, held 2 s |
| 36-40 s | Drift over the finished drawing, no new lines | breath | end |
