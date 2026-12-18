# Style: Manga Action (manga-action)

A black-and-white manga page that moves. Only ink and paper: inked figures with tapered lines, greys made of dot
patterns, one spot colour for one subject, panels that open on the beat, sound effects drawn big and slammed in
letter by letter, and a camera that travels across the paper and through the gutters. A new panel inking in is the
cut.

It is **hybrid**: characters, the hero object and full panel drawings are generated images (a code-drawn face reads
as a mannequin), then printed to dot shading by code; panels, borders, speed lines, focus lines, dot gradients and
all lettering are drawn in Remotion code. The Look step is skipped (the look is fixed); the Images step makes the
drawings.

## Manga, comic or Cartoon History?
- **comic**: a calm explainer in coloured ink panels on a dark page, objects and ideas, no character faces.
- **manga**: characters and emotion, black and white with dot shading, fast panel rhythm, drawn sound effects.
- **history-cartoon**: kingdoms and borders on a printed map, cut-paper puppets.

## Reading order for our channels
Our viewers read Telugu, Hindi and English left to right, so panels open **left to right, top to bottom**. Everything
else about the page (dot shading, slams, impact frames) stays the same.

## Order
Topic → Facts → Story → Shots → **Images** → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.

## Images: characters and drawings
- First ask the owner for their own material: character designs, a logo, product photos, a brand colour (which can
  become the spot colour). What they give comes first.
- Plan the set and tell the owner the count before generating, for example: "one character reference, one hero
  object reference, then 8 poses, 2 close-ups and 3 backgrounds, 14 images". A 45 s video needs about a dozen
  different drawings; prefer new poses and framings over reusing one drawing at a new size.
