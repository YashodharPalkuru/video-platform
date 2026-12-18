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
- Flat opaque shapes, each one colour plus one darker step for its shadow crescent. Round and soft forms: circles,
  rounded rectangles, smooth closed curves; thin lines are round-capped.
- Bright things sit on two concentric rings slightly lighter than the night ground, like a print.
- Five hues (blue, mint, coral, sun yellow, cream) plus a muted lavender for quiet text. No pure black, white or grey.
- Sun yellow means "look here" and nothing else: the guide, rings, dots, progress. It is never a background.
- Labels: a small tag above, one cream line below, joined to the subject by a thin leader. One label or one big
  number per screen; comparisons are said by the voice.
- Type in Jost (Noto Sans Devanagari / Noto Sans Telugu for Indic lines). Big words rise out of a clip from below
  their baseline; labels wipe in left to right. No fades.

## Motion rules
- The guide acts: anticipation, action, overshoot, settle. Its eye carries the face (a lid blink, the iris bending
  into a smile, widening for surprise, the lens barrel stepping out when it zooms).
- Sight-line dots pop in one by one, then stream toward the target.
- Rings lock with one small overshoot; counters roll and land.
- Stars are still; a few sparkles may breathe slowly. Nothing flickers per frame.

## Hard rules
- Sizes, distances and counts only from facts.md, and drawn honestly: never enlarge a true-scale object to fill the
  frame; change the level instead.
- Labels at least 40 px; the corner readout and the subtitle area stay clear of subjects.
- The subject fills at least a third of the frame's height at key moments.
- Say once that the guide is drawn larger than life and show its true size once.
- For Telugu kids channels: slower zooms, one idea per level, the guide's reactions bigger.

## Pitfalls
- Overshooting a pull back shows the edge of the star field: lay stars well beyond the frame.
- On a light level (a daytime sky) cream text vanishes: put labels on a solid night-blue plate there.
- Covering half the lens eye with a block reads sleepy or hurt: bend the iris for a smile instead.
- Hands drawn as plain capsules look like extra fingers: draw a thumb and knuckles.
- A grain texture on moving flat shapes shimmers: no grain in video.
