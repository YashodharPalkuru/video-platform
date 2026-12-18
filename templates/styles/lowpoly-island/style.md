# Style: Tiny World (lowpoly-island)

A tiny world built from flat-shaded geometry (hexagon tile columns, box houses with prism roofs, cone and faceted
trees) floating in a soft colour sky, seen through a flat isometric lens with no perspective and no horizon. Light,
not texture, tells the time: every facet changes colour as the sun moves, and at night only the lit windows keep
their colour. Everything that appears arrives with a bounce and a note, so building the world is the performance.
Claude writes it as Remotion code with three.js; no generated images, so the Look and Images steps are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
The soundtrack comes before scenes because arrivals sit on the music's beat grid.

## Scenes, act by act
1. Give every shot `"scene": "lowpoly-island-<shot id>"` in shots.json.
2. Build the world once in `scenes/src/<slug>-world.tsx`: a hex grid (height = material: sand low, grass, hills,
   rock high), props as simple assemblies, and a list of growth events (what appears, where, on which beat).
3. Keep the time-of-day colours as keyframes (sky top, sky low, sea, sun colour, sun angle) and blend between them.
4. One file per act exporting `SCENES` with `'lowpoly-island-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
5. Three stills first (day wide, a close landing, night with lit windows), then the first act, owner pick on step
   "scenes", then the rest.

## Code
- Until this style's kit lands, keep hex tiles, prop builders, arrival curves (rise, drop, pop), water and the
  sky-gradient fog in `scenes/src/<slug>-world.tsx`.
- Orthographic camera; the zoom is the frustum size; the camera sits at least three frustum heights away.
- Flat-shaded materials, no textures; jitter each tile's lightness a few percent. Ambient occlusion draws the seams.
- Beats from the soundtrack's beat times and the voice's word times (`useWhen` pattern,
  `templates/styles/comic/kit/time.tsx`). Deterministic.

## The look
- Soft, low contrast, a handful of hues: one ground family, one rock, a few wall and roof colours repeated.
- Day airy and cool, dusk warm at the low sky, night bluish and desaturated with warm windows the only bright things.
- No outlines and no black: shadows and seams are the only darks.
- Subtitles without a box: warm white with a soft dark-blue shadow, low and centred. Titles behave like tiles: letters
  rise from a water line one by one, overshoot and settle.
- Indian worlds done right: sloping tiled roofs, flat terraces with water tanks, coconut and neem trees, a temple
  with its tower and tank, paddy terraces, a village well, a bus stand. Small figures (if any) are simple capsules in
  clothing colours, never faces.

## Motion rules
- Rise from below: a quick ease up, an overshoot, a splash ring as it breaks the surface.
- Drop and stack: a quick fall, a small bounce, a squash on landing.
- Pop: grows from nothing with about a quarter overshoot.
- Life keeps going between arrivals: mills turn, smoke puffs, boats bob with the water.
- One arrival per beat slot. Speed up by filling smaller slots, not by raising the tempo.
- The projection never changes; no perspective whips, no dissolves.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md; counts are honest (one piece per unit said).
- Text ≥ 40 px, inside the frame, clear of the busiest part of the world; a text card leaves the world visible.
- Telugu and Hindi titles in Noto Sans Telugu / Noto Sans Devanagari; letters rise by whole syllables (grapheme
  clusters), so vowel signs never arrive separately.
- Devotional channels: a temple can grow tile by tile, lamps can light; deities are not built from blocks.

## Pitfalls
- A double-sided glowing cone for a beam reads as two white lines: use a soft camera-facing ribbon.
- Film grain on flat colour shimmers: none.
- Low sun behind the subject turns faceted water into glare: keep the sun to the side in key shots.

## Kit
Kit: coming (templates/styles/lowpoly-island/kit/).
