# Style: Size Zoom (scale-zoom)

A single camera that zooms through levels of scale, drawn in flat screen-print colours on a deep night blue: a planet,
a city, a hand, a cell, an atom. A small round guide with a zoom lens for an eye leads the way; where it looks, the
camera goes. A readout in the corner always says how far we have zoomed. Claude writes it as Remotion code (SVG, a pure
function of time). It works as a whole explainer for curious adults and kids, or as a guest scene for "how big is
this". No generated images.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
As a guest: mark the shot `"style": "scale-zoom"` with an intent, then Voice → Scenes → Build.

## Scenes, act by act
1. List the levels the story visits, each with its real size from facts.md. Inside one level, everything is drawn to
   one scale. Things too small to see become a dot with a ring and a label.
2. Plan one camera path: centre and zoom per beat, zooming evenly in log space so each step of scale takes the same
   time. Parallax layers take part of the zoom (stars least, the guide fully).
3. Decide the guide (or none) and its colour, the five hues, and what each level's lead hue is.
4. Draw three stills (a pull back from a close-up, a level with one label, a ring about to be dived through) and show
   them first.
5. Give every shot `"scene": "scale-zoom-<shot id>"`, one file per act; render act one, show, then the rest.

## Kit
Kit: coming (templates/styles/scale-zoom/kit/)

## The look
- **Essence.** Flat two-tone shapes on a deep night blue, one camera diving through rings from one scale to the next,
  and a corner readout that always says how far we have zoomed. Size is the story; the zoom is the camera.
- **What it is not.** It is not a photographic dive over real imagery (nothing here is a photograph; every level is
  drawn) and not a pencil-on-paper chart of sizes (no axes, no bar chart of heights). It is also not a children's
  cartoon with outlines and gradients: shapes are flat, unlined, with one darker step for shade.
- **Ground.** `night` (#1d2052) everywhere. Bright subjects sit on two concentric rings, `ring1` (#252a63) and `ring2`
  (#30367c), slightly lighter than the night, like a print registration.
- **Hues.** `blue` (#4d7cfe), `mint` (#3fd8ae) and `coral` (#ff6b5e) are subject colours: each level picks one as
  its lead hue. `cream` (#fff4e2) is the colour of reading text. `mist` (#9298d4) is for quiet text: tags, units, the
  second line of a readout.
- **The accent.** `sun` (#ffc84a) is the one accent and means only "look here": the guide, next-stop rings, sight-line
  dots, progress. It is never a background or a subject colour.
- **Shapes.** Each shape is one colour plus one darker step for its shadow crescent; circles, rounded rectangles,
  smooth closed curves; meaningful lines are round-capped and 8-10 px.
- **Type, sizes per role at 1080p (Jost; Noto Sans Devanagari / Noto Sans Telugu for Indic).** Level titles and the
  one big number: 110-130 px, weight 700. Labels: a small-caps tag of 40 px in mist above one cream line of 48 px,
  joined to the subject by an 8 px leader. Corner readout (the zoom factor and the unit): 44 px number, 40 px unit.
  Subtitles: 44 px cream, bottom left. One label or one big number per screen; comparisons are said by the voice.
- **Text in.** Big words rise out of a clip from below their baseline; labels wipe in left to right. No fades.

## Motion
- Zooms run evenly in log space: about 1.2 s per tenfold step, never faster than three tenfold a second.
- The guide acts: anticipation (a 0.15 s crouch), action, overshoot of about 8%, a 0.25 s settle. Its eye carries the
  face (a lid blink, the iris bending into a smile, widening for surprise, the lens barrel stepping out on a zoom).
- Sight-line dots pop in 0.35 s apart, then stream toward the target.
- Rings lock with one small overshoot; counters roll for 1 s and land; a label or number holds at least 2 s.
- Stars are still; a few sparkles may breathe over 3 s or more. Nothing flickers per frame. No level sits fully
  still for more than 4 s.

## Sound
- **Sync.** A servo whirr for as long as the lens zooms; a blip per sight-line dot, rising in pitch; a click and a
  small bell on every ring lock; a whoosh on each dive through a ring; a shutter click on each blink.
- **Mix.** Narration about 10 dB over the music. The lead instrument changes per level (same key and tempo). The
  true-size reveal is the loudest moment of the video.
- **Silence.** Half a beat of silence (music out, the space hum stays) before the smallest reveal; the bell is the
  first sound after it.

## As a guest scene
- For one "how big is this" moment inside another style's video: a chip, a virus, a distance to the Moon.
- Enter on `ring-dive` (a yellow ring locks onto something in the host frame and the camera dives through) or
  `dot-grow`. Leave by pulling back out through the ring, or by shrinking the subject to a dot where the next host
  shot needs it. Run at least 5 s; the night blue and the sun yellow never leak into host shots.

## Hard rules
- Sizes, distances and counts only from facts.md, and drawn honestly: never enlarge a true-scale object to fill the
  frame; change the level instead.
- Labels at least 40 px, lines that carry meaning at least 8 px; the corner readout and the subtitle area stay clear
  of subjects; nothing off screen (labels, leaders and rings stay inside the 5% safe margin).
- The subject fills at least a third of the frame's height at key moments.
- Say once that the guide is drawn larger than life and show its true size once.
- One accent, one meaning: yellow is "look here".
- For young audiences: slower zooms (1.6 s per tenfold), one idea per level, the guide's reactions bigger.

## Pitfalls
- Overshooting a pull back shows the edge of the star field: lay stars well beyond the frame.
- On a light level (a daytime sky) cream text vanishes: put labels on a solid night-blue plate there.
- Covering half the lens eye with a block reads sleepy or hurt: bend the iris for a smile instead.
- Hands drawn as plain capsules look like extra fingers: draw a thumb and knuckles.
- A grain texture on moving flat shapes shimmers: no grain in video.
- A first object drawn as a blob that fills the frame with its label on top: draw a real hero object at a third of
  the frame height and put the label on clear night ground.
- A label wiped in on top of its own subject: place it in the free third, joined by a leader.

## Demo film
A 50 s piece, "from your hand to a red blood cell", the signatures spent in order. Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-5 s | Pull back from the guide's lens to a hand at a third of the frame | establish | title rises, readout "1x" |
| 5-11 s | A ring locks on a fingertip; dive through it into skin | through-the-ring | readout steps to "10x", then "100x" |
| 11-18 s | Guide fires a dotted line across a capillary to a cell; dots blip, then stream | sight-line | "0.01 mm" lands as said |
| 18-24 s | A red blood cell and a grain of fine sand side by side at one scale, locked | compare | two names, two numbers, held 3 s |
| 24-31 s | Half-beat silence; the guide shrinks to true size beside the cell | true-size | the punchline, held 2.5 s |
| 31-35 s | Drift across a field of cells, no labels | breath | music thins |
| 35-43 s | Pull back out through every ring, readout running backwards | context | back to the hand |
| 43-50 s | Ribbon slides to centre, its stops light one by one, bell on each | scale-ribbon | the closing line on the last stop |
