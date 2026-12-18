# Style: Manga Action (manga-action)

A black-and-white manga page that moves. Only ink and paper: inked figures with tapered lines, greys made of dot
patterns, one spot colour for one subject, panels that open on the beat, sound effects drawn big and slammed in
letter by letter, and a camera that travels across the paper and through the gutters. A new panel inking in is the
cut.

It is **hybrid**: characters, the hero object and full panel drawings are generated images (a code-drawn face reads
as a mannequin), then printed to dot shading by code; panels, borders, speed lines, focus lines, dot gradients and
all lettering are drawn in Remotion code. The Look step is skipped (the look is fixed); the Images step makes the
drawings.

## Manga, comic or Cartoon History?
- **comic**: a calm explainer in coloured ink panels on a dark page, objects and ideas, no character faces.
- **manga**: characters and emotion, black and white with dot shading, fast panel rhythm, drawn sound effects.
- **history-cartoon**: kingdoms and borders on a printed map, cut-paper puppets.

## Reading order for our channels
Our viewers read Telugu, Hindi and English left to right, so panels open **left to right, top to bottom**. Everything
else about the page (dot shading, slams, impact frames) stays the same.

## Order
Topic → Facts → Story → Shots → **Images** → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Images: characters and drawings
- First ask the owner for their own material: character designs, a logo, product photos, a brand colour (which can
  become the spot colour). What they give comes first.
- Plan the set and tell the owner the count before generating, for example: "one character reference, one hero
  object reference, then 8 poses, 2 close-ups and 3 backgrounds, 14 images". A 45 s video needs about a dozen
  different drawings; prefer new poses and framings over reusing one drawing at a new size.
- **Reference sheets first**: the character (half body, defining pose, holding the hero object) and the hero object
  alone. Every later image passes the character sheet (and the object sheet when it appears) as references, and
  every prompt repeats the same features (hair, clothes, the object's parts).
- **Prompt rules**: black-and-white manga ink drawing with a tapered pen line, thick outer contour, thin inner lines,
  solid blacks in hair and deep shadow, fine hatching; midtones as flat light-grey areas (code turns them into dots);
  the spot-colour part painted flat pure red (#FF0000); figures and objects on flat pure green (#00FF00) for keying,
  full-panel art edge to edge; no text, no letters, no sound effects, no speech bubbles, no panel borders, no
  signature; an original character not resembling any existing one. Objects: an original design, no logo, badge,
  letters or numbers.
- **Indian characters done right**: say the clothing exactly (school uniform with a tie and plaits, half-saree,
  cotton saree draped Nivi style, kurta and jeans, lungi, dhoti with an angavastram), the setting (a Hyderabad
  street, a village school, a temple courtyard, a railway platform) and a range of skin tones. No stereotypes.
- **Devotional channels**: deities are not manga characters. Use this style for a devotee's story, a festival, a
  pilgrimage, with the sacred image as a still, respectful drawing if shown at all, never in an action pose or joke.
- The image tool is the channel's `explainer.images` in channel.yaml: `codex` (ChatGPT images) or `agy` (Gemini, about
  a dozen images before a long wait). Generate the references, check them with the owner, then the rest.
- Save to `videos/<slug>/images/manga/`; key the green, and print each image to dots at the size it will be shown
  (and a coarser copy for anything shown small), so dots never blur into grey.

## Scenes, act by act
1. Give every shot `"scene": "manga-action-<shot id>"` in shots.json.
2. One file per act exporting `SCENES` with `'manga-action-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
3. Plan the cut grid from the soundtrack's beats: which panel opens on which beat.
4. Three stills first (a page of panels, a slammed sound effect, the quiet panel), then the first act, owner pick on
   step "scenes", then the rest.

## Code
- Until this style's kit lands, keep panel, dot gradient, line tone, focus lines, speed lines, slam lettering,
  narration box, balloon and paper-rim helpers in the channel's `scenes/src/<slug>-manga.tsx`.
- Boiling lines and lettering redraw 8–12 times a second with a fixed sequence of seeds (deterministic, no
  Math.random). Images never boil.
- Beats from the soundtrack's beat times and the voice's word times (`useWhen` pattern,
  `templates/styles/comic/kit/time.tsx`).

## The look
- Warm paper (never pure white), near-black ink, one spot colour on one subject and the marks that point at it.
- Panel borders thick and solid with mitred corners; gutters of paper; most panels have one edge slanted a few
  degrees. A dashed border means an empty panel still to be filled.
- Light is drawn by removing dots (white wedges, white stars), never by adding grey.
- A figure or object breaking out of its panel gets a paper rim and a thin ink outline.
- Lettering: sound effects big, rotated, outlined in ink and paper, slammed one letter at a time; narration in paper
  boxes with an offset ink shadow; speech in oval balloons with a tail to the mouth; shouts in the heavy display face.
- Telugu and Hindi: narration, balloons and shouts in Noto Sans Telugu / Noto Sans Devanagari (heaviest weight for
  shouts), horizontal lines. Sound effects may be Telugu or Hindi onomatopoeia (ఢాం, ధఢ, धड़ाम) slammed by whole
  syllables, never split inside a cluster.

## Motion rules
- Panel ink-in: a quick wipe in reading order, content slammed in from that side and settled in about a fifth of a
  second.
- Every hit gets a short decaying shake. Section cuts get a two-frame impact frame.
- Performance comes from new drawings in new panels, not from sliding parts of a drawing. Inside a panel: a slide-in,
  a bob, a sweat drop, a sparkle, a dot shading wipe.
- Stopping the boil is itself an event: time freezes.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md.
- Text ≥ 40 px for narration, balloons and labels; sound effects far larger. Lettering never covers a face and never
  leaves the frame; text that must be read during a push is set in screen space.
- No grey from transparency: fade by wiping.
- No real people's likenesses, no existing characters, no brand logos.

## Pitfalls
- Inner counters of slammed letters filling with ink: keep the paper stroke wide.
- Sound effects and narration fighting for one corner: plan lettering positions per shot.
- A blank page for the silence beat: the quiet panel always shows the subject at rest.

## Kit
Kit: coming (templates/styles/manga-action/kit/).
