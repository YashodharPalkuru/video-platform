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
- Points sized in world units with a one-pixel floor (texture, not lines), soft discs, depth-tested; colour from height or class,
  brightness from intensity; distance fog.
- One front (a plane) shared by the point and surface drawing: points ahead of it brighten, a thin seam glows at it,
  the surface fills in behind it.
- Outside the measured area the cloud stays as dim points, never a hard black edge.
- Deterministic only; points never move relative to each other.

## The look
- **Essence.** The cloud is the data: every point is a real laser return where it was measured. A front turns points
  into a solid surface; classes (ground, trees, buildings, water) are layers to peel; one reading at a time is measured
  in thin red lines. Dark, quiet and exact.
- **What it is not.** It is not a photograph seen from above (that is the imagery dive: here the place is a 3D cloud
  flown through at low angles) and not a glowing sci-fi display (no invented panels or wireframes: the points are real
  and sparse where the survey was). It is not a smooth game terrain either; until a front condenses it, it is points.
- **Ground.** `void` (#05080a), near-black with a cold tint, never pure black, never a sky gradient. Outside the
  measured area the cloud stays as dim points.
- **Points.** One muted height ramp: `low` (#1f3f35) deep green-teal near the ground, `mid` (#5c9a7a) for the middle
  heights and canopy, `high` (#dcefd6) pale for the tops. Brightness follows return intensity. No rainbow ramps.
- **Classes.** `ground` (#c6b28c) colours ground-class points when classes are shown.
- **The front.** `front` (#d6fff1) is the cool near-white light of a scan line or cutting plane, the only glow.
- **Surface.** `surface` (#bcb4a6), warm stone, is the solid model behind a front, lit by one low sun with faint
  contours.
- **The accent.** `accent` (#e5484d) is the found thing and its measurement: traced features, the section line, the
  reading. It means only that: one accent, one meaning.
- **Type, sizes per role at 1080p.** The reading: Barlow Condensed 100-120 px in the right third beside what it
  measures, its label above at 44 px. Feature names on leaders: Barlow Condensed 48 px. Instruments in one corner
  (place, dataset, point count, any exaggeration): IBM Plex Mono 40 px, at most three lines. The source credit may be
  24 px. Noto Sans Devanagari / Noto Sans Telugu for Indic labels at the same sizes.
- **Lines.** Section lines and leaders are 8-10 px in red; the dimension chart uses the same weight.
- At key moments the subject fills at least a third of the frame height.

## Motion
- The camera never stops; it moves at most 0.1 of the frame a second and holds keep a 1-2% drift.
- A front crosses the frame in 2-4 s, slowest over the subject. A cutting plane steps on the beat (about 0.5 s a
  step, a short hold) so the layers read.
- Points appear behind a front or by height, never by random fade-in.
- Readings land with a small pop and hold at least 2 s; traced features light up along their length in about 1.5 s.
- Never moves: points relative to each other, the corner instruments.

## Sound
- **Sync.** Crackle as points arrive behind each front; a noise sweep exactly as long as the front; a descending blip
  per peeled layer; timpani on the frame a condensation finishes; a ping when a reading lands.
- **Mix.** Voice about 10 dB over the music. Dry electronics while it is points; one wooden or bowed tone once the
  surface exists. The condense impact and the final reading are the loudest moments.
- **Silence.** Half a second of near silence (air only) before the main reveal; the first sound after it is the hit.
  The place's own sound only at the start and the end of the run.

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
- Text at least 40 px (the source credit excepted), measuring lines at least 6 px, nothing off screen: the reading,
  leaders and the corner instruments stay inside the 5% safe area.
- One accent, one meaning: red is the find and its measurement.

## Pitfalls
- From far away a dense cloud reads as a flat carpet: go close and low.
- Leftover low vegetation stripes after a peel: finish the cut slightly below ground.
- Scan striping is real; do not frame a reveal on it at grazing angles.
- A ribbon of stripes standing in for a cloud: draw dense points over real elevation so the ground has relief.
- A legend crowding the frame edge: one corner block of three lines, inside the safe area.

## Demo film
A 40 s guest-length proof on one real site (for example an old field system under a public forest, from an open
national survey), the signatures spent in order. Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-6 s | Straight-down aerial photo of the forest; a scan line turns it to points; crane to oblique | photo-to-points | place and dataset in the corner |
| 6-10 s | Low push over the canopy points, trees standing up | focus | point count |
| 10-17 s | Cutting plane steps down by height, canopy lifting away layer by layer; half a second of air only | canopy-peel | "old field walls (traced)" |
| 17-23 s | A front condenses the ground into lit stone; the walls light up one by one | condense | the count of fields |
| 23-30 s | Plane across one wall bank; the profile glows red and its chart grows beside it | section-cut | bank height in metres |
| 30-35 s | Rising pull-back over the whole survey, the unmeasured cloud dim | context | area in hectares |
| 35-40 s | Slow orbit drift, wind in leaves returns | breath | credit line |

## Kit
Kit: coming (templates/styles/laser-scan/kit/).
