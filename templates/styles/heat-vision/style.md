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
- One palette per video (iron, or white-hot); brighter means warmer, always. Out-of-range values clip to the ends.
- The scale is part of the story: wide for overview, narrow to reveal faint structure, locked when comparing.
- Overlays white with a dark halo. The isotherm owns one green and means only "above the threshold".
- Accent: pale green for the verdict. Red is never an accent here (in heat, red means warm); on Bit Explorer "you" is a
  white ring with the word YOU.
- The ordinary picture keeps natural colour and is never tinted to match.
- Type: IBM Plex Mono for readings, scale ends and time stamp; Inter for labels; Noto Sans Devanagari / Noto Sans
  Telugu for Indic. All ≥ 40 px; a meter's value beside its crosshair, labels on leader lines, scale and time stamp at
  the frame edges.

## Motion
- Scan lines cross at a steady mechanical pace (1-3 s) with a thin white edge.
- Crosshairs collapse onto their point; numbers roll up from the ambient value and land; meters refresh a few times a
  second, the read value is the measured median.
- Heat moves like heat: plumes waver and rise, breath flickers, cooling is slow.

## As a guest scene
- A device guest: a phone, handheld camera or screen in the host's frame is held up to the subject; the camera pushes
  until its screen is the frame. Out: the picture shrinks back into that device.
- Or a scan line crosses the host's last frame and turns its shapes into heat; out, a scan line crosses back.
- Run at least 4 s; use for one moment about heat, energy loss or something hidden.

## Hard rules
- Numbers match colours: every value comes from the same temperature image that is coloured, with the scale visible.
- Compare only on one locked scale.
- No seeing through glass; shiny metal and glass reflect, they do not show their own temperature.
- Text ≥ 40 px, nothing off screen, one accent meaning.

## Pitfalls
- Too clean reads as a render: noise, blur and the coarse grid are the look.
- Fine railings and grilles make moiré: render finer and blur before shrinking.
- A hot-spot marker that jumps between two equal spots: find it once and pin it to the object.

## Kit
Kit: coming (templates/styles/heat-vision/kit/).
