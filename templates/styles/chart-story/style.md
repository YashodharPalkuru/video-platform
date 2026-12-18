# Style: Living Chart

The video is one chart that tells a story, drawn as code: real data drawn mark by mark on cream paper by a two-colour
pencil, with handwritten notes pinned to the numbers. The chart is the camera and the rhythm: every move is a chart
move (a mark lands, an axis grows, the scale changes, the chart changes form, a note is pinned). Look and Images are
skipped.

## Order
Topic → Facts → **Data** → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
The data comes before the story: the story is what the data says.

## Scenes, act by act
1. Give every shot `"scene": "chart-story-<shot id>"` (as a guest: `"style": "chart-story"` with an `"intent"`).
2. Put the dataset in the video folder (`data/` as CSV) with its source, licence and date, and pick the chart the data
   asks for: bars or a race for ranking, scatter for relationships, units for people, slope for before and after,
   lines or stripes for change over time, a map for place.
3. Write one file per act in `scenes/src/` exporting `SCENES`, imported in `scenes/src/episodes.ts`.
4. Three stills first (the empty plot with its question, the pencil drawing a series with a note, the full chart),
   then act one for the owner's pick, then the rest.

## Sources and facts
- Open, traceable data only (government statistics, research datasets, public-domain or CC BY with credit). Name the
  source under the chart and in the credits.
- Read columns by header name, never by position; every number the voice says is printed in `facts.md`.
- You change the framing, never the numbers. Never extend a series past the real record; the next value is an empty
  dashed slot.

## Code
- One sheet of paper in world space with a 2D camera (x, y, zoom). Notes are pinned in data space (a value plus a
  pixel offset) so rescales keep the layout; early notes move to a memory area at the side.
- The pencil is drawn, not a photo: a hex body, half blue, half red, only the tip end in frame from the lower right,
  with a soft shadow that grows with lift.
- Deterministic only.

## The look
- Cream paper with faint fibre and a dot grid; warm dark ink for axes and series; pale grey grid.
- Colour means one thing: the value (a diverging ramp centred on a meaningful reference, or one sequential ramp). Pale
  values stay pale; never stretch a ramp for drama.
- The two pencil colours have meanings: blue for notes and memories, red for the one mark that matters (on Bit
  Explorer: you, or the record). A change of pencil colour marks a turn.
- Type: Newsreader for the headline and caption, IBM Plex Mono for ticks, a handwriting face (Caveat) for Latin
  notes, Noto Sans Devanagari / Noto Sans Telugu for Indic notes and labels (with a pencil texture). Notes and ticks
  ≥ 40 px.
- One idea on screen at a time: not a dashboard.

## Motion
- Marks land on a musical grid; to speed up, divide the beat rather than raising the tempo.
- The pencil acts: lifts before each tap, lands with a small rebound, hesitates before an important mark, hurries
  in dense passages, leaves at the end.
- Rescales click in eased steps; a change of chart form sweeps mark by mark. No fades to blank, no dissolves.

## As a guest scene
- For one number or trend inside another style's video.
- Enter as a sheet of paper sliding into the host's world and the camera pushing onto it, or a spoken number in the
  host dropping to become the first mark. Exit by the pencil leaving and the sheet shrinking to a card, or the last mark
  lifting off to become the next host shot's dot.

## Hard rules
- Every mark is a real number from the data file; bars and counts are in true proportion.
- No captions over a signature chart move or a silence.
- Text ≥ 40 px, nothing off screen, one accent meaning.

## Pitfalls
- Notes colliding with later data: pin them to data values, use the memory area.
- A frame break too fast to see: hold the broken state at least half a beat.
- The pencil body covering fresh marks: steepen its angle.

## Kit
Kit: coming (templates/styles/chart-story/kit/).
