# Style: Cartoon History (history-comic)

History and geopolitics told as a cartoon on a printed old map. The sides (kingdoms, countries, states, companies)
are cut-paper figures with brass pins at the joints, big round heads and swappable expressions; they hop, argue and
grab land on a map printed on cream paper. Land never just changes colour: it is cut out along a dotted line, slapped
down as a new paper patch, torn off, pasted over. The whole video is one comic page on a table, a panel per moment,
and the camera travels between the panels.

It is **hybrid**: the puppets are generated images (a face drawn in code reads as a mannequin), while the map,
panels, patches, pins, tags and all lettering are drawn in Remotion code. The Look step is skipped (the look is
fixed by this style); the Images step makes the puppet sheets.

## Comic or Cartoon History?
- Pick **comic** (Comic book) for a general explainer told in ink panels: a machine, an idea, a story with objects,
  halftone and bursts, no maps at the centre and no characters with faces.
- Pick **history-cartoon** when the subject is who held what land, when and why: kingdoms, borders, treaties, wars,
  trade routes, elections, states being formed. The map is the stage and the sides are characters.
- As a guest: an explainer in another style can borrow one history-cartoon scene for "how this border came to be".

## Order
Topic → Facts → Story → Shots → **Images** (puppet sheets) → Voice → Soundtrack → **Scenes** → Build → Review →
Audit → Publish.
Facts carry every date, border and ruler, with sources. Borders for each date are decided before any panel is drawn.

## Images: the puppets
- One puppet per side, and at most four sides in a video. A puppet personifies a side, never a real person and never
  a deity: dress it in era-correct clothes and headgear of that side's people (a Kakatiya-era warrior's dhoti and
  turban, a Vijayanagara noble's long coat, a colonial company clerk's coat and hat), not a caricature of an
  ethnicity. Say in the narration who the actual party was when the costume simplifies it.
