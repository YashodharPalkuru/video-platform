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
- **Essence.** One chart is the whole film; every mark is a real number put down by a pencil you can see, and every
  move is a chart move. A human scale (notes in handwriting), a performer (the pencil) and the data heard as notes.
- **What it is not.** It is not a dashboard (one idea on screen at a time, never tiles of numbers) and not a clean
  vector infographic or keynote chart (no flat sans-serif slides, no gradients, no icons: this is graphite on paper).
  It is not a map story either: a map only appears as one chart form, never as terrain.
- **Ground.** `paper` (#f5eedf), cream with faint fibre and a dot grid in `grid` (#cfc5b4).
- **Ink.** `ink` (#2a241e) for axes, series and the headline; `graphite` (#55504a) for the pencil's grain on every
  stroke, ticks and struck-out headlines. Strokes are 8-10 px with pencil texture, never flat vector.
- **Value colour.** When colour carries the value it uses one ramp only: `ramp-cold` (#2166ac) through `ramp-mid`
  (#f7f2ea) to `ramp-warm` (#b2182b), centred on a meaningful reference. Pale values stay pale; never stretch a ramp.
- **The pencil's two ends.** `pencil-blue` (#2f5fa8) writes notes and memories. `accent` (#e5484d) is the pencil's
  red end and marks only the one mark that matters (the record, or "you"): one accent, one meaning. A change of
  pencil colour marks a turn in the story.
- **Type, sizes per role at 1080p.** Headline (the chart's own title, Newsreader): 72-84 px. The landed value on a
  key mark: Newsreader 96 px. Handwritten notes (Caveat, or Noto Sans Devanagari / Noto Sans Telugu with pencil
  texture for Indic): 48-56 px. Tick and axis labels (IBM Plex Mono): 40-44 px, with half the ticks dropped rather
  than shrunk. The figure caption (subtitle): Newsreader 44 px, at most 2 lines. The source line may be 28 px.
- One idea on screen at a time; early notes move to a memory area at the side.

## Motion
- Marks land on a beat grid (about 96 bpm, an eighth note per mark at the densest); to speed up, divide the beat
  rather than raising the tempo.
- The pencil acts: lifts 0.15 s before each tap, lands with a small rebound, hesitates up to 0.5 s before an important
  mark, hurries in dense passages, leaves at the end.
- Rescales click in 3-4 eased steps of 0.25 s; a change of chart form sweeps mark by mark over 2-4 s. A landed number
  or note holds at least 2 s. No fades to blank, no dissolves.
- Never moves: a pinned note against its value, the paper.

## Sound
- **Sync.** A graphite tap on every mark as it lands, its pitch the mark's value; scratching for exactly as long as a
  note is written; one ratchet click per rescale step; a paper rip on the frame break; a wooden click on the pencil flip.
- **Mix.** Music ducks about 11 dB under the voice, and the voice never talks over a break, a morph or a silence.
  Foley stays light except the key taps; the frame break is the loudest moment of the video.
- **Silence.** True silence for one beat before a key mark, a morph or a verdict; the first tap after it is the turn.

## As a guest scene
- For one number or trend inside another style's video.
- Enter as a sheet of paper sliding into the host's world and the camera pushing onto it, or a spoken number in the
  host dropping to become the first mark. Exit by the pencil leaving and the sheet shrinking to a card, or the last mark
  lifting off to become the next host shot's dot.

## Hard rules
- Every mark is a real number from the data file; bars and counts are in true proportion.
- No captions over a signature chart move or a silence.
- Text at least 40 px (the source line excepted), meaningful strokes at least 6 px, nothing off screen: notes,
  ticks and the broken top of the plot stay inside the 5% safe area.
- One accent, one meaning: red is the one mark that matters.

## Pitfalls
- Notes colliding with later data: pin them to data values, use the memory area.
- A frame break too fast to see: hold the broken state at least half a beat.
- The pencil body covering fresh marks: steepen its angle.
- Axis labels and units shrunk under the 40 px floor: raise them to 40 px or drop them into the headline.
- Clean vector marks in a sans face: give every stroke graphite grain and write notes by hand.

## Demo film
Built: `demo/chart-story.mp4`, 34.8 s, all six library scenes in catalog order joined by the style's camera moves. Rendered by design-studio ShowcaseStyleDemo on kit 0.33.24.

- 0-4.4 s: bar-build: AI chips shipped, 2019-2024; the bars rise in turn, the last one lands in red and a note points to it: one year changed the curve.
- 4.4-8.7 s: line-reveal: compute used to train AI, 2003 to 2014; the line draws itself left to right, notes land at 2010 and 2014, and the bend at 2012 is ringed and named.
- 8.7-14.6 s: one-mark (one-mark): in close-up the pencil lands one red mark and writes the note beside it, the first shop in a garage; the camera eases back to the empty axis it sits on.
- 14.6-21 s: empty-cell (empty-cell): five years of launches, the last in red; a dashed slot draws itself for next year and the pencil hovers over it, trembling, then lifts away: and next year?
- 21-27.3 s: break-frame (break-frame): a week of views climbs a mark per beat, the pencil hesitates, and Sunday tears through the top of the plot; the axis ratchets to the new range in four clicks and the scar stays.
- 27.3-34.8 s: morph (morph): three bars of hires sweep, cell by cell, into one grid of 28 squares, one per person, and the total lands.

## Kit
Kit: coming (templates/styles/chart-story/kit/).
