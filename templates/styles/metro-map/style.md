# Style: Metro Map

Every shot is part of one metro-style diagram printed on a sheet of paper, drawn as code: lines only at 0, 45 or 90
degrees, white stops, outlined interchanges, water as flat blue bands. Glowing pen tips draw the network while a real
perspective camera (with depth of field) moves over the sheet lying on a dark table. Works for real networks and for any
topic told as lines and stations (a roadmap, a career, a supply chain). Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → **Network data** → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Scenes, act by act
1. Give every shot `"scene": "metro-map-<shot id>"` (as a guest: `"style": "metro-map"` with an `"intent"`).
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
- **Essence.** A diagram printed in ink on one sheet of paper: eight directions only, every corner one radius. A line
  exists only as far as its pen tip has travelled, and the camera treats the sheet as an object on a table.
- **What it is not.** It is not a real terrain map (no relief, no imagery, no true coastlines: geography is bent to the
  8 directions too), and not a glowing circuit board (no light running in copper, no dark board: this is ink on warm
  paper under daylight). It is never a flat slide either: tilt, focus and the sheet edge keep it physical.
- **Ground.** `paper` (#f3eee3), warm off-white with faint tooth and fibres fixed to the sheet; the sheet lies on
  `table` (#1b1918), seen at its edge in wide and low shots. `water` (#b7d6e6) is flat blue bands for rivers, lakes
  and coast, set along the 8 directions.
- **Ink.** `ink` (#1d1b19) for station outlines, interchange capsules and names; `grey` (#8a837a) for second-language
  lines, the cartouche note and anything veiled or not yet open.
- **Lines.** `line-blue` (#1f5fbf), `line-green` (#1e9a55), `line-amber` (#f0a020), `line-purple` (#7a3fa0) and
  `line-teal` (#00909a) are line identities only, one per line, about 10-14 px wide where they land. Mode is shown by
  line form (solid, thin, hollow, dashed under water), never by colour.
- **The accent.** `accent` (#e5484d) means "you" or the story's verdict: the you-are-here dot and the stamp of a
  verdict, and only that: one accent, one meaning. No ordinary line uses it unless it is the story's own line, and
  then the dot is drawn twice the line's width with a white outline.
- **Type, sizes per role at 1080p (measured where it lands: size on the sheet × zoom × tilt).** Hub names: Inter
  bold 56-64 px. Interchange names: Inter semibold 48 px. Ordinary stop names: Inter semibold 40-44 px, hidden by zoom
  level when they would land smaller. Callout date figures: Inter heavy 96 px, with one line of text at 48 px. The
  cartouche title: 72 px. The corner counter: drums with 64 px figures and a 40 px label. Noto Sans Devanagari / Noto
  Sans Telugu for Indic at the same sizes; one language per text line.
- **Labels** have a paper-coloured halo and are placed once, before the first frame, against the finished network.
- The title is printed on the map (a corner cartouche, a callout); the video closes on the whole network.

## Motion
- Pen tips move steadily at about 0.1 of the frame a second, slowing on each station, never stopping mid-segment. When
  riding a tip, widen the view rather than rush; names show in the held shot after the ride.
- A stop pops from 60% with a small overshoot in about 0.3 s and a ring that fades in 0.6 s; an interchange falls from
  above in 0.4 s and its rings spread for 0.9 s. Start a second line's tip at least 0.5 s after the first has reached
  the shared station, so the capsule reads as an arrival.
- A landed name or counter value holds at least 1.5 s; a verdict holds 2.5 s.
- Nothing already built moves: geometry, labels, paper, light. Small trains run only on finished track.

## Sound
- **Sync.** A felt-tip glide under every drawing tip; a pluck on each stop as it lights; a falling whistle and a low
  thump on each interchange landing; a ratchet tick per counter drum step; paired rail clacks for each train.
- **Mix.** Voice about 9 dB over the music. Each new line adds one voice to the running pattern instead of raising the
  tempo. The main interchange landing and the final whole-network view are the loudest moments.
- **Silence.** One beat of near silence (music down about 18 dB, room tone only) before a verdict, then the two-note
  station chime. Under water the whole mix muffles until the line surfaces.

## As a guest scene
- For one moment about connections: a route, two things meeting, where you are in a system.
- Enter on a round-shape match (a dot, coin or wheel in the host becomes a station dot) or by tilting down onto the
  sheet lying in the host's world. Exit by pushing into one station dot that matches the next host shot, or by rising
  until the sheet edge shows and the table becomes the host's ground.

## Hard rules
- Every segment at 0, 45 or 90 degrees, every corner one radius.
- On screen only names, dates and numbers from `facts.md`.
- Station names at least 40 px where they land, lines at least 10 px on screen, nothing off screen: every landed name,
  callout and the counter stay inside the 5% safe area.
- One accent, one meaning: red is "you" or the verdict.

## Pitfalls
- A top view all the way through reads as slides: tilt, focus and the sheet edge make it an object.
- Parallel lines sharing a corridor collide: offset them evenly and let one capsule hold the station.
- Paper texture too loud turns the sheet into plaster: keep the paper's value within about ±3%.
- Station names cut at the frame edge as a ride ends: end the ride on a held framing with every new name inside.
- Labels shrunk to fit a wide shot: hide minor names by zoom level instead.

## Demo film
A 45 s piece on how one city's metro grew from its first line to today, the signatures spent in order. Render under
`demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-5 s | A coin on the table match-cuts to the first station dot; pull back to the sheet and its cartouche | establish | the map's name in the cartouche |
| 5-13 s | The first line drawn by its pen tip at a low tilt, stops popping with plucks | pen-tip | opening year in a callout, held 2 s |
| 13-18 s | The second line arrives; the interchange capsule falls and lands with rings in both colours | interchange-drop | the year the lines met |
| 18-25 s | A third line crosses the river: dashed under water, muffled, surfacing on the far bank | under-water | length of the river crossing |
| 25-32 s | Top view; each new station of the last decade pops, the counter rolls | count | station total lands as it is said |
| 32-38 s | Veil over the network, one segment lit, the red dot on the viewer's own stop | you-are-here | "you are here", held 2.5 s |
| 38-45 s | Beat of silence, two-note chime, slow rise to the whole finished network, sheet edge in view | breath | credit printed in the cartouche |

## Kit
Kit: coming (templates/styles/metro-map/kit/).
