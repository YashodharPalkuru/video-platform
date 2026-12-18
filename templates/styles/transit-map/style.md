# Style: Metro Map

Every shot is part of one metro-style diagram printed on a sheet of paper, drawn as code: lines only at 0, 45 or 90
degrees, white stops, outlined interchanges, water as flat blue bands. Glowing pen tips draw the network while a real
perspective camera (with depth of field) moves over the sheet lying on a dark table. Works for real networks and for any
topic told as lines and stations (a roadmap, a career, a supply chain). Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → **Network data** → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Scenes, act by act
1. Give every shot `"scene": "transit-map-<shot id>"` (as a guest: `"style": "transit-map"` with an `"intent"`).
2. Build the network once as data (`network.json` in the video folder): lines, stations, dated states. Route every
   segment on the 8 directions and check them all before drawing.
3. Place labels once against the finished network, so they never jump as lines arrive.
4. Write one file per act in `scenes/src/` exporting `SCENES`, imported in `scenes/src/episodes.ts`.
5. Three stills first (a tip drawing with stops lighting, a tilted view with depth of field, the whole network), then
   act one for the owner's pick, then the rest.

## Sources and facts
- Real networks: use the owner's data first, otherwise operator and government open data, each figure checked in two
  sources. Published line colours and station names are facts; logos and official line bullets are not: never use
  them, and say on screen that the map is unofficial.
- A topic as a network: every station is a real item from `facts.md`.
- The map must be full enough to carry the video: several lines, interchanges and a piece of geography, so wide shots
  are network, not empty paper.
- Counters land only on sourced values; they spin between them, never through invented in-between numbers.

## Code
- Two passes: ink the network into a texture for the area the camera sees, then show it on a lit paper plane through a
  perspective camera with depth of field.
- Paper: warm off-white with faint tooth and fibres fixed to the sheet; one raking light; the sheet edge on a near-black
  table. Paper inside a hollow line is erased, not painted.
- Deterministic only.

## The look
- Line colours mean identity only (one per line, evenly spaced hues). Mode is shown by line form (solid, thin, hollow,
  dashed under water), never by colour.
- One accent: the channel's (red on Bit Explorer, "you"): the you-are-here dot, the stamp of a verdict. No ordinary line
  uses that red unless it is the story's line.
- Type: Inter for station names and callouts, Noto Sans Devanagari / Noto Sans Telugu for Indic; one language per text
  line. Station names must be ≥ 40 px where they land on screen (size on the sheet × zoom × tilt); hide minor names by
  zoom level, not by time.
- The title is printed on the map (a corner cartouche, a callout); the video closes on the whole network.

## Motion
- Pen tips move steadily, slowing at stations; a stop pops with a small overshoot and a ring; an interchange lands
  with weight (a falling capsule and rings in both colours).
- When riding a tip, keep its speed on screen moderate (widen the view rather than rush).
- Nothing already built moves: geometry, labels, paper, light. Small trains run only on finished track.

## As a guest scene
- For one moment about connections: a route, two things meeting, where you are in a system.
- Enter on a round-shape match (a dot, coin or wheel in the host becomes a station dot) or by tilting down onto the
  sheet lying in the host's world. Exit by pushing into one station dot that matches the next host shot, or by rising
  until the sheet edge shows and the table becomes the host's ground.

## Hard rules
- Every segment at 0, 45 or 90 degrees, every corner one radius.
- On screen only names, dates and numbers from `facts.md`.
- Labels ≥ 40 px where they land, nothing off screen, one accent meaning.

## Pitfalls
- A top view all the way through reads as slides: tilt, focus and the sheet edge make it an object.
- Parallel lines sharing a corridor collide: offset them evenly and let one capsule hold the station.
- Paper texture too loud turns the sheet into plaster.

## Kit
Kit: coming (templates/styles/transit-map/kit/).
