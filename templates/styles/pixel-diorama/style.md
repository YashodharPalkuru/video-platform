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
- **Essence.** A miniature world on a tabletop, seen from high above through a narrow band of focus, where flat
  stepped pixel sprites stand in a smoothly lit, fogged set. Light is the subject: who lit what, and when.
- **What it is not.** It is not a flat side-scrolling platform game (no side-on camera, no parallax strips, no score
  counter) and not a voxel block world (characters are flat cut-outs, never cubes). It is also not a smooth vector
  cartoon: sprites only ever change by stepped drawings.
- **Two temperatures.** One large ambient key, usually `night` (#1c2840) or a pale noon, against small warm practicals
  in `lamp` (#ffb85a). The practicals carry the story. Each place has its own `fog` (#56688a by default, tinted per
  place), so a cut to a new place reads at once.
- **Set materials.** `stone` (#8a8478) for walls, wells and paths, `wood` (#6b4a32) for doors, stalls, carts and roofs'
  beams; both as pixel textures at one density. The darkest value is `ink` (#1d1512), a warm near-black, never pure
  black; it is also the one-pixel outline on every sprite.
- **The accent.** `accent` (#e0405a) is the hero's costume and means only "the hero": one accent, one meaning. No set,
  prop or interface uses it, so the tiny sprite is found in any wide.
- **Interface.** `uiPlate` (#120f14) at 80% is the dark translucent plate under every box; `uiMetal` (#d6b46a) is its
  gold frame and the chapter card's rule; `uiPaper` (#f4ecdc) is all interface text.
- **Type, sizes per role at 1080p.** Two roles, the same in the pixel and the voxel scenes. Inscriptional capitals
  (Alegreya SC 700, the kit's bundled engraved small caps, standing in for Marcellus SC): chapter card title 96-120 px,
  the name plate on a dialogue box 40 px, gauge labels 42 px, map place names 44 px. Book text (Instrument Serif,
  standing in for Spectral): dialogue 52-56 px, narration subtitle 48 px italic, low and centred. Telugu and Devanagari
  in Noto Sans at the same sizes.
- **Composition.** In a wide the hero is a speck about a tenth of the frame tall but always inside the focus band;
  close, about a fifth. Spoken lines by a character go in the dialogue box, typed over most of the line, with a soft
  chime on entry; narration goes in the subtitle band.

## Motion
- Sprites step: walk 4 drawings at 8 fps, idle 2 drawings at 2 fps, poses cut instantly with no in-between.
- Camera, lights, fog, particles and focus move smoothly every frame, never above 0.15 of the frame a second; the
  walker's pace (about 0.08 a second) sets the tempo of every track.
- A light comes up over 0.5 s, and its level drives its glow, its brightness on the set and its shadow together.
- Focus hand-overs take 0.8 s; a landed shot holds at least 1.5 s, a chapter card 2.5 s.
- The camera never goes below 35° above the floor; paths are smooth with no overshoot.
- The set never moves; only an impact shakes it (4 px for 0.3 s).

## Sound
- **Sync.** A footstep on every walk frame that touches down, heard on its surface; a small bell each time a light
  comes on; a chime as a dialogue box opens and a tiny tick per typed word; thunder 1 s after a flash.
- **Mix.** Folk ensemble (flute, veena or sitar, hand drum, bells) or storybook chamber music, about 12 dB under the
  narration and 15 dB under a typed dialogue line. The finale's first lamp is the loudest bell of the video.
- **Silence.** One bed per place (crickets, a market murmur, rain on tiles, a temple courtyard), crossfaded over 1 s.
  Before the biggest reveal the music drops out for 1 s and only the place's bed stays.

## As a guest scene
- Use it for one story moment inside another style's video: a day in a village, a journey shown as a game map. About
  6-10 s.
- In: the host shot pulls back and becomes a tiny set on a tabletop, then the camera dives in; or a dialogue box types
  over the host shot and the world behind it turns into the set. Out: rise to the top-down map, which flattens into
  the host's next picture, or close the dialogue box. Fog, the gold interface and the accent never leak into host shots.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md.
- Text at least 40 px (subtitles and dialogue 48 px or more); meaningful lines (the dialogue frame, the card rule)
  at least 6 px.
- Nothing off screen: sprites that matter, boxes and labels stay inside the frame's 5% safe area; the dialogue box and
  subtitles are never both on screen.
- One accent, one meaning: the hero's colour belongs to the hero only.
- Telugu and Hindi text in Noto Sans Telugu / Noto Sans Devanagari, inside the same metal-and-plate UI. Typewriter
  reveal goes by whole grapheme clusters (a Telugu syllable with its vowel sign appears at once), never by code point.
- Indian places and people done right: real roof shapes, courtyards, wells, temple towers, market stalls, rice fields;
  clothes such as saree, half-saree, dhoti, lungi, kurta and school uniforms drawn as they are worn; a range of skin
  tones. No stereotypes (snake charmers, generic turbans on everyone, one skin tone).
- Devotional channels: deities are never sprites that walk or joke; show a temple, a lamp, an offering or devotees,
  and keep the sacred image as a still, respectful icon if shown at all.

## Pitfalls
- A light placed inside a sprite burns it white: move it slightly toward the camera.
- Fog hiding a distant glow the story needs: thin the fog along that sight line only.
- Too much detail in sprites: at 40 px a figure is a silhouette, a costume colour and a pose; cut the rest.
- A flat side-on scene with no depth: put the set in three.js, look down, add a focus band and fog layers.
- A dark blob in the foreground of a wide: keep near props out of the bottom fifth, or light them.

## Demo film
Built: `demo/pixel-diorama.mp4`, 33.3 s, every library scene in catalog order joined by the style's camera moves, rendered by design-studio ShowcaseStyleDemo on kit 0.33.30. Each scene plays its own sample subject; a film on one real subject comes next.

- 0-5.3 s: pixel-walk: pixel walk, the library scene on its sample content.
- 5.3-11.2 s: quest-map: quest map, the library scene on its sample content.
- 11.2-16.8 s: lights-one-by-one (lights-one-by-one): something spreading across a place: a village getting electricity, people joining a network, a festival beginning.
- 16.8-21.9 s: shadows-swing (shadows-swing): a moment something switches on: a shop opening at dawn, a lamp lit for puja, a machine powering up.
- 21.9-27.3 s: carried-light (carried-light): a measure that rises and falls over a journey: a phone battery, a lamp's oil, hope. The sample: Lakshmi lights each lane lamp from her own as she passes it; the oil gauge steps down once per lamp, and the camera eases back on the trail of lit lamps behind her.
- 27.3-33.3 s: chapter-card (chapter-card): a new part of the story: an era, a place, a stage of a recipe.

## Kit
Kit: coming (templates/styles/pixel-diorama/kit/).
