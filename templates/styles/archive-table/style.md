# Style: Archive Desk (archive-table)

Real archive objects (photographs, glass plates, letters, telegrams, maps, records) lie on a cool backlit table. A
magnifier comes down on one, and inside the lens the object changes: a negative turns positive, one line of a letter
lights up, a figure lifts off a ledger, a photograph opens into gentle depth. Each object carries its real catalogue
number, date and source. Clean and modern, never a vintage filter. Claude writes the table, lens and marks as
Remotion code around real scans; nothing in the objects is drawn or generated, so the Look and Images steps are
skipped.

## Order
Topic → Facts → **Sources** (find the scans) → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review →
Audit → Publish.
The story is written after the objects are found: the evidence decides what the video can say.

## Sources (before the story)
- Only public domain, CC0 or CC BY scans (credited), from open collections that publish a catalogue record: national
  libraries and archives, museums with open-access programmes, state archives. "No known restrictions", share-alike
  or unclear terms: name the terms to the owner and ask before using.
- For a channel's or a family's own history, ask the owner for their scans and their right to use them.
- Save each scan in the video's `sources/` folder with its record: holder, identifier, date, title, licence, URL.
  Every claim on screen goes in facts.md with the record it comes from (quoted wording when there is one).
- Prefer large scans: the lens enlarges about 2.5 times, so a small scan will look soft. Choose objects by scan size.
- For Telugu and Indian history: land records, old maps, temple inscriptions' estampages, early photographs of towns
  and railway works are good objects. Never stand a generated image in for an archive object, and never present a
  modern illustration as a historical record.

## Scenes, act by act
1. Give every shot `"scene": "archive-table-<shot id>"` in shots.json.
2. Lay out the table once in `scenes/src/<slug>-table.tsx`: each object with its scan, centre, rotation and true size,
   its record, and the points of interest inside it (a line, a face, a date).
