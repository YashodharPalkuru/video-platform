# Style: 3D Map

Every shot is a 3D map Claude builds as code from open elevation and imagery data: terrain stood up and lit by one
low sun, a sea shaded by its real depth, and one glowing layer of data (routes, flows, pillars) on true geography. The
camera falls from the globe into the place and climbs back out. No painted images: Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → **Region and data** → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Scenes, act by act
1. Give every shot `"scene": "map-story-<shot id>"` (as a guest: `"style": "map-story"` with an `"intent"`).
2. Fix the region (a bounding box), fetch terrain and imagery for it once, and only fetch finer data where the camera
   really goes close.
3. Write one file per act in the channel's `scenes/src/` exporting `SCENES`, imported in `scenes/src/episodes.ts`.
4. Three stills first (globe, oblique over the place in low sun, one data layer lit), then act one for the owner's
   pick on step "scenes", then the rest.

## Sources and licences
- Usable with credit: open terrain tiles (SRTM, GMTED, ETOPO, GEBCO), USGS Landsat and NASA mosaics, Natural Earth,
  the 2016 Sentinel-2 cloudless mosaic (CC BY 4.0; later releases are non-commercial, do not use).
- OSM data is ODbL: name the terms to the owner and ask before using it.
- Never: Google, Bing, Esri, Mapbox, Planet or Maxar imagery, news photos, or AI pictures as ground.
- Log every download; one small credit line in a corner for the whole video (data, imagery, "routes schematic", the
  height exaggeration).
- `facts.md`: every number with a named source and what it counts; when sources disagree, show both and say whose.

## Code
- One camera for globe and map; convert between them (latitude, longitude, height, north up) so the dissolve lines up.
  Keep the dissolve short.
- Bake shadows into textures rather than real-time shadow maps (they shimmer over long flights).
- Data ribbons: width is the larger of the real width and a pixel minimum, so lines stay 2-3 px from orbit and true
  width up close. Only the data layer glows.
- All type is a 2D overlay positioned every frame through one world-to-screen function. Deterministic only.

## The look
- Ground in its own colours, warmed; heights exaggerated (about ×3, stated on screen); one sun about 20 degrees high.
- The sea shaded by depth: teal shallows, navy deep. The sea and the night side of the globe are the only big darks.
- Data glow is amber; boundaries cool white; moving things and rulers warm white; a teal second series only when two
  quantities are compared. The channel accent (red on Bit Explorer, "you") is kept for the viewer's own pin or route
  and never used for data.
- Type: Barlow Condensed for names and numbers, Inter for text, Noto Sans Devanagari / Noto Sans Telugu for Indic.
  Dark ink on land, pale blue on sea, no outlines or shadows. Labels ≥ 40 px; far labels hand over to near ones as the
  camera comes down; a label the frame would cut fades instead.
- Measurements are drawn first (a line growing both ways, end ticks), then labelled beside the line.

## Motion
- Log-distance moves, smooth keys, a slow drift on every hold. Depth of field, fog and glow change continuously.
- The data layer arrives by being drawn: lines grow from their source, a bright head runs along a route, pillars grow
  one slab per unit on the beat. Each new appearance of the data layer does one more thing than the last.
- Traffic moves in its lanes at a readable time-lapse speed.

## As a guest scene
- For one moment about real geography: a route, a region's shape, what is under a surface.
- Enter by pushing into a globe or pin in the host's frame, or by a flat map in the host's world tilting up into
  relief. Exit by climbing back to the globe (matched to the host's globe) or flattening back into the host's map.

## Hard rules
- Nothing on the ground is invented; drawn routes are labelled schematic.
- Comparisons on one scale, square-on, held at least 2.5 s.
- Text ≥ 40 px, nothing off screen, one accent meaning.

## Pitfalls
- A glowing line or pillar right at the lens blooms into a blob: start growth after the camera rises.
- Sun glint on the sea when looking toward a low sun: keep the sea rough or look away.
- Small islands missing at coarse resolution: mark them with a dot, do not invent them.
- No borders unless the video is about them.

## Kit
Kit: coming (templates/styles/map-story/kit/).
