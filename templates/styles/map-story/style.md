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
- Data ribbons: width is the larger of the real width and a pixel minimum, so lines never draw thinner than 6 px on
  screen from orbit and keep their true width up close. Only the data layer glows.
- All type is a 2D overlay positioned every frame through one world-to-screen function. Deterministic only.

## The look
- **Essence.** The ground is real elevation and imagery; the one glowing layer is what happens on it. Two layers: the
  terrain says what the place is like, the glow says what moves across it. Nothing on the ground is invented.
- **What it is not.** It is not the grey straight-down analyst view (no hairline measuring on a greyed photo: this
  ground is warm, oblique and stood up in relief), and not an abstract line diagram of stations and routes (the
  geography here is true, never straightened). No stylised low-poly diorama and no slide layout over a map either.
- **Ground.** The place's own colours, warmed; heights exaggerated about ×3 (said in the credit line); one sun about
  20 degrees high. `land-light` (#e6d0a4) is the sunlit sand and rock tone the grade leans to.
- **Sea.** Shaded by its real depth: `sea-shallow` (#215a5a) along coasts, `sea-deep` (#0d2130) offshore. The sea and
  the night side of the globe are the only big darks.
- **Data.** `data` (#ffa43a) is the glowing layer (routes, lanes, the main quantity), with `data-core` (#ffc56e) as the
  hot centre of a line or the head that runs along it. Only these glow.
- **Boundaries.** `boundary` (#d8e6ee) is cool white for lane edges, limits and the cut line; never a route.
- **Second series.** `compare` (#2fa2ae) appears only when a second quantity is set against the main one.
- **The accent.** `accent` (#e5484d) is the viewer's own pin or route ("you") and means only that: one accent, one
  meaning. It is never used for data.
- **Type, sizes per role at 1080p.** The landed number: Barlow Condensed 600, 96-120 px, its unit at 48 px and its
  source line at 40 px beside it. Region and country names: Barlow Condensed 56 px, tracked wide. Sea names: 48 px in
  `sea-type` (#bddbe6). City and port names: 44 px in `land-ink` (#2a2019) on land. Pillar values: 64 px. The corner
  credit line may be 24 px; nothing else is under 40 px. Inter for sentences, Noto Sans Devanagari / Noto Sans Telugu
  for Indic at the same sizes. No outlines or drop shadows.
- **Labels sit beside what they name**: a city name goes to the free side of its dot with a short leader, never on top
  of it, and a route never runs through a label. Far labels hand over to near ones as the camera comes down; a label
  the frame would cut fades instead.
- Measurements are drawn first (a line growing both ways, end ticks), then labelled beside the line.

## Motion
- Distance moves in log space at an even rate, about one doubling every 0.7 s; keys are monotone and every hold keeps
  a 1-2% drift. The frame never sits dead still for more than 1.5 s.
- A landed number holds at least 2 s; a comparison is held 2.5 s square-on.
- The data layer arrives by being drawn: lines grow from their source at 0.6-1 of the frame a second, a bright head
  runs along a route, pillars grow one slab per beat (at most 3 a second), each settling in 0.2 s. Each new appearance
  of the data layer does one more thing than the last.
- Depth of field, fog and glow change continuously with height. Traffic moves in its lanes at a readable time-lapse.
- Never moves fast: the terrain under a reading; a label once landed.

## Sound
- **Sync.** A tick as each place or terminal lights up; a low thump and shimmer on the frame the line ignites; one
  pluck per pillar slab; a tearing sweep exactly the length of a cut; a whoosh peaking as a dive levels out.
- **Mix.** Voice about 10 dB over the music, the music ducking a further 3 dB under spoken numbers. The loudest
  moments are the line ignition and the last pillar; air and sea beds stay well under both.
- **Silence.** Under a cross-section the music thins to one low pedal; before the verdict, half a bar of nothing but
  the sea or air bed, then the verdict on the downbeat.

## As a guest scene
- For one moment about real geography: a route, a region's shape, what is under a surface.
- Enter by pushing into a globe or pin in the host's frame, or by a flat map in the host's world tilting up into
  relief. Exit by climbing back to the globe (matched to the host's globe) or flattening back into the host's map.

## Hard rules
- Nothing on the ground is invented; drawn routes are labelled schematic.
- Comparisons on one scale, square-on, held at least 2.5 s.
- Text at least 40 px (the corner credit excepted), data lines at least 6 px on screen, nothing off screen: labels,
  pins and leaders stay inside the 5% safe area.
- One accent, one meaning: red is "you".

## Pitfalls
- A glowing line or pillar right at the lens blooms into a blob: start growth after the camera rises.
- Sun glint on the sea when looking toward a low sun: keep the sea rough or look away.
- Small islands missing at coarse resolution: mark them with a dot, do not invent them.
- Borders drawn when the video is not about them: leave them out.
- A city label sitting on its dot ("Delhi" over the marker): move it to the free side with a 30-40 px leader.
- Bar or pillar values at 20 px: they belong at 64 px on top of the pillar, or not at all.

## Demo film
A 50 s piece on one real route (for example a river from its glacier source to the delta and the cities that drink
from it), the signatures spent in order. Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-7 s | Globe turning, ring pulse on the source, push through the atmosphere, dive levelling to 45 degrees | orbit-dive | the river's name beside its source, held 2 s |
| 7-16 s | Low track beside the river as the amber head runs from source to sea; traffic starts on the lower reach | line-ignites | the length in km as the head reaches the delta |
| 16-21 s | Pull-out to region height; the canals and two other rivers light up around it | context | three names, 0.5 s apart |
| 21-29 s | Cut across the main reservoir; near side sweeps away, the wall shows the profile; one sounding drops | cut-open | depth in metres, exaggeration stated |
| 29-38 s | Square-on: pillars for water drawn by three cities, slab by slab, one pluck per slab | pillars | the three values, held 2.5 s |
| 38-43 s | Half a bar of silence, then a drop onto the city that draws most, the line flaring | punchline | the share, on the downbeat |
| 43-50 s | Climb back to the globe in low sun, the red pin on "your" city stays | breath | sources line in the corner |

## Kit
Kit: coming (templates/styles/map-story/kit/).
