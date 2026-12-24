# Style: Paper Steps

For children and common mistakes: the notes are paper steps, and a parrot lands where the voice lands. Every shot is a code scene from the design-studio style library (video-core/styles, style `paper-steps`), drawn from `voice/notes.json`.

## Essence, and what it is not
- Cut-paper steps, each as high as its note, on a paper morning. A parrot hops from step to step and lands exactly where the voice lands: on the step when the note is right, below or above it when it is not, with the gap drawn.
- It is not a game (no score, no lives) and not a cartoon story: the parrot has one job, to land where the voice lands.

## Order
Topic → `vp explainer sing <slug> <recording>` (voice, notes and shots in one step) → Scenes → Build → Review → Publish. No facts, script, look, images or soundtrack.

## The look
- Finish: paper grain, soft shadows under every sheet, no outlines.
- Text sizes at 1080p: letters on the steps 128 px, 150 px when landed on, English names 44 px, the ticket 88 px.
- Hero: the parrot, about 200 px high, on the step.
- Colour roles (one meaning each):
  - ground (#fbe6c0): the morning sky.
  - ground2 (#c8687a): the nearest hill.
  - ink (#fff8ea): letters on the steps.
  - fill (#f2a02e): the second of eight step colours.
  - mute (#ec9378): the hills between.
  - accent (#d0200f) means one thing only: the gap to the right step, only when a note is wrong.

## The singer
- The singer sits in a round window at the bottom right, 325 px wide. With only a voice the steps have the frame to themselves.

## Motion
- Paper has weight: steps dip by 10 px when landed on and shake for 0.6 s when missed. The parrot is quick; everything else is still.
- Letters hold for at least 1 s once they have been sung.

## Camera
- 5% closer in 0.7 s on the wrong note, so the gap is the only thing to look at.
- The steps stand from the first frame, so the way up is seen before the parrot comes.
- Transitions: the parrot leaves to the right and flies in again from the left, in the rest between two parts; the ticket pops in 0.35 s with what this part is: listen, too low, right.

## Sound
- Sync: every picture change starts on the start of its note, within 0.2 s.
- None added: the difference between the two notes has to be heard clearly.
- Levelled to about -14 LUFS. Silences stay as sung.

## Library scenes
Drawn by design-studio, never in video-platform: climb, landing. They take only the song; `vp explainer scenes` passes it.

## Demo film
Five notes with a low Ga, sung by a computer voice, with a drawn stand-in for the teacher: 13 s and an end card, made with `vp explainer sing --lesson fix-the-mistake`. In demo/paper-steps.mp4.

| # | Time | Shot | Camera | Signature |
|---|---|---|---|---|
| 1 | 0-4.7 s | paper-steps/climb: the parrot lands beside Ga, a red mark names it | locked | climb |
| 2 | 4.7-8.2 s | paper-steps/climb: the same three notes, right | locked | climb |
| 3 | 8.2-13.2 s | paper-steps/climb: the whole line | locked | climb |

## Hard rules
- Only what was sung, at the time it was sung.
- Every letter stays inside the frame; names and labels at least 40 px, except under the third speed's letters.
- One accent colour with one meaning.
- Nothing else on screen: no captions, no logo.

## Pitfalls
- Making fun of the learner: the parrot looks puzzled, never foolish, and the teacher sings the mistake.
- A mistake smaller than a third of a semitone: it cannot be seen, and hardly heard.
- More than 8 notes: steps get too narrow for their letters.
