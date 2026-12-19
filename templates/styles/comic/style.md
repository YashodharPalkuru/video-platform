# Style: comic book

Every shot is a comic panel that Claude writes as Remotion code, timed to the voice's words, and `vp explainer scenes`
renders to frames. No painted images, so the Look and Images steps are skipped. Photos of real people and the
on-screen tags are still laid on top by the build (overlays.py).

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
The scenes come after the voice because every beat is timed to a spoken word.

## Scenes, act by act
1. Give every shot `"scene": "comic-<shot id>"` in shots.json.
2. Write one file per act in the channel's `scenes/src/` (e.g. `<slug>-a1.tsx`) exporting
   `export const SCENES: Record<string, React.FC> = {'comic-<shot id>': Comp, ...}`, and add an import line for it in
   `scenes/src/episodes.ts` (a channel whose scenes project predates the style: register it in its `Root.tsx`).
3. Render the first act only (`vp explainer scenes <slug> --only id,id`), show the owner frames (a show block), ask a pick
   on step "scenes". Do the other acts after the owner likes the first.
4. Render all, then build.

## Code
- Import the kit, never redraw it: `./styles/comic/kit` (INK, PAPER, PAPER2, NAVY, NAVY2, PAGE, RED, RED_DK, WHITE,
  SHADOW, LETTER, TYPE, rnd, pop, blink, Defs, Page, Panel, Say, Caption, Cap, capW, Burst, Rays, Streaks, Ball, Sign,
  Clock, Ribbon, Dial, lerp2, along, P2, and the page frame PX, PY, PW, PH, IW, IH) and `./styles/comic/time` (useT,
  useWhen, useDuration, clamp, ease, ramp, smooth). Read `styles/comic/example.tsx` first.
- Each composition renders `<Page>…</Page>` at 1920×1080.
- Drive every beat with `useWhen()(word, nth, after, fallback)`; the fallback is the second the word is said, from
  the voice's word times.
- Deterministic only (no Math.random, no Date). esbuild strips types: one bad import name kills the whole render, so
  check every name against the kit's exports. SVG ids: only the kit's Defs (dotN, dotI, dotR, dotP, ballShade,
  topFade, botFade); prefix any new one with the shot id.
- A channel's own hero or recurring object lives in the channel's own file (e.g. `scenes/src/hero.tsx`), never in the
  kit; `Ball` is only a stand-in.

## The look
- Dark page with a faint halftone; cream panels with an 8 px ink border, a cream outline and a hard black drop shadow;
  halftone shading; heavy condensed hand lettering (Say) with an ink outline and offset shadow; narrator caption boxes
  (Cap); jagged bursts; speed lines; sound-effect words (CLACK!, WHOOSH!) used sparingly where something happens.
- Palette: ink (#15100c) draws and letters; paper (#f3ead6) and paper2 (#e2d3b0) are the panel and its halftone
  shade; navy (#1a2438) and navy2 (#2b3b5e) are rooms and the page behind (page #0b101c); white (#fffaf0) is balloons
  and highlights; red (#d4553f) is the one accent: the one idea that matters, and nothing else. No other colours, no
  glows, no gradients beyond the kit's.
- It is not a manga page (no screentone drama, no speed-line backgrounds everywhere) and not a newspaper strip (no
  tiny panels, no punchline gag rhythm): a big-panel explainer comic.
- Type at 1080p: big words 120-160 px, balloons and lettering 40-56 px, caption boxes 44 px.
- Fewer, bigger panels: one big panel (PX, PY, PW, PH), or 2–3 for a comparison.
- Shots that follow each other keep the same layout, so the cut feels like turning to the next panel.
- Something moves gently at all times (a slow page zoom, a line drawing itself), with pops landing on spoken words.
  Calm and readable: an explainer first, a comic second. No travelling particle dots.

## Hard rules (from the first comic episode's audits)
- On screen: only words and numbers in the shot's line or the video's facts.md. Never invent a number, date or quote.
- No realistic faces of real people: silhouettes, figures from behind, hands, or their desks and machines. Photos of
  named people come from `photos/` as cards the build lays on top: read the matching `photo_*` function in
  overlays.py and keep that area free.
- Keep x < 330 px clear when the video uses the shelf overlay. Panels live in x 330–1860, y 40–1040.
- Nothing off screen: panels, balloons, bursts and props stay inside the frame at every camera move.
- Lettering ≥ 40 px, captions ≥ 44 px. Heavy caps run about 0.58 × size px per character: size every box with capW,
  keep every word inside its panel and the frame, and never let labels overlap.
- A shot opens with its panel already in place (no near-black first frame), and content arrives with the cut.
- Ticks, bars and counts are honest: one tick per unit the voice names, widths in proportion to the values.

## Motion
- Pops land on the spoken word in 0.25 s with about 10% overshoot; glides take 0.5-0.9 s with in-out easing.
- Every lettered word, count or caption holds at least 1.5 s before the next pop.
- The camera frames a panel whole (never half a balloon); something moves gently at all times, at most 3% drift.

## As a guest scene
Use it inside another style's video for a short story beat with a person in it: who did what, a before and after.
It comes in as a page that slides over the host frame in 0.5 s, plays one to three panels in 4-10 s, and leaves by
turning the page to the host's next shot.

## Pitfalls
- Panels cropped mid-move: frame each panel whole and pull back only after it has been read.
- Props tiny next to the presenter: give the object the voice names at least a third of its panel.
- A pop on every word: one pop per spoken beat, the rest glides.

## Signatures
- `big-word`: one big panel, the key word lettered as it is said, a burst behind it.
- `side-by-side`: two equal panels held still, the difference lettered in red.
- `reading-row`: three panels in a row read left to right at an even pace, one step per panel.
- `ink-count`: one held panel, items inking in on each number, the total lettered last.

Every lettered word, count or caption stays still for at least `feel.hold` seconds before the next pop.

## Demo film

Why your phone gets warm, 21 s, one presenter and one phone throughout. Rendered with sound under demo/comic.mp4 (built from the kit's ShowcaseStyleDemo story).

- 0-5.8 s: reading-row page: plug in, power rushes into the cell, HOT! lands in the tilted panel; push join
- 5.8-10.8 s: side-by-side: fast charger 45 W next to old charger 5 W, 9x THE POWER lettered in red; whip join
- 10.8-15.8 s: ink-count: charger, cell, chip, phone ink in on their numbers, ALL OF IT WARMS; match join
- 15.8-21.3 s: big-word: the presenter points, 1 IN 10 lands in the burst, watts lost as heat while it charges
