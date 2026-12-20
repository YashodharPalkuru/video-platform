# Style: Sketch Note

For explaining an idea clearly while the viewer watches it being drawn: a hand with a marker draws doodles, boxes, arrows and handwriting on a clean whiteboard, and circles the word that matters. Every shot is a code scene from the design-studio style library (video-core/styles, style `sketch-note`), so the explainer skips the Look and Images steps.

## Essence, and what it is not
- a drawing hand with a marker in every shot until the board is done.
- black marker doodles and boxes with round ends.
- handwritten blue labels, written left to right as the voice says them.
- red only to circle the key thing; yellow only as highlighter.
- a clean white board with a faint sheen and old wiped ghosts.
- It is not Line Art (white lines on near-black, monospace labels, no hand) and not Screen Walkthrough (a real app on a screen): Sketch Note is a person explaining with a marker, live.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → Scenes → Build → Review → Audit → Publish. No Look or Images step: every shot is a board scene. The Shots step writes each shot as an ordered list of marks (title, doodle, labels, arrows), in the order the voice names them.

## The look
- Finish: A white board with a soft diagonal sheen, faint wiped-marker ghosts, a little grain and a soft light; marks are flat marker colour.
- Colour roles (one meaning each):
  - ground (#fbfbf8): the whiteboard.
  - ground2 (#eef0ee): the board's sheen and edges.
  - ink (#1d1f24): black marker for doodles, boxes and the main sentence.
  - mute (#8a8f99): the marker body and quiet notes.
  - fill (#2a5bd7): blue marker for labels.
  - accent (#e0392b) means one thing only: the one thing to remember: the circle round the key word and its note. Nothing else uses it.
- Text sizes at 1080p (reading text at least 40 px): the main sentence 100-120 px, titles 80-90 px, labels 56-70 px; credits may be smaller.
- Hero subject: one real device, idea or object drawn as a doodle (a bulb, a phone, a battery, a tower), at about 40% of the frame height.

## Motion
- Camera moves run continuously at an even rate (zooms at a log rate), never stop-start; no move faster than feel.maxSpeed (0.1 of the frame a second).
- A key reading or lock-on holds at least 1.5 s before the next move.
- Numbers: moves run at most 0.1 of the frame a second; a finished line holds 1.5 s; the frame is never still while the hand draws; the hand leaves 0.2 s after the last mark; shots run 5-8 s.
- The hand and the marks being drawn move; drawn marks never move once made.

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit.
- Framing: the main doodle sits centred at about 40% of the frame height; labels sit around it with arrows; the title sits top-centre.
- Transitions: board-wipe (an eraser wipes the board in two strokes and the hand starts again); sheet-slide (the board slides off like a sheet of paper and a blank one slides in); arrow-carry (an arrow drawn off the edge of the frame carries the camera to the next part of a big board). Never a default fade.

## Sound
- Sync: a marker squeak for as long as a line draws, a softer scratch for writing, a ding on the red circle.
- Mix: the voice on top; music 15 dB under the voice; about -14 LUFS.
- Silence: 0.5 s of quiet before the biggest hit, with only the ambience under it.

## Library scenes
Drawn by design-studio (video-core/styles, style `sketch-note`), never in video-platform. One scene per signature: draw-explain, arrow-chain, circle-it, split-board. Each takes the shared scene props (title, sub, items, values, label, palette, at, pace); the timed recipe for each is its signature's "how" in style.json.

## Demo film
- Phone battery basics: how a phone cell charges, the chain from charger to phone, why 80% is kinder, and petrol versus electric scooter costs. 28.25 s, rendered with sound to demo/sketch-note.mp4 from the kit's ShowcaseStyleDemo. It spends every signature, in order.
- The look review is scored on its frames; the style stays draft until the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-8 s | a bulb drawn and labelled: power flows in, the wire gets hot, hot wire glows | locked | draw-explain |
| 2 | 7.3-15.3 s | you tap send, the tower relays it, your friend's phone buzzes | locked | arrow-chain |
| 3 | 14.7-20.7 s | "Charge to 80%, not 100%" with 80% circled | locked, small push | circle-it |
| 4 | 20.25-28.25 s | petrol scooter versus electric scooter, ticks and crosses | locked | split-board |

## As a guest scene
A quick explanation inside another style's video (how a part works, a pros and cons list). It enters through board-frame or pen-trace and stays at most 30% of the runtime.

## Hard rules
- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines at least 6 px.
- The hero fills at least a quarter of the frame; nothing important off screen.
- One accent colour with one meaning.
- Nothing appears that the hand did not draw.
- Red only circles, yellow only highlights.
- Handwriting at least 56 px, at most about 8 marks per board.

## Pitfalls
- Text that appears without being written: everything is drawn by the hand, in order.
- Red or yellow used for decoration: red only circles the key thing, yellow only highlights.
- Handwriting smaller than 56 px: keep labels at 56-70 px and titles at 80-120 px.
- A crowded board: at most about 8 marks per shot before the board is wiped or moved.
- The hand covering what was just drawn while the voice names it: it leaves the frame or moves off 0.2 s after the last mark.
- Smooth computer curves: lines are marker strokes with round ends, drawn in the order a person would draw them.
