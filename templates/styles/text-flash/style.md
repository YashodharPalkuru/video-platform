# Style: Word Flash (text-flash)

A tense, graphic cut in red, black and white. Huge single words slam onto the screen for a few frames between bare
geometric places (stairs, corridors, window walls) and flat cel-drawn figures. The places, cards, cuts and colour
swaps are Remotion code; the figures are generated images (hybrid), so this style needs the Images step. Use it for
openers, chapter cards and one big reveal, or as a short guest scene; it is too intense for a whole explainer.

## Order
Shots (mark `"style": "text-flash"` with an intent) → Voice → **Images** (figures) → Soundtrack → **Scenes** → Build.
Images come before scenes because the head and neck positions are measured on the actual pictures.

## Images
1. Ask the owner first whether the channel has its own characters, mascot or product pictures; use those first.
2. Otherwise tell the owner how many images and of what before making any (for example one model sheet, four poses,
   two close-ups: seven images).
3. One model sheet per figure: half body, the pose that defines it, on flat chroma green. Every later image uses that
   sheet as its reference and repeats the figure's fixed features (hair shape, one accessory, collar).
4. Look: flat cel drawing, thin even black lines, flat fills with one hard shadow tone, palette of black, off-white,
   skin and the style's red. No text, letters or logos in any image. Pull generated reds to the palette red.
5. Close-ups (an eye, a hand, an object) are made on their own. Long shots need a full-body image.

## Scenes, step by step
1. Fix who owns which colour (for example the narrator owns red with black type, a second voice owns black with white
   type) and keep it for the whole piece.
2. Lock every cut to a beat grid (at 30 fps, 12 frames a beat at 150 BPM works well).
3. Draw three stills (a card, a place, a rail) and show them before animating.
4. Give every shot `"scene": "text-flash-<shot id>"`, render alone, check, build.

## Kit
Kit: coming (templates/styles/text-flash/kit/)

## The look
- Three layers that collide: type as picture, geometry as place, flat figures in three states (black silhouette when
  far, flat colour when mid, a frame-filling fragment when close).
- Places are hard-edged flat polygons: no sky, no props, no texture, no blur, no glow.
- Type is never centred: it bleeds off an edge, stands on a rail, or sits on an object. Display words in a heavy serif
  (Noto Serif Display; Noto Sans Devanagari / Noto Sans Telugu, heaviest weight, for Indic words); one small
  translation line in an italic serif, about a quarter the size, grey on black or white.
- Red means one thing: the main voice or the main object. Nothing else is red.

## Motion rules
- Flash cards last 2 to 9 frames; place shots 0.3 to 1.6 s; nothing holds still more than about a second.
- A card slams in slightly oversized, jitters a few pixels for two frames, then sits.
- Rails slide in from the edge in 3 frames.
- Figures move by steps (a head layer turned at the neck, a figure redrawn closer once per beat), never smooth tweens.
- Build tension by shortening shots (9, 6, 4, 3 frames), not by moving faster.
- Colour accents are red and black swaps of 1 to 6 frames on impacts, never a look held for long.

## Hard rules
- A flashed card only repeats or splits words that are also shown held for full reading time somewhere (a rail, an
  object, a chapter card). Information never lives only in a flash.
- Held lines and labels at least 40 px and held at least the format's reading time; flash cards are exempt.
- Words on screen only from the shot's line or facts.md.
- No gore, no blood, no weapons. On kids and devotional channels drop the dread: keep the cards and the colour, use
  warm moments (a reveal of a gift, a temple door opening) for the head turn.
- Never a fully black frame between shots: use the red slit.

## Pitfalls
- A colour invert makes red go cyan: swap red and black instead.
- Turning a coloured head far shows the neck seam: turn far only while the figure is a silhouette.
- A black silhouette in a black doorway vanishes: doorways are white.
- A half-body image in a long shot breaks at the waist: use a full-body image.
- Steady pads fill the planned silences: gate everything but one sound before the peak.
- A font missing an Indic glyph falls back to a system face: check every word renders before the build.
