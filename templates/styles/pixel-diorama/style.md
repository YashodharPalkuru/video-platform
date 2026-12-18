# Style: Pixel Quest (pixel-diorama)

A miniature world on a tabletop: a 3D set of simple blocks wrapped in pixel-art textures, with flat pixel sprites
standing in it like paper cut-outs. The camera always looks down from high and far through a narrow band of focus,
so the world reads as a model. Light is the subject: lamps, fires and windows throw real shadows, fog and dust hang in
the air. On top sits a small game interface: chapter cards, a framed dialogue box that types, a storybook subtitle.
Claude writes it all as Remotion code (sprites as small pixel grids, the set in three.js); no generated images, so
the Look and Images steps are skipped. Pixel sprites are abstract enough that code-drawn characters read well.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Write the story as places and chapters: each place is one set with its own light.

## Scenes, act by act
1. Give every shot `"scene": "pixel-diorama-<shot id>"` in shots.json.
2. Make each place once in `scenes/src/<slug>-sets.tsx`: blocks and cylinders for buildings and ground, flat cards for
   trees and far props, and a light rig (one dim key, a soft fill, small practical lights with shadows, a front fill
   just before the hero so a sprite is never black).
3. Make each character once in `scenes/src/<slug>-sprites.tsx`: a pixel grid 30–60 px tall per pose (idle two frames,
   walk four frames, plus the few poses the story needs), with a one-pixel darker outline.
4. One file per act exporting `SCENES` with `'pixel-diorama-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
5. Three stills first (the wide set, a sprite close, a dialogue box), then the first act, owner pick on step "scenes",
   then the rest.

## Code
- Until this style's kit lands, keep sprites, set builders, the focus band and the UI (chapter card, dialogue box,
  subtitle band) in the channel's own files above.
- Textures and sprites use nearest-neighbour scaling at one pixel density for the whole set.
- Beats from the voice's word times (`useWhen` pattern, `templates/styles/comic/kit/time.tsx`). Deterministic: the
  flame flicker is a sum of fixed sines, not random.

## The look
- Two temperatures: one large ambient key (cold night, pale noon, dusty dusk) against small warm practical lights.
  The practicals carry the story.
- The darkest value is a warm ink, never pure black. Each place has its own fog colour, so a cut to a new place reads
  at once.
- The hero wears one saturated colour no set uses, so the tiny sprite is found in a wide.
- Interface: one metal (gold) and one paper white on a dark translucent plate. Chapter cards in the inscriptional
  capital face; narration subtitles in the serif, low and centred.
- Spoken lines by a character go in a dialogue box with a name plate, typed over most of the line, with a soft chime
  on entry. Narration goes in the subtitle band.

## Motion rules
- Sprites step (walk 4 frames at 8 fps, idle 2 frames, poses cut instantly); camera, lights, fog, particles and focus
  move smoothly every frame.
- A light's level drives its glow, its brightness on the set and its shadow together.
- The camera never goes to eye level. Paths are smooth with no overshoot; focus follows the subject every frame.
- The set never moves; only an impact shakes it.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md.
- Text ≥ 40 px (subtitles and dialogue 48 px or more); nothing outside the frame; the dialogue box and subtitles never
  both on screen.
- Telugu and Hindi text in Noto Sans Telugu / Noto Sans Devanagari, inside the same metal-and-plate UI. Typewriter
  reveal goes by whole grapheme clusters (a Telugu syllable with its vowel sign appears at once), never by code point.
- Indian places and people done right: real roof shapes, courtyards, wells, temple towers, market stalls, rice fields;
  clothes such as saree, half-saree, dhoti, lungi, kurta and school uniforms drawn as they are worn; a range of skin
  tones. No stereotypes (snake charmers, generic turbans on everyone, one skin tone).
- Devotional channels: deities are never sprites that walk or joke; show a temple, a lamp, an offering or devotees,
  and keep the sacred image as a still, respectful icon if shown at all.

## Pitfalls
- A light placed inside a sprite burns it white: move it slightly toward the camera.
- Fog hiding a distant glow the story needs.
- Too much detail in sprites: at 40 px a figure is a silhouette, a costume colour and a pose.

## Kit
Kit: coming (templates/styles/pixel-diorama/kit/).
