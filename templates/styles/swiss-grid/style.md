# Style: Bold Grid (swiss-grid)

Flat graphic design that moves: a page with a strict grid, black type and bars, light greys, and one signal colour.
Claude writes every shot as Remotion code and times each snap to a beat and a spoken word. It works as a whole video
(a calm, exact explainer for tech and science topics), as titles, or as a guest scene for a rule, a list or a number.
No generated images: Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Soundtrack before scenes: the pulse sets the snap durations, and the voice's word times set when they land.
As a guest or title: mark the shot `"style": "swiss-grid"` with an intent, then Voice → Scenes → Build.

## Scenes, act by act
1. Decide the system first: grid (12 columns, about 96 px margins, 24 px gutters), what the columns and rows mean for
   this topic, the signal colour and what it stands for, and whether there is an exception.
2. Give every shot `"scene": "swiss-grid-<shot id>"` in shots.json and write one file per act.
3. Draw three still frames of the first act (a spread, a count, a giant numeral) and show them before animating.
4. Animate the first act, show the owner, then the rest.

## The look
- **Essence.** Graphic design that moves on a strict grid: flat paper, black type and bars, light greys, and one signal
  colour. Because every element obeys the system, the one thing that breaks it becomes the story.
- **What it is not.** It is not a comic page (no panels, no figures, no hand-drawn line, no speech) and not a data
  chart (a bar here is graphic weight unless the grid says it stands for a value, and then its length is exact). It is
  also not a keynote slide (no gradients, no device renders, no centred stacks) and not lyric-video type (words never
  fly, spin or bounce).
- **Colours and their roles.** `page` (#eae9e5) is the ground of every frame. `paper` (#ffffff) is a sheet laid on the
  page: a spread, a card, a module that is being singled out. `ink` (#111111) is all type, bars and the knife line.
  `grey` (#b9b7b1) is the quiet second level: secondary bars, notes, the unit beside a numeral. `greyLight` (#d6d4ce)
  draws the grid itself and empty modules, decoration only.
- **The accent.** `signal` (#e30613) is the accent and marks only the one exception (the record, the outlier, the
  rule that breaks): one accent, one meaning. Units, chapter blocks and counters are ink or grey, never signal. Black
  type may sit on the signal colour.
- **Grid.** 12 columns, 96 px margins, 24 px gutters, a baseline grid of 12 px; columns and rows mean something for the
  topic (hours, floors, years, steps). Bars and blocks are at least one full module wide; merged cells are one bar.
- **Type, sizes per role at 1080p.** One family, Inter in several weights (Noto Sans Devanagari / Noto Sans Telugu for
  Indic lines), flush left, ragged right. Giant numeral: 560-760 px, optically flush left. Statement (the line the
  voice says): 96-140 px bold. Lead-in above a statement: 48-56 px in grey. Caption rows and technical notes (module
  size, a counter, the off-grid readout): 40-44 px medium with a rule above. Section numeral: 320 px.
- **Composition.** The frame can be a spread: left page the rule or statement, right page the thing it acts on. Big
  white space is part of the layout. Captions start at a column edge, never in a bar at the bottom.

## Motion
- One snap curve for everything that arrives (slow start, fast middle, firm stop); linear for lines being drawn and
  for the exception.
- Durations are note values: at 120 BPM an 8th is 0.25 s and a snap takes 1-2 8ths. Every snap starts early and lands
  on the beat, on a whole frame.
- Words enter by rising out of a clip from below their baseline and leave upward. Never fade, fly or spin.
- A landed statement holds at least 2 s; the frame is never fully still longer than 4 s.
- Deletion is a knife: an 8 px line crosses in 0.25 s, the element collapses to its middle.
- Ripples run outward from their cause in order of distance, one module per 16th note.
- The camera only moves with the snap curve, and only on a beat.

## Sound
- **Sync.** One dry print-shop sound per landing: a clack when a word lands, a slap on a wipe, a snick on a knife cut,
  a thump when a bar lands, the stamp on the giant numeral. One instrument joins per new rule.
- **Mix.** Voice 9 dB over the pulse. The giant numeral's stamp is the loudest moment; nothing else reaches it.
- **Silence.** No ambience: the room is dry. Before the giant numeral the music stops dead for 1 beat of full silence;
  a section can also end on a hard stop to silence on a downbeat.

## As a guest scene
- For one exact beat inside another style's video: a record number, a rule, a list of steps, a chapter card. Run it
  4-8 s.
- In through grid-wipe (thin grid lines draw over the host's last frame and a paper field wipes along one of them) or
  module-push (a panel of the host frame is outlined in the signal colour and the camera pushes until it is the whole
  grid). Out: a knife line collapses the layout and the host opens from it, or pull back until the layout is one
  module of the host's next shot. The signal colour and the grid never leak into host shots.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md. When bars stand for values, their lengths are
  in proportion to the values; otherwise they are plain graphic form, not a chart.
- Labels at least 40 px (small corner notes included). Every word inside the frame, within the 96 px margins.
- Meaningful lines (the knife, rules under captions, bar edges) at least 8 px; grid lines are texture.
- One signal colour with one meaning for the whole video.
- For Telugu and Hindi lines, keep the same grid; check the taller script fits its row before animating.

## Pitfalls
- A layout that is only tilted is not a stronger layout: use one bold diagonal, a bigger signal element, a bleed.
- Elements that share the camera leak into other shots: draw them only while they are on screen.
- Snaps that start between frames flicker: put every onset on a whole frame.
- A layout crowded with thin columns reads as a spreadsheet: widen the modules.
- Red on the chapter block or the unit: set them in ink, so red stays the exception.
- Sub lines and chapter labels set smaller than 40 px: raise them to 40 px or cut the words.

## Demo film
A 40 s piece on how a standard shipping container changed trade, spending every signature in order. Render under
`demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-3 s | Spread: the statement left, a container drawn as one bar right | establish | statement held 2.5 s |
| 3-11 s | Four rules land on the left page (one size, one lock, one crane, one ship); the box on the right changes with each; pull to a wall of 9 | programme | the wall held 2 s |
| 11-16 s | 16 ports as black blocks; one red block drifts in off-grid; the readout turns to off grid | the-exception | the port named, held 2 s |
| 16-21 s | The old steps (unload, sort, carry, reload) listed; the knife crosses "sort" and "carry" | knife-delete | the list re-flows, held 2 s |
| 21-26 s | Two equal cells: hours to load in 1955 and today | compare | held 3 s |
| 26-33 s | Silence for a beat; the cost-per-tonne numeral climbs in and lands with the stamp | giant-numeral | the number held 2.5 s |
| 33-40 s | One page pan to the end spread; a rule draws across the white | breath | title flush left, held 3 s |

## Kit
Kit: coming (templates/styles/swiss-grid/kit/)
