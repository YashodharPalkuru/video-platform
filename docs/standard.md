# Video standard: v1.5 (2026-12-14)

The platform's default rules for how a faceless explainer looks and moves. Every channel gets them. A channel changes
only what it must:

- **Numbers:** `channel.yaml` `standard:` lists overrides only; every key it leaves out takes the default below.
  `vp channel` prints the resolved limits and which ones the channel changed.
- **Words:** the channel's own rules (brand, fonts, colours, exact sizes, its component toolbox) live in the channel
  repo, usually `playbook/visual-standard.md` (`standard.doc`). They add to this page; where they disagree, the channel
  wins.

`vp render` scores every render with `motion_bench.py` (pace + `--framing`). A **final** render that breaks a measured
limit fails (`--allow-below-standard` to override); a `--draft` render only warns. Scores go in
`out/<slug>/<lang>/render[-draft].json` and, if the channel has `paths.review`, its review manifest.

How it was set: measured on well-paced explainer channels (a frame grab every 0.2 s), then tuned on a full pilot video
until it read as "a video, not a PowerPoint". The reference measurements live in the first channel that set it.

## Defaults

| Key (`channel.yaml standard.`) | Default | Measured? |
|---|---|---|
| `version` | `1.2` | |
| `pace.maxFrozenS` | 1.5 s | yes, fails a final render |
| `pace.maxBeatGapS` | 2.8 s | yes, fails a final render. On the storyboard, before any voice: `vp pace <video>` (the check the studio runs at Visuals, in **every language** of the video: Hindi and Telugu run longer than English). A time entry that holds only its time (`{"at": 96}`) shows nothing new and is not a beat |
| `pace.maxWpm` | 160 words a minute of speech | yes (from the voice timing), fails a final render; `null` = not checked |
| `framing.solid` | `[0.08, 0.15]` (8–15% of the screen) | yes; `null` = not checked |
| `framing.focalBand` | `[0.45, 0.55]` (centre of content, across) | yes; `null` = not checked |
| `vertical.framing.solid` | `[0.04, 0.15]` for vertical renders (Shorts). **Proposed**, see §2 | yes; `null` = not checked |
| `vertical.framing.focalBand` | `[0.40, 0.52]` for vertical renders. **Proposed** | yes; `null` = not checked |
| `maxEmptyPanel` | 0.12 (largest content-free tonal panel, median of frames) | yes (`--framing` `empty_panel`), fails a final render; `null` = off |
| `variety.maxGroundRun` | 3 scenes in a row on one ground | `vp variety` on the storyboard, §10 |
| `variety.minGrounds` | 4 grounds per video | `vp variety` |
| `variety.sectionChangesGround` | `true`: every section opens on a new ground | `vp variety` |
| `variety.transitionAtSections` | `true`: a transition into every section | `vp variety` |
| `variety.maxComponentShare` | 0.2 (no component in more than 20% of scenes) | `vp variety` |
| `variety.minSfxShare`, `variety.sfxAtTransitions` | off (`null`); a channel with sounds sets e.g. 0.4 and `true` | `vp variety`, cues from `vp sfx` |
| `variety.maxComponentRun` | 2 (same component at most twice in a row) | `vp variety` |
| `variety.minScenes` | 12 (shorter storyboards are not checked) | |
| `factcheck.wpm` | target 155, max 175 wpm | `vp check` warns |
| `factcheck.screenWords` | 6 words per on-screen string | `vp check` warns |
| `factcheck.sceneSeconds` | 15 s of narration per scene | `vp check` warns |
| `audit.panel` | 3 auditors per blind audit (`vp audit`) | median of the panel, see §9 |
| `audit.target` | none; a channel sets its reference scores (0–10 per area) | by the panel, not by `vp render` |

Example override: a slower, calmer channel.

```yaml
standard:
  doc: playbook/visual-standard.md   # channel additions
  pace: {maxBeatGapS: 3.5}           # everything else stays default
  framing: {focalBand: null}         # off-centre layouts on purpose
```

## 1. Pace

1. **Nothing frozen for more than 1.5 s.** Hard limit.
2. **A big change at least every 2.8 s** (aim for 1.6–2.8 s). Small content motion (a number ticking, a line
   drawing, an object travelling) fills the time between so rule 1 holds. Never a zoom in and out, a pulse or a
   colour flip that repeats only to move (§11).