- First a **reference sheet** per puppet: full figure, front three-quarter, flat cut-paper look with a cream card
  edge, on flat pure green (#00FF00), no text. Every later image passes this sheet as the reference and repeats the
  same described features (head shape, headgear, colours, one prop).
- Then the parts and poses the story needs: a body in a few poses (stand, hop, lean back, lunge, arms crossed) and
  a set of heads (calm, angry, smug, shocked, sad). Plan the count with the owner before generating and say it:
  for example "two reference sheets, then 5 poses and 4 heads each, 20 images".
- Prompt rules: "cut-paper cartoon puppet, flat printed colours with slight paper texture, visible brass split pins
  at shoulders, elbows, hips and knees, oversized round head, thin cream card edge around the silhouette, flat pure
  green background, no text, no letters, no flags, no symbols, original character not resembling any real person".
- The image tool is the channel's `explainer.images` in channel.yaml: `codex` (ChatGPT images) or `agy` (Gemini).
  Gemini's quota is about a dozen images before a long wait, so plan the set and generate references first.
- Key out the green, keep the card edge, save parts in `videos/<slug>/images/puppets/<side>/`.

## Scenes, act by act
1. Give every shot `"scene": "history-comic-<shot id>"` in shots.json.
2. Draw the map once in `scenes/src/<slug>-map.tsx`: an engraved look (ripple lines off each coast, dashed graticule,
   thin ink borders, flat fills with a lighter rim, a compass and a scale bar), from open boundary data. Historical
   borders are pieced together from facts.md and marked approximate in the credits.
3. Lay out the page: panels with ink frames and cream gutters on a warm grey table; each panel is one moment.
4. One file per act exporting `SCENES` with `'history-comic-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
   Puppets are the keyed images, posed by swapping body and head images on twos and rotating at the pins.
5. Three stills first (the page, a panel with a puppet and a patch, a serious panel), then the first act, owner pick
   on step "scenes", then the rest.

## The look
- **Essence.** The sides of a history are cut-paper cartoon figures on a printed old map inside comic panels, and every
  change of land is a paper action: cut, pasted, torn off or layered over.
- **What it is not.** It is not the ink comic page of the Comic book style (no halftone bursts, no inked machines; here
  the map is the stage) and not an animated political map with colours fading between borders. It is also not a
  caricature of peoples: a puppet is a side, dressed in its era, never a face of a nation or a real person.
- **Ground.** The page is `paper` (#f0e6cf) lying on a warm grey `table` (#76665a); panels have `ink` (#2a2119) frames
  and cream gutters. The map's water is `sea` (#a4c8cc) with engraved ripple lines off each coast.
- **The two sides.** `sideA` (#5f8fcf) and `sideB` (#c9874a) are the two printed colours for the whole video, one per
  side, on its land and its puppet's clothes. Neighbours that are not in the fight are muted print colours,
  `neutral1` (#c8b98c, sand) and `neutral2` (#a9b494, sage). A new patch is one step lighter or deeper than its
  owner's colour, so it reads as a new piece of paper.
- **Paper details.** `pin` (#d6ae55) is brass: the split pins at puppet joints and the pins on the map. `caption`
  (#f6e8bf) is the pale-yellow narration box at the bottom of a panel.
- **The accent.** `accent` (#c4443a) is the cut: the scissors' handles and the dashed line they follow. It means "this
  border is being taken", and only that: one accent, one meaning. No side, tag or title is red.
- **Height is shadow.** A patch in the air throws a big soft shadow; once down it keeps only a thin paper-edge shadow.
  Nothing is see-through: patches, bubbles, tags and caption boxes are opaque paper.
- **Type, sizes per role at 1080p.** Place names on the map: Alegreya SC 48-64 px, engraved small caps. Year tags,
  pasted top left with a thin rule: Alegreya SC 72 px in lining figures. Speech bubbles: Alegreya Sans 48 px, short,
  above the speaker. Narration captions: Alegreya Sans 44 px in the pale-yellow box, one line. Chapter titles: Alegreya
  SC 110 px. Telugu and Devanagari in Noto Sans at the same sizes.
- **Serious panels.** War deaths, famine, persecution: saturation and brightness drop by a third, no jokes, no comic
  sound.

## Motion
- Puppets on twos (12 drawings a second) with springy overshoot: a 0.25 s wind-up, a hop or strike with about 20%
  overshoot, a 0.3 s settle. A head swap pops the head 10% bigger for one frame.
- Paper lands with weight: a falling patch's shadow shrinks over 0.4 s, then a 6 px shake for 0.15 s on the slap.
- Impact spreads: paper scraps, the other puppet's hat jumps.
- The camera moves only by page moves, at most 0.25 of the frame a second: a 1 s slide to the next panel, a 0.3 s whip
  across a gutter, a 1.2 s drop to the next row, a pull back to the page. No dissolves between panels.
- A panel holds at least 1.5 s after its last action; serious panels run at half speed with no overshoot.

## Sound
- **Sync.** A paper slap (crack, body, thump) as each patch lands; a snip per dash as the scissors cut; a brass click
  when a pin goes in; xylophone steps on each puppet hop; a slide whistle for a flying hat.
- **Mix.** One instrument family per side so the ear hears who is winning (for example nadaswaram against a brass
  band). Music about 10 dB under the narration. The biggest land grab's slap is the loudest sound of the video.
- **Silence.** Before the biggest slap: a thin tremolo, then 0.5 s of silence. Serious panels drop every comic sound
  and keep only room tone and low strings.

## As a guest scene
- Use it inside another style's video for one "how this border came to be" moment, about 6-10 s, never for an idea
  with no land in it.
- In: the host's map or place freezes, prints onto paper and the page lands on the table with a slap, then the camera
  pushes into the panel; or a paper puppet hops into the host frame and slaps a patch down. Out: pull back to the
  page, which slides away to reveal the host shot, or the puppet hops out and the paper peels off. Puppets and the
  accent red never stay in host shots.

## Hard rules
- On screen: only dates, names and numbers in facts.md. Never invent a treaty, a date or a quote; speech bubbles are
  paraphrase in the puppet's voice of something the record supports.
- Maps of India follow India's official boundaries for modern borders; historical borders are labelled approximate.
- Text at least 40 px (caption boxes 44 px or more); one line per caption, never wrapped.
- Borders, panel frames and the cut line at least 6 px (panel frames 8 px).
- Nothing off screen: puppets' feet, place names, year tags and the scale bar stay inside the frame and clear of the
  caption band.
- One accent, one meaning: red is the cut.
- Telugu and Hindi: place names and captions in Noto Sans Telugu / Noto Sans Devanagari (the engraved small caps are
  for Latin only); years in Western lining digits unless the channel uses Telugu numerals.
- No real people's likenesses, no deities as puppets, no religious or communal mockery; devotional channels should
  use this style only for history around a temple or a place, never for sacred stories.

## Pitfalls
- Smooth tweened puppets with no overshoot read as software, not paper: animate on twos with a wind-up and settle.
- A panel pushed larger than its rendered size goes soft: render panels at the size they will be shown.
- Bubble tails pointing at hats instead of mouths: aim the tail at the mouth of the current head image.
- Stick figures with dot eyes standing in for puppets: use the keyed puppet images.
- Panels leaving half the frame empty: fill the page with panels and keep the map behind every moment.
- Year tags cut at the frame's left edge: pin them inside the safe area of their panel.

## Demo film
A 55 s piece on one region changing hands four times over three centuries, the signatures spent in order. Render
under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-5 s | Close on panel one's map, pull to the whole page on the table, settle back | establish | the title in Alegreya SC |
| 5-10 s | Two puppets hop onto the map in their side colours; push to the contested region | focus | the region's name in small caps |
| 10-16 s | Dashed line, red scissors snip, old piece greys, sideA's patch drops and slaps | cut-and-paste | the year tag, the slap |
| 16-23 s | Three rulers in turn paste patches over the city; tilt to see the paper stack | layer-on-layer | four names, four tags |
| 23-25 s | Whip across a gutter to the next row | punchline | speed lines, a shake |
| 25-32 s | A forced merger: the patch keeps a peeled corner, a puppet tugs it twice | wont-lie-flat | the corner stays up on "refused" |
| 32-39 s | Serious panel: darker, colder, no jokes, the drift slows | breath | one caption, room tone |
| 39-46 s | Two narrow panels: the map in the first and last year | compare | both year tags, held 3 s |
| 46-55 s | Push to the old capital; a brass pin drops, its label unrolls; pull to the page | pin-on-the-map | the place and year, end card |

## Kit
Kit: coming (templates/styles/history-comic/kit/).
