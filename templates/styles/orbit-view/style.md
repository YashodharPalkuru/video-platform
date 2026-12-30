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
- **Essence.** The ground is a photograph of the actual place; nothing on it is drawn. Two layers, two truths: the plate
  is what was seen from above, the white marks are what was measured on it. Scale is the camera.
- **What it is not.** It is not a glowing sci-fi display (no invented chrome, no wireframes, no scan-line overlay on
  everything) and not a drawn map explainer (no flat vector land, no stylised terrain): if the ground could have been
  drawn, it is the wrong style. It is also not a news-graphics slide: no header bars, no chapter numbers on screen.
- **Ground.** At orbit, true colour over `space` (#04070a) with a thin atmosphere rim. Below roughly 25,000 km it turns
  to analyst grey, from `ground-dark` (#0a0f12) up to `ground-light` (#9fa6a8), never above about 60% value, so white
  is kept for marks.
- **Ink.** `mark` (#f2f5f6) is the only white: reticle, brackets, leader lines, a ticked range line, each 6-8 px at
  1080p with a `halo` (#05080a) behind it so it reads on any ground. Dashes for history, solid for now.
- **The claim.** `claim` (#3a6fc4) is a flat printed-map blue, used only when the story tests a promise or an old map
  against the ground; it never marks anything measured.
- **The accent.** `accent` (#e5484d) is the one place that matters (or "you"), and it means only that: one accent, one
  meaning. It rides the dive as a dot from the globe to the street. Status chips, units and instruments are never red.
- **Type, sizes per role at 1080p.** The reading (the one number of the shot): Barlow Condensed (the kit sets Space Grotesk 700, its bundled
  grotesque, in its place, for readings and ground labels alike), 110-140 px, in the
  right third beside what it measures. Its label above it and the source note below: 44-52 px. Place labels pinned to
  the ground with a leader: Barlow Condensed 48-60 px. Corner instruments (altitude in both unit systems, scale bar
  number, date): Space Mono 40-44 px. Imagery credit: Space Mono 24 px, the only text allowed under 40 px. Indic labels
  use Noto Sans Devanagari / Noto Sans Telugu at the same sizes.
- **Composition.** At a lock-on the subject fills about a third of the frame height; one finding per screen; the
  reading right, instruments in the corners, everything else pinned to the ground.

## Motion
- Distance moves in log space at a near-even rate: about one tenfold step a second on a dive, at most three a second
  for the one crash. The camera never fully stops; holds keep a 2-5% creep, and no frame sits frozen for more than 1 s.
- A reading holds at least 2 s after it lands; a lock-on holds 2 s before the next move starts.
- Marks are made on screen: a line grows over 0.8-2 s, the reticle snaps with a 6% overshoot that settles in 0.25 s,
  counters roll for 1-1.5 s and land on the sourced value.
- Time changes are scan fronts across a locked frame (1.2-1.6 s each), never dissolves. When several dates follow,
  the gaps shrink so time speeds up, and the camera brakes on the last one.
- Never moves: the ground under its marks, and the corner instruments.

## Sound
- **Sync.** A ping on every lock-on; a dry tick each time the scale bar steps; a noise sweep exactly as long as each
  scan front; a ratchet while a range line grows that stops when the number lands on a pitched hit.
- **Mix.** Voice about 10 dB over the music. The two loudest moments are the main lock-on and the final reading; nothing
  else is allowed to reach them. Ambience high up is orbital hum and radio hiss; the place's own sound only on the ground.
- **Silence.** Before the biggest reading, a 0.3 s drop-out (music and foley down about 20 dB, the hum stays); the first
  sound after it is the hit. A breath shot thins the music to pads only.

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
- Text at least 40 px (the imagery credit excepted), meaningful lines at least 6 px, nothing off screen: labels,
  leaders and the reading stay inside the frame's 5% safe area.
- One accent, one meaning: red is the one place.

## Pitfalls
- Grey mush at close range: raise local contrast for that altitude only, dim outside the measured area.
- Plate seams from different days: one date per plate, colour-matched on stable land, feathered edges.
- Haze or plumes over water: pick another date of the same year instead of painting them out.
- Clouds read as features in grey: prefer the dry season.
- A range-line or compare scene drawn on a flat vector map: it must sit on the same imagery plates as the dive.
- Corner readouts shrunk to about 20 px to fit: keep 40 px, and drop an instrument rather than shrink it.

## Demo film
Built: `demo/orbit-view.mp4`, 30 s, the five library scenes in story order (design-studio ShowcaseStyleDemo, kit 0.33.46): find the place from orbit, measure from it, go down into it, watch a place change over years, then see the one patch that came back.

- 0-5.5 s: zoom-to-site (dive): the globe turns to Hyderabad and the zoom snaps down three steps; the real Sentinel-2 picture grows out of the ground under the reticle and the name card lands.
- 5.5-10.8 s: range-line (range-line): the ground slides under a ticked line from Hyderabad to Bengaluru; the distance counts up and lands at 501 km.
- 10.8-16.2 s: imagery-dive (dive): straight down through real imagery from 572 km to 49 km, DESCENDING to TARGET, the name chip on the spot.
- 16.2-23.7 s: time-rings (time-rings): a locked frame on a lake; 1990, 2002, 2014 and 2024 scan in north to south, each leaving its old shoreline as a ring, faster each time; the band lost flashes and −290 KM², 47% SINCE 1990 lands.
- 23.7-30 s: colour-returns (colour-returns): the real 76.8 km Sentinel-2 frame of Hyderabad in analyst grey, Osman Sagar outlined to the west; colour floods back inside the outline only, from the west; OSMAN SAGAR, Sentinel-2, Feb 2024.

Every signature now has a library scene. time-rings runs on drawn plates (field strips) in the demo, colour-returns on real imagery; given real plates (`images`) they grade them grey the same way.

## Kit
Kit: coming (templates/styles/orbit-view/kit/). Planned basis: the working dive engine `SatDive` in
`/Users/yashodhar/Projects/bes-satzoom`, branch `claude/sat-guest-scene`, commit `0bf1dca`, folder `remotion/kit/sat/`
(log zoom from orbit over nested public-domain plates, analyst grey grade, reticle lock-on, altitude readout, scale
bar, scan-line exit; props `place`, `match`, `plates`, `endAlt`, `endAt`, `lockAt`, `label`, `credit`, `exit`). Its
`LOOK.md` holds the measured sizes and entry/exit rules; port it rather than rewriting it.
