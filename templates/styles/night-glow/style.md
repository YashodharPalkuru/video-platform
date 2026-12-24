# Style: Night Glow (night-glow)

A school idea drawn as light. One glowing amber line, led by one bright point, over a town at night that stays out of
focus. The drawing is the maths: circles really turn, slices really are slices, and the number on screen is read from
the picture. Made first for tall Shorts in Telugu; the same scenes lay themselves out wide for a long video. Claude
writes it as Remotion code or calls the library scenes. No generated images.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
As a guest: mark the shot `"style": "night-glow"` with an intent, then Voice → Scenes → Build.

## Scenes, act by act
1. Write the idea in one line a student would say ("sine is a height"). That thing is amber in every shot.
2. Pick the library scene that shows it moving. If none does, write a scene: one picture, one change, real values.
3. For a tall video set `"size": [1080, 1920]` in shots.json. The scenes read it and place words above and below.
4. The spoken words are drawn at 78% of the height, so in a tall video leave `sub` empty (`"sub": ""`) where the line
   already says it.
5. Draw three stills first: the opening picture, the click, the use. Show them, then render the rest.

## Library scenes
| Scene | Shows | Give it |
|---|---|---|
| wheels-write | circles write a letter | `label`: the letter (any script; empty = అ in one stroke), `values`: [circles] |
| circle-wave | height and width of a turning point, unrolled | `items`: [height word, width word], `values`: [turns a second] |
| slices-unroll | a circle laid flat as a rectangle | `items`: [side, top], `values`: [slices] |
| square-split | (a + b)² as four pieces | `items`: [a², ab, b²], `values`: [a, b] |
| formula-turns | the learnt line becomes its meaning | `title`: learnt, `sub`: meaning, `items`: [word above, word after] |
| waves-paint | a picture added up from waves | `hero`: a photo (strong light and dark), `items`: [the word for waves] |
| number-turn | multiplying as turning | `values`: quarter turns (2 = times −1, 1 = times i), `items`: a label for each stop |
| slope-zoom | a curve turns straight as you dive in | `values`: [x on y = x²] , `items`: [side, rise] |
| speed-dial | a needle climbs to a reading | `values`: [reading, full scale, start, seconds], `items`: [unit] |
| tiny-steps | a rate settles as the step shrinks (distance = x²) | `values`: [moment, step, step…], `items`: [time, distance, rate unit], `beats` |
| strips-add | pieces under a rising line add up to the area | `values`: [slope, end, cuts…], `items`: [line, end, unit], `beats` |

`beats`: the second, inside the shot, when each number is said (read them off the voice timings). tiny-steps: one per step,
then the settled answer. strips-add: one per cut, then the whole area; one extra beat in front makes the first cut before
its sum is said.

## The look
- **Essence.** One glowing line, one bright point, one night. The thing explained is amber; everything else helps it.
- **What it is not.** Not a green instrument screen: no lab grid, no readout panels, and shapes may be filled. Not neon
  tubes on a wall: no glass, no signs, no wet street. Not a dark slide with a chart on it: the picture moves all the time.
