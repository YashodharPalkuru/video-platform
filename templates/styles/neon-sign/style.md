# Style: Neon Sign (neon-sign)

Real neon signs on a dark, wet street at night. Every word the viewer reads and every figure is bent glass tube on a
painted board, lit by real gas colours, throwing light on the brick and doubling in puddles. Things do not glide:
tubes strike on, flicker, crack and go out, and a figure moves by switching to its next pose. Claude writes it as
Remotion code. It suits glowing titles, end cards, and short guest scenes about a list, a route or an on-off change.
No generated images.

## Order
As a title or guest: Shots (mark `"style": "neon-sign"` with an intent) → Voice → Soundtrack → **Scenes** → Build.
Strikes land on the music grid, so the soundtrack's beats are placed before the scenes.

## Scenes, step by step
1. Write the words for the signs (from the shot's line or facts.md only). For each, plan the tubes: as few bent tubes as
   the shape allows, with the back-bends hidden behind lit strokes.
2. For Telugu and Hindi, trace the tube along the real glyph shape from Noto Sans Telugu / Noto Sans Devanagari and
   check the overlay against the font before use. Latin in a clean monoline (Montserrat as the guide).
3. Pick gas colours: one hero colour with one meaning, a contrasting colour for the other side, other signs in their
   own hues. Boards are deep, dull versions of their tube colour.
4. Draw three stills (a macro of glass, a sign on its wall, the street with puddles) and show them first.
5. Give every shot `"scene": "neon-sign-<shot id>"`, render alone, check, build.

## The look
- **Essence.** Light is the only paint. Every word the viewer reads and every figure is bent glass tube on a painted
  board, the street around it is dark and wet, and each sign is seen twice: on the wall and in the water. Things do not
  glide; they switch on, flicker, crack and go out.
- **What it is not.** It is not a glowing sci-fi display (no screen light, no wireframes, no floating panels: every
  light hangs on a wall on supports) and not a cut-paper title sequence (no paper, no silhouettes running through
  words; words here are light, they never become buildings). It is also not vector glow lines on black (no glass, no
  board, no wet ground) and not uniform LED strip (real tubes have electrodes and gaps).
- **Glass.** A lit tube reads as a cylinder: bright gas core, thin clear wall, a highlight along the top, a halo on
  what is behind. Unlit tubes stay visible as clear or milky glass. Each run of tube ends in a blacked-out electrode;
  signs stand off their boards on small supports, a transformer box nearby.
- **Colours and their roles.** `night` (#07080c) is the sky and the deepest shadow. `wall` (#1a1c22) is brick, tile
  and shutters, lit only by what the signs throw on it. `neonRed` (#ff3a1a) and `argonBlue` (#3d75ff) are the two
  clear-glass gases: other signs, the street's background life, and the "other side" in a two-state comparison.
  `pink` (#ff3d9e) is a coated tube for secondary signs only. `boardNavy` (#0a1626) and `boardOxblood` (#2a0b0d) are
  the painted boards behind blue and red tubes, deep dull versions of their gas. Nothing painted is brighter than a
  lit tube.
- **The accent.** `hero` (#1ff2d9), a coated cyan tube, is the accent: it belongs to the one idea (or the one
  character) the video is about, for the whole video, and means only that. No other sign is cyan.
- **Wet ground.** Puddles mirror the signs sharply, asphalt smears them, rain rings break them.
- **Type, sizes per role at 1080p.** Tube words are measured by the height of their letters as bent: a headline sign
  120-200 px, a list or street sign 64-96 px, a small secondary sign 48 px. Telugu and Devanagari tube letters at
  least 60 px tall because their strokes are denser. Printed type only where the world has paint (a shutter stencil,
  a clock face): 44-56 px. Subtitles, when the build adds them, 44 px in a quiet sans at the bottom left, clear of the
  signs. Tube stroke width for any meaningful letter: 8-14 px including the glass wall.
- **Composition.** Signs face the camera straight on; verticals stay vertical; one sign is the subject of a shot,
  the rest are dimmer neighbours.

## Motion
- A strike is a 2-frame flash, 2 frames dark, a second flash, then full in 0.1 s, landing on a beat. Signs going off
  can die one section per beat.
- A sign holds fully lit and still for at least 2 s before it counts as read; a flickering or chasing sign does not.
- Figures are one outline tube per pose, switched on the beat; no in-betweens, no afterglow longer than 2 frames.
- Chasers (arrows, borders) fill one segment per 16th note.
- The camera moves slowly and smoothly, at most 0.2 of the frame a second (one 0.3 s whip a video). Walls and boards
  never move. A mains shimmer of about 3% on everything lit; rain ripples die within 1 s.

## Sound
- **Sync.** A click on every strike, on the beat; each strike plays the next note of a rising line, each sign going
  off a falling one; relay clacks per chaser segment; a glass ting on the frame a tube cracks.
- **Mix.** Voice 10 dB over the music. The loudest moment is the strike of the sign that answers the video's question.
  Transformer hum sits under every lit shot, about 25 dB below the voice.
- **Silence.** Before a crack, the music drops out for 0.5 s and only the hum stays. When the music ends, the hum and
  the rain are the last sounds; never end on dead silence.

## As a guest scene
- For one on-off beat in another style's video: a list of places lighting up, a system failing, one remembered
  message. Run it 4-8 s.
- In through window-sign (a window in the host frame goes dark, a tube strikes inside it, the camera pushes through)
  or word-strike (a host caption word turns to cold glass and strikes). Out: every sign switches off to hum and one
  reflection, and the host cuts in on the last flicker. Glow and rain never leak into host shots.

## Hard rules
- Sign words at least 60 px tall for Indic letters and 40 px for Latin, held still and fully lit at least 2 s.
- Meaningful tube strokes at least 8 px; nothing off screen: every sign that carries a word sits fully inside the
  frame when it is read (a reflection may be cropped).
- Only words and numbers from the shot's line or facts.md.
- One accent, one meaning: the hero cyan is the one idea.
- No subtitle bar over the street; when the video has subtitles, the build lays them on, clear of the signs.
- Kids and devotional channels: a warm, festive street (lamps, market, temple lane), no bars or adult signage.

## Pitfalls
- Plain glowing lines on black look like clip art: always draw the board, the wall and the reflection.
- Wrong colour physics for clear glass reads as fake: clear tubes are red-orange or blue only.
- A small figure in a wide shot becomes a streak: use medium shots for figures, wides for the whole street.
- Close to a lit figure the glow floods the frame: pull back a little.
- A low camera mirrors signs far above the frame: draw them even if they are off screen.
- Rounded boxes standing in for signs or wires: bend the shape from tube, with electrodes and a board.
- A dim, small sub line under a bright headline: light it at full and bend it at 48 px or more, or drop it.

## Demo film
A 42 s piece on the stations of a city's first metro line and the night its power failed. Render under `demo/` when
built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-4 s | Macro on cold glass; it strikes on the downbeat; pull back to the line's name sign and its puddle | establish | title sign held 2 s |
| 4-12 s | Track along the facade: six station signs strike one per beat, rising notes | strike-in-sequence | the full row held lit 2 s |
| 12-18 s | One board: the train outline in blue (running) and red (stopped) swaps on the beat | two-circuits | ends on "stopped", held 2 s |
| 18-22 s | Puddle reflection, tilt up to the date sign | reveal | the date held 2 s |
| 22-29 s | The line's sign held; music drops out; crack, ting, glow drains section by section | crack-and-drain | one stub left, held 1.5 s |
| 29-33 s | Whip to the sign with the hours the city was dark | punchline | the number strikes, held 2 s |
| 33-42 s | Signs go off one by one; only the cyan "back on" sign stays, still in the puddle | one-sign-left | hum and rain, held 2.5 s |

## Kit
Kit: coming (templates/styles/neon-sign/kit/)
