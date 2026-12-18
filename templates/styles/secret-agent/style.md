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

## The look
- **Essence.** A short caper cut from paper: profile silhouettes chase one thing through a city whose buildings are
  the words on screen, and the brass section does the editing. The words are not laid over the picture; a word is a
  building, a letter is a door, a numeral is a ladder.
- **What it is not.** It is not a glowing night sign (no light sources, no glass, no reflections: paper only reflects
  the room) and it is not a rapid word-card cut (words here are places you walk through and hold for seconds, never a
  2-frame flash). It is also not clean vector motion graphics (every edge is scissor-cut) and not a spy parody (no gun
  barrels, gadgets or fake agency logos).
- **Paper.** Big flat grounds; shapes are opaque paper with a slightly wobbly scissor edge, a thin cut gap and a small
  soft paper shadow where pieces overlap. A faint paper texture over the whole frame; no gradients, no halftone dots.
- **The four inks and their roles.** `ink` (#1b1714) is every silhouette and most letters. `paper` (#efe4c9) is the
  light ground and the light letters. `paperShade` (#d9cba8) is the shadow side of paper pieces and the second ground
  in a split frame. `groundDark` (#2e2620) is the night or interior ground, never pure black, so black props stay
  visible on it. `warm` (#e2a52a) marks the thing everyone is after (the fact, the object, the name) and follows it
  from location to location. `hot` (#d23a22) is the accent.
- **The accent.** `hot` means one thing for the whole video, the hero (or, in a cautionary story, the danger), and
  nothing else: one accent, one meaning. It is the scarf or tie on the hero's silhouette and streams back to show speed.
- **Figures.** Tall silhouettes, one solid shape each, read by hat, coat and shoes. No faces.
- **Type, sizes per role at 1080p.** Skyline words (the title as buildings): League Gothic, cut letter by letter with
  a tiny rotation and baseline jitter, 220-360 px cap height. A location's credit line (one per location): 72-110 px.
  Role tags and small notes in the set: League Spartan 600, 44-56 px. Subtitles on a scissor-cut paper strip at the
  bottom left: League Spartan 600, 44 px. Telugu and Hindi words use Noto Sans Telugu / Noto Sans Devanagari at the
  same sizes, cut the same way, never a fake Latin-looking script.
- **Composition.** Strong diagonals near 30 degrees; figures small against big words; the full line of words is read
  once before the camera goes inside it.

## Motion
- Puppet motion on twos (a new drawing every 2 frames): run cycles of 8 drawings, one step per beat, a forward lean
  of about 15 degrees, the accent flying back.
- The camera and sliding words run on ones; words slide in along a grid line over 6-10 frames and stop dead on the
  beat; letters land with a slap and do not bounce.
- A landed credit holds at least 2 s; the full title line at least 2.5 s.
- Stop-time: at a stab, everything freezes (background too) for 2 beats in true silence, then carries on.
- No dissolves. Cuts are stabs, shape rhymes or diagonal slices; at most one cut per beat.

## Sound
- **Sync.** Every cut lands on a brass stab; every letter that lands gets a card slap; a scissor snip when a piece is
  cut on screen; a key in a lock on the reveal.
- **Mix.** Voice 8-10 dB over the band; the band swells to full only between spoken lines. The loudest moment is the
  last stab of the title assembly; nothing else reaches it.
- **Silence.** Each stop-time is true silence for its 2 beats (band, foley and hiss all cut); the first sound after it
  is the punch line or the stab. Tape hiss and a passing train sit under the voice elsewhere.

## As a guest scene
- For one beat inside another style's video: an opener, a chapter card, the hunt for one name or the final title. Run
  it 4-8 s; longer and it wants to be its own video.
- In through letter-door (a word of the host's caption is re-cut as paper and the camera trucks through one letter)
  or diagonal-slice. Out on a stab: the set collapses to one flat shape and the host's next shot cuts in on that
  shape's position. Paper texture, the hot ink and the band never leak into the host shots.

## Hard rules
- On screen: only words and numbers from the shot's line or facts.md. Credits name roles, never real people.
- Every word is shown in full and held at least 2 s once.
- Labels and lettering at least 40 px; meaningful lines and cut edges at least 6 px; nothing off screen when it must
  be read (letters may bleed off the frame only after the full line has been read once).
- One accent, one meaning: hot is the hero.
- For kids and devotional channels: no weapons, no danger props; the chase is for an object, a word or a clue.
- A shot opens with its ground and shapes in place, never a near-black first frame.

## Pitfalls
- Edges that crawl: cut the wobble once per piece in its own space, not per frame.
- Figures built of outlined parts look like diagrams: merge the parts into one shape with thin joint slits.
- A figure hidden fully behind a letter reads as empty: let the hat or the accent stick out.
- Round props pasted onto a word cover its letters: open a gap in the word for them.
- A shape rhyme fails if the circle's centre or size shifts across the cut: lock both to the same point and diameter.
- Titles that sit on flat colour fields: give the words depth as a set (a ledge to run on, a door to go through).
- Subtitles in a plain bar: put them on a paper strip with scissor-cut ends, bottom left.

## Demo film
A 40 s opener for a video about how a lost manuscript was found, spending every signature in order. Render under
`demo/` when built.

| Time | Shot | Signature | What lands |
|---|---|---|---|
| 0-6 s | The title words stand as a paper skyline; a silhouette runs the rooftops; truck through the O | word-skyline | the full title read for 2 s, stab cut at 5.5 s |
| 6-12 s | Inside the O: a library street; the hero runs left to right along a shelf-word, one stride per beat | cause | the warm-ink manuscript glimpsed at the end of the line |
| 12-18 s | Coin, clock, lens, eye: match cuts on one circle, each shorter, ending on the eye of the archivist | shape-rhyme-run | four stab cuts, last hold 2 s |
| 18-24 s | Split frame on a diagonal: two suspects in two grounds | compare | held 2.5 s |
| 24-29 s | The drawer opens; stop-time on the stab; "1,204 years" slaps on in hot ink | stop-time | 2 beats of silence, the number held 2 s |
| 29-31 s | One shape on a flat ground, a slow creep | breath | tape hiss only |
| 31-40 s | Pieces fly back along the diagonal grid and lock into the video's title, the accent last | title-assembly | the loudest stab, title held 2.5 s |

## Kit
Kit: coming (templates/styles/secret-agent/kit/)
