# Style: Heat Vision

A guest-scene style: the shot is seen through a heat camera, drawn as code. A coarse, slightly noisy picture in one
palette where brighter always means warmer, with the camera's own meters on screen (colour scale, spot meters, boxes,
isotherm, hot-spot marker). A scan line or a split turns the ordinary picture into heat, and every number is read off
the heat image itself. Look and Images are skipped.

## Order (for the guest shot)
Facts → **Heat model** → Shot line → Voice → **Scene** → Build → Review.

## The scene
1. In shots.json: `"style": "heat-vision"`, an `"intent"`, and `"scene": "heat-vision-<shot id>"`.
2. Write a temperature model for the subject first (°C per surface: inside vs outside, thermal bridges, hot spots,
   plumes) and the emissivity of each material. The picture, the meters and the isotherm all read from it.
3. Make the ordinary picture of the same place too: the reveal is only as strong as the plain picture before it.
4. Write the scene in `scenes/src/` exporting `SCENES`, imported in `scenes/src/episodes.ts`.
5. Two stills first (the scan line half way, a spot meter landed), then the shot for the owner's pick.

## Sources and facts
- Temperatures and their causes come from `facts.md` (a real measurement, a manufacturer's spec, a physics source).
  The image shows a model, so say "simulated" in the credit line unless it is real footage.
- Real heat footage only if public domain or CC BY with credit (for example NASA or government agencies). Never AI
  imagery presented as a real measurement.

## Code
- Render temperatures, then map them through one palette and one scale (level and span).
- Simulate the sensor: render finer, blur and shrink to a coarse grid (320×240 class), add new noise every frame, a
  faint column pattern and corner shading, then scale up. Read meters from that sensor image.
- Steam, breath and exhaust blend in temperature, not colour.
- Deterministic noise (seeded by frame), no Math.random.

## The look
- **Essence.** Temperature is the picture. Every pixel is a reading mapped through one palette on one visible scale;
  brighter always means warmer. It must look like a sensor: a coarse grid blown up, soft optics, noise that changes
  every frame, faint column stripes, darker corners. Physics, not drama, decides what glows.
- **What it is not.** It is not a glowing sci-fi display (no wireframes, no invented interface chrome; every overlay
  is a real camera meter) and not a neon colour grade (no false colour without a scale beside it). It is also not a
  chart: heat is never shown as bars or lines.
- **Palette.** The iron ramp, `iron-0` (#000008, coldest) through `iron-3` (#981494) and `iron-5` (#f77914) up to
  `iron-7` (#fffadc, hottest), is the only colour the heat image uses; out-of-range values clip to its ends. One
  palette per video (iron, or white-hot instead), never both.
- **The scale is part of the story**: wide span for an overview, narrow span to reveal faint structure, locked when
  comparing. Its ends are always on screen whenever a number is.
- **Overlays.** `overlay` (#ffffff) white with a dark halo: crosshairs, boxes, leader lines, 6 px at 1080p.
- **Isotherm.** `isotherm` (#2bd14a) is outside the ramp and means only "above the threshold".
- **The accent.** `accent` (#7dffa0), a pale green, is the verdict and means only that: one accent, one meaning. Red is
  never an accent here (in heat, red means warm); "you" is a white ring with the word YOU.
- **The ordinary picture** keeps natural colour and real light; it is never tinted to match.
- **Type, sizes per role at 1080p.** The one big reading (the number of the shot): IBM Plex Mono 96-120 px, one
  decimal, beside its crosshair. Meter values on secondary spots: IBM Plex Mono 48 px. Labels on leader lines: Inter
  44-52 px. Scale ends and the time stamp at the frame edges: IBM Plex Mono 40 px. The "simulated" credit line: 24 px,
  the only text under 40 px. Indic labels use Noto Sans Devanagari / Noto Sans Telugu at the label size.
- **Composition.** The reading subject sits away from the scale bar (right edge) and the time stamp (bottom left);
  a reading never covers the spot it measures; the subject fills at least half the frame.

## Motion
- Scan lines cross at a steady mechanical pace, 1.5-2.5 s per frame width, with a thin white edge.
- Crosshairs collapse onto their point in 0.3 s; numbers roll up from the ambient value for about 1 s and land; meters
  refresh about 6 times a second, and the value held for reading is the median. A reading holds at least 2 s.
- Span changes run over 2-3 s, never as a jump, so the structure appears to surface.
- Heat moves like heat: plumes waver and rise, breath flickers, cooling takes seconds. The camera stays under 0.15 of
  the frame a second outside the one crash; the frame never sits fully still, because the noise is always live.
- Never moves: the scale bar, the time stamp, a locked comparison frame.

## Sound
- **Sync.** A scan sweep exactly as long as each scan line; a beep and a roll of ticks on each lock-on as the number
  lands; a click on every span change; the two-tone alarm when the isotherm fires; a clack on the shutter.
- **Mix.** Voice about 10 dB over the music; tones and foley over the music; music ducks about 8 dB under readings and
  living sounds. The alarm or the verdict chord is the loudest moment; only one of them per scene.
- **Silence.** 0.4 s of silence (the fan hum stays) before the isotherm alarm or the verdict; the first sound after it
  is the hit.

## As a guest scene
- A device guest: a phone, handheld camera or screen in the host's frame is held up to the subject; the camera pushes
  until its screen is the frame. Out: the picture shrinks back into that device.
- Or a scan line crosses the host's last frame and turns its shapes into heat; out, a scan line crosses back.
- Run at least 4 s; use for one moment about heat, energy loss or something hidden.

## Hard rules
- Numbers match colours: every value comes from the same temperature image that is coloured, with the scale visible.
- Compare only on one locked scale.
- No seeing through glass; shiny metal and glass reflect, they do not show their own temperature.
- Text at least 40 px (the credit line excepted), meaningful lines at least 6 px, nothing off screen: meters, labels
  and the scale stay inside the 5% safe area.
- One accent, one meaning: pale green is the verdict.

## Pitfalls
- Too clean reads as a render: noise, blur and the coarse grid are the look.
- Fine railings and grilles make moire: render finer and blur before shrinking.
- A hot-spot marker that jumps between two equal spots: find it once and pin it to the object.
- Smooth blobs on boxes: give the subject real structure (studs, pipes, fins) so the heat has somewhere to live.
- A compare frame with dark rings before the heat arrives: start both frames already on the shared scale.
- Thin hot features vanish at distance: frame closer, or read them with a box maximum.

## Demo film
Built: `demo/heat-vision.mp4`, 29 s, the five library scenes in story order: see it plainly, see its heat, find what hides, measure two, then count what is over the limit. Rendered by design-studio ShowcaseStyleDemo on kit 0.33.40.

- 0-5.3 s: scan-to-heat (scan-to-heat): a laptop as the eye sees it; a scan line with a white edge crosses and leaves its heat behind; the scale slides in and the CPU reading lands at 92 °C.
- 5.3-10.2 s: heat-reveal: the same laptop under load, CPU, battery and charger read one by one, the camera leaning in on the hottest.
- 10.2-16.7 s: travelling-split (travelling-split): a white split drops in and the camera trucks along a wall, plain on the right, heat on the left; the hidden hot-water pipe crosses at 3 s and is labelled 61 °C.
- 16.7-22.2 s: heat-compare (same-scale): the same phone idle and gaming on one scale; spot readings in each and the difference between them, +48 °C.
- 22.2-29 s: isotherm-alarm (isotherm-alarm): a breaker panel held in heat with LIMIT 60° by the scale; after a beat every breaker over it turns isotherm green at once; a box meter lands on each, 3 OVER 60°, and the hold lands on MAX 94.0°.

Every signature now has a library scene.

## Kit
Kit: coming (templates/styles/heat-vision/kit/).
