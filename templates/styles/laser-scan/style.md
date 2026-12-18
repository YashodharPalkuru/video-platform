# Style: 3D Scan

A guest-scene style: real airborne laser points of a real place floating in the dark as a measured cloud, drawn as
code. A scan line or a cutting plane passes through them; layers peel away, the points condense into a solid lit
surface, and one reading at a time is measured with thin lines. The cloud is something the camera flies through.
Look and Images are skipped.

## Order (for the guest shot)
Facts → **Dataset** → Shot line → Voice → **Scene** → Build → Review.
The dataset comes first: the shot can only show what the survey measured.

## The scene
1. In shots.json: `"style": "laser-scan"`, an `"intent"`, and `"scene": "laser-scan-<shot id>"`.
2. Fetch a small subset of the survey (only the area the camera sees), convert it to a local east/north/up frame,
   compute height above ground, and keep the class of every point.
3. Write the scene in `scenes/src/` exporting `SCENES`, imported in `scenes/src/episodes.ts`.
4. Two stills first (the cloud at a low oblique, the surface with one reading), then the shot for the owner's pick.

## Sources and licences
- Usable with credit: USGS 3DEP (US, public domain), national open surveys such as the Dutch AHN (CC0), datasets on
  OpenTopography whose licence is public domain, CC0, CC BY or credit-only government terms.
- ODbL, CC BY-SA, "no known restrictions" or non-commercial terms: name them to the owner and ask first.
- Never commercial scans, Google 3D tiles, or a generated cloud standing in for a real one. If the video is about the
  owner's own site, ask for their scan.
- Keep `facts.md`: place, dataset, date and season (leaf-on or leaf-off), every reading with its method.
- Credit line in a corner (may be under 40 px).

## Code
- Points sized in world units with a one-pixel floor, soft discs, depth-tested; colour from height or class,
  brightness from intensity; distance fog.
- One front (a plane) shared by the point and surface drawing: points ahead of it brighten, a thin seam glows at it,
  the surface fills in behind it.
- Outside the measured area the cloud stays as dim points, never a hard black edge.
- Deterministic only; points never move relative to each other.

## The look
- Near-black with a cold tint, never pure black, never a sky gradient.
- Points on one muted ramp (deep green-teal to pale), no rainbow ramps. The front is a cool near-white light.
- The solid surface is warm stone or clay, lit by one low sun, with faint contours.
- One accent: the channel's (red on Bit Explorer, "you" or the found thing): traced features, the reading, the
  section line.
- Type: Barlow Condensed for readings, IBM Plex Mono for instruments and source lines, Noto Sans Devanagari /
  Noto Sans Telugu for Indic labels. All ≥ 40 px; the reading in the right third beside what it measures; instruments
  (place, data source, point count, any exaggeration) in one corner.

## Motion
- The camera never stops; fronts move slowest over the subject; a cutting plane steps on the beat so layers read.
- Points appear behind a front or by height, never by random fade-in.
- Readings land with a small pop; traced features light up along their length in order.

## As a guest scene
- A device guest: the host's screen, drone view or instrument becomes the scanner's display. Push in, a scan line turns
  the picture into points; out, the cloud fades to the last reading, which shrinks back into the host's screen.
- Or enter from a picture of the place in the host's last frame, which a scan line turns to points; leave by a front
  sweeping back to that picture.
- Run at least 4 s; one guest run per video is usually enough.

## Hard rules
- Only measured points; traced features are called "traced" on screen.
- Height exaggeration only with an on-screen note; measure on true data.
- Crop out houses and yards; keep the window on public or empty land.
- Text ≥ 40 px, nothing off screen, one accent meaning.

## Pitfalls
- From far away a dense cloud reads as a flat carpet: go close and low.
- Leftover low vegetation stripes after a peel: finish the cut slightly below ground.
- Scan striping is real; do not frame a reveal on it at grazing angles.

## Kit
Kit: coming (templates/styles/laser-scan/kit/).
