# Meaning-driven motion: cast and acts

Reference for the Visuals step. Use it for mechanism and explanation scenes: anything where the picture has to act out
what the line says (a lock breaks, a key gets longer, a packet travels). Schema: `cast` on the storyboard, `acts`,
`place` and `exit` on scenes (`vp schema`). Renderer: design-studio video-core `meaning/` (`MeaningStage`, drawn by the
channel's stage component). Early check: `checkActs` in the platform's `src/engine/stage.ts`.

Why: in a blind watched review, scenes made of label pills that swap text on a timer scored 3.8-4.0/10; the same lines
written as cast + acts scored 7.4/10. Reviewers rewarded four things, and these are the rules:

1. **Every change is tied to the word that says it.** An act lands on a spoken word (`~word`) or a `{#marker}`, never
   on a time, in a voiced scene.
2. **One focus at a time.** One act holds the eye; anything else that moves at the same moment is `ambient`.
3. **Objects persist.** The lock from scene 5 is still the lock in scene 6. It moves, cracks, turns solid. It is never
   redrawn or replaced by a new picture of a lock.
4. **One short hand note per moment, at most.** A `note` actor in your own words ("no proof yet"), never pill labels
   and never the narration copied onto the screen.

Real images are cast members too: a photo or cutout from the Media step can be pointed at, torn in two, or become
something else.

## How it fits together

- `storyboard.cast`: every object of the story, once, by id. Kind, starting props, look.
- `scene.acts`: what each cast member does in this scene, which meaning, on which word.
- Scenes with `acts` that follow each other form one **run**: the cast is drawn once for the whole run and carries
  across the cuts. A scene without acts ends the run; the next run starts from the cast's starting props again.
- `scene.place`: where cast members stand as the scene starts (they glide there over about 0.7 s around the cut).
- `scene.exit`: cast members that fade out at the start of the scene.
- Every scene of a run uses the channel's stage component (`component`), which receives `props.stage` from the
  renderer. Do not write `props.stage` yourself. The scene still has its own `ground`, `narration` and `sfx`.

## The meanings

Pick the meaning the line's verb says; the motion follows from it. Lead = seconds of wind-up before the word, settle =
seconds after it (video-core `GRAMMAR`). Leave about one second between focus acts.

| Meaning | Use when the narration... | Typical cue words | Motion | `to` | Lead / settle |
|---|---|---|---|---|---|
| `reveal` | introduces a thing | "this is", "think of", "meet", the thing's name | fades up from slightly small and low, lands on the word | optional extra props | 0.3 / 0.2 |
| `hide` | drops a thing or moves on | "forget", "gone", "no longer", "instead" | fades and sinks a little | - | 0.1 / 0.3 |
| `grow` | says more, bigger, longer, higher | "grows", "longer", "more", "rises", "doubles" | small dip, swells past the target, settles | the props that grow (`v`, `s`, `height`) | 0.35 / 0.45 |
| `shrink` | says less, smaller, cheaper | "shrinks", "less", "cheaper", "falls" | small lift, contracts past the target, settles | as grow | 0.35 / 0.45 |
| `count` | says a number | the number itself ("1,216") | ticks from the last value to the new one, slowing | `{n: 1216}` | 0.05 / 0.9 |
| `become` | says a thing changes into another | "turns into", "becomes", "changes", "now it is" | parts morph in a short wave | the state prop (`ramp`, `dashed`, `q`), or `o` on two actors | 0.4 / 0.3 |
| `travel` | sends, moves, goes from A to B | "sends", "goes", "moves", "reaches", "walks" | eases out of rest, arrives on the word | `{x, y}` | 0.5 / 0.15 |
| `join` | adds, combines, both, together | "add", "both", "together", "with", "plus" | slides into place and clicks | target places; a `link` gets `draw: 1` | 0.45 / 0.25 |
| `break` | breaks, cracks, fails, is defeated | "breaks", "cracks", "fails", "not save" | strains, snaps on the word, halves drop apart | optional (`o`) | 0.45 / 0.5 |
| `hold` | holds, survives, still works | "holds", "still", "survives", "safe" | strains like break, then firms up (a ring) | optional (`dashed: 0`) | 0.4 / 0.35 |
| `stall` | is too slow, too high, cannot | "too high", "cannot", "never", "stuck" | pushes toward the goal, gives out on the word, slides back | the goal it fails to reach | 0.6 / 0.6 |
| `cause` | so, because, makes, leads to | "so", "because", "makes", "which means" | the cause moves; the `effect` follows 0.18 s later | the cause's change; `effect: {actor, to}` (or a list) | 0.35 / 0.45 |
| `point` | names one part (this one) | "this", "the old", "that part", the part's name | lifts a little and gets a short underline for about 1.4 s | - | 0.15 / 0.3 |

`actor` may be a list: the group moves as one, each with its own target in `toBy` (`{"wall": {"height": 1}, "lock":
{"y": 229}}`). `effect` plays only on `cause`.

## Actor kinds and their props

Positions are in 1920x1080 px, at the actor's centre. Props are numbers; any prop can be a `to` target.

All kinds (except steps, link, wire, which draw from their own geometry): `x`, `y` (default 960, 540), `s` scale
(default 1), `o` opacity (default 0: hidden until an act reveals it; set `o: 1` to start on screen). The grammar also
drives `dy`, `shake`, `click`, `lift` and `mark`; you rarely set those. Member fields: `size` (multiplier), `tone`
(`ink`, `accent`, `muted`), `rotate` (degrees), `z` (layer, higher in front), `text`, `unit`.

| Kind | What it is | Its own props | Member fields |
|---|---|---|---|
| `padlock` | a lock: body + shackle | `closed` (1 shut, 0 open), `crack`, `split` (halves apart), `dashed` (outline: unproven), `firm` (holds: a ring) | `tone` ink = the old lock, accent = the new one (lattice dots); `size` |
| `steps` | a wall of steps that can fold into a gentle ramp | `height` 0..1 (wall up), `ramp` 0..1 (wall to ramp), `len`, `rise` (ramp stretch), `ground` 0..1 (ground line drawn) | `geo: {x0, base, w, h, rampRise, n}` (left edge, ground y, width, wall height, ramp top, step count) |
| `dot` | a small mover: the one climbing, a packet on a wire | `q` 0..1 (orbit rings: quantum), `label` (its note's opacity) | `text` = its hand note; `tone` ink, else accent |
| `bar` | a length that grows: a key, a share | `v` (length in px), `n` (number shown at its end) | `text` (small caps label), `unit`, `tone` |
| `note` | the one hand-lettered note a moment needs | - | `text`, `tone` (ink, else accent), `rotate` (default -3), `size` |
| `link` | a hand-drawn ring holding two actors together | `draw` 0..1 | `between: [a, b]` (both in the cast) |
| `wire` | a dotted line between two points | `draw` 0..1 | `geo: {x0, base, w, h: 0, rampRise: 0}` (start x, y, length) |
| `counter` | a number that ticks | `n` | `unit`, `tone`, `size` |
| `window` | a browser window outline | - | `text` (caption under it) |
| `server` | a small server stack | - | `text` (caption under it) |
| `photo` | a real image on a white print card | `crack` (tear line), `split` (torn halves apart) | `media` (below), `size`, `rotate` |
| `cutout` | a real image cut along its own shape, white sticker edge | as photo | as photo |

`break` sets `crack` then `split`; `hold` sets `firm`; `point` sets `lift` and `mark`. A `become` between two kinds
(a photo of an object becoming the lock) is two actors: the first to `o: 0`, the second to `o: 1` at the same place,
in one act with `toBy`.

## Cues

| Cue | Means | Use |
|---|---|---|
| `"@marker"` | the `{#marker}` in this scene's narration | the default: put `{#marker}` just before the stressed word in Script |
| `"~word"` | the first spoken word in this scene that **starts with** `word` (case and punctuation ignored) | quick ties to a word that is already there |
| `"~word#2"` | the second time it is said in this scene | repeated words ("you ... you") |
| `"@marker+0.2"`, `"~word-0.3"` | shifted by seconds | small nudges only; never more than half a second |
| `2.4` (seconds) | seconds into the scene | **only in silent scenes** (no narration). A voiced scene with a number fails the check. |

`~` matches by prefix: `~key` also matches "keyboard", so prefer a marker when a longer word comes first. Markers
come from Script: if the stressed word has no marker and `~word` would be ambiguous, use `~word#n`, not seconds. Never
edit the narration here.

Hit the word that carries the meaning: "does **not** save the old lock" breaks on `~not`, not on "lock". A picture even
1 s late dropped sync from 7 to 4 in review.

## Continuity: place and exit

- Cast each object once. The same id across scenes keeps it on screen and lets it change state; that continuity scored
  9/10 in review, against 4-6 for pictures redrawn each scene.
- `place` re-lays out the stage at a cut (only the members that move): `"place": {"old": {"x": 560, "s": 0.8}}`.
- `exit` clears what this scene no longer needs (a note from the last scene): `"exit": ["unproven"]`.
- A member with `o: 0` that no act ever touches never shows: the check warns.

## Real images: photo and cutout

Cast the Media step's picks (`videos/<slug>/media/shots.json`, the shot's `pick` or its first candidate) as `photo` or
`cutout` members:

```json
"chip": {"kind": "photo", "props": {"x": 760, "y": 520},
         "media": {"src": "media/chip.jpg", "w": 640, "h": 420, "treatment": "mono", "alt": "a bare chip", "credit": "..."},
         "rotate": -2}
```

- `media.src`: path under `public/`, exactly as in shots.json. It must exist (the check fails otherwise); a missing
  picture goes back to the Media step (`vp media search/get/cutout`).
- `w`, `h`: its box in px. `treatment`: as for Photo (`mono` default for photo, `none` default for cutout, `duotone`,
  `accent`, `print`). `focus: [fx, fy]` (0..1) keeps the subject in frame.
- Use shot kind `cutout` picks as `cutout`, everything else as `photo`.
- What a picture can do: `reveal` ("this is the real chip"), `point` ("this part"), `break` (torn in two: "that rule
  broke"), `travel`, `become` (into a drawn actor). It is the subject, never wallpaper behind other actors.
- The fit pass still applies: record `checks` for the pick on this scene's shot in shots.json.

## One focus, ambient and what

- Each focus act plays over [word - lead, word + settle]. Two focus acts whose windows overlap by more than 0.15 s
  fail the check, across scene cuts too (the end of scene 5 and the start of scene 6 are one stage).
- Fix a clash by moving the later act to a later word, or by marking the minor one `"ambient": true` (smaller, no
  wind-up, not counted). Ambient is for background changes: a note settling in, a counter appearing before it counts,
  a point on a part while the main thing moves.
- One focus at a time also means one note at a time: a note is nearly always `ambient`, and the previous note exits.
- Give every focus act a `what`: plain words of what the viewer should understand, not what moves ("the wall folds into
  a gentle ramp; the lock comes down within reach"). Reviewers read it next to the frames; if you cannot write it, the
  act means nothing and should go.

## Worked example

Two scenes of one run. Narration (Script already placed the markers):

- `mech-05`: "One {#pic}picture is enough. Think of un-mixing as a {#wall}wall. For an ordinary computer, that wall is
  {#high}too high to climb."
- `mech-06`: "Shor's method {#ramp}changes the climb. On a quantum computer, the steps grow only gently as the key gets
  {#longer}longer. ... does {#nosave}not save the old lock."

```json
"cast": {
  "wall":    {"kind": "steps", "props": {"height": 0, "ramp": 0, "len": 1, "rise": 1, "ground": 0},
              "geo": {"x0": 400, "base": 880, "w": 860, "h": 560, "rampRise": 150, "n": 12}},
  "lock":    {"kind": "padlock", "props": {"x": 1224, "y": 789}, "tone": "ink", "size": 1.3},
  "climber": {"kind": "dot", "props": {"x": 250, "y": 880, "q": 0}, "text": "un-mixing", "z": 2, "size": 1.3},
  "ordinary":{"kind": "note", "props": {"x": 760, "y": 330}, "text": "ordinary computer", "tone": "ink"},
  "key":     {"kind": "bar", "props": {"x": 400, "y": 960, "v": 200}, "text": "key length", "tone": "ink"}
},
"scenes": [
  {"id": "mech-05", "component": "<stage component>", "ground": "paper", "narration": {"en": "..."},
   "acts": [
     {"at": "@pic", "means": "reveal", "actor": ["wall", "lock"], "toBy": {"wall": {"ground": 1}}, "what": "the ground line draws and the lock lands at its end"},
     {"at": "~un-mixing", "means": "reveal", "actor": "climber", "what": "un-mixing: the one who wants the lock"},
     {"at": "@wall", "means": "grow", "actor": ["wall", "lock"], "toBy": {"wall": {"height": 1}, "lock": {"y": 229}}, "what": "a wall rises and lifts the lock out of reach"},
     {"at": "~ordinary", "means": "reveal", "actor": "ordinary", "ambient": true},
     {"at": "~computer", "means": "travel", "actor": "climber", "to": {"x": 1166}, "what": "walks to the foot of the wall"},
     {"at": "@high", "means": "stall", "actor": "climber", "to": {"y": 320}, "what": "climbs, gives out on 'high', slides back"}
   ]},
  {"id": "mech-06", "component": "<stage component>", "ground": "paper", "narration": {"en": "..."},
   "exit": ["ordinary"],
   "acts": [
     {"at": "@ramp", "means": "become", "actor": ["wall", "lock"], "toBy": {"wall": {"ramp": 1}, "lock": {"y": 639}}, "what": "the wall folds into a gentle ramp; the lock comes within reach"},
     {"at": "~quantum", "means": "become", "actor": "climber", "to": {"q": 1}, "what": "the climber turns quantum"},
     {"at": "@longer", "means": "cause", "actor": "key", "to": {"v": 440},
      "effect": [{"actor": "wall", "to": {"len": 1.12, "rise": 1.12}}, {"actor": "lock", "to": {"x": 1323, "y": 621}}],
      "what": "the key grows a lot; the ramp and lock move only a little"},
     {"at": "@nosave", "means": "break", "actor": "lock", "what": "the old lock breaks on 'not save'"}
   ]}
]
```

What to notice: no pills; the lock, wall and climber persist through the cut and change state; every act sits on its
word; the one note is ambient and exits at the next scene; the key's growth is a `cause` whose effect is small, which
is the point of the line.

Silent scenes (a picture beat with no voice) are the only place for seconds: `{"at": 0.3, "means": "reveal", "actor":
"chip"}`, then `{"at": 1.4, "means": "point", ...}`, `{"at": 3.8, "means": "break", ...}` to tear the photo.

## Other gates still apply

The pace and variety gates do not read `acts` yet. For every focus act also add a `motion.beats` entry with the same
cue, `means`, `actor` and `what`, and the nearest `type`: reveal → `reveal` or `enter`, hide → `swap`, grow, shrink,
become, cause, break → `transform`, count → `count`, travel, stall → `travel`, join → `draw`, point, hold →
`highlight`. Run `vp pace` and `vp variety` as usual.

## Self-check (what `checkActs` fails on)

1. Every `actor`, every key of `toBy`, every `effect.actor`, every `place` and `exit` id is in `cast`.
2. Every `photo` and `cutout` has `media` with `src`, `w`, `h`, and the `src` file is in `public/` (picked in the
   Media step).
3. Every `link`'s `between` names two cast members.
4. In a voiced scene no act has a number for `at`: tie it to `~word` or `@marker`.
5. Every cue resolves: the `{#marker}` is in this scene's narration; the `~word` (or its `#n`th time) is said in
   this scene.
6. Every cue falls inside the scene's voice (from 0.3 s before it starts to 0.5 s after it ends).
7. One focus: no two non-ambient acts in a run overlap by more than 0.15 s (window = word - lead to word + settle),
   including across the cut between scenes.

Warnings: an `effect` on anything but `cause` does nothing; a cast member that starts hidden (`o` 0) and is never acted
on never shows.

Not checked by machine, check by eye:

8. Every focus act has a `what` a reviewer would agree with.
9. At most one `note` on screen per moment; no pill labels, no narration copied onto the screen.
10. The same object keeps the same id across scenes; nothing is redrawn to show a new state.
11. Each act lands on the word that carries the meaning (the verb, the number, the "not"), not on the next noun.