3. One file per act exporting `SCENES` with `'archive-table-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
4. Three stills first (whole table, a lens landed, a reading card), then the first act, owner pick on step "scenes",
   then the rest.

## Code
- Until this style's kit lands, keep the table, object placement, magnifier (enlargement with a slight edge bend),
  marks and reading cards in `scenes/src/<slug>-table.tsx`.
- One camera (centre, zoom, small roll) for the table and every mark; marks drawn inside the lens use the lens's own
  mapping so they stay on the object.
- Beats from the voice's word times (`useWhen` pattern from `templates/styles/comic/kit/time.tsx`). Deterministic.

## The look
- **Essence.** Real archive objects on a cool backlit table; a magnifier is the door into each one, and inside the
  lens the object changes state. Every object keeps its real catalogue number, date and source.
- **What it is not.** It is not a newspaper-clipping collage (no halftone dots, no yellowed paper grade, no torn-tape
  scrapbook) and not a chart explainer (no axes or bars: the numbers live on the objects). It is also not a slideshow
  of old photos with a slow zoom: every move goes through the lens or the glide across the table.
- **Ground.** The `table` (#f5f8fa) glows a near-white cool grey inside a thin aluminium `frame` (#a9afb5); the `desk`
  (#1c1e21) is the dark room beyond it. Film and glass let the light through, paper glows at its edges, solid things
  read darker than the table.
- **Objects.** Keep each object's real damage (torn corners, folds, pencil marks). Never regrade the archive into a
  colour scheme; a weak positive may be gently levelled.
- **Ink and cards.** `ink` (#16181b) is all text on the lit table. A reading sits on a dark `plate` (#101113) card with
  `paperWhite` (#fbf9f4) text: a small label above, the reading large, the source (catalogue number or the original
  wording) below. Never colour text on colour.
- **The accent.** `accent` (#ff5f24), a signal orange, means "this is the evidence the voice is pointing at", and only
  that: one accent, one meaning. It draws rings, crop corners, underlines, leaders and the verdict stroke; never a fill
  behind a picture, never decoration, never a title colour.
- **Type, sizes per role at 1080p.** The reading on a card: IBM Plex Mono 90-120 px. Card label above it: Plex Mono
  42 px. Object tags (catalogue number and date on a leader): Plex Mono 40-44 px. Titles and the one name a photograph
  carries: Source Serif 4, 72-96 px. The source line under a card: 32 px, treated like a credit. Telugu and Devanagari
  at the same sizes in Noto Sans.
- **Marks.** Rings, leaders and underlines are 6-8 px at 1080p; crop corners 8 px. At a reading the object fills at
  least a third of the frame height.

## Motion
- The camera glides across the table at no more than 0.12 of the frame a second, slows over the last 0.5 s, the lens
  drops in (0.4 s ease-out, no slide), then the camera pushes into it over about 1.5 s.
- Lines draw on in 0.3-0.6 s; text wipes in from its leader side; counters roll for 1 s and land with the voice.
- A reading card holds at least 2 s; the frame never sits fully still for more than 4 s, except a compare.
- No overshoot anywhere: every curve is smooth and settles without a bounce.
- The table and the objects' content never move, except inside a photograph given depth (a dolly of 3% at most).
- Transitions are made by the lens and the glide only: no cuts to black, fades or page turns between objects.

## Sound
- **Sync.** A glass clack with a small ring on every lens landing; a paper sweep the length of each glide; a soft
  tick on each counted line as it lights; a pen stroke exactly as the verdict is struck.
- **Mix.** Felt piano, a few strings, glass or bowed metal for the moments of seeing; no drums. Music about 12 dB under
  the voice, ducking a further 4 dB while it speaks. The verdict stroke is the loudest single sound of the video.
- **Silence.** About 1 s before a reveal or a verdict, everything drops to the table's hum; the first sound after it
  is the lens, the place's air or the pen. Inside a photograph, that place's air replaces the hum.

## As a guest scene
- Use it for one moment about a real document or photograph inside another style's video: the record that proves a
  claim, the founding photograph. About 6-10 s, never for an idea without an object.
- In: the host's picture shrinks into a print that drops onto the lit table and the lens lands on it, or a round lens
  opens in the host frame. Out: push into the last photograph until it becomes the host's next picture, or close the
  lens back to a circle. The table, the accent and the card design never leak into host shots.

## Hard rules
- Every object on screen is real and credited; every reading on screen comes from its record or facts.md.
- Text at least 40 px for tags, labels and reading cards (the source line under a card may be smaller, like a credit).
- Meaningful lines (rings, leaders, underlines) at least 6 px.
- Nothing off screen: tags, leaders and cards stay inside the frame while read, and out of the bottom subtitle band;
  hold the camera or fix the card on screen.
- One accent, one meaning: orange marks the evidence being pointed at, nothing else.
- Telugu and Hindi readings in Noto Sans Telugu / Noto Sans Devanagari; when quoting a Telugu document, show the crop
  of the real line and put the reading underneath, never retype it as if it were the original.
- No faces generated or drawn into photographs; people in photographs are as they were.
- Credits for every scan in the end card and the description.

## Pitfalls
- Depth in a photo with people from one depth layer tears them: cut upright subjects into layers, keep moves small.
- Sepia or halftone creeping in to "look old": keep the grade neutral; age is in the objects.
- Too many objects: five well-chosen ones beat fifteen glimpses; cut to five.
- A title covered by the first print: keep titles on clear table, bring prints in after the title has held 2 s.
- Placeholder pictures (grey boxes, bar-chart "photos") left in a scene: every object must be a real scan.
- A loupe that only zooms: the lens must change the object (develop, light a line, open into depth).

## Demo film
A 50 s piece on a town's railway station, told through five real scans, the signatures spent in order. Render under
`demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-4 s | Table switches on in the dark; rise over five objects laid in date order | establish | the title in serif on clear table, held 2 s |
| 4-11 s | Lens drops on a glass plate of the station under construction; develops from the centre out | negative-develops | the year on a tag as it is said |
| 11-15 s | Rise out, glide to the opening-day timetable | cause | paper sweep, slows onto the page |
| 15-22 s | Lens on the timetable; the first train's line lights, underline, the time lifts into a card | line-lights-up | the departure time, held 2.5 s |
| 22-29 s | Two cards: a newspaper's opening date and the railway register's date | two-records | the misprinted date struck through |
| 29-38 s | Push into the station photograph; it opens into depth, a slow dolly | breath | no marks, the place's air |
| 38-46 s | Rise to the whole table; each tag flies into one dated list | table-index | five entries, a tick each |
| 46-50 s | The table dims; the photograph alone stays lit | context | credits for every scan |

## Kit
Kit: coming (templates/styles/archive-table/kit/).
