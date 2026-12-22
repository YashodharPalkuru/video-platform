# Style: Inside View (blueprint-cutaway)

Every shot is a technical line drawing that Claude writes as Remotion code: one real object, drawn true to size in
black ink on warm gridded paper, cut open, lifted apart and measured, with labels hanging from its parts. One colour
belongs to the one thing the video follows through the object (a current, an airflow, a signal). No generated
images, so the Look and Images steps are skipped.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Facts come first for a reason here: the drawing is built from real dimensions, so facts.md must hold the object's
sizes (with sources) and the route the accent will follow before a single line is drawn.

## Scenes, act by act
1. Give every shot `"scene": "blueprint-cutaway-<shot id>"` in shots.json.
2. Build the object once, in the channel's `scenes/src/<slug>-object.tsx`: its parts as simple shapes (slabs,
   cylinders, rounded boxes) in millimetres, each part with an id, a line tier and, if the accent passes through it,
   its position along the path. Every shot draws this same object from a different angle, cut or lift.
3. Write one file per act (`scenes/src/<slug>-a1.tsx`) exporting
   `export const SCENES: Record<string, React.FC> = {'blueprint-cutaway-<shot id>': Comp, ...}` and import it in
   `scenes/src/episodes.ts`.
4. Prove the look with 3 stills (closed object, a section, a lift) before any motion. Then render the first act only
   (`vp explainer scenes <slug> --only id,id`), show the owner frames, ask a pick on step "scenes", and do the other
   acts after the owner likes the first.
5. Render all, then build.

## Code
- Until this style's kit lands, keep shared drawing helpers (line tiers, hatch fill, pin label, dimension line,
  magnifier ring) in the channel's `scenes/src/<slug>-object.tsx`, never inside an act file.
- Drive every beat from the voice's word times (the comic kit's `useWhen` pattern in
  `templates/styles/comic/kit/time.tsx`: copy that file into the channel if it has none).
- Deterministic only: no Math.random, no Date. 1920×1080.
- Labels, dimension lines and magnifier links are computed from the part's projected position every frame, so they
  stay attached while the drawing turns. Only the subtitles and the end card live in screen space.

## The look
- Colours: paper (#f6f4ee) and grid (#e6e3da) are the sheet; ink (#161514) draws; graphite (#5c5a55) is secondary text
  and dimensions; fill1 (#fbfaf7), fill2 (#ebe9e3) and fill3 (#d6d4cd) are flat tones for near, middle and far faces;
  dense (#4b4a47) is metal and the cut core; accent (#ff5521) is the accent: the one path being explained.
- It is not a blueprint (no white lines on blue) and not a 3D render (no shading, gradients or shadows): ink on paper,
  like a patent or service-manual drawing.
- Type at 1080p: the title 64 px, subtitle 40 px, part names on pins 40 px, specs 32 px under their name, the sheet
  title block is texture (never read aloud).
- Ground: warm paper with a faint 40 px grid and small crosses every 200 px. It never moves.
- Lines in tiers: the outer silhouette and the explained path 6-8 px; inner edges, creases and small parts are
  texture, thinner and in graphite, never the thing being explained. A hand or tool that is not the subject is one tier lighter
  still, almost white, and fades out at the wrist.
- Volume from light flat greys only. No shadows, glows, reflections, blur or dark backgrounds; a dark fill only where
  the real part is dark (a battery cell, a chip).
- Cut faces get 45-degree hatching; a different material gets a lighter hatch, so a section reads part by part.
- Label: a pin dot on a visible face of the part, a straight leader, the name, and at most one spec line in mono. It
  writes on left to right like a plotter, and wipes off before the camera leaves the part.
- Dimension lines grow from their middle, then the arrowheads land, then the number with its unit.
- The accent travels the real route at a steady speed with a slightly lighter head, then floods the part it ends in.
  Turning it off drains it back the same way.
- Big statements (the question, the answer) sit in one column on the left while the object stays on the right.

## Motion rules
- Long, continuous moves: a push, a slow turn, a lift. When a cut is needed it goes through a shape (push into a part,
  open a circle in the next shot).
- Lifts: layers rise one at a time with a fast start and a long settle, tiny overshoot; dashed guides grow as they
  rise. Closing reverses it, bottom first, each layer seating with a click.
- Cuts fall between sentences, never inside a word. No fades and no wipes from outside the medium.

## Hard rules
- Nothing off screen: the object, its pins and their labels stay inside the frame through every lift and push.
- On screen: only words and numbers in the shot's line or facts.md. Never invent a dimension, part name or figure.
- One accent, one meaning: if it appears anywhere except the explained path and the labels pointing at it, remove it.
- Text ≥ 40 px for labels and spec lines; titles larger. Size every label box from its string; nothing off screen,
  nothing overlapping, nothing in the subtitle band (keep the subject above y 900).
- Telugu and Hindi labels use Noto Sans Telugu / Noto Sans Devanagari at the same visual size as the Latin; check
  that conjuncts render (no dotted circles) in a still before animating.
- For kids and devotional channels: a lamp, a temple bell, a pressure cooker or a hand pump are good objects; draw
  them as the real Indian thing (the right spout, the right handle), not a generic Western stand-in.
- The subject fills at least a third of the frame height at key moments.

## As a guest scene
Use it inside another style's video to open up one object and show what is inside or how it fits together. It
comes in by drawing the host's object as a line drawing on paper (the host frame fades to paper over 0.5 s), cuts or
lifts it in 5-10 s, and leaves by the sheet sliding off to the host's next shot.

## Pitfalls
- A uniform line width makes the drawing look like a mesh preview.
- A pin dot placed on a hidden part floats on top of the part in front: pin it to a visible face.
- Two flush parts draw no line between them: recess one slightly or give it its own hatch.
- Too many labels at once: one part is the subject at a time.

## Kit
Kit: coming (templates/styles/blueprint-cutaway/kit/).

## Demo film

An electric kettle, 18 s, one object on drafting paper throughout. Rendered with sound under demo/blueprint-cutaway.mp4 (built from the kit's ShowcaseStyleDemo story).

- 0-5.3 s: spec-sheet: four parts lifted apart bottom to top, lid, body, element, base
- 5.3-11.7 s: cutaway-callouts (section-sweep, one-colour-path): the kettle is cut in half and the one-colour-path runs from the power contact to the heating coil and the water
- 11.7-18.2 s: ruler-at-scale: kettle 240 mm and mug 95 mm at one scale, 2.5x as tall
