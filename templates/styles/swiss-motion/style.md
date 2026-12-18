# Style: Bold Grid (swiss-motion)

Flat graphic design that moves: a page with a strict grid, black type and bars, light greys, and one signal colour.
Claude writes every shot as Remotion code and times each snap to a beat and a spoken word. It works as a whole video
(a calm, exact explainer for tech and science topics), as titles, or as a guest scene for a rule, a list or a number.
No generated images: Look and Images are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Soundtrack before scenes: the pulse sets the snap durations, and the voice's word times set when they land.
As a guest or title: mark the shot `"style": "swiss-motion"` with an intent, then Voice → Scenes → Build.

## Scenes, act by act
1. Decide the system first: grid (12 columns, about 96 px margins, 24 px gutters), what the columns and rows mean for
   this topic, the signal colour and what it stands for, and whether there is an exception.
2. Give every shot `"scene": "swiss-motion-<shot id>"` in shots.json and write one file per act.
3. Draw three still frames of the first act (a spread, a count, a giant numeral) and show them before animating.
4. Animate the first act, show the owner, then the rest.

## Kit
Kit: coming (templates/styles/swiss-motion/kit/)

## The look
- Page, paper, ink, two or three greys for grid lines and quiet elements, one signal colour. Black type may sit on the
  signal colour. No gradients, shadows, grain or glow.
- One family (Inter in several weights; Noto Sans Devanagari / Noto Sans Telugu for Indic lines), flush left, ragged
  right, on the baseline grid. Huge contrast in size: a giant numeral next to small notes.
- The frame can be a spread: the left page holds the rule or the statement, the right page the thing it acts on.
- Bars and blocks are wide enough to have weight; merged cells are drawn as one bar.
- Captions belong to the layout: each line starts at a column edge, not in a bar at the bottom.

## Motion rules
- One snap curve for everything that arrives; linear for lines being drawn and for the exception.
- Words enter by rising out of a clip from below their baseline and leave upward. Never fade, fly or spin.
- Deletion is a knife: a line crosses, the element collapses to its middle.
- Ripples run outward from their cause in order of distance.
- The camera only moves with the snap curve, and only on a beat.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md. When bars stand for values, their lengths are
  in proportion to the values; otherwise they are plain graphic form, not a chart.
- Labels at least 40 px (small corner notes are credits, not information). Every word inside the frame.
- One signal colour with one meaning for the whole video.
- For Telugu and Hindi lines, keep the same grid; check the taller script fits its row before animating.

## Pitfalls
- A layout that is only tilted is not a stronger layout: use one bold diagonal, a bigger signal element, a bleed.
- Elements that share the camera leak into other shots: draw them only while they are on screen.
- Snaps that start between frames flicker: put every onset on a whole frame.
- A layout crowded with thin columns reads as a spreadsheet: widen the modules.
