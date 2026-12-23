# Lessons for styles

What making and judging the platform's styles has taught, for whoever plans the next video. Read it before a style is
picked (skills/video-explainer, the style step) and before shots are written. Each lesson says what to do and why. When a
video, an audit or a review teaches something that would help any video, add it here, in the section it belongs to, in
the same shape (see "Adding a lesson").

## Picking a style

- **Pick from the top.** `vp explainer style <slug> --suggest` ranks styles by how well they fit the topic, and among
  equal fits puts ready styles first, then the higher audit score. `vp styles` lists every shelf the same way. A
  draft has not passed the ready bar yet (a current look review of 8 or more, and a demo film that spends its
  signatures). Prefer a ready style that fits as well, and say so when an option is a draft.
- **One base style per video.** A first cut that used five styles with no photos looked weak to the owner (Atal Setu
  dry run, 21 Dec 2026). The fix was one base style and guest scenes only where a shot needs what the base cannot show.
- **Fit the need, not the subject's name.** A metro map is for networks and "you are here". It is not for every city
  video. A radar or heat scan is for something hidden being found. The suggester's "why" line names the need it matched;
  if that need is not what the shot is about, pick another.

## Pictures

- **The picture decides most of the score.** Across every style review, the weakest area was the hero: a scene with no
  real subject, only drawn shapes. When a scene can take a photo, give it one. `vp media wants <slug>` lists what each
  scene asks for, and a scene's want of `better` still matters. Search for and get those pictures before
  `vp explainer scenes`.
- **Scenes that take a photo:** heat-vision scan-to-heat, neon-sign strike-in-sequence (a lit poster on the wall),
  metro-map you-are-here (a print of the place beside the marker), and every scene whose `reads:` line in
  `vp scenes list` includes `hero` or `images`. Without one, they still draw, but they score lower.
- **Check that the photo shows the right thing.** A search for "Atal Setu" returned a footbridge of the same name in
  another city. Look at every picture before it goes in.

## Words on screen

- **Keep titles short where the style says so.** Metro station names and "line lights up" record lines keep hard
  limits on purpose: a station name or a record line reads best short. Other scenes fit long titles and Telugu by
  themselves (fitTitle).
- **Telugu and long Latin are checked.** The scene lint renders a changed scene and measures its text in CI, and the
  style work checks each scene with long Latin and Telugu stress text too. If a title is still cut or overlaps on the
  rendered frame, shorten the words before changing the scene.

## Numbers

- **Only numbers from facts.md.** A chart or big-number scene shows exactly what it is given: decimals are kept, and
  demo numbers are never left in a video. A number the facts do not back stays out of the shot.

## Motion

- **Nothing still for long.** Every style was marked down where a shot held still for more than about 3 s. Motion
  passes that raised scores: a camera that keeps drifting through the shot, small idle movement on figures, rain or
  dust in the foreground, and a lens snap on a zoom. Write the "what moves" column of the shot list with that in mind.

## Adding a lesson

One bullet, in the section it belongs to (add a section if none fits): **the rule in bold**, then what happened and
when, in a sentence or two. Keep only what helps the next video; a fix to one style's drawing goes in that style's
notes (style.json `review.notes`), and a recurring fault goes in the fault table of skills/video-style (AUDIT).
