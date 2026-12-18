# Style: Tiny World (lowpoly-world)

A tiny world built from flat-shaded geometry (hexagon tile columns, box houses with prism roofs, cone and faceted
trees) floating in a soft colour sky, seen through a flat isometric lens with no perspective and no horizon. Light,
not texture, tells the time: every facet changes colour as the sun moves, and at night only the lit windows keep
their colour. Everything that appears arrives with a bounce and a note, so building the world is the performance.
Claude writes it as Remotion code with three.js; no generated images, so the Look and Images steps are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
The soundtrack comes before scenes because arrivals sit on the music's beat grid.

## Scenes, act by act
1. Give every shot `"scene": "lowpoly-world-<shot id>"` in shots.json.
2. Build the world once in `scenes/src/<slug>-world.tsx`: a hex grid (height = material: sand low, grass, hills,
   rock high), props as simple assemblies, and a list of growth events (what appears, where, on which beat).
3. Keep the time-of-day colours as keyframes (sky top, sky low, sea, sun colour, sun angle) and blend between them.
4. One file per act exporting `SCENES` with `'lowpoly-world-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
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
- **Essence.** A tiny flat-shaded world of hexagon tiles and simple blocks floating in a soft colour sky, seen through
  a flat isometric lens; light, not texture, tells the time, and building the world is the performance.
- **What it is not.** It is not a voxel block game (no cubes made of cubes, no pixel textures) and not the lit pixel
  miniature with sprites (no focus band, no game interface). It is also not a smooth toy cartoon: no rounded shading,
  no outlines, no faces.
- **Sky.** A two-stop gradient, `skyTop` (#a8c8e8) above to `skyLow` (#f4dcc8) at the bottom; the distance melts into
  it, so there is never a horizon.
- **Water.** `sea` (#6fb4c4) around the island, `shallow` (#a6dcd4) in a ring one tile wide where land meets it.
- **Land.** Height is material: `sand` (#ecd8a8) low, `grass` (#9cc48a) in the middle, `rock` (#b0aaa4) high. Each
  tile's lightness is jittered a few percent.
- **Buildings.** `wall` (#f6eee2) boxes under `roof` (#e2806a) prisms; a handful of wall and roof tints repeated.
- **The accent.** `accent` (#ffcc70), a warm lamp yellow, means "switched on by people": lit windows, lamps, a
  powered machine. It means only that: one accent, one meaning. Nothing is painted in it by day; at night it is the
  only bright colour.
- **Time.** Day airy and cool, dusk warm at the low sky, night bluish and desaturated with the accent the only bright
  thing. No outlines and no black: shadows and seams are the only darks.
- **Type, sizes per role at 1080p.** Titles: Josefin Sans 110-140 px, letters rising from a water line one by one.
  The one number of a shot: Josefin Sans 96 px. Tags on pieces: Nunito 44 px. Subtitles without a box: Nunito 48 px
  warm white with a soft `textShadow` (#2a3a5a) shadow, low and centred. Telugu and Devanagari in Noto Sans at the
  same sizes.
- **Indian worlds done right.** Sloping tiled roofs, flat terraces with water tanks, coconut and neem trees, a temple
  with its tower and tank, paddy terraces, a village well, a bus stand. Small figures (if any) are simple capsules in
  clothing colours, never faces.

## Motion
- Rise from below: about 0.4 s up with a 20% overshoot, settling in 0.2 s, and a splash ring as it breaks the surface.
- Drop and stack: a 0.3 s fall, a small bounce, a 15% squash on landing. Pop: grows from nothing with a 25% overshoot.
- One arrival per beat slot at 100-120 bpm. Speed up by filling smaller slots (eighth notes), not by raising the tempo.
- The camera glides at most 0.15 of the frame a second; a finished build holds at least 1.5 s.
- Life keeps going between arrivals (mills turn, smoke puffs, boats bob), so the frame is never fully still.
- The projection never changes; no perspective whips, no dissolves.

## Sound
- **Sync.** Every arrival is a pitched note on the beat: a bubble and splash for a rising tile, a wooden knock for a
  floor, a ceramic clack for a roof, a glass tink for a lamp, a low hum when a machine switches on.
- **Mix.** Marimba, kalimba, wood blocks, bells, vibraphone, celesta and a soft pad, pentatonic so any order of notes
  sounds right; no piano or strings. Music about 10 dB under the voice; arrival notes 4 dB above the bed. The
  punchline piece is the loudest note of the video.
- **Silence.** A one-beat rest before the final piece: the music stops and only the water stays. Night beds are
  crickets only.

## As a guest scene
- Use it for one growth or scale moment inside another style's video: a village growing, one among many. About 6-8 s.
- In: the host shot sinks under a soft sea and a tile rises out of it, or a small faceted world sits in the host's
  frame and the camera zooms into it. Out: zoom out through the sky until the world is a dot that becomes a point in
  the host's next picture. The sky gradient and arrival notes never leak into host shots.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md; counts are honest (one piece per unit said).
- Text at least 40 px, clear of the busiest part of the world; a text card leaves the world visible.
- Meaningful lines (a route, a cable between islands) at least 6 px.
- Nothing off screen: titles, tags and the world's edge stay inside the frame's 5% safe area.
- One accent, one meaning: lamp yellow is for what people switched on.
- Telugu and Hindi titles in Noto Sans Telugu / Noto Sans Devanagari; letters rise by whole syllables (grapheme
  clusters), so vowel signs never arrive separately.
- Devotional channels: a temple can grow tile by tile, lamps can light; deities are not built from blocks.

## Pitfalls
- A double-sided glowing cone for a beam reads as two white lines: use a soft camera-facing ribbon.
- Film grain on flat colour shimmers: use none.
- Low sun behind the subject turns faceted water into glare: keep the sun to the side in key shots.
- A flat slab island with no shadows: hex columns of different heights, one low key light, an evening pass.
- Tags colliding ("Forest" over "Hill"): one tag at a time, or place them clear of each other.

## Demo film
A 45 s piece: a fishing village over one year, from one jetty to a lit harbour, the signatures spent in order.
Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-4 s | One sand tile on calm water; flat zoom out to the empty island | establish | the title rising letter by letter |
| 4-12 s | Jetty, huts, boats and palms arrive one per beat, speeding up in the last bar | growth-on-the-beat | "in one year" as the last roof lands |
| 12-16 s | A boat trucks side-on from the jetty to the market | cause | the market tag, 44 px |
| 16-23 s | Camera still; the sun sweeps from morning to night, facets recolour | light-as-clock | the first window lights |
| 23-30 s | Night; windows and harbour lamps switch on one per beat | lights-in-the-dark | "120 homes" on the last lamp |
| 30-38 s | One lamp close, then a tenfold zoom out; other coastal worlds appear in the sky | one-among-many | the village a speck, its lamp blinks |
| 38-45 s | A slow turntable of the finished village; boats bob, no new pieces | breath | end card in the sky |

## Kit
Kit: coming (templates/styles/lowpoly-world/kit/).
