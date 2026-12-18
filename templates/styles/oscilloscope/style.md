# Style: Signal Scope

Every shot is a phosphor scope screen drawn as code: thin glowing green lines on near-black, a dotted grid, monospace
readouts and formulas, and every number on screen computed from the same values that draw the trace. The screen is a
window onto a mathematical world bigger than the frame; zooming is turning the scope's knobs (the grid refines and the
per-division readouts change). Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Scenes, act by act
1. Give every shot `"scene": "oscilloscope-<shot id>"` (as a guest: `"style": "oscilloscope"` with an `"intent"`).
2. Write the maths first as plain functions of time (the series, the signal, the measured values); the picture, the
   readouts and the sound all read from these.
3. Write one file per act in `scenes/src/` exporting `SCENES`, imported in `scenes/src/episodes.ts`.
4. Three stills first (power-on grid with a trace, a knob zoom with readouts, two cursors measuring), then act one for
   the owner's pick, then the rest.

## Sources and facts
- The maths must be real: an epicycle chain is the actual series, a readout is the value at the drawn point. Freeze any
  frame and it checks out.
- Physical constants, real signals (a recorded sound, a radio band) and claims about them go in `facts.md` with a
  source; recorded audio only if public domain or CC BY with credit.

## Code
- Lines have a constant width in screen pixels (about 3-6 px at 1080p) so they stay a beam at any zoom.
- Draw light in layers (trace, grid and text, white-hot cores, the measuring channel) and add glow per layer: traces
  glow strongly, text faintly so it stays crisp.
- Afterglow is drawn as a few fading earlier instants of the moving parts, never by blending frames (it strobes).
- Fast parts of a trace are dimmer; older parts of a scrolling trace fade.
- Deterministic only.

## The look
- Near-black screen with a faint green falloff and vignette; a dotted grid with a solid centre axis that refines in
  steps as the camera zooms.
- Beam green for anything the signal draws, paler green for grid and text, white-hot for the newest point and anything
  just made. Amber is the second channel and means "measured" only (cursors, measured values).
- The channel accent (red on Bit Explorer, "you") appears only as a single marker when a shot has a "you"; then it is
  the only non-green hue besides amber. No other colours, no filled shapes, no scanlines.
- Type: JetBrains Mono for readouts (equals signs aligned in a column), STIX Two Text for titles and formulas,
  Noto Sans Devanagari / Noto Sans Telugu for Indic titles and labels. All ≥ 40 px. Titles are written by the beam
  (outline traced, filled, a white flash), never faded in.

## Motion
- Rotations run at their true even rate. A new part grows from where it attaches in under half a second with a flash.
- Additions speed up: one, a few, then too many to count.
- Readouts update every frame at a precision that holds still.
- STOP freezes the signal; the camera may keep moving through the frozen picture.

## As a guest scene
- For one moment about a wave, a signal or a formula inside another style's video.
- Enter through a screen or instrument in the host's frame powering on (dot, line, grid) with the camera pushing in,
  or by matching a curve the host just drew. Exit by power-off to a dot that sits where the next host shot's point is,
  or by freezing the trace and letting the host redraw the same shape over it.

## Hard rules
- Never type a number that is not computed from the drawn state.
- Keep the whole construction inside the grid; nothing off screen.
- Text ≥ 40 px, no glow on text, one accent meaning.

## Pitfalls
- Thin spikes vanish when sampled coarsely: sample densely near edges and peaks.
- Many tiny circles pile up at the tip: push in, or draw only circles bigger than a pixel.
- Readouts that flicker: show a precision that holds.

## Kit
Kit: coming (templates/styles/oscilloscope/kit/).
