# Style: Neon Sign (neon-tubes)

Real neon signs on a dark, wet street at night. Every word the viewer reads and every figure is bent glass tube on a
painted board, lit by real gas colours, throwing light on the brick and doubling in puddles. Things do not glide:
tubes strike on, flicker, crack and go out, and a figure moves by switching to its next pose. Claude writes it as
Remotion code. It suits glowing titles, end cards, and short guest scenes about a list, a route or an on-off change.
No generated images.

## Order
As a title or guest: Shots (mark `"style": "neon-tubes"` with an intent) → Voice → Soundtrack → **Scenes** → Build.
Strikes land on the music grid, so the soundtrack's beats are placed before the scenes.

## Scenes, step by step
1. Write the words for the signs (from the shot's line or facts.md only). For each, plan the tubes: as few bent tubes as
   the shape allows, with the back-bends hidden behind lit strokes.
2. For Telugu and Hindi, trace the tube along the real glyph shape from Noto Sans Telugu / Noto Sans Devanagari and
   check the overlay against the font before use. Latin in a clean monoline (Montserrat as the guide).
3. Pick gas colours: one hero colour with one meaning, a contrasting colour for the other side, other signs in their
   own hues. Boards are deep, dull versions of their tube colour.
4. Draw three stills (a macro of glass, a sign on its wall, the street with puddles) and show them first.
5. Give every shot `"scene": "neon-tubes-<shot id>"`, render alone, check, build.

## Kit
Kit: coming (templates/styles/neon-tubes/kit/)

## The look
- A tube reads as glass: bright gas core, thin clear wall, a highlight along the top, a halo on what is behind. Unlit
  tubes are still visible as clear or milky glass. Each run of tube ends in a blacked-out electrode.
- Signs stand off painted boards on small supports; a transformer box sits nearby.
- The ground is dark and neutral: night brick, tile, shutters, wet asphalt. Colour comes only from the tubes and the
  light they throw. Nothing painted is brighter than a lit tube.
- Wet ground mirrors the signs: sharp in puddles, smeared on asphalt, broken by rain rings.
- The hero colour belongs to one thing (the main idea or the main character) for the whole video.

## Motion rules
- A strike is a quick double flash then full brightness, landing on a beat. Signs going off can die a section at a time.
- Figures are one outline tube per pose, switched on the beat; no in-betweens, no long afterglow.
- Chasers (arrows, borders) fill segment by segment in fast notes.
- The camera moves slowly and smoothly; signs face the camera straight on, verticals stay vertical. Screen direction
  means something: keep it.

## Hard rules
- Sign words at least 60 px tall for Indic letters and 40 px for Latin, and held still and fully lit for the format's
  reading time. A flickering sign does not count as read.
- Only words and numbers from the shot's line or facts.md.
- No subtitle bar over the street; when the video has subtitles, the build lays them on, clear of the signs.
- Kids and devotional channels: a warm, festive street (lamps, market, temple lane), no bars or adult signage.

## Pitfalls
- Plain glowing lines on black look like clip art: always draw the board, the wall and the reflection.
- Wrong colour physics for clear glass reads as fake.
- A small figure in a wide shot becomes a streak: use medium shots for figures, wides for the whole street.
- Close to a lit figure the glow floods the frame: pull back a little.
- A low camera mirrors signs far above the frame: draw them even if they are off screen.
