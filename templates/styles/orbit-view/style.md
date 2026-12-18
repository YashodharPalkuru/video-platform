# Style: Satellite Zoom

Every shot is real imagery of a real place, written as Remotion code: public-domain satellite and aerial plates are
loaded as assets, greyed in code, and measured with thin white marks Claude draws on top. Scale is the camera: a dive
from orbit to the ground, a climb back out. No painted or generated pictures, so the Look and Images steps are skipped.

## Order
Topic → Facts → Story → Shots → **Places and plates** → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Plates are fetched before the voice so the script only names places that have clean imagery; scenes come after the
voice because every lock-on and reading lands on a spoken word.

## Scenes, act by act
1. Give every shot `"scene": "orbit-view-<shot id>"` in shots.json (as a guest: `"style": "orbit-view"` plus an `"intent"`).
2. For each place, list in the video's `facts.md` its latitude and longitude, the plates (world, region, close) with
   source, date and licence, and every number the shot will show with its source.
3. Write one file per act in the channel's `scenes/src/` exporting `SCENES` (same pattern as the comic style), and
   import it in `scenes/src/episodes.ts`.
4. Prove the look first: three stills (orbit, mid-dive in grey, locked with a reading). Then render the first act, show
   the owner, ask a pick on step "scenes", then the rest.

## Sources and licences
- Usable: NASA Blue Marble, MODIS and VIIRS (NASA GIBS), USGS Landsat (worldwide, 1972 on), USGS NAIP (US, about 1 m),
  Natural Earth for coasts, lakes and rivers. Copernicus Sentinel only with "Contains modified Copernicus Sentinel data
  [year]" and the owner's OK. All public domain or credit-only.
- Never: Google Earth or Maps, Bing, Esri, Mapbox, Planet, Maxar, news photos, or any AI image presented as the ground.
  If a place has no clean imagery, change the shot, do not fill the gap.
- OSM, CC BY-SA or "no known restrictions" are not public domain: name the terms to the owner and ask first.
- Log every download (URL, scene id, date) and add a line per asset to the video's credits; burn a readable credit
  into the frame's corner (credits may be under 40 px, everything else may not).
- Keep `facts.md`: every place, date, distance and area on screen, with its source or measuring method. Measure on the
  date you show.

## Code
- Until the kit lands, each scene draws: stacked plates with a log-distance camera, a grey grade (one 0-1 uniform from
  true colour to analyst grey), and an SVG overlay that maps world points to screen through the same camera.
- Deterministic only (no Math.random, no Date); every frame is a function of time. Use float64 for camera maths near
  the ground.
- The channel's own hero object lives in the channel's files, never in the style.

## The look
- The ground is a photograph; nothing on it is drawn. At orbit it is true colour with a thin atmosphere rim; below
  roughly 25,000 km it turns to a cool grey that stays under about 60% so white is kept for marks.
- Marks are white hairlines (3-4 px at 1080p) with a dark halo: a reticle, brackets, leader lines, a ticked range
  line. A printed map, when the story tests a claim, is flat blue and never used for anything measured.
- One accent: the channel's (red on Bit Explorer, meaning "you" or the one place that matters). It rides the dive as a
  dot from the globe to the street.
- Instruments live only in screen corners: altitude (both unit systems), scale bar, credit. Everything else is pinned
  to the ground.
- Type: Barlow Condensed for readings, Space Mono for instruments and coordinates, Noto Sans Devanagari / Noto Sans
  Telugu for Indic labels. Labels ≥ 40 px, one finding per screen, the reading in the right third.

## Motion
- Distance moves in log space at a near-even rate (about one tenfold step a second on a dive); the camera never fully
  stops, holds keep a 2-5% creep.
- Marks are made on screen: lines grow, the reticle snaps with a small overshoot, counters roll and land on the
  sourced value.
- Time changes are scan fronts across a locked frame, never dissolves.

## As a guest scene
- Use once per video at most, for a moment literally about a real place (where you are, a scale reveal, one place
  changing). Not for ideas without a location.
- Give the dive at least 4.5 s before the lock-on; the whole guest about 6 s. Land the lock-on on the place word.
- Enter on a match cut (the host's globe or circle becomes the photo globe at the same size, the host's marks linger
  about half a second) or through a screen in the host's frame. Exit with a scan line that leaves only the red dot
  where the next host shot has it. Grey, hairlines and instruments never leak into host shots.

## Hard rules
- On screen: only places, dates and numbers in the shot's line or `facts.md`.
- Every mark sits on real coordinates; no marks in screen space except the corner instruments.
- No crossfades between places, no hard cuts inside a zoom.
- Text ≥ 40 px (credit excepted), nothing off screen, never two accent meanings.

## Pitfalls
- Grey mush at close range: raise local contrast for that altitude only, dim outside the measured area.
- Plate seams from different days: one date per plate, colour-matched on stable land, feathered edges.
- Haze or plumes over water: pick another date of the same year instead of painting them out.
- Clouds read as features in grey: prefer the dry season.

## Kit
Kit: coming (templates/styles/orbit-view/kit/). Planned basis: the working dive engine `SatDive` in
`/Users/yashodhar/Projects/bes-satzoom`, branch `claude/sat-guest-scene`, commit `0bf1dca`, folder `remotion/kit/sat/`
(log zoom from orbit over nested public-domain plates, analyst grey grade, reticle lock-on, altitude readout, scale
bar, scan-line exit; props `place`, `match`, `plates`, `endAlt`, `endAt`, `lockAt`, `label`, `credit`, `exit`). Its
`LOOK.md` holds the measured sizes and entry/exit rules; port it rather than rewriting it.
