# Style: Leather Puppets (leather-puppet)

A story told as a shadow play in the Andhra Tholu Bommalata tradition. Painted leather puppets, thin enough to let
light through, are pressed against a white cloth screen and lit from behind by an oil lamp: their dyes (madder red,
ochre, leaf green, black outlines) glow like stained glass, the punched-hole ornaments sparkle, and the cloth has a
warm hot-spot in the middle that falls off to dark edges. The puppets bob and sway on their sticks as they speak, rush
together to fight, and glide in soft and large before pressing flat onto the cloth.

It is **hybrid**: the puppets are generated images (cut-outs with transparency, a painted leather figure on its
stick), while the cloth screen, the lamp and its flicker, the back-lit treatment, the leather title plaques and speech
strips, and all lettering are drawn in code by the design-studio style library (`leather-puppet`). The Look step is
skipped (the look is fixed by this style); the Images step makes the puppets.

## Essence, and what it is not
- **Essence.** Translucent painted leather puppets pressed against a white cloth screen and lit from behind by an oil
  lamp, their dyes glowing like stained glass and their punched holes sparkling, so every move of the story is a
  puppet bobbing, pressing, lifting or striking on its stick in the lamp's flickering light.
- Traits that make one frame read as this style: a warm lit cloth with a centre hot-spot, dark edges and a visible
  weave; full-colour puppets that are multiplied onto the light (colour comes from the light behind them); punched
  holes that glow; a stick from every puppet down out of the frame; lettering cut from leather, never floating type.
- It is not a flat black silhouette show (Silhouette Beat): here the puppets are in full colour and the light
  comes through them. It is **not** the Chinese shadow-puppet look (thin rods at the hands, small figures, cool white
  screen): these are large, life-height figures on one central stick, on a warm lamp-lit cloth. It is **not** paper
  cut-outs on a table (Cartoon History): nothing is lit from the front, nothing casts a hard drop shadow, and the
  material is leather with light coming through it.

## Order
Topic → Facts → Story → Shots → **Images** (puppets) → Voice → Soundtrack → **Scenes** → Build → Review → Audit →
Publish. The story is planned as scenes of a play: who is on the cloth, who speaks, who strikes. Each scene is one or
two puppets; three at most.

## Images: the puppets
- One puppet image per character pose. Prompt: "a traditional Andhra leather shadow puppet, translucent painted
  leather, madder red, ochre and leaf green dyes with black outlines, punched-hole ornaments, joints tied with thread,
  a bamboo stick from the waist down to the bottom edge, full figure in profile facing <right|left>, flat white
  background, no text". Key out the background to transparency, keep the stick.
- Feet near the bottom; the stick leaves the bottom edge near the middle. Heroes face right, their opponents left, so
  they face each other when placed left and right.
- The scenes take pictures through `images` in this order: [0] the prince or hero with a crown and a bow facing right,
  [1] the monkey hero (or a second hero) with a mace, leaping, facing right, [2] the opponent king facing left. A
  missing picture is drawn as a code stand-in with the same pose and colours.

## The look
- **Finish.** A real lit cloth: a radial hot-spot (near white in the centre, warm gold, then umber at the edges),
  linen weave and folds, a faint stitched seam, the top edge tied to the frame's bamboo with small sags between the
  ties, a soft vignette and a little grain. Puppets are multiplied onto that light, so they darken toward the edges
  like the real screen; a second pass lets their small white parts (punched holes, thin gaps) glow. The lamp flickers
  about 5%.
