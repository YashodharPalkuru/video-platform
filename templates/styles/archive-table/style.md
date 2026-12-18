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
- The table glows a near-white cool grey with a thin aluminium frame and a dark desk beyond. Film and glass let the
  light through; paper glows at its edges; solid things read darker than the table.
- Keep each object's real damage (torn corners, folds, pencil marks). Do not regrade the archive into a colour
  scheme; a weak positive may be gently levelled.
- One signal colour for marks, readings and anchors only: rings, crop corners, underlines, leaders, the verdict.
  Never as a fill behind a picture, never as decoration.
- Labels hang from an anchor dot by a short leader. A reading sits in a dark card: a small label above, the reading
  large, the source (catalogue number or the original wording) below.
- Ink text on light areas, paper-white text on dark cards; never colour text on colour.

## Motion rules
- The camera glides across the table, slows so the lens can land, then pushes. The lens drops in, it does not slide.
- Lines draw on in a fraction of a second; text wipes in from its leader side; numbers count and land with the voice.
- The table and the objects' content never move, except inside a photograph given depth.
- Transitions are made by the lens and the glide only: no cuts to black, fades or page turns between objects.

## Hard rules
- Every object on screen is real and credited; every reading on screen comes from its record or facts.md.
- Text ≥ 40 px for labels and reading cards (the source line under a card may be smaller, like a credit). Nothing
  in the bottom subtitle band, nothing leaving the frame while it is read: hold the camera or fix the card on screen.
- Telugu and Hindi readings in Noto Sans Telugu / Noto Sans Devanagari; when quoting a Telugu document, show the crop
  of the real line and put the reading underneath, never retype it as if it were the original.
- No faces generated or drawn into photographs; people in photographs are as they were.
- Credits for every scan in the end card and the description.

## Pitfalls
- Depth in a photo with people from a single depth layer tears them: cut upright subjects into layers, keep moves
  small.
- Sepia or halftone creeping in to "look old".
- Too many objects: five well-chosen ones beat fifteen glimpses.

## Kit
Kit: coming (templates/styles/archive-table/kit/).
