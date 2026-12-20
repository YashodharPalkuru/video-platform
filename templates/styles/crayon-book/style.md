# Style: Crayon Book

For the youngest viewers (2 to 4): a picture book drawn in wax crayon in front of them, one simple thing at a time, with big hand-lettered words, bright colours and a bounce when things arrive. Every shot is a code scene from the design-studio style library (video-core/styles, style `crayon-book`), so the explainer skips the Look and Images steps.

## Essence, and what it is not
- wax-crayon outlines laid in two or three wobbly passes.
- colour scribbled in back and forth, a little past the line, paper tooth showing through.
- pictures drawn in front of the viewer, outline first, then colour.
- finished lines boil (redraw) six times a second.
- big hand-lettered words, slightly tilted letter by letter.
- It is not Painted (brush strokes and light, made as pictures for older viewers) and not Comic (inked panels, speech balloons, an adult presenter): Crayon Book is what a small child would draw, drawn live.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → Scenes → Build → Review → Audit → Publish. No Look or Images step: every shot is a crayon scene. Shots stay 4-7 s, one idea each, and the Voice step writes short sentences of at most eight words.

## The look
- Finish: Cream drawing paper with a soft mottle and fibres; every crayon layer has the paper tooth knocked out of it and is multiplied onto the paper so the grain shows through. A light paper texture and a soft warm light sit on top.
- Colour roles (one meaning each):
  - ground (#f7f0e1): the cream paper; never covered fully except by a night wash.
  - ground2 (#efe4cc): shadows of the paper, page edges.
  - ink (#3b3170): the words and numerals in dark purple crayon.
  - mute (#8d84a6): quiet labels and the small word in a big/small pair.
  - fill (#f6c531): sunny yellow, the main scribble colour of the box.
  - accent (#e4462c) means one thing only: the one thing to look at or the answer (the last numeral, BIG, the surprise word). Nothing else uses it.
- Text sizes at 1080p (reading text at least 40 px): the big word 110-200 px, labels 90-120 px, captions 56 px; credits may be smaller.
- Hero subject: one child, one animal or one thing from a toddler's day (a mango, an elephant, a house), filling at least a third of the page.

## Motion
- Camera moves run continuously at an even rate (zooms at a log rate), never stop-start; no move faster than feel.maxSpeed (0.12 of the frame a second).
- A key reading or lock-on holds at least 1.5 s before the next move.
- Numbers: moves run at 0.08-0.12 of the frame a second; a word holds 1.5 s; the frame never sits still (lines boil 6 times a second); a bounce settles in 0.4 s; shots run 4-7 s.
- Things being drawn, bouncing in, waving, hopping and the line boil move; the paper never moves except in a page turn.

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit.
- Framing: the main thing fills a third to a half of the page; words sit above or below it, never over it.
- Transitions: page-turn (the page slides off like a book page while the next blank page slides in; drawing starts before the slide ends); scribble-out (a thick scribble of the next scene's main colour covers the page in 0.6 s and the new picture draws on top of it); wash-across (a watercolour wash sweeps across, carrying the next page in its wet edge). Never a default fade.

## Sound
- Sync: a crayon scratch for as long as a line draws, a pop on each bounce, a rising xylophone note per counted thing.
- Mix: the voice on top; music 12 dB under the voice; about -14 LUFS.
- Silence: 0.4 s of quiet before the biggest hit, with only the ambience under it.

## Library scenes
Drawn by design-studio (video-core/styles, style `crayon-book`), never in video-platform. One scene per signature: scribble-in, count-along, wash-reveal, big-small. Each takes the shared scene props (title, sub, items, values, label, palette, at, pace); the timed recipe for each is its signature's "how" in style.json.

## Demo film
- A sunny day in the village: a child, her house, five mangoes from her tree, the stars at night and an elephant visiting. 22.75 s, rendered with sound to demo/crayon-book.mp4 from the kit's ShowcaseStyleDemo. It spends every signature, in order.
- The look review is scored on its frames; the style stays draft until the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-6.5 s | the village page draws itself: sky, grass, house, tree, the child waves, "A sunny day" | locked, drawing on | scribble-in |
| 2 | 5.8-11.8 s | five mangoes pop onto the shelf, 1 to 5, "5 mangoes!" | locked | count-along |
| 3 | 11.2-17.7 s | a wash sweeps across and the stars and the owl shine through | locked | wash-reveal |
| 4 | 17.25-22.75 s | an elephant and a mouse, BIG and small | locked | big-small |

## As a guest scene
A toddler segment inside another style's video (a song break, a counting moment). It enters through crayon-frame or page-turn and stays at most 30% of the runtime.

## Hard rules
- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines at least 7 px.
- The hero fills at least a quarter of the frame; nothing important off screen.
- One accent colour with one meaning.
- Every fill is a scribble with paper showing through; no flat vector fills.
- One new thing at a time, at most one every 0.6 s.
- Words at least 90 px, at most five words on a page.

## Pitfalls
- Clean vector fills: every fill must be a scribble with paper showing through, or it reads as clip art.
- Too many things at once: a toddler follows one new thing at a time, one every 0.6 s at most.
- Thin pale lines: outlines at least 7 px and dark enough to read on cream on a phone.
- Words smaller than 90 px or more than five words on a page: toddlers do not read, parents glance.
- Fast cuts or whips: use page turns and scribble-outs; a hard cut startles small viewers.
- Scary depth or dark frames outside a wax-resist night page: keep the page bright and warm.
