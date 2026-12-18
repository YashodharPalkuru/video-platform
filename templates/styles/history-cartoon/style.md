# Style: Cartoon History (history-cartoon)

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
1. Give every shot `"scene": "history-cartoon-<shot id>"` in shots.json.
2. Draw the map once in `scenes/src/<slug>-map.tsx`: an engraved look (ripple lines off each coast, dashed graticule,
   thin ink borders, flat fills with a lighter rim, a compass and a scale bar), from open boundary data. Historical
   borders are pieced together from facts.md and marked approximate in the credits.
3. Lay out the page: panels with ink frames and cream gutters on a warm grey table; each panel is one moment.
4. One file per act exporting `SCENES` with `'history-cartoon-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
   Puppets are the keyed images, posed by swapping body and head images on twos and rotating at the pins.
5. Three stills first (the page, a panel with a puppet and a patch, a serious panel), then the first act, owner pick
   on step "scenes", then the rest.

## The look
- Two sides, two printed colours for the whole video; neighbours in muted print colours (sand, sage, ochre).
- A new patch is one step lighter or deeper than its owner's colour, so it reads as a new piece of paper.
- Height is shadow: a patch in the air throws a big soft shadow; once down it keeps only a thin paper-edge shadow.
- Nothing is see-through: patches, bubbles, tags and caption boxes are opaque paper.
- Text roles: place names in engraved small caps; year tags pasted top left in lining figures with a thin rule under
  them; speech bubbles hold only what a puppet says, short, above the speaker; narration in pale-yellow caption boxes
  at the bottom. One accent red for scissors handles and nothing else that competes.
- A serious panel (war deaths, famine, persecution) drops saturation and brightness, no jokes, no comic sound.

## Motion rules
- Puppets on twos with springy overshoot: hop, wind-up, strike, settle. A head swap pops the head slightly bigger
  for a frame.
- Impact spreads: a small camera shake, paper scraps, the other puppet's hat jumps.
- The camera moves only by page moves: slide to the next panel, whip across a gutter, drop to the next row, pull back
  to the page. No dissolves between panels.

## Hard rules
- On screen: only dates, names and numbers in facts.md. Never invent a treaty, a date or a quote; speech bubbles are
  paraphrase in the puppet's voice of something the record supports.
- Maps of India follow India's official boundaries for modern borders; historical borders are labelled approximate.
- Text ≥ 40 px (caption boxes 44 px or more); one line per caption, never wrapped; feet, place names and scale bar
  clear of the caption band; nothing off screen.
- Telugu and Hindi: place names and captions in Noto Sans Telugu / Noto Sans Devanagari (the engraved small caps are
  for Latin only); years in Western lining digits unless the channel uses Telugu numerals.
- No real people's likenesses, no deities as puppets, no religious or communal mockery; devotional channels should
  use this style only for history around a temple or a place, never for sacred stories.

## Pitfalls
- Smooth tweened puppets with no overshoot read as software, not paper.
- A panel pushed larger than its rendered size goes soft: render panels at the size they will be shown.
- Bubble tails pointing at hats instead of mouths.

## Kit
Kit: coming (templates/styles/history-cartoon/kit/).
