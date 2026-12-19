# Style: Circuit Flow (circuit-flow)

The subject is redrawn as a printed circuit board seen from straight above, written as Remotion code. Places are
pads, routes are copper traces, words are white silkscreen, and whatever moves through the system (power, data,
water, goods) is light travelling along the copper. The way the light moves is the explanation. The camera rides
that light and passes between the scale of a whole map and the scale of one component without changing medium. No
generated images, so the Look and Images steps are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Before drawing, list in facts.md what each station, route and flow stands for: the board only holds real things.

## Scenes, act by act
1. Give every shot `"scene": "circuit-flow-<shot id>"` in shots.json.
2. Design the board once in `scenes/src/<slug>-board.tsx`: outline, traces (point lists routed at 0/45/90 degrees),
   pads, vias, clearances (rivers, gaps), labels with positions. Nested boards are separate boards drawn into a
   footprint, each in its own units.
3. One file per act (`scenes/src/<slug>-a1.tsx`) exporting `SCENES` with `'circuit-flow-<shot id>'` keys, imported in
   `scenes/src/episodes.ts`.
4. Three stills first (whole board, a macro on a lit pad, a ride mid-trace), then the first act only, owner pick on
   step "scenes", then the rest.

## Code
- Until this style's kit lands, keep the board drawing (pour with clearances, trace with rim, pad, via, silk text,
  light layer) in the channel's `scenes/src/<slug>-board.tsx`.
- One camera function: board point → screen point, with centre, zoom and a small roll. Everything goes through it.
- Each frame is a function of time only; beats come from the voice's word times (`useWhen` pattern from
  `templates/styles/comic/kit/time.tsx`).
- Small details (vias, rims, micro text) fade out before they get tiny, so zooms never shimmer.

## The look
- Colours: energy (#ffbe55) is the accent: current flowing now, and nothing else glows that colour.
- It is not a sci-fi motherboard wallpaper (no random glowing lines, no perspective tilt) and not a schematic (no
  symbols on white): a real, dense board from straight above, where only the explained path lights.
- Type at 1080p: titles 64-66 px, part names in silk 58 px (100 px in the wide shot), meters 46 px, pin and bus names
  20-24 px (texture, never read aloud).
- Layers bottom up: dark laminate; green copper pour with a clearance cut around everything; traces with a lighter
  rim; gold pads and vias; off-white silkscreen; light on top with a soft bloom.
- The board stays green for the whole video. Gold for metal, one off-white for all silk.
- Light is the only saturated colour, and each colour is one kind of flow: amber for energy, cyan for a second flow
  (data, water, goods). Red only for a fault, at most once.
- How flows look: alternating current as short dashes rocking back and forth; one-way flow as a lit stream behind a
  moving head with a slow fade behind it; a step-down as a thinner trace with smaller dashes; a liquid or goods as
  parallel streamlines at different speeds.
- Pads flash when the light arrives, then glow steadily. A component conducts by its symbol lighting from inside.
- Fill the board with real texture: stitching vias, via fences along clearances, faint mask mottling.

## Motion rules
- The board never moves: only the camera and the light.
- Silk text appears only by plotting stroke by stroke and stays on the board.
- Transitions are motion into motion or matched symbols; no fades, wipes or page turns.
- Hold on a hole before plunging into it (at least 0.6 s), or the plunge reads as a black frame.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md. The board prints key words and values, never
  whole sentences.
- One meaning per light colour for the whole video.
- Text ≥ 40 px; a label must be fully in frame for its whole reading time, including during rides. Nothing in the
  vignette edges or the subtitle band.
- Telugu and Hindi labels are set in Noto Sans Telugu / Noto Sans Devanagari in a single weight close to the trace
  width, off-white like the silk. Check conjuncts in a still. Latin labels may be set in capitals in the display face.
- Maps of India follow India's official boundaries; draw nothing contested at all rather than a foreign version.
- For kids channels keep the flows few (one or two) and the stations named with everyday words.

## As a guest scene
Use it inside another style's video to show where power or data goes inside a device. It comes in by pushing into a
board or chip in the host frame until its copper fills the frame, rides one path for 5-10 s, and leaves by pulling
back out through the footprint into the host's next shot.

## Pitfalls
- Decorative routing: viewers ask what each trace is. Draw only real routes.
- A board edge appearing by accident in a close shot: keep the view well inside the outline unless the whole board is
  the subject.
- Over-bright bloom on wide traces.
- A zoom across many scales in one coordinate system loses precision: nest boards instead.

## Kit
Kit: coming (templates/styles/circuit-flow/kit/).

## Demo film

Power from the grid to the chip, 24 s, one glowing board throughout. Rendered with sound under demo/circuit-flow.mp4 (built from the kit's ShowcaseStyleDemo story).

- 0-4.8 s: map-board: the grid as a board, towns as test pads, the river milled through the copper
- 4.8-9.2 s: pulse-path: trace-flow pulses data along the traces into the chip
- 9.2-14.3 s: power-path: wall to chip through fuse, rectifier, smoothing and regulator, volts falling at each part
- 14.3-18.9 s: timestamp-tags: the signal leaves the sensor at 0.0 ns and reaches the chip at 2.4 ns over 36 cm
- 18.9-23.9 s: nested-boards: chip-zoom pushes into the package, the board inside the board, five pins labelled