3. **One big beat per clause**, landing on the word it is about (script: a `{#marker}` per clause, about one every
   1.5–2 s of speech).
4. **Big, not busy.** A beat changes at least 1% of the screen and shows something new (a word, a card, a shape, an
   object, a photo). Thin lines and
   small dots decorate; they never carry a beat alone.
5. **The background is never dead:** a slow drift, grid or texture keeps a held shot alive.
6. **Pull back to the whole picture** at least once per section, after a close-up resolves.

## 2. Framing

7. **Safe area:** nothing on the outer 5% at the sides or 7% at the top and bottom (96 / 75 px at 1080p). Only small
   credits sit in the corners.
8. **Focal point in the middle band:** the centre of the content lands at 45–55% across and down.
9. **Keyword top-centre or right beside its object, never in a corner.**
10. **Fill the frame:** content spans at least half the frame, and 8–15% of the screen is solid content (clearly
    different from the background), not faint tints.
11. **No text over the hero object:** cards and readouts sit beside it, on whichever side has room.

### Vertical (9:16, Shorts). Proposed 12 Dec 2026, not yet confirmed by the owner

A render taller than wide is held to `vertical.framing` instead of `framing`; pace (§1) is the same.

12. **Keep clear of the Shorts UI:** top 15% (search, channel), bottom 33% (title, description, sound), right 18%
    (like, comment, share). Content sits between the top zone and the burned-in captions; captions sit just above
    the bottom zone.
13. **Solid content 4–15%.** The UI zones leave about 40% of the frame for content plus captions, against about 75%
    in 16:9, so the 8% floor scales to about 4%. The ceiling stays.
14. **Focal point 40–52% across.** The usable width runs from 9% to 82%, so its centre is about 45%, left of the
    frame's middle.