- **Ground.** `night` (#0B0620) at the top into `dusk` (#1A0B33) at the horizon. 46 far lamps, out of focus, most of
  them in the lower third; they drift slower than the drawing. They are the town, never data.
- **Ink.** `cream` (#FFF4DF) for reading text, arms and pointers.
- **The accent.** `accent` (#FFB03A) amber has one meaning: the thing being explained. One accent, one meaning.
- **Helpers.** `blue` (#5FD8FF) is the second quantity (the width, the other side). `pink` (#FF5F8F) is the piece that
  repeats, and the strike through the learnt formula. `violet` (#8E7CF0) is what is only there to help: circles, guides.
- **Light.** Each line is a coloured stroke, a white core at a third of its width and a halo that fades out; a soft
  bloom lies over the whole frame. Fills are thin (10-40%), so lines stay in front.
- **Type, sizes per role at full HD.** Titles: Inter 104-116 px, weight 700. The learnt formula and its meaning:
  90-230 px, the largest thing on screen. Labels beside a part: 58-96 px with a dark edge. The line under a picture:
  Space Grotesk 50-60 px. Telugu and Hindi in Noto Sans, a fifth larger. Superscripts and θ are set as text, never drawn.
- **Layers.** Lamps at the back, the drawing in the middle, words in front in their own place.

## Motion
- The bright point moves at an even speed and never faster than 0.2 of the frame a second.
- Pieces leave 0.05-0.1 s apart, rise up to 130 px, settle in 0.5 s, no bounce.
- Dives run evenly in log space: 40x in 2.3 s. Words never move with the camera.
- A formula, a label or a result holds at least 1.5 s. No picture is still for more than 1.5 s in a Short, 3 s in a
  long video.

## Camera
- Tall: the picture sits between 25% and 65% of the height, the title above it, the spoken words below it. The bottom
  fifth is left to the lamps, because the app puts its own buttons and title there.
- Wide: words on the left third, picture on the right two thirds; or the picture across the middle with a title over it.
- Change shots with the bright point (it carries on), with light that scatters and lands, or with a lamp coming near.

## Sound
- **Sync.** The glass tone follows the bright point's height; a thud on each landing piece; the tear on the strike; the
  chime on the word that gives the meaning.
- **Mix.** Narration 12 dB over the music, about -14 LUFS overall.
- **Silence.** 0.4 s with nothing at all, between the strike and the meaning.

## As a guest scene
- For one "but what does that formula mean" moment inside another style's video.
- Enter on `lights-go-down` or `line-lifts-off`, run at least 5 s, leave the same way. Amber never leaks into the host.

## Hard rules
- Every curve, slice, angle and number is computed. Nothing is drawn "about right". Say so when a picture is a sketch.
- Say what a cut-up picture leaves out: 48 slices make almost a rectangle, and it becomes exact only as slices grow without end.
- Labels at least 40 px, meaningful lines at least 6 px (aim for 8-12 px), nothing off screen.
- One accent, one meaning.
- One idea in a Short. The second idea is the next Short.
- Telugu lines are written in Telugu first; words students know in English stay in English.

## Pitfalls
- A pretty curve that is wrong: compute it, then check one point by hand.
- Two amber things in one frame: recolour the one that is not being explained.
- Lines that cross turn into a white blob: lower the halo, keep the core.
- Slices or tiles that change size as they move: keep them rigid, because equal size is the whole argument.
- A photo with soft greys turns to mud in waves-paint: pick one with a bright subject on a dark ground.

## Demo film
Built: `demo/night-glow.mp4`, 65 s, all eleven library scenes in the order a Short uses them. Silent. Rendered by design-studio ShowcaseStyleDemo.

- 0.0-5.8 s: wheels-write: 70 turning circles write one letter; the view pulls back from the bright point until the whole chain shows.
- 5.8-11.7 s: circle-wave: a turning point's height unrolls as an amber wave, then its width as a blue one.
- 11.7-17.2 s: formula-turns: the learnt line is struck, bursts into points and lands as its meaning.
- 17.2-23.4 s: slices-unroll: 8 slices of a circle lie down in a row, then 16, then 48, until it is almost a rectangle.
- 23.4-29.2 s: square-split: the square of (a + b) parts into four pieces that keep their sizes.
- 29.2-34.6 s: number-turn: each minus is half a turn; two of them come back to 1.
- 34.6-40.6 s: slope-zoom: a 40x dive into y = x² until the curve is a straight line with slope 2.
- 40.6-45.6 s: speed-dial: the needle climbs to 36 and a light keeps running up to it.
- 45.6-52.8 s: tiny-steps: the step shrinks 1, 0.1, 0.01 and the rate settles at 10 m/s.
- 52.8-59.6 s: strips-add: 5 strips, then 50, then the whole area: 25 metres.
- 59.6-65.1 s: waves-paint: a lamp appears out of 4, then 2304 waves added up.

## Kit
@studio/video-core/styles, style `night-glow` (11 scenes, wide and tall).
