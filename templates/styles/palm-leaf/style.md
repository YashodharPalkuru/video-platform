# Style: Palm Leaf

For a song: its words are cut into a palm leaf as they are sung, the notes above them and the meaning below. Every shot is a code scene from the design-studio style library (video-core/styles, style `palm-leaf`), drawn from `voice/notes.json`.

## Essence, and what it is not
- A palm-leaf manuscript on a dark wooden table. A steel stylus cuts each word into the leaf as it is sung; the note stands above the word, the English sound below it, the meaning of the line under the leaf. A finished line moves up and stays.
- It is not a lyric video (no words fly in) and not old paper: the leaf is long, narrow, tied with a cord and cut, not written on.

## Order
Topic → `vp explainer sing <slug> <recording>` (voice, notes and shots in one step) → Scenes → Build → Review → Publish. No facts, script, look, images or soundtrack.

## The look
- Finish: a warm lamp from the upper left, grain, marigolds in the lower left corner.
- Text sizes at 1080p: words 120 px, their notes 48-56 px, English sounds 40 px, the meaning 52 px.
- Hero: the leaf being cut, the full width of the frame.
- Colour roles (one meaning each):
  - ground (#2a140c): the table.
  - ground2 (#0f0503): the dark at the edges.
  - ink (#38170a): the words cut in the leaf.
  - fill (#ecca90): the leaf.
  - mute (#8a4a1c): the notes above words already sung.
  - accent (#c0200f) means one thing only: the word and the note being sung now.

## The singer
- The singer sits in a round window at the bottom right, 345 px wide. With only a voice the corner is empty table.

## Motion
- Hand speed: a word is cut in as long as it is sung, at most 0.45 s, and never moves again on its leaf. Leaves move slowly, only between lines.
- Letters hold for at least 2 s once they have been sung.

## Camera
- The leaf holds still and only the stylus moves, a word in at most 0.45 s, so the eye rests on the word being cut.
- From 3% closer back to the whole leaf over the first line, so the empty leaf is seen before the first word.
- Transitions: the finished leaf moves up and the next one slides in under it, in the rest between the lines; the meaning fades in 1.1 s after the line starts, when its first words have been heard.

## Sound
- Sync: every picture change starts on the start of its note, within 0.2 s.
- None added; a tanpura in the recording stays as it is.
- Levelled to about -14 LUFS. Silences stay as sung.

## Library scenes
Drawn by design-studio, never in video-platform: cut-in-leaf, one-word. They take only the song; `vp explainer scenes` passes it.

## Demo film
The first two lines of Vara Veena sung by a computer voice, with a drawn stand-in for the teacher: 16 s and an end card, made with `vp explainer sing --lesson song-lines`. In demo/palm-leaf.mp4.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-8.2 s | palm-leaf/cut-in-leaf: eight words cut in as they are sung, then their meaning | drift | cut-in-leaf |
| 2 | 8.2-15.8 s | palm-leaf/cut-in-leaf: the first leaf moves up, nine words on the next | drift | cut-in-leaf |

## Hard rules
- Only what was sung, at the time it was sung.
- Every letter stays inside the frame; names and labels at least 40 px, except under the third speed's letters.
- One accent colour with one meaning.
- Nothing else on screen: no captions, no logo.

## Pitfalls
- Meanings nobody checked: a wrong meaning of a sacred song is worse than none; leave it out until the teacher has read it.
- More than 10 syllables on a leaf: the line continues on the next leaf.
- Printed-looking text: words are cut, so each has a light lower edge and appears from left to right.
