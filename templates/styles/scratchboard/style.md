# Style: Etched Journey (scratchboard)

A deep world (hills, rivers, forests, towns) drawn only in ink and paper, every tone made of knife-cut lines, travelled
by one slow unbroken camera glide. One small red thing is the subject the eye follows; a warm yellow appears only for
light itself. Claude builds it as code (a 3D scene whose surfaces are drawn as flat cut marks fixed to the world, then
rendered through Remotion). It works as a whole video for journeys and stories of a place, or as a guest scene for
"the same place, then and now". No generated images.

## Order
Topic → Facts → Story → Shots → Voice → Soundtrack → **Scenes** → Build → Review → Audit → Publish.
Voice before scenes: the glide slows into a hold on each spoken name, and the silent stretches carry no words.
As a guest: mark the shot `"style": "scratchboard"` with an intent, then Voice → Scenes → Build.

## Scenes, act by act
1. Design the place and the route first: the layers (sky, far mountains or forest, middle ground of fields or water,
   foreground of branches or posts), the red subject, and where the glide holds.
2. Decide every word that lives in the world (a carved board, a plate, a stamped notice, the sky) and where the camera
   holds to read it.
3. Draw three stills (a high wide, a low glide, a hold on a carved board) and show them before animating.
4. Give every shot `"scene": "scratchboard-<shot id>"`. The take may span several shots; keep one camera path and cut
   only through a designed transition.
5. Step through every low pass frame by frame before the full render.

## Kit
Kit: coming (templates/styles/scratchboard/kit/)

## The look
- Two values: warm ink and warm paper, about half and half in every frame. Grey exists only as density of lines.
- Every surface is either a paper field with ink cuts (lit faces, snow, cloud, foam) or an ink field with paper cuts
  (shadow faces, sky, water, forest, night). Cuts have a blunt start and a tapered end, like a knife.
- Mountains are faceted; shadow facets carry cuts running down the slope. Skies are horizontal cuts whose width makes
  the light.
- At least three layers in every held frame; keep the subject on the opposite value from what is behind it.
- One red, small but never under a few pixels, with one meaning; it may carry into its own trail or ripple only.
- Words in one bold serif (Noto Serif; Noto Serif Telugu / Noto Serif Devanagari for Indic), left-aligned, at most
  three sizes per frame, cut or carved into the world, not floating cards.

## Motion rules
- One long glide; it keeps momentum through key points and eases into each hold.
- Nothing sways: mountains, horizon, sky texture and trees are still. Animals are flat silhouettes with a few poses.
- Steam, snow and splashes are paper marks: short cut wisps and square stabs.
- Lines are fixed to the world (and the sky to direction), so they never slide on screen.

## Hard rules
- Words in the world carry only keywords and numbers from facts.md; the sentence is in the voice.
- Labels at least 40 px, every word at least 5% inside the frame, never crossing another object.
- Comparisons hold still at least 2.5 s before the verdict lands.
- Subtitles, when used, sit on an ink band (about 80% opaque) at the bottom, with the subject kept above it.
- Devotional channels: temples, rivers and lamps suit this style well; keep the red for the lamp or the flag.

## Pitfalls
- Fine cuts in the distance average to grey sludge: fade them to solid ink or paper with distance.
- A dark river with a pale bank and regular dashes reads as a road: break the rhythm and keep the lip narrow.
- Small animals vanish in a wide: draw distant ones larger, as a printmaker would.
- A lit face near the lens becomes a blank sheet: make near facets smaller and give them a few cuts.
- Heavy vignette or blotches make the print look dirty: keep them light.