- **Colour roles** (one meaning each):
  - ground (#120703): the dark beyond the lamp's reach: the corners, the screen before the lamp is lit.
  - cloth (#f6d898): the lit cloth around the hot-spot, the stage everything stands on.
  - hotspot (#fff6dc): the brightest centre of the cloth, where the lamp is closest.
  - ink (#1b0c05): the black dye of outlines, letters and joint rivets.
  - ochre (#dc9a3a): the leather's natural ochre: plaque fields, crowns, ornaments, the bow.
  - madder (#a52e19): the second dye: plaque borders, the sub line of a title, costumes.
  - leaf (#2f6b44): the third dye, only on puppets' costumes and skin (a green-blue prince).
  - stick (#6b4526): the bamboo sticks that hold every puppet and plaque.
  - accent (#ffcf5c) means one thing only: **the lamp's flare**, the beat that matters (the lamp being lit, the strike
    of a battle). Nothing else uses it: no text, no costume.
- **Text sizes at 1080p** (reading text at least 40 px): the title on a leather plaque in Alegreya SC 700 at 100-110
  px; a plaque's sub line in Alegreya Sans 700 at 44-48 px in madder; a speech strip's line in Alegreya Sans 700 at
  44-50 px, at most 3 lines; a fight or chapter name at 76-84 px on one line. Telugu and Devanagari in Noto Sans Telugu
  / Noto Sans Devanagari at the same sizes, with no letter spacing.
- **What it is not.** Not a flat black silhouette show (Silhouette Beat), not the cool white screen with small rod
  puppets of Chinese shadow play, not front-lit paper cut-outs on a table (Cartoon History): the light always comes
  through coloured leather from behind a warm cloth.
- **Hero subject.** The puppets themselves: a prince with a bow, a leaping monkey hero with a mace, a ten-headed king.
  A puppet stands about 80-90% of the frame height (crown to feet) and at least a quarter of the frame's area.

## Motion
- Camera moves run continuously at an even rate (zooms at a log rate), never stop-start; no move faster than
  feel.maxSpeed (0.3 of the frame a second).
- A key reading or lock-on holds at least 1.5 s before the next move.
- Numbers: puppets sway 1.1 degrees at 1.9 Hz about the stick hand below the frame and bob by 0.65% of the frame height at 2.6 Hz; a speaker
  bobs by 1.5% of the frame height per beat; a press takes 0.4-2.2 s and settles in 0.5 s; a rush 1.3 s, a recoil 1.0 s; a reading holds at
  least 1.5 s (titles 3 s); the camera never sits fully still (the flicker and the sway always move); shots run 4.5-6 s.
- What moves: the puppets (always), the lamp's flicker, plaques as they press on. What never moves: the cloth itself,
  except a shake on a strike.

## Camera
Each intent in style.json "camera" says what the move expresses and gives a number or a limit. The camera is the
audience in front of the screen: it pushes in a little, drifts, holds; it never flies around the cloth.
- Framing: a single puppet on a third with its plaque on the other; two puppets on the thirds facing each other;
  speech strips at the top between the crowns; crowns at least 60 px below the ties; feet inside the frame.
- Transitions: `lamp-dip` (the lamp goes down and up again around the cut), `pull-off-the-cloth` (puppets lift off,
  swell and blur, the next glides in), `flare-cut` (a cut hidden in a strike's flare). Never a default fade.

## Sound
- Sync: a mridangam or tabla stroke on each press (the frame a puppet turns sharp); a wooden knock on a speaker's
  first bob; hand cymbals and a low drum on each strike, with the lamp flare; a cloth whoosh on a lift-off.
- Mix: the voice on top; harmonium drone and drums 12 dB under the voice; about -14 LUFS. The battle clash is the
  loudest sound of the video.
- Silence: 0.5 s of silence before the biggest strike, with only the lamp's crackle in it; breath shots keep only the
  drone and a flute.

## Library scenes
Drawn by design-studio (video-core/styles/leather-puppet.tsx), never in video-platform. Props: `title`, `sub`, `items`
(speech lines), `images` (puppets in the order above), `palette`.
- `lamp-lights` (5.5 s): the lamp is lit, the cloth glows up, the title plaque presses on. Hits 0.35 s, 2.5 s.
- `two-puppet-dialogue` (6 s): two puppets face each other and speak in turn, `items[0]` then `items[1]` on leather
  speech strips. Hits 0.5 s, 3.1 s.
- `battle-clash` (5 s): a rush, the flare and shake on contact, they part; `title` on a plaque. Hits 1.9 s, 3.15 s.
- `entrance` (5.5 s): a puppet glides in off the cloth and presses sharp; `title` and `sub` on its name plaque. Hits
  2.5 s, 3.35 s.

## Demo film
- A 45 s film on one episode, **Hanuman's leap to Lanka**, with three puppets (the prince, the monkey hero, the
  ten-headed king). It spends every signature, in order. Rendered to demo/leather-puppet.mp4 by design-studio.
- The look review is scored on its frames; the style stays draft until it is built and the review is 8 or more.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-5.5 s | Dark screen, the lamp is lit, the prince glows up on the cloth, plaque "The Ramayana" presses on | push 3.5% over the shot | lamp-lights |
| 2 | 5.5-11 s | The prince alone, the lamp a little lower: he has lost his queen | drift under 1% | - |
| 3 | 11-16.5 s | The monkey hero glides in soft and large and presses sharp, plaque "Hanuman" | locked | entrance |
| 4 | 16.5-22 s | Lamp dip, the monkey hero leaps across the cloth to the sea | pan 0.15 of the frame a second | - |
| 5 | 22-28 s | Before the ten-headed king: a demand, a refusal, on speech strips | locked | two-puppet-dialogue |
| 6 | 28-33 s | Silence 0.5 s, then they rush together, flare, shake, they part, "The fight for Lanka" | crash (shake) | battle-clash |
| 7 | 33-39 s | Lamp dip, the prince and the monkey hero side by side | locked | - |
| 8 | 39-45 s | The lamp dims slowly on the prince, a plaque with the end line | push 3%, then the lamp dips to dark | - |

## As a guest scene
Use it inside another style's video for one story moment told as a play, about 5-10 s: a myth a temple is built
around, a legend a festival remembers, a folk tale's moral. In: the host shot dims like a lamp going down and the
cloth glows up in its place, or a puppet glides in over the host picture and presses sharp as it turns to cloth. Out:
the lamp dips to dark and the host comes up in the dark, or the puppet lifts off toward the camera. The lit cloth and
the flare never stay in host shots.

## Hard rules
- Labels and on-screen text at least 40 px (credits may be smaller); meaningful lines 8-12 px (outlines 8-9 px),
  never thinner than 6; only the weave and grain are thinner.
- The hero fills at least a quarter of the frame; nothing off screen: crowns, weapon tips, plaques and speech strips
  stay inside the frame; only the sticks leave it at the bottom.
- One accent colour with one meaning: the lamp's flare.
- Every puppet is in colour and lit from behind (multiplied onto the cloth), never a black silhouette or a front-lit
  sticker; every puppet sways on its stick.
- All words are on cut leather (plaques, speech strips), pressed onto the cloth like a puppet; never over a face.
- One speech strip at a time, its tab at the speaker; at least 2.2 s per line.
- Gods and heroes keep the tradition's dignity: no mocking, no comic sound on them.
- Telugu and Devanagari in Noto Sans Telugu / Noto Sans Devanagari, with no letter spacing.

## Pitfalls
- Flat black silhouettes like a shadow show: keep the puppets in colour, multiplied onto the lit cloth, the dyes
  glowing and the holes sparkling.
- A clean white or evenly lit screen: the cloth always has its warm hot-spot and dark edges, with the weave visible.
- Puppets hanging still like stickers: every puppet sways about its stick and bobs; a speaker bobs on the syllables.
- Text in plain boxes over the puppets: titles and speech are leather plaques pressed onto the cloth, between crowns.
- A strobing flicker or a flare on every beat: flicker at most 5%; the flare only for the lamp lighting and a strike.
- Two puppets overlapping into a muddle at a clash: they meet weapon to weapon, not face to face, and part within 1 s.
- Puppet pictures with a white box around them: key the background to transparency, keep only the stick.