- **Reference sheets first**: the character (half body, defining pose, holding the hero object) and the hero object
  alone. Every later image passes the character sheet (and the object sheet when it appears) as references, and
  every prompt repeats the same features (hair, clothes, the object's parts).
- **Prompt rules**: black-and-white manga ink drawing with a tapered pen line, thick outer contour, thin inner lines,
  solid blacks in hair and deep shadow, fine hatching; midtones as flat light-grey areas (code turns them into dots);
  the spot-colour part painted flat pure red (#FF0000); figures and objects on flat pure green (#00FF00) for keying,
  full-panel art edge to edge; no text, no letters, no sound effects, no speech bubbles, no panel borders, no
  signature; an original character not resembling any existing one. Objects: an original design, no logo, badge,
  letters or numbers.
- **Indian characters done right**: say the clothing exactly (school uniform with a tie and plaits, half-saree,
  cotton saree draped Nivi style, kurta and jeans, lungi, dhoti with an angavastram), the setting (a Hyderabad
  street, a village school, a temple courtyard, a railway platform) and a range of skin tones. No stereotypes.
- **Devotional channels**: deities are not manga characters. Use this style for a devotee's story, a festival, a
  pilgrimage, with the sacred image as a still, respectful drawing if shown at all, never in an action pose or joke.
- The image tool is the channel's `explainer.images` in channel.yaml: `codex` (ChatGPT images) or `agy` (Gemini, about
  a dozen images before a long wait). Generate the references, check them with the owner, then the rest.
- Save to `videos/<slug>/images/manga/`; key the green, and print each image to dots at the size it will be shown
  (and a coarser copy for anything shown small), so dots never blur into grey.

## Scenes, act by act
1. Give every shot `"scene": "manga-action-<shot id>"` in shots.json.
2. One file per act exporting `SCENES` with `'manga-action-<shot id>'` keys, imported in `scenes/src/episodes.ts`.
3. Plan the cut grid from the soundtrack's beats: which panel opens on which beat.
4. Three stills first (a page of panels, a slammed sound effect, the quiet panel), then the first act, owner pick on
   step "scenes", then the rest.

## Code
- Until this style's kit lands, keep panel, dot gradient, line tone, focus lines, speed lines, slam lettering,
  narration box, balloon and paper-rim helpers in the channel's `scenes/src/<slug>-manga.tsx`.
- Boiling lines and lettering redraw 8–12 times a second with a fixed sequence of seeds (deterministic, no
  Math.random). Images never boil.
- Beats from the soundtrack's beat times and the voice's word times (`useWhen` pattern,
  `templates/styles/comic/kit/time.tsx`).

## The look
- **Essence.** Only ink and paper, greys made of dots, and one spot colour; a new panel inking in is the cut, and the
  lettering is drawn, slammed and alive.
- **What it is not.** It is not the coloured-ink Comic book page (no full colour, no calm object explainer, no dark
  page) and not an anime-style colour cartoon (no cel colour, no soft gradients, no glow). It is also not a motion
  graphic with manga fonts: without inked drawings of characters it is the wrong style.
- **Paper and ink.** `paper` (#f2efe6) is warm, never pure white; `ink` (#131313) is every line, solid black and dot.
  Every grey is a dot screen or hatching of ink on paper; light is drawn by removing dots (white wedges, stars).
- **Beyond the page.** `desk` (#2b2926) is the dark surface seen only when the camera pulls back past the page's edge
  (a whole spread, a volume's spine).
- **The accent.** `accent` (#ef3d22), the spot colour, belongs to one subject (the hero object, or the hero's one item)
  and the marks that point at it, and means only "this is the thing the story is about": one accent, one meaning. It
  never goes on lettering, effects or other clothes. The channel's brand colour may replace the hue, never the rule.
- **Panels.** Borders thick and solid (10-14 px) with mitred corners; gutters of paper; most panels have one edge
  slanted 3-6°. A dashed border means an empty panel still to be filled. A figure breaking out of its panel gets a
  paper rim and a 6 px ink outline.
- **Type, sizes per role at 1080p.** Sound effects: Anton or the heaviest Indic weight, 180-320 px, rotated,
  outlined in ink and paper. Shouts in balloons: Anton 72-96 px. Speech in oval balloons: Noto Serif 48 px, tail to the
  mouth. Narration in paper boxes with an offset ink shadow: Noto Serif 44 px. Titles: Anton 140 px. Telugu and Hindi
  in Noto Sans Telugu / Noto Sans Devanagari at the same sizes (heaviest weight for shouts), horizontal lines. Sound
  effects may be Telugu or Hindi onomatopoeia (ఢాం, ధఢ, धड़ाम) slammed by whole syllables, never split inside a
  cluster.

## Motion
- Panel ink-in: a 0.2 s wipe in reading order (left to right, top to bottom), content slammed in from that side with
  a 15% overshoot, settled in 0.2 s.
- Tempo comes from the beat at 120-140 bpm: fast stretches open one panel per beat, calm stretches one big panel per
  bar with a slow push. The camera may reach 0.3 of the frame a second; lettering being read never moves.
- A panel with lettering holds at least 1.5 s; no panel sits with nothing alive for more than 2 s.
- Every hit gets a 6-10 px shake decaying over 0.25 s. Section cuts get a two-frame impact frame.
- Lines and lettering boil 8-12 times a second; drawings never boil. Stopping the boil is itself an event: time freezes.
- Performance comes from new drawings in new panels, not from sliding parts of a drawing. Inside a panel: a slide-in,
  a bob, a sweat drop, a sparkle, a dot shading wipe.

## Sound
- **Sync.** An ink-brush swish on every panel ink-in; a hit on each slammed syllable of a sound effect; panels open on
  downbeats; heartbeats under anticipation panels; a metallic glint on the hero object's sparkle.
- **Mix.** Driving rock for montage, or a quieter cue under narration; music about 8 dB under the voice and ducked
  under every spoken line. The biggest hit is the loudest moment of the video.
- **Silence.** A true half-second of silence after the biggest hit, into the quiet panel; the first sound after it is
  a single breath or footstep.

## As a guest scene
- Use it for one charged moment inside another style's video: the decision, the launch, the hit. About 4-8 s.
- In: the host shot freezes, drains to ink and dots, and a panel border draws around it as the page appears; or the
  host's hero object leaps out with a paper rim onto a manga page. Out: push into the last panel until it fills the
  frame, an impact frame, and the host shot is back. Dots, boil and the spot colour never stay in host shots.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md.
- Text at least 40 px for narration, balloons and labels; sound effects far larger.
- Panel borders and outlines at least 6 px; speed and focus lines are texture and may be thinner.
- Nothing off screen: lettering, titles and the hero stay inside the frame's 5% safe area at every moment of a push;
  text that must be read during a push is set in screen space. Lettering never covers a face.
- One accent, one meaning: the spot colour is the one subject.
- No grey from transparency: fade by wiping.
- No real people's likenesses, no existing characters, no brand logos.

## Pitfalls
- Inner counters of slammed letters filling with ink: keep the paper stroke wide.
- Sound effects and narration fighting for one corner: plan lettering positions per shot.
- A blank page for the silence beat: the quiet panel always shows the subject at rest.
- Speed lines and words with no drawn characters: generate and ink the characters first; without them it is not this
  style.
- A big line cut off at the panel edge, or a first frame half empty: measure lettering and fill the page.

## Demo film
A 40 s piece on a student's first robot entering a school contest, the signatures spent in order. Render under
`demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-4 s | Title page: the student full figure holding the robot (red spot on its eye); pull back to page one | establish | the title, 140 px |
| 4-9 s | Page pans left to right: wires, solder, the robot's arm moving | cause | a narration box, 44 px |
| 9-13 s | One panel of the arm swinging splits 2, 4, 8 on the beat | panel-burst | the last cell's "VRRR" slams |
| 13-17 s | Ready, action, close-up of the hand on the switch; the boil stops | anticipation-three | three heartbeats, then freeze |
| 17-19 s | Crash push, inverted impact frame, the robot's eye lights red | punchline | "ఢాం" slammed by syllable |
| 19-22 s | Wide quiet panel: the student alone in the hall, bare page | quiet-panel | half a second of silence |
| 22-30 s | The team's panels; gutters shrink until it is one double-page picture | spread-merge | the result, slammed on the downbeat |
| 30-36 s | Two panels, the robot before and after the fix, one thing changed | compare | held 1.5 s each |
| 36-40 s | Pull back past the page to the desk; last panel left with a dashed border | context | "to be continued" box |

## Kit
Kit: coming (templates/styles/manga-action/kit/).
