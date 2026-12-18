# Style: Word Flash (word-flash)

A tense, graphic cut in red, black and white. Huge single words slam onto the screen for a few frames between bare
geometric places (stairs, corridors, window walls) and flat cel-drawn figures. The places, cards, cuts and colour
swaps are Remotion code; the figures are generated images (hybrid), so this style needs the Images step. Use it for
openers, chapter cards and one big reveal, or as a short guest scene; it is too intense for a whole explainer.

## Order
Shots (mark `"style": "word-flash"` with an intent) → Voice → **Images** (figures) → Soundtrack → **Scenes** → Build.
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
4. Give every shot `"scene": "word-flash-<shot id>"`, render alone, check, build.

## The look
- **Essence.** The edit is the animation. Three layers collide: type as picture, bare geometry as place, flat figures
  in three states (a black silhouette when far, flat colour when mid, a frame-filling fragment when close). Tension
  rises because the shots get shorter, never because anything moves faster.
- **What it is not.** It is not a cut-paper caper (no paper texture, no scissor edges, no figures running through
  words: here a word interrupts the picture, it is never a place you walk into) and not a glowing sign (nothing emits
  light; everything is flat ink). It is also not a lyric video (type never animates letter by letter or follows a
  melody) and not a slide deck (never a centred line on a plain card).
- **Places.** Hard-edged flat polygons: endless stairs, corridors, window walls, lockers, a one-point street. No sky,
  no props, no texture, no blur, no glow. Doorways are white so a black silhouette reads inside them.
- **Colours and their roles.** `black` (#0a0a0c) is the night ground and the far silhouettes. `paper` (#f2efe8) is the
  light ground, the doorways and type on black. `paperShade` (#d8d4cc) is the one hard shadow tone on figures and the
  side walls of corridors. `blackLift` (#26262a) is the second black, for a figure that must stand in a black space
  without vanishing. `grey` (#8d8a84) is only for the small translation line.
- **The accent.** `red` (#d4162b) is the accent and means one thing for the whole piece: the main voice (or the main
  object). One accent, one meaning: the second voice owns black with white type, and nothing else in the frame is red.
  Impacts swap red and black for 1-6 frames; red is never held as a look.
- **Type, sizes per role at 1080p.** Flash cards: one or two words in Noto Serif Display Black, 600-1000 px, allowed
  to bleed off an edge (they only repeat words that are held elsewhere). Held lines on a rail: 120-170 px, never
  bleeding, inside a 5% margin. Chapter word: 400-700 px, bleeding. Vertical notes (section number, speaker tag,
  counter): 44-64 px. The translation line: italic serif, 44 px, grey on black or white, black on red. Indic words in
  Noto Sans Devanagari / Noto Sans Telugu at their heaviest weight, at the same sizes.
- **Composition.** Type is never centred: it bleeds off an edge, stands on a rail, or sits on an object. Figures sit
  off-centre with large empty geometry around them.

## Motion
- Flash cards last 2-9 frames; place shots 0.3-1.6 s; no frame sits unchanged longer than about 1 s, except a held
  line (at least 1.5 s) or a breath (2-3 s).
- A card slams in at 108% scale, 102% on the second frame, then 100%, with a 10-14 px jitter for 2 frames, then sits.
- Rails slide in from the edge in 3 frames and count as on screen only once complete.
- Figures move by steps (a head layer turned at the neck, a figure redrawn closer once per beat), never smooth tweens.
- Build tension by shortening shots (9, 6, 4, 3 frames), not by moving faster: the camera never exceeds 0.3 of the
  frame a second. Cuts lock to a grid of 12 frames a beat at 150 BPM.

## Sound
- **Sync.** A card hit on every flash card, its pitch rising a semitone each time the shots shorten; a woodblock on
  every beat as the clock; a brass stab on every chapter card; the neck crack exactly on the head turn.
- **Mix.** Voice 10 dB over the music; the card hits sit just under the voice. The loudest moment is the head turn's
  crack and the stab after it.
- **Silence.** Gate the whole mix to hard silence at least twice; the longest silence (1-1.5 s) comes just before the
  head turn, and only the rain bed may stay. Steady pads never fill a planned silence.

## As a guest scene
- For a tense beat in another style's video: a hook, a countdown, one confrontation, a chapter card. Run it 4-8 s;
  longer and the cutting tires the viewer.
- In through slit-in (the host's last frame swaps red and black for 2 frames, then a red slit opens into the first
  place) or word-bleed. Out: a word card slams over the last shot and the host cuts in on the card's final frame. Red,
  the serif and the card hits never leak into host shots.

## Hard rules
- A flashed card only repeats or splits words that are also shown held for full reading time somewhere (a rail, an
  object, a chapter card). Information never lives only in a flash.
- Held lines and labels at least 40 px and held at least 1.5 s; flash cards are exempt from the hold.
- Meaningful lines (rails, door frames, the slit) at least 8 px.
- Nothing off screen on held lines: they keep a 5% margin; only flash cards and the chapter word may bleed.
- Words on screen only from the shot's line or facts.md.
- One accent, one meaning: red is the main voice.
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
- Yellow or any fourth hue in a frame: pull it back to red, black, white and the greys.

## Demo film
A 36 s opener for a video about a deadline nobody believed could be met (a bridge built in 100 days). Render under
`demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-3 s | Push down an endless stair; a 4-frame card "100" cuts in on the beat | establish | the stair, then "100 DAYS" held on a rail 1.5 s |
| 3-9 s | Cards "STEEL", "RIVER", "WINTER", "100" between shorter and shorter place shots | flash-saw | "100 DAYS" held 1.5 s, music cuts dead |
| 9-15 s | Red rail: the engineer's line; black rail: the minister's answer, the picture cutting beside them | speaker-rail | each line held 2-3 s |
| 15-19 s | Push into one window of a wall of 40 | focus | the window held 1.5 s |
| 19-24 s | Chapter word "DAY 1" bleeding off the left edge, number rising, colour bar cut | chapter-card | held 2 s |
| 24-29 s | Count: 90, 60, 30, 10 as full-frame cards, shots of 9, 6, 4, 3 frames | count | "10" held 1.5 s |
| 29-32 s | Silence; a back-turned silhouette; the head whips round; red swap; hard cut to colour | head-turn | the close-up held 2 s |
| 32-36 s | Small figure at the far edge of an empty white plane | breath | the title on a rail |

## Kit
Kit: coming (templates/styles/word-flash/kit/)