How the numbers were set (assumptions, not measured on reference channels): the zones come from docs/video.md in
design-studio, from secondary sources (YouTube's overlay guide could not be fetched). YouTube's own rule is only
"square or vertical, up to 3 minutes" ([Help 15424877](https://support.google.com/youtube/answer/15424877)). First
check: 6 example shorts (text-only, `vp shorts`) scored solid 2–5% and centre 41–47%. Text-only scenes still fail the
floor, which is the intent: a short needs a picture, not only words. Re-measure on real Shorts before confirming.

## 3. Sizes (share of frame height; the channel's tokens set the exact px)

| Element | Default | At 1080p |
|---|---|---|
| Key words (captions, keyword pills) | ≈ 8.5% | 92 px. Not bigger: it covers the picture. |
| Labels | 3.7–4.2% | 40–45 px |
| Hero object in close shots | ≥ 25% | ≥ 270 px |
| Hero numbers | up to 40% | up to 430 px |
| Lines | ≥ 0.55%; lines that carry meaning 0.75–1.1% | ≥ 6 px; 8–12 px |
| Fills | solid fills and cards; overlaps read as solid shapes, never 10% tints | |

## 4. Colour and grounds

- **One accent colour, one accent idea at a time.** The accent word or number and the accent focal point mean the
  same thing.
- **No light/dark mode per video.** Colour comes from each scene's ground (`scene.ground`, §10). `meta.ground`
  (optional, default `light`) is the ground of scenes without their own. Old storyboards with `meta.theme` still render
  (`light` → `light`, `dark` → `ink`) and `vp validate` warns.
- **Grounds** come from the channel's kit (`channel.yaml grounds`; @studio/video-core ships `paper`, `ink`, `accent`,
  `blueprint`, `deep`, `photo`, each with a "use when" line). A ground changes the background only, never the brand's
  accent, ink or fonts.

## 5. Units

- **Both unit systems on screen** when a measurement matters. The language's `channel.yaml units` system comes first
  (`12,550 mi · 20,200 km` for `us`, `20,200 km · 12,550 mi` for `metric`). Units are always `text` entries, never
  typed into component props.

## 6. Transitions

- **Hard cut by default.** Inside a section, scenes cut. A transition marks a **section change** only, at most one per
  boundary; a punchline or "but there's a catch" turn stays a cut.
- Set it on the scene **before** the change: `"motion": {"transition": "<name>"}`. Allowed names are the channel's
  `transitions` list; `vp validate` rejects others. Never on the last scene.
- A transition takes about 0.9–1 s (half each side), so keep the `padAfter` hold and put no beat in the first 0.5 s of
  the next scene.
- Typical uses: a push for a chapter change, a zoom into the idea, a pan along a timeline, a fade for a quiet change,
  a cut for everything else.
- No transition that clears the whole frame at the cut (`dotWipe`, `iris`, `lineWipe`; variety
  `clearingTransitions`): on the 14 Dec test reels every critic read the empty frame as a render glitch, and the
  reference never shows one.

## 7. Thumbnails

- Same fonts, accent and background as the videos, same safe area (5% sides, 7% top and bottom: 64 / 50 px at
  1280×720), and keep the bottom-right timestamp zone empty.
- One focal point; the hero object big and solid (no thin outlines or faint tints). Light or dark background is a
  choice per thumbnail (the channel's thumbnail palettes), not tied to the video.

## 8. Layout grammar (v1.1)

Found by blind 3-auditor panels on a test clip, iterated against a reference channel's cold open until every median
reached it. Each rule fixed a defect that at least 2 of 3 auditors named. The channel's tokens hold the exact numbers
(design-studio `packages/video/tokens/video.json` → `layout`).

| # | Rule | Defect it fixes |
|---|---|---|
| 1 | **One stage per idea, built in place.** About 4–5 stages a minute; new pieces join the stage, the stage does not re-compose. | "slideshow"; the eye re-finds the hero every beat |
| 2 | **A lone object sits centred; when a partner arrives, one eased camera move (0.6–1.2 s) makes room.** Never hold a half-empty frame waiting for the next piece. | lopsided "waiting" frames |
| 3 | **One stat column:** every kicker + number card at the same x and top, kept inside title-safe. | numbers hop around |
| 4 | **Hero numbers 14–17% of frame height** (cap height); labels ≥ 4%; nothing that must be read under 3.5%. | too big / too small |
| 5 | **Labels draw with their leaders**; a leader is short, ends on its object, never crosses another object. | floating stubs; leaders through art |
| 6 | **No text on objects; ≥ 60 px (1080p) between a card and its object.** | cramped cards |
| 7 | **Picture lands on the word.** A stat appears on its number word, not before. | narration/picture mismatch |
| 8 | **No dead holds:** under 2 s with nothing new. A turn in the story gets motion, not a title card that repeats the voice. | dead frames, filler cards |
| 9 | **Tight scene pads:** about 0.12 s before and 0.28 s after speech (storyboard `duration.padBefore/padAfter`). | dead air at every cut |
| 10 | **One glyph per thing, one size per role:** one "you" dot, one icon per object type, one map style per stage. | "three dot designs", two scales of one object |
| 11 | **A live value lives in one fixed slot and only counts forward**, never on moving objects. | readouts colliding, running backwards |
| 12 | **The diagram shows the claim:** if the voice says two things differ, they visibly differ (exaggerated, labelled "not to scale"). | identical clocks under "they differ" |
| 13 | **The accent means one thing per video**, in one exact colour everywhere. | accent as three meanings; two reds |
| 14 | **Geometry is true** (signals only from things that can reach the receiver), and a glyph that reads as something else is replaced. | signals through the Earth; "no Wi-Fi" icon |
| 15 | **Narration ≤ 160 words a minute** (`pace.maxWpm`). Faster, and pictures change before they are read; a draft voice's rate barely helps, so trim the script. | pacing stuck at 5–6/10 |

## 9. Blind design audit (`vp audit`)

`vp audit <video> [--lang en] [--draft]` writes `out/<slug>/<lang>/audit/`: one frame a second (1280×720), an overview
sheet, and one filled-in brief per auditor (`brief-a.md` …, `audit.panel` of them). Give each brief to its own fresh
agent with **no other context** (not the standard, not earlier audits, not the owner's notes).

- Each auditor scores /10: hierarchy, legibility, object scale, framing, text-object collisions, pacing, style
  consistency, polish; lists every defect with a fix; measures sizes; names its top 5 changes.
- **Take the median of each score.** One auditor swings about ±1 between runs; a single audit cannot tell a gain from noise.
- **Fix what at least 2 of 3 name.** Count a gain only when it holds across two panels.
- **Gate:** a draft goes to the owner when every median reaches `audit.target` (set it by rating a reference video with
  the same brief), or with the remaining gaps listed.

## 10. Variety (v1.2)

**Advisory rules (14 Dec 2026).** The taste rules in `variety.advisory` (by default: ground counts and runs, home
share, component share and runs, icon share, motion share and types, Stage share and runs) do not block. Their findings
go to the Visuals reviewer as advice. The reviewer sends Visuals back only if it can see the problem hurting the video.
`vp variety` prints them as `advice`. Set `advisory: []` to make every rule block again.

Drafts that sit on one ground with the same few layouts read as a template, and YouTube does not monetise "generic,
repetitive or template-based" videos (YPP update, July 2026). So variety is a gate on the storyboard, at Visuals,
before any voice or render money is spent: `vp variety <video>` (exit 1 on fail, `--json` for the studio).
`vp validate` shows the same findings as warnings. In the studio, Autopilot runs it after Visuals together with
`vp media check`: a fail sends Visuals back with every failure and the library catalogue; a media file that needs a
person pauses for the owner. `vp library <video>` (and the Visuals step in the studio) reports which grounds, layouts
and media the video uses out of what is available.

1. **Change ground with the story.** Every section opens on a different ground from the scene before it; never more
   than 3 scenes in a row on one ground; at least 4 grounds per video.
2. **Mark the section change.** A transition into every section (rule from §6); the ground change rides on it.
3. **Vary the layout.** No component in more than 20% of the scenes; never the same component three times in a row.
4. **No decoration that frames nothing.** A tonal panel or disc with no content on it and no outline is filler; it
   was used to pass the pace check with motion that means nothing. Rendered frames fail when the median largest such
   panel covers more than 12% (`maxEmptyPanel`). Drawn shapes with an outline (a sphere, a card with a border) are not
   counted.
5. **Show real things.** At least 20% of scenes show a real photo, footage, GIF or cutout file (`minMediaShare`), and
   never more than 6 scenes in a row without one (`maxNoMediaRun`). A scene counts when any prop names a media file
   (`media/<file>.jpg`, `.png`, `.gif`, `.mp4`...); `vp media check` then gates its licence ([media.md](media.md)).

6. **Each image once or twice.** No media file in more than 2 scenes (`maxMediaReuse`): a photo in six scenes reads as
   a placeholder. A photo is the subject or one side of a split; never wallpaper under a diagram or chart.
7. **The presenter in every section** (`characterPerSection`), when the channel has a character component
   (`characterComponents`, default Character and Avatar).
8. **Sound follows the picture.** Sound cues in at least half the scenes (`minSfxShare` 0.5) and one after every
   sounded transition (`sfxAtTransitions`); `vp sfx <video> --write` proposes them.
9. **No running icon everywhere (v1.5).** No one media subject or icon in more than 25% of scenes (`maxIconShare`). A
   media subject is a file with its derived cutouts (`qbe-padlock.jpg` and `qbe-padlock-cut.png` are one); an icon is an
   `icon`/`glyph`/`symbol`/`emoji`/`pictogram` prop value, a flag prop named after a drawn object that a component is
   also named for (`lock: true` and `QLock`), or what the channel lists in `iconComponents`
   (`{QLock: padlock, "QCards": padlock, "*.lock": padlock}`: key `Component`, `Component.prop` or `*.prop`). The
   13 Dec draft showed its padlock in about half its frames.
10. **A real hook (v1.5).** Every scene that starts in the first 10 s (`hookMediaS`) shows real media (a photo,
    footage, cutout or screenshot in its props) or the presenter. `vp variety` takes scene times from the last render
    plan (`out/<slug>/<lang>/plan.json`, `--lang`) when its scenes match the storyboard; without one it checks the
    first 2 scenes and says so.
11. **A new picture at the end (v1.5).** The ending (the last scene, or with times every scene starting in the last
    20 s) brings a component or media file not used earlier (`endingNew`). An ending that only repeats earlier
    pictures reads as a recap, not a payoff.
12. **The ending comes back to the hook.** A scene in the ending shows a media file (or its cutout) or the presenter
    from the hook, now answered (`endingCallback`). On the 14 Dec test reels every critic scored endings 4/10 for
    never returning to the opening question.

Section = `scene.section`, else the scene id before the first `-` (`mech-03` → `mech`). Ground = `scene.ground`, else
`meta.ground` (default `light`).

## 11. Motion vocabulary (v1.4)

Every visual beat names how it moves (`scene.motion.beats`: `{at, type, what}`), chosen from what the narration does.
One motion everywhere (the same reframe on every beat) was the biggest complaint about the first rich drafts.

| Type | When the narration... |
|---|---|
| draw | builds a shape, path or connection |
| reveal | uncovers something hidden |
| enter | brings in a new object or photo |
| travel | moves a thing from A to B |
| count | changes a number |
| transform | turns one thing into another |
| highlight | points at a part |
| camera | moves attention to a named detail (at most once a scene) |
| swap | replaces the whole picture |

Gate (`vp variety`): every scene declares its beats, no type in more than 30% of beats (`maxMotionShare`), at least 5
types per video (`minMotionTypes`), at most one camera beat per scene (`maxCameraPerScene`). Nothing zooms back and
forth, pulses, breathes or flips colour on a cycle: that is filler, not a beat.

## 12. Media step and gates before render (v1.4)

Real media is found before the storyboard is planned: the Media step (skill video-media) writes
`videos/<slug>/media/shots.json` from the script, fetches licensed photos (`vp media search/get`), takes real
screenshots (`vp media capture`) and cutouts (`vp media cutout`, macOS Vision). Gate `vp media shots`: real media for
50%+ of scenes, every section, 2+ cutouts, no pick in more than 2 scenes, 2-3 candidates per shot, every pick vision-checked at 6/10 or more for its scene's line, every file present with an ok licence. Fit pass at Visuals: every image the storyboard shows has a check for its own scene at 6+ (`checks` in shots.json). The owner swaps picks in the studio's Shots tab.

Pipeline order (voice first): Script → Voice (free draft, seeds `storyboard.json` from `beats.md`) → Visuals on real word timings → Stills → Render; the paid final voice comes at the end and markers re-time the picture to it. Render never finds a new failure. Each render check has an earlier gate: narration speed at Voice (the voice is
slowed to 3 wpm under `maxWpm` before anything else reads it), pace at Visuals (storyboard) and Stills (a quick render,
held 0.4 s under `maxBeatGapS` because the draft measured up to 0.8 s longer), framing at Stills. Render waits for Stills
to pass.

## 13. Motion from meaning + watched review (proposal, prototype)

Counting motion types (§11) stops one motion everywhere, but it cannot make motion mean anything. The proposal:

1. **Beat meaning.** Each beat says what the line does (`motion.beats[].means`: reveal, hide, grow, shrink, count,
   become, travel, join, break, hold, stall, cause, point) and on which cast member (`actor`).
2. **Motion grammar.** video-core `meaning/` turns a meaning into motion: a small wind-up, the hit on the stressed
   word (a voice marker or a spoken word), a settle. "Break" strains then snaps; "hold" strains then firms up.
3. **Object continuity.** One cast per run of scenes; the same padlock moves and changes across cuts.
4. **One focus at a time.** Acts closer than 0.15 s play the later one at half size and are reported.
5. **Watched review** (`vp watch`): timestamped contact sheets (4 frames a second) + the narration with times + one
   brief per reviewer. Scores 0-10: explains, sync, focus, continuity, calm. Median of 3 fresh reviewers; target
   `standard.watch` (explains 7, overall 7).

Prototype (13 Dec 2026, quantum video mech-05/06 and mech-21/22, blind, 3 reviewers each):

| Clip | explains | sync | focus | continuity | calm | overall | spread |
|---|---|---|---|---|---|---|---|
| today, wall | 4 | 4 | 3 | 6 | 3 | 4.0 | 1 |
| today, locks | 4 | 4 | 4 | 4 | 3 | 3.8 | 1 |
| meaning, wall | 7 | 7 | 7 | 9 | 8 | 7.6 | 1 |
| meaning, locks (round 1) | 6 | 5 | 7 | 9 | 7 | 6.8 | 0 |
| meaning, wall, picture 1.2 s late (control) | 6 | 4 | 7 | 9 | 7 | 6.6 | 1 |
| meaning, wall (round 2) | 7 | 7 | 6 | 9 | 8 | 7.4 | 1 |
| meaning, locks (round 2, fixes from round 1) | 7 | 7 | 7 | 9 | 7 | 7.4 | 1 |

The panel ranked meaning-driven motion above today's in both pairs, caught the late picture (sync 7 to 4), agreed
within 1 point, and named the same faults (late "sends both", a meaningless move on "don't replace"), which the
second round fixed. Limits: one model family, 5 clips; changes under about 0.5 point are noise.

In the storyboard schema: `cast` (storyboard level) lists the objects once by id (`kind`: padlock, steps, dot, bar,
note, link, wire, counter, window, server, photo, cutout; starting `props`; `media` for photo/cutout from the Media
step's picks). A scene's `acts` (`{at, means, actor, to?, toBy?, effect?, ambient?, what?}`) say what each member does
and on which cue (`@marker`, `~word`, `~word#2`, `±s`; seconds only in silent scenes); `place` and `exit` keep the
cast continuous across cuts. Consecutive scenes with acts form one run and receive `props.stage`. `checkActs`
(`src/engine/stage.ts`) checks the cast, the cues against the voice and one focus at a time. How to write them: the
video-visuals skill's `meaning.md`.

### The Watch gate (studio step "Watch", Autopilot)

The watched review runs on every video as a Produce step between Stills and Render (`vp watch-gate <video>`;
Render needs it). What it does:

1. **Quick render.** Every ~0.25 s of the base language at quarter size, no audio (the reviewers cannot hear;
   the narration comes as cues with times). About a seventh of a draft render's frames.
2. **Clips.** One per script section (`scene.section`); a section longer than `standard.watch.clipS[1]` (40 s) is cut
   between scenes, a section shorter than `clipS[0]` (20 s) joins the next; without sections, ~20-40 s of whole
   scenes. Each clip gets a pack as `vp watch` makes it: 4 fps timestamped contact sheets, cues, one brief per reviewer
   (`out/<slug>/<lang>/watch/<first-scene>/`).
3. **Panel.** `standard.watch.panel` (3) fresh agent runs per clip, blind (each sees only its brief), read-only tools,
   through the same executor as Autopilot's review runs (same arguments, stream parsing, cost ledger, step `watch`).
   Model: `models.steps.watch`, else opus (the blind tests' model; haiku is untested); `models.all` and `STUDIO_CLAUDE_MODEL` win. A
   reviewer whose answer has no valid verdict is asked once more; a clip with no verdict at all fails the step.
4. **Score.** Median per score (`panelScore`); a section passes at median `explains` ≥ `standard.watch.explains` and
   overall ≥ `standard.watch.overall`. Result: `out/<slug>/<lang>/watch.json` (`{ok, target, sections: [{scenes,
   from, to, scores, overall, spread, pass, faults}]}`); the studio shows it as a table on the Watch step.
5. **Gate.** A failing section is a measured gate (`watchGate` in `src/standard/early.ts`): Autopilot sends Visuals
   back with the section's scenes, scores and the faults the reviewers named (their worst moments and the lines they
   saw not acted out), scoped to those scenes when they are at most half the video. Its own budget
   (`visuals:watch`, `autopilot.maxFixes`, default 2); after that Autopilot stops for the owner.

Other languages get a `watch.json` marked skipped (the motion is the same; timing differences are Stills' pace
probe's job). `standard.watch.gate: false` turns the step into a pass without watching.
Cost: panel × sections reviewer runs per watch, e.g. 3 × 15 = 45 for a 10-minute video in 40 s sections, each
reading 3-10 small sheets; again after each Visuals fix that changes the picture.

## 14. Film measures against a reference (v1.5, `vp film`)

The pace gates (§1) passed on a draft that still read as nervous and silent. `vp film` measures what they missed, on
the whole render, the same way a reference video is measured in a browser (one frame a second at 32×18, mean absolute
RGB difference; audio in 100 ms windows). A channel names its reference in `channel.yaml standard.film` (numbers plus a
markdown description for critics); the defaults below sit around the first channel's reference.

| Measure | Default | Why |
|---|---|---|
| New pictures a minute (frame difference > 25) | 7–16 | a new idea gets a new picture; more is a slideshow |
| Calm between changes (p90 / p50 motion) | ≥ 3 | the frame rests, then one clear move lands on the word |
| Typical motion (p50) | ≤ 9 | ambient pulse, camera cycles and label swaps hide the real changes |
| Longest dead air (below −45 dBFS) | ≤ 1.2 s | silence reads as broken |
| Bed under the voice (median − quiet 10%) | ≤ 18 dB | a music bed fills the pauses (−120 dB floor = digital silence) |
| Loudness range | 3–12 LU | flat is lifeless; too wide is hard on phones |
| Text lines under 3% of frame height (macOS Vision) | ≤ 10% | unreadable on a phone |
| Frames with more than 2 text layers (`maxTextLayers` 2, `maxLayerFrameShare` 0.2) | ≤ 20% of frames with text | a heading plus the labels on the object; a source line and a monospace caption on top read as a slide |
| Text lines that overlap (`maxCollisions` 0) | 0 | text running into a counter or another label |
| Longest run of empty frames (`maxEmptyRunS` 2) | < 2 s | a plain ground with nothing on it reads as a broken render |

Frame checks (src/standard/frames.ts), on the Vision lines read every 2 s and the picture:

- **Text layers:** a frame's lines grouped by size class (sorted by height; a line more than 1.25× the smallest of the
  current layer starts a new one). Lines with fewer than 2 letters or digits are Vision misreads and ignored. The fix
  names the worst times and their lines, largest layer first.
- **Collisions:** two lines whose boxes overlap by more than 10% of the smaller box. A pair where one text contains the
  other (a caption swap caught mid-fade) is not counted. Vision reads text only, so text over a drawn counter or shape
  is not seen: that stays with the blind audit.
- **Empty frames:** 4 frames a second at 32×18; a frame is a plain ground when its luminance std dev is under 3
  (`flatStd`; the 13 Dec draft's empty frames measured 0–2, a single bar on a ground 4.8) and no text was read at the
  nearest text sample (within 1 s). The first and last second are ignored. Every run is listed; a run of 2 s or more fails.

Each limit is set in `channel.yaml standard.film.limits`; null turns the check off.

Earlier gates added with it:

- `pace.maxVoiceGapS` (2 s): measured voice only; the longest pause between two spoken words anywhere. Goes back to Visuals.
- `variety.requireMusic`: the storyboard sets `music.bed` (it ducks under the voice, §6 sound).
- `variety.minScenes` 12 → 8, so short reels are checked too.
- Grounds: one home world. `minHomeShare` 0.8 (v1.6 tweak, 14 Dec: the reference spends 91% of its time on paper, colourShare 0.09; at 0.5 critics still read the switches as a carousel), `maxGrounds` 3, `minGrounds` 2;
  the v1.2 rules `maxGroundRun`, `minGrounds` 4 and `sectionChangesGround` are off by default. In the 13 Dec reel all
  three blind critics read a ground per section as a template carousel; the reference stays on one paper ground.

**Motion accuracy and variety (`src/standard/motion.ts`).** `film_measure.py` also finds what moved: onsets (10 a
second at 64×36, a sample where clearly more of the frame changes than just before) and events classed by shape
(swap, build, travel, local, ambient = motion lasting over 3 s). They are compared with what the storyboard declares
(scene `motion.beats` and `acts`, resolved through the plan's markers and words):

| Measure | Default | Why |
|---|---|---|
| Declared moves that land within 0.5 s of their word | ≥ 80% | a beat nobody can see is not a beat |
| Moves with no word behind them, a minute | ≤ 4 | timers, loops and label swaps irritate |
| Kinds of motion on screen | ≥ 3 | ideas arrive in different ways |
| Share of the most used kind | ≤ 60% | |
| Time in looping or drifting motion | ≤ 25% | it hides the real moves |

Round 0 of the 13 Dec reel: 56% on time, 69% local changes.

`vp film <video> --brief` also writes one critic brief per blind reviewer: frames every 2 s, the narration, the
measures table and the reference's description; each scores the areas in `FILM_AREAS` (hook, picture variety, motion
that means something, real media, text, sound, presenter or running example, ending, overall) from 0 to 10.

## How it is measured (`cli/motion_bench.py`)

- **Pace:** 96×54, one frame every 0.2 s. A pixel changed if mean |ΔRGB| > 20; `frac` = share changed.
  - *Frozen:* a sample changes if `frac` > 1%; the longest run without change must be ≤ `pace.maxFrozenS`.
  - *Big changes:* an event when `frac` > max(2%, 2 × local median of ±10 samples) and the previous sample was not
    one; no gap over `pace.maxBeatGapS`. A steady camera move counts as change too: 1 s or more of samples where
    content (mean |RGB − bg| > 60) changed on over 2% of the frame and in 6+ of 9 tiles breaks a gap (`camera_s`), so a
    smooth zoom or pan is not flagged; a held frame, a creep, a ticking counter or one object looping still is.
- **Framing (`--framing`):** 192×108, one frame every 1.5 s; background = median of border pixels; content = mean
  |RGB − bg| > 60. Median coverage must be inside `framing.solid`; median centre of content inside
  `framing.focalBand`. Margins are reported. Text in the safe area (rule 7) is measured by `vp qa` ([qa.md](qa.md)); other content is checked by eye on the contact sheet.
- **Empty panel (`--framing`):** 6×6 px cells; a cell is *tonal* when 80%+ of its pixels differ from the background
  by 12–60 and none by more than 60. Largest 4-connected group of tonal cells whose surrounding cells are under 75%
  content (no outline). Calibration: a draft with a gliding decorative panel scored 16% (fails); the approved
  density pilot, full of outlined spheres, scored 3–5% (passes).
- **Ground rotation (`--richness`, report only):** one frame a second; ground = border median; a change = mean
  |ΔRGB| > 40 from the previous second's ground. Reported as ground changes per minute and the longest stretch on one
  ground (render.json, describeScores). Media share is measured on the storyboard, not on pixels: treated photos are
  mapped onto brand colours, so colour-count and mid-tone tests could not tell them from drawings (tried 12 Dec).
- **`--content-only` (diagnosis only):** the pace count without tone-only changes; shows how much of a video's
  motion is decoration.
- **Studio app:** the Render and Check steps show the latest render's result (final or draft, whichever is newer) per
  language; while it fails, Approve is off and the server refuses it (asking for changes still works).
- **Narration speed:** words / speaking time from the render plan (first to last word of each scene) ≤ `pace.maxWpm`.
- Sizes, type and "no text over the hero" are checked by eye on the contact sheet (`vp stills`) and by the blind audit (§9).

## Changelog

- **v1.5 (2026-12-14)**: §14 film measures (`vp film`, `standard.film` reference); dead-air gate
  (`pace.maxVoiceGapS` 2 s); music bed required (`variety.requireMusic`); variety checked from 8 scenes. Frame checks
  in `vp film`: at most 2 text layers in 80% of frames with text, no overlapping text, no empty run of 2 s+
  (`standard.film.limits`). §10 rules 9-11: no icon or media subject in over 25% of scenes (`maxIconShare`,
  `iconComponents`), real media or the presenter in the first 10 s (`hookMediaS`), something new in the ending
  (`endingNew`).

- **v1.4 (2026-12-13)**: §11 motion vocabulary gate; §10 rules 6-8 (media reuse, presenter per section, sound on by
  default); real media share 30%; §12 Media step (`vp media shots/capture/cutout/sheet`); Voice fits narration speed;
  Stills pace margin 0.4 s; Render waits for Stills.

- **v1.3 addition (2026-12-13)**: no video light/dark mode. `meta.theme` is deprecated (read as `meta.ground`:
  dark → ink); scenes pick grounds. Thumbnails pick light or dark on their own (§4, §7).
- **v1.3 addition (2026-12-13)**: optional sound rules, off by default: `variety.minSfxShare` (share of scenes with a sound cue) and `variety.sfxAtTransitions` (every sounded transition has a cue at the scene's end). Turn them on in `channel.yaml standard.variety` once the channel has its sounds; `vp sfx <video> --write` places the cues.
- **v1.3 (2026-12-12)**: §10 rule 5, real media share on the storyboard (`minMediaShare` 20%, `maxNoMediaRun` 6);
  ground rotation measured on renders (`--richness`, report only).

- **v1.2 (2026-12-12)**: §10 variety gate on the storyboard (`vp variety`: grounds per section, runs, layout share,
  transitions into sections), scene `ground`, `channel.yaml grounds`, empty-panel framing check (`maxEmptyPanel`).

- **v1.1 (2026-12-12)**: narration speed gate (`pace.maxWpm` 160); §8 layout grammar (15 rules) and §9 blind
  3-auditor audit (`vp audit`, `standard.audit`), from the first channel's iteration against a reference cold open.

- **v1.0 (2026-12-11)**: moved into the platform from the first channel's standard (same numbers). Pace 1.5 s / 2.8 s,
  framing 8–15% solid and 45–55% centre, sizes, one accent, theme per video, units, transitions (cut by default),
  thumbnails.
