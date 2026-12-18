# Style: Etched Journey (print-scroll)

A deep world (hills, rivers, forests, towns) drawn only in ink and paper, every tone made of knife-cut lines, travelled
by one slow unbroken camera glide. One small red thing is the subject the eye follows; a warm yellow appears only for
light itself. Claude builds it as code (a 3D scene whose surfaces are drawn as flat cut marks fixed to the world, then
rendered through Remotion). It works as a whole video for journeys and stories of a place, or as a guest scene for
"the same place, then and now". No generated images.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Voice before scenes: the glide slows into a hold on each spoken name, and the silent stretches carry no words.
As a guest: mark the shot `"style": "print-scroll"` with an intent, then Voice → Scenes → Build.

## Scenes, act by act
1. Design the place and the route first: the layers (sky, far mountains or forest, middle ground of fields or water,
   foreground of branches or posts), the red subject, and where the glide holds.
2. Decide every word that lives in the world (a carved board, a plate, a stamped notice, the sky) and where the camera
   holds to read it.
3. Draw three stills (a high wide, a low glide, a hold on a carved board) and show them before animating.
4. Give every shot `"scene": "print-scroll-<shot id>"`. The take may span several shots; keep one camera path and cut
   only through a designed transition.
5. Step through every low pass frame by frame before the full render.

## Kit
Kit: coming (templates/styles/print-scroll/kit/)

## The look
- **Essence.** A deep world built in 3D but drawn only in ink and paper: every tone is a density of knife-cut lines
  fixed to the world, so the layers slide past each other like a printed diorama while one unbroken glide travels
  through it. One small red thing is the only colour and the subject the eye follows.
- **What it is not.** It is not a painted picture with a camera moving over it (no brush, no colour fields, no
  separate shot per picture: one take through one world) and not a flat editorial page or layout of cards (depth is
  real, at least three layers, words live in the world). It is also not smooth-shaded 3D: no gradients, no
  highlights, no grey fills.
- **Two values.** `ink` (#16171b) and `paper` (#ede5cd), about half and half in every frame. Grey exists only as
  density of lines. Every surface is either a paper field with ink cuts (lit faces, snow, cloud, foam) or an ink field
  with paper cuts (shadow faces, sky, water, forest, night). Cuts have a blunt start and a tapered end, like a knife.
- **The accent.** `red` (#c4332b) is the one accent and means only the subject the story follows (a lamp, a boat, a
  bird). One accent, one meaning: it may carry into its own trail or ripple, never onto anything else. It is small,
  never under 6 px at 1080p, enlarged slightly rather than lost.
- **Light.** `lamp` (#dfa443), a warm yellow, is not an accent: it is light itself (a sun disc, its road on water, a
  lit window's glow) and never fills a large area.
- **Depth.** At least three layers in every held frame (sky, a far band, a middle ground, a foreground); keep the
  subject on the opposite value from what lies behind it. Mountains are faceted; shadow facets carry cuts running down
  the slope. Skies are horizontal cuts whose width makes the light.
- **Type, sizes per role at 1080p (one bold serif: Noto Serif; Noto Serif Telugu / Noto Serif Devanagari for Indic).**
  Titles cut into the sky: 110-140 px. A number or name carved on a board or plate: 72-96 px on screen at the hold.
  A date or second line on the same plate: 48 px. Subtitles on the ink band: 44 px. At most three sizes per frame,
  left-aligned, cut or carved into the world, never floating cards.

## Motion
- One long glide at 0.04-0.12 of the frame a second; it keeps momentum through key points and eases over 1.5-2 s
  into each hold.
- A carved word or verdict holds at least 2.5 s inside the take; a comparison holds still 2.5 s before the verdict.
- Nothing sways: mountains, horizon, sky texture and trees are still. Animals are flat silhouettes with 3-4 poses.
- Steam, snow and splashes are paper marks: short cut wisps and square stabs; a pass through steam lasts under 0.5 s.
- Lines are fixed to the world (and the sky to direction), so they never slide on screen. The paper flickers at 12
  steps a second.

## Sound
- **Sync.** A knife stroke for each row as the sky is carved; a block's thump as each red point wakes; a tearing
  sound for the length of a peel; a seal pressed on each verdict. Print sounds only on transitions and verdicts.
- **Mix.** Music (a small chamber group: bowed vibraphone, harp, horn, low strings) about 16 dB under the voice, back
  up in the silent stretches; the world's matter (water, wind, steps on snow) sits under the music. The print sounds
  are the loudest events.
- **Silence.** About 1 s of near silence (a thin wind only) before a verdict, then one low stroke.

## As a guest scene
- For "the same place, then and now" or one journey inside another style's video. Run at least 6 s: the glide needs
  time to read as one take.
- Enter on `print-peel` (the host's last frame peels away like a sheet onto the print) or `fog-pass` (paper-cut fog
  under 0.5 s). Leave the same way. The red keeps its meaning only inside the guest; the host's colours never enter.

## Hard rules
- Words in the world carry only keywords and numbers from facts.md; the sentence is in the voice.
- Labels and carved words at least 40 px on screen, nothing off screen: every word at least 5% inside the frame,
  never crossing another object, and never caught half-cut by the frame edge during the glide.
- Lines that carry meaning (a river bank, a route, a carved letter's stroke) at least 6 px; finer cuts are texture.
- Comparisons hold still at least 2.5 s before the verdict lands.
- Subtitles, when used, sit on an ink band (about 80% opaque) at the bottom, with the subject kept above it.
- Devotional stories: temples, rivers and lamps suit this style well; keep the red for the lamp or the flag.

## Pitfalls
- Fine cuts in the distance average to grey sludge: fade them to solid ink or paper with distance.
- A dark river with a pale bank and regular dashes reads as a road: break the rhythm and keep the lip narrow.
- Small animals vanish in a wide: draw distant ones larger, as a printmaker would.
- A lit face near the lens becomes a blank sheet: make near facets smaller and give them a few cuts.
- Heavy vignette or blotches make the print look dirty: keep them light.
- A flat page of type and arcs instead of a world: build the layers in depth first, then the words.
- Red on several things at once: pick the one subject, make everything else ink or paper.
- A word revealed in pieces that overlap mid-cut: cut each word left to right as one block, and hold it whole.

## Demo film
A 50 s piece following a lamp-boat down a river at dusk on a festival night, in one take, the signatures spent in
order. Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-5 s | Uncut ink sky over the valley; rows cut from the horizon up | sky-carved-open | dawn of the story, the glide begins |
| 5-11 s | High wide sinking into the valley, layers sliding apart; the red boat far below | establish | the river's name carved on a rock, 2.5 s |
| 11-19 s | Low glide following the boat downstream past reeds and a bridge | cause | through the bridge into dusk |
| 19-27 s | Held wide of the riverbank: red lamps wake one by one, block thump each | one-red-waking | "108 lamps" carved on a post |
| 27-35 s | Locked frame of the ghat; the print peels to the same ghat 50 years earlier | printed-again | the year on the plate, held 2.5 s |
| 35-41 s | Slow drift on the water, no words, only water and wind | breath | silence, one low stroke |
| 41-50 s | Tilt up; the festival's name cut into the sky as a block of type | type-in-the-sky | title held 2.5 s, end |
