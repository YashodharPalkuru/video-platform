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
- **Type, sizes per role at 1080p.** The reading (the one number of the shot): Barlow Condensed, 110-140 px, in the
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
A 45 s piece on one real place (for example a lake that shrank over four decades), the signatures spent in order.
Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-3 s | Globe in true colour, limb in frame, slow pull; the red dot already on the lake | establish | the title in the right third, 4 s |
| 3-11 s | Dive at one tenfold a second, grey below the clouds; lock-on ping on the lake's name | dive | altitude and scale bar settle; hold 2 s |
| 11-19 s | Locked frame: 1985, 1995, 2005, 2015, 2024 plates scan in, rings left behind, gaps shrinking | time-rings | the lost band flashes; area lost lands at 18 s |
| 19-26 s | Bracket the old shore and the new one; ticked range line grows, ratchet, number lands | range-line | the shore moved, in km, held 2 s |
| 26-30 s | Climb two tenfold steps; the lake shrinks to the dot inside its region | context | the scale bar steps twice |
| 30-38 s | Back down on one irrigated district; drop-out; true colour floods back inside its outline | colour-returns | the cause, named as the colour arrives |
| 38-45 s | Climb to orbit, the dot stays red; last reading held in silence, credit in the corner | breath | end card on the reticle opening |

## Kit
Kit: coming (templates/styles/orbit-view/kit/). Planned basis: the working dive engine `SatDive` in
`/Users/yashodhar/Projects/bes-satzoom`, branch `claude/sat-guest-scene`, commit `0bf1dca`, folder `remotion/kit/sat/`
(log zoom from orbit over nested public-domain plates, analyst grey grade, reticle lock-on, altitude readout, scale
bar, scan-line exit; props `place`, `match`, `plates`, `endAlt`, `endAt`, `lockAt`, `label`, `credit`, `exit`). Its
`LOOK.md` holds the measured sizes and entry/exit rules; port it rather than rewriting it.
