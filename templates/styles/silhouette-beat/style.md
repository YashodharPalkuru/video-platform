# Style: Silhouette Beat (silhouette-beat)

Solid black figures against a huge warm sun and its reflection in still water. Every pose lands on a beat of the music
and holds until the next; on the key beat everything freezes except the sky, which keeps sinking from gold toward
violet. Claude writes it as Remotion code (the sky and water as a shader or layered gradients, figures as flat shapes).
It suits openers, end cards and short emotional guest scenes, and a short music-led video. No generated images.

## Order
Topic → Facts → Story → Shots → **Soundtrack** → Voice → **Scenes** → Build → Review → Publish.
Here the music comes first: every pose, step and freeze is placed on its beat grid. If the piece has a voice, keep it
sparse and let the poses carry the rhythm. As a guest or title: mark the shot `"style": "silhouette-beat"` with an
intent, place the beat, then Scenes.

## Scenes, step by step
1. Choose the cast (one kind of figure per video is easiest), where the light is, the tempo, and the colour journey:
   plan which moments happen with the sun high, touching the horizon, half down and a sliver.
2. Write the beat grid for each shot: which pose lands on which beat, and where the freeze is.
3. Draw three stills (a long-lens close shot against the disc, a side-on line, a wide) and show them first.
4. Give every shot `"scene": "silhouette-beat-<shot id>"`, render alone, check, build.

## The look
- **Essence.** Two values carry every frame: a flat black figure and the blazing light behind it. Poses land on the
  beat and hold between beats; on the key beat everything stops except the sky, which is the video's clock as it
  sinks from gold toward violet.
- **What it is not.** It is not a shadow-puppet play (no rods, no paper screen, no lamp behind a cloth) and not a
  cut-paper title sequence (no paper texture, no scissor edges, no words used as buildings). It is also not a sunset
  stock photo: the figures act on a beat grid, and the sky is a planned colour journey, not a backdrop.
- **Figures.** One flat near-black shape each: no inner lines, gradients, outlines or shadows. Identity is in the
  outline (a hat, a garment, a posture, an animal's shape). A thin bright rim on the sun-facing edge, soft rays near
  the sun.
- **Colours and their roles.** `figure` (#090307) is every silhouette and its reflection. The sky is a ramp the story
  walks down: `gold` (#ffb347) for the opening and rising moments, `coral` (#fc4d2b) for the middle and the effort,
  `magenta` (#e0245c) for the turn and the freeze, `violet` (#380a52) for the ending, and `night` (#1a083d) for the
  dark water at the bottom of the frame where the words sit and for the last seconds after the sun is gone.
- **The accent.** `sun` (#fff6dc), the cream of the disc, is the accent and means one thing: where to look. It is the
  disc, the glitter column on the water, the rim on the figure that matters, and the words; it is never used for
  decoration and is never pure white.
- **Water.** It doubles everything: figures reflected upside down and darkened, ripples with a bright crest, droplets
  as bright beads.
- **Type, sizes per role at 1080p.** All type in sun cream, left-aligned in the lower third on the darker water, never
  inside the sun, never centred, no stroke. Title: a heavy condensed sans (Anton-like), 140-180 px. A word that lands
  per beat: 96-120 px. Small lines (a date, a place, a count): a condensed sans, 44-56 px. Subtitles: 44 px, bottom
  left on the water. Noto Sans Telugu / Noto Sans Devanagari for Indic lines at the same sizes.
- **Composition.** At key moments the subject is at least a third of the frame height and stands on light: in the
  disc, on the horizon band, or in the glitter column.

## Motion
- Poses snap in over 4 frames (about 0.13 s) with a 5% overshoot and hold until the next beat; at 100-120 BPM a pose
  holds 0.5-0.6 s. Groups move together; a figure off the beat is a choice of the story.
- Feet stay planted while walking; steps, wingbeats and head turns are placed on beats (double time for running).
- The freeze stops figures, water and droplets together; only the sky colour and the sun keep moving. The camera may
  move inside a freeze (a circle of about 10 degrees over 3 s).
- The camera moves at most 0.2 of the frame a second, except one whip a video. The horizon never tilts and the sun
  never jumps within a shot; the sky sinks about one ramp step per section.
- One word lands per beat with a small ripple under it; a landed line holds at least 1.5 s.

## Sound
- **Sync.** Every footfall and every pose lands on a water sound (step, splash, drip); a wing push on the top of each
  wingbeat; each kind of figure has its own percussive voice that hits on its gesture; a word landing on the water
  gets a soft plop.
- **Mix.** Voice, when there is one, 10 dB over the music and kept sparse. The loudest moment is the first hit after
  the key-beat silence; strings only hold a chord under a freeze.
- **Silence.** The music cuts dead for 1-2 beats before the key beat, with only water and wind left; the freeze lands
  out of that silence. The ending leaves water lapping alone for at least 2 s.

## As a guest scene
- For one emotional or music-led beat inside another style's video: a team pulling together, a record, an end card.
  Run it 4-8 s, at least 4 beats.
- In through walk-across (a black figure walks close across the host's lens and wipes into the sunset) or sun-disc
  (push into a round thing in the host frame until it is the sun). Out: another near figure wipes back the other way,
  or pull back from the sun until it shrinks into the host's next round shape. The warm sky never leaks into host
  shots.

## Hard rules
- Words on screen only from the shot's line or facts.md; labels and lines of text at least 40 px.
- Meaningful outlines (a raised arm, a wing) at least 8 px thick at their thinnest; nothing off screen: figures that
  act and every word stay inside the frame, only scenery may be cropped.
- At key moments the subject is at least a third of the frame's height.
- One accent, one meaning: the sun cream says where to look.
- No faces, ever: identity is in the outline.
- On devotional channels, sunrise and lamps suit better than a party mood; keep gestures respectful.
- A shot opens with the sky already lit, never a dark first frame.

## Pitfalls
- Figures over dark water vanish: move them into the glitter column or against the horizon band.
- Overlapping outlines merge: leave a gap between figures at key moments.
- Wings and limbs seen face-on read as nothing: profile views only.
- A tiny figure in a wide reads as a speck unless the point is loneliness: cut closer.
- Fake blur by scaling the frame down and up looks blocky: blur along the motion at full size, and only on the whip.
- Stiff stick figures: draw a few strong poses with weight (a leap stretched long, a landing gathered), or use animals.
- A flat sky with no reflection: grade at least 3 bands and mirror them in the water.

## Demo film
A 44 s piece on a village rowing crew winning its first race, music-led, a few words. Render under `demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-5 s | Long lens: one rower against half the sun; ease back to the river | establish | the title on the water, 2 s |
| 5-11 s | Eight rowers pull together on every beat; one is late; push on him; he falls in step | beat-in-unison | held 2 s in step |
| 11-17 s | The oar stroke passes down the boat one rower per beat under a side pan | cascade | the full crew held 2 s |
| 17-21 s | Locked side view: two boats answering on alternate beats | compare | held 4 beats |
| 21-24 s | Whip along the waterline to the finish post | reveal | lands on the beat |
| 24-32 s | Music cuts for a beat; on the key beat the crew and the spray freeze; the sky sinks to magenta | sky-freeze | "FIRST" lands on the water, held 2 s |
| 32-40 s | The crew walks home across the sun, doubled in the water; the disc empties | line-across-sun | the date and place, held 2 s |
| 40-44 s | The sun a sliver, water glittering, no figure | breath | water lapping alone |

## Kit
Kit: coming (templates/styles/silhouette-beat/kit/)
