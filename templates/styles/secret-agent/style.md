# Style: Spy Opener (secret-agent)

An opening-titles look. Every shot is flat paper in four inks, cut with scissors, written by Claude as Remotion code
and timed to the music and the voice. Figures are silhouettes in profile; the on-screen words are not laid on top of
the picture, they are the picture (a word is a building, a letter is a door). Best as a title (opener, chapter card,
end card) or a short guest scene; it is not a base style for a whole explainer. No generated images: Look and Images
are skipped.

## Order
As a title or guest inside another video: Shots (mark the shot `"style": "secret-agent"` with an intent) → Voice →
Soundtrack (stabs placed first) → **Scenes** → Build.
The soundtrack comes before the scenes here, because the cuts land on the brass stabs.

## Scenes, step by step
1. Pick the four inks for this video (ink, paper, one hot colour, one warm colour) and write them at the top of the
   scene file. One ground colour per location.
2. Write the words the shot shows (from the shot's line or facts.md only) and design each location around one line of
   them: which letter is the door, which word is the bridge.
3. Draw three still frames (opening, middle, last) and show them before animating.
4. Animate: figures and landing letters on twos, camera and slides on ones, every arrival on a beat.
5. Give every shot `"scene": "secret-agent-<shot id>"`, render the shot alone, check, then build.

## Kit
Kit: coming (templates/styles/secret-agent/kit/)

## The look
- Big flat grounds; shapes are opaque paper with a slightly wobbly scissor edge and a thin gap plus a small soft paper
  shadow where pieces overlap. A faint paper texture over the whole frame; no gradients, no halftone dots.
- Figures: tall silhouettes, one solid shape each, read by hat, coat and shoes. One accent (a scarf, a tie) in the hot
  colour, which also streams back to show speed. No faces.
- Type: a condensed display face, each letter re-cut by hand (tiny rotation and baseline jitter). Telugu and Hindi
  words use Noto Sans Telugu / Noto Sans Devanagari cut the same way, never a fake Latin-looking script.
- Strong diagonals near 30 degrees; figures small against big words.
- The hot colour means one thing in the video (the hero or the danger) and nothing else. The warm colour marks the
  thing everyone is after.

## Motion rules
- Puppet motion on twos: run cycles of about eight poses, one step per beat, a strong forward lean.
- Words slide in along a grid line and stop dead on the beat; letters land with a slap.
- Stop-time: at a stab, everything freezes (background too) in real silence, then carries on.
- No dissolves. Cuts are stabs, shape rhymes or diagonal slices.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md. Credits name roles, never real people.
- Every word is shown in full and held long enough to read at least once.
- Labels and lettering at least 40 px; keep every letter inside the frame when it must be read.
- For kids and devotional channels: no weapons, no danger props; the chase is for an object, a word or a clue.
- A shot opens with its ground and shapes in place, never a near-black first frame.

## Pitfalls
- Edges that crawl: cut the wobble once per piece in its own space, not per frame.
- Figures built of outlined parts look like diagrams: merge the parts into one shape with thin joint slits.
- A figure hidden fully behind a letter reads as empty: let the hat or the accent stick out.
- Round props pasted onto a word cover its letters: open a gap in the word for them.
- A shape rhyme fails if the circle's centre or size shifts across the cut.
