# Style: Signal Scope

Every shot is a phosphor scope screen drawn as code: thin glowing green lines on near-black, a dotted grid, monospace
readouts and formulas, and every number on screen computed from the same values that draw the trace. The screen is a
window onto a mathematical world bigger than the frame; zooming is turning the scope's knobs (the grid refines and the
per-division readouts change). Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Scenes, act by act
1. Give every shot `"scene": "scope-maths-<shot id>"` (as a guest: `"style": "scope-maths"` with an `"intent"`).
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
- Traces have a constant width in screen pixels (8-10 px at 1080p for the beam with its glow, thinner only for the dotted grid
  texture) so they stay a beam at any zoom.
- Draw light in layers (trace, grid and text, white-hot cores, the measuring channel) and add glow per layer: traces
  glow strongly, text faintly so it stays crisp.
- Afterglow is drawn as a few fading earlier instants of the moving parts, never by blending frames (it strobes).
- Fast parts of a trace are dimmer; older parts of a scrolling trace fade.
- Deterministic only.

## The look
- **Essence.** Real mathematics written as light by one beam on a dark instrument screen. Nothing is filled; every
  number is read from the same values that draw the trace, so any frozen frame checks out.
- **What it is not.** It is not a glowing sci-fi heads-up display (no invented panels, no 3D wireframe objects, no
  blue chrome) and not a retro computer monitor (no scanlines, no character grid, no pixel text). It is also not a
  clean whiteboard maths animation: nothing on a light ground, nothing filled with colour.
- **Ground.** `screen` (#020503), near-black, lifted toward `ambient` (#0a2010), the faint green falloff of the
  phosphor in the middle of the tube, with a vignette at the corners. A dotted grid with a solid centre axis that
  refines in steps as the camera zooms.
- **Ink.** `beam` (#52ff8f) for anything the signal draws; `text` (#9affba), a paler green, for grid labels, formulas
  and readouts; `hot` (#eafff0) white-hot for the newest point and anything just made, fading to beam in 0.3 s.
- **Measure.** `measure` (#ffb547) amber is the second channel and means "measured" only: cursors, arrows between
  them and measured values.
- **The accent.** `accent` (#e5484d) appears only as a single marker when a shot has a "you" (your frequency, your
  voice); it means only that: one accent, one meaning. No other hues, no filled shapes.
- **Type, sizes per role at 1080p.** Titles written by the beam (STIX Two Text): 96-120 px. Formulas: STIX Two Text
  56-64 px. The measured verdict (amber): JetBrains Mono 72 px. Live readouts (N, frequency, per-division scale),
  equals signs aligned in a column: JetBrains Mono 44-48 px. Axis numbers on the grid: 40 px. Noto Sans Devanagari /
  Noto Sans Telugu for Indic titles and labels at the same sizes. Titles are written by the beam (outline traced,
  filled, a white flash), never faded in.
- **Layers.** Every shot carries the curve plus one telling layer: a readout, a cursor pair or a labelled point.

## Motion
- Rotations run at their true even rate; the camera never moves faster than 0.2 of the frame a second.
- A new part grows from where it attaches in under 0.5 s with a 0.2 s white flash.
- Additions speed up: one, a few, then too many to count, each gap about 60% of the last.
- Readouts update every frame at a precision that holds still; a measured value holds at least 1.5 s, a verdict 2 s.
- STOP freezes the signal within one frame; the camera may keep moving through the frozen picture.

## Sound
- **Sync.** A relay clack on every STOP and RUN; one detent click per grid step during a knob zoom; a blip as each
  cursor or readout lands; a tick per glyph as the beam writes; a tone computed from the on-screen signal itself.
- **Mix.** Voice about 10 dB over the music. The plucked synth grows richer as terms are added, never louder. The
  error readout of the crash dive is the loudest hit of the video.
- **Silence.** STOP cuts the music dead and leaves only the electrical hum for at least 1 s; the next sound is the
  verdict blip or RUN.

## As a guest scene
- For one moment about a wave, a signal or a formula inside another style's video.
- Enter through a screen or instrument in the host's frame powering on (dot, line, grid) with the camera pushing in,
  or by matching a curve the host just drew. Exit by power-off to a dot that sits where the next host shot's point is,
  or by freezing the trace and letting the host redraw the same shape over it.

## Hard rules
- Never type a number that is not computed from the drawn state.
- Keep the whole construction inside the grid; nothing off screen, readouts included.
- Text at least 40 px with only a faint glow, beam traces at least 6 px, one accent meaning (red is "you").

## Pitfalls
- Thin spikes vanish when sampled coarsely: sample densely near edges and peaks.
- Many tiny circles pile up at the tip: push in, or draw only circles bigger than a pixel.
- Readouts that flicker: show a precision that holds.
- Formula and readout labels drawn small to keep the screen clean: set them at 44 px or more and give the screen more
  of the frame.

## Demo film
Built: `demo/scope-maths.mp4`, 33.3 s, all six library scenes in catalog order joined by the style's camera moves. Rendered by design-studio ShowcaseStyleDemo on kit 0.33.24.

- 0-4.4 s: scope-wave: y = sin(x) on the scope grid, the frequency tripled to sin(3x) with the readouts following.
- 4.4-9.2 s: lissajous: x = sin(3t), y = sin(2t) traced by the beam, the phase stepping round to 90 degrees.
- 9.2-15.1 s: epicycles (epicycles): one circle writes a sine, odd-harmonic circles grow from the tip one by one with N ticking up, and the trace squares toward the faint target.
- 15.1-20.9 s: cursor-measure (cursor-measure): STOP freezes the trace, cursors A and B land on neighbouring peaks, an arrow grows and the period and frequency land.
- 20.9-26.8 s: knob-zoom (knob-zoom): a spike on a slow wave is boxed, the timebase dives three 10x detents with a click each, and the spike opens into a ringing burst whose frequency lands.
- 26.8-33.3 s: text-to-shape (text-to-shape): the beam writes the word glyph by glyph, flashes white-hot, and unwinds into one looping beam that straightens into the running curve.

## Kit
Kit: coming (templates/styles/scope-maths/kit/).
