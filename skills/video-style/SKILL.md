---
name: video-style
description: Make, copy or audit a platform style (templates/styles/<id>/: how a video looks, moves and sounds). MAKE a new style from the owner's words, a reference or a mix of two styles; FROM A VIDEO, learn a style from an example video (the channel's `vp style add` study) borrowing techniques, never identity; AUDIT a style for a 0-10 score and the changes that raise it. The owner picks at every taste step.
---

# Video style: maker and auditor

A **style** is how every video in it looks, moves and sounds (`docs/styles.md`): its essence, render mode, palette and
fonts, a camera answer for each of the 10 shot intents, its motion feel, its own transitions, sound, variation,
pitfalls, where it can be used, how it enters another style's video, and its signature moments. It never holds a story,
sections or pacing (that is the format). Styles live in the **platform repo**, `templates/styles/<id>/style.json`
(schema `Style` in `src/styles/spec.ts`) and `style.md` (how Claude makes a video in it), not in a channel.

Three modes. Ask which one if the owner did not say: **MAKE** (a new style from words, a reference or a mix),
**FROM A VIDEO** (learn the style of an example video), **AUDIT** (score a style and list the changes).

## Channel context
Styles are shared by every channel, so they hold no channel's names, voice or brand. Still read the channel you start
from (`channel.yaml`, `CLAUDE.md`, `playbook/`, and `style/*/style.md`, the example-video studies the owner made) so the
style serves it. Work in the platform repo (the folder with `templates/styles/`). Never commit or push: the owner does.

## What every style needs (the checklist the auditor scores)
- **Essence**: one full sentence that never changes (the picture, the medium, what every move means). Change it and it
  is another style.
- **Render**: `scenes` (drawn as code by the design-studio style library), `painted` (generated images moved by the
  camera) or `hybrid`. Realistic people need images: a code-drawn face reads as a mannequin. Flat, graphic and craft
  looks draw well in code.
- **Palette and fonts**: 4-10 named colours as `#rrggbb`, exactly one called `accent` with one meaning, said in
  style.md. Display and text fonts for `latin`, `devanagari` and `telugu` (Noto Sans Devanagari / Noto Sans Telugu as
  the Indic faces unless a better one is proven).
- **Camera**: all 10 intents (establish, focus, reveal, context, cause, compare, count, punchline, breath, section),
  each one move from push, pull, pan, tilt, drift, locked, whip, crash, plus a sentence on how it looks in this medium.
  At least 4 different moves. Hits (whip, crash) only for the punchline, a section change or a reveal, at most 2.
  Count and compare hold still (locked or drift); a breath is quiet.
- **Feel**: `ease`, `maxSpeed` (share of the frame per second, 0.05-0.3; above that say why in the notes), `hold`
  (seconds a key reading holds, at least 1.5), `zoom` (`log-even` for dives across scales, `eased` for one push),
  `minLine` (thinnest meaningful line, at least 6 px), and `notes` (how moves start and settle, what sets the tempo).
- **Transitions**: 2 or more made from the medium (a page turn, a lamp flare, a scroll unrolling), never a default fade.
- **Uses and bridges**: `video`, `scene`, `title`. A style usable as a guest `scene` needs bridges: how it enters a
  host video and how it leaves.
- **Signatures**: 2-4 ready-made moments, each with the content it `fits` in plain words, its intents and how it plays.
  These become **scene requests to design-studio** (video-core/styles), which owns all drawing code. Never write drawing
  code in video-platform; the style links the library with `"library": {"style", "scenes"}` once the scenes exist.
- **Sound** (sfx, instruments, ambience), **variation** (at least 4 things that change between videos), **pitfalls**
  (3 or more, each with its fix).
- **Gallery**: `family` (the shelf), `bestFor` (2+ plain lines on what content it is for), `needs` (2-5 tags from
  `NEEDS` in `src/styles/intents.ts`), and a `summary` that starts with what it is for ("For ...").
- **Proof**: `preview` (a 5 s loop and a poster in the folder), a clip per library scene in `previews/`, every
  signature shown by a clip named after it or by the demo film's shot list, and a 30-60 s demo film (`## Demo film` in
  style.md with times, render under `demo/`).
- **Depth** (precise enough to direct from): camera answers with a number or limit and what the move expresses
  ("a 3 s push until the town fills a third of the frame, so the eye lands on one stop"), signatures as timed recipes
  (first, next, last, with seconds or the word each step lands on), pitfalls as "failure: fix", 3+ numbers in the
  motion notes, sound that says what lands on what plus a mix rule (music N dB under the voice, where the silence
  goes), text sizes per role in px, a role in "The look" for every colour, and what the style is not.
- **The look review**: style.json `review`, Claude's per-area look score (AUDIT). It is 70% of the score.
- **style.md** sections: Order, The look, Motion, Library scenes, As a guest scene (when it can be one), Hard rules,
  Pitfalls.
- **The visual standard** in Hard rules: labels at least 40 px (credits may be smaller), meaningful lines 8-12 px (never
  under 6, hairlines included; only texture is exempt), the hero at least a quarter of the frame, one accent with one
  meaning, nothing off screen, camera moves continuous at an even rate (zooms at a log rate), a lock-on or key reading
  held at least 1.5 s, no move faster than `feel.maxSpeed`.
- **Licence**: only our own words and code. No outside style library's name, no film, artist, studio, creator or
  channel names, no "in the style of", no adapted-code headers (the credits file is gone: styles hold only our own
  writing and code). Imagery and data rules (public domain or CC BY with credit) go in style.md where they apply.

## MAKE: a new style (stop after each "you pick": offer 3 options, recommend one)
1. **Gallery first** (auto). `vp styles` and `vp styles suggest "<what the owner wants it for>"`. If a style already
   does it, say so and offer to improve that one (AUDIT) instead. Near-duplicates cost the library more than they add.
   An outside style plugin, if installed on the owner's computer, may be read for ideas and used for the owner's own
   films. Its docs are non-commercial: never copy its text, names or code into the platform or a channel, never name
   it, and never ship it.
2. **Essence** (you pick). 3 one-sentence essences, each a different picture and medium. From the owner's words, a
   reference they describe, or a mix of two of our styles ("chart-story's pencil on metro-map's network").
3. **Render mode** (you pick, often 1-2 real options): code, images or hybrid, with the reason (people? textures?).
4. Scaffold: `vp styles new <id>` (`--like <id>` when it grows from one of ours: every borrowed sentence comes marked
   TODO for rewriting). Fill style.json as the picks land; `vp styles audit <id>` at any time shows what is left.
5. **Palette and fonts** (you pick). 3 palettes, each with the accent and its one meaning, shown as swatches with a
   label at 40 px; fonts for latin, devanagari and telugu.
6. **Camera grammar and feel** (you pick). 3 grammars as a table: intent, move, how it looks. Then the feel: ease,
   maxSpeed, hold, zoom, minLine, notes. Check against the rules above before offering.
7. **Transitions** (you pick). 3 sets of 2-3 native transitions.
8. **Uses and bridges** (you pick). Where it is used, and 2 bridges (in and out) when it can be a guest.
9. **Signatures** (you pick). 3 sets of 2-4 signatures with `fits`. Write each as a scene request for design-studio
   (what it shows, its props: title, sub, items, values, label; its length; its intents) in style.md "Library scenes".
10. **Sound, variation, pitfalls** (auto, then show): sound palette, at least 4 variations, at least 3 pitfalls with
    fixes.
11. **Family, bestFor, needs** (auto, then show): the shelf, 2+ bestFor lines, 2-5 needs. Run `vp styles suggest` with
    2 topics it should win and 1 it should not, and check the ranking.
12. **Proof** (you pick). 3 stills first (the establish frame, a signature mid-move, a frame with labels), made the
    cheapest way that shows the look (images for painted styles; for code styles ask design-studio, or a mock still
    outside the repo). Look at each before showing it. Once the library scenes exist, a 5 s preview from them
    (`preview.mp4` + `poster.jpg`, or `previews/<scene>.mp4`).
13. **Audit** (auto): AUDIT below. Fix what it finds, then show the owner the score and what is left.
14. **Done**: `npm test` green (the style parses and answers every intent). Tell the owner which files changed.

## FROM A VIDEO: learn a style from an example video
The owner gives a link or a file, or names a study the channel already has (`style/<id>/` from `vp style add`).
1. **The study** (auto). If there is none, run `vp style add <link|file> [--id <name>]` in the channel (it downloads at
   most 720p, makes contact sheets, a transcript and the pace, writes `style/<id>/style.md`, and deletes the video).
2. **Read all of it** (auto). Look at **every** contact sheet (`sheet-*.jpg`, frames in time order), read the
   transcript and `source.json` (length, frame spacing, measured `pace`), and the study's `style.md`.
3. **Scaffold** (auto): `vp styles new <id> --from-study <channel>/style/<study-id>`. It copies the pace numbers, words
   a minute and colours sampled from each sheet into a "From the study" section of style.md.
4. **Fill every field from what the video actually does** (auto, then show as one pick with 3 readings when the frames
   allow more than one): its camera per intent (find a moment for each intent on the sheets; say which sheet), its
   transitions, its pace and motion feel (maxSpeed and hold from the measured pace and how long frames hold), the
   palette (from the sampled colours, checked against the frames; one accent with one meaning), the typography class
   (a geometric sans, a slab, handwriting: name our own fonts, never theirs), and the sound (from the transcript and
   pace: music under the voice, effects).
5. **Borrow techniques, never identity.** No characters, mascots, logos, names, catchphrases, intros, music or exact
   layouts that belong to the creator. Write every sentence in our own words; never name the creator, the channel or
   the video in the style files. Where the frames are unclear (a move you cannot see between frames, a font you cannot
   read), say so in the pick instead of guessing.
6. Delete the "From the study" section once used. Then MAKE steps 9-14 (signatures as scene requests, sound, gallery,
   proof, audit, done).

## AUDIT: score a style and list the changes
The overall score is **70% the look** (do the frames look like a finished video in this style?) and **30% the files**
(is the spec deep enough to direct from?). Complete files lift the look by 1 point at most; a style nobody has reviewed
scores 6 at most; a style with TODO left scores 6 at most.
1. **The file audit** (auto): `vp styles audit <id>` (or `--all` for the library table of look, files and overall;
   `--json` for the details). Files score 0-10 from eight weighted categories: completeness 15, camera and feel 10,
   visual standard 10, proof 15, depth 25, distinctness 5, discoverability 10, licence 10. Structure alone (every field
   there) lands near 7; the rest is **depth** (camera answers with a number or limit and what the move expresses,
   signatures as timed recipes, pitfalls as "failure: fix", numbers in the motion notes, sound sync and a mix rule,
   text sizes per role, a role for every colour, what the style is not) and **proof** (every signature shown by a clip
   or by the demo film's shot list, and a demo film). Hairlines count as lines (6 px or more). Each finding says what
   to change.
2. **Pick the reference** (auto, say which), first that exists: a channel's example-video study of this look (its
   `vp styles study` contact sheets); the frame or film the style was learned from (FROM A VIDEO); the closest library
   style (`nearest` in the audit). When the owner has a reference library installed for their own use, its twin style's
   poster and style frame may be read and compared, never copied (words, names, code) into the repo, and recorded only
   as `outside`; keep notes on it outside the repo. Only with no reference at all, score against the essence.
3. **Contact sheet** (auto): 3 frames from each library scene at 20%, 50% and 85% of its length, rendered from the
   CURRENT kit (the clips in previews/ can be older than the kit), plus the poster:
   `ffmpeg -v error -ss <t> -i templates/styles/<id>/previews/<scene>.mp4 -frames:v 1 /tmp/<id>-<n>.png`
   (`ffprobe -v error -show_entries format=duration -of csv=p=0 <clip>` gives the length). Put them in one sheet next
   to the reference frames and look at every frame.
4. **Score per area, anchored** (auto, you do it). **Score the reference first**, with the same areas, so the scale has
   a top: a finished film in that look is the 9 (calibrated 19 Dec: a finished 45 s title film scored finish 9, hero 8,
   composition 9, type 9, colour 9, motion 8). Then score ours by how far each area falls short of it. With no
   reference, imagine the best finished channel video in that look as the 9.
   | Area | 9 (finished) | 5 | 3 (demo) |
   |---|---|---|---|
   | finish | a real medium: paper grain, torn or printed edges, light, depth | grain and vignette over clean vectors | flat vector fills |
   | hero | detailed objects, characters with poses doing the action | clean but generic (a silhouette avatar, a box) | primitives, a broken or unreadable object |
   | composition | full frame, fore/mid/back layers, type and picture locked together | one object centred, half the frame empty | mostly empty, things overlap by accident |
   | type | type is part of the picture (set piece, cut, printed), readable at 40 px | clean labels, some under 40 px | small, low contrast, or on top of busy art |
   | colour | a named set of inks used with intent, one accent with one meaning | right ground and accent, narrow range | off-palette or muddy |
   | motion | moves carry the story (a character crosses the title), holds land | moves are clean but decorative | jitter, dead holds, or nothing moves |
   - A clip in a different medium than the essence (a flat vector map for "real terrain", a photo for "painted") caps
     **finish** at 5.
   - Are the signatures visible, or are the clips generic scenes that could belong to any style? Is anything cut by
     the frame edge? Is the accent one colour with one meaning across all frames?
   - Judge each frame as a frame: a 5 s library scene is not marked down for being shorter than a film, but it is
     marked down for showing less in each frame. The look score is your overall judgement, not an average; 3-4 is a
     demo, 5 clean but placeholder, 7 convincing but missing a layer, 9 as good as the reference. Name the frame for
     each problem.
5. **Record it** (auto): `vp styles audit <id> --review <score> --areas finish=N,hero=N,composition=N,type=N,colour=N,motion=N
   --against reference|essence --ref "<what it was, in plain words, or outside>" --note "<frame: fix>"` (at most 3
   notes). It writes style.json `review` {score, areas, against, reference, at, notes} and prints the new audit.
   Never commit the reference itself or name whose it is.
6. **Report** to the owner: the overall score, the look and file scores, the reference and the gap to it, and at most 5
   changes, biggest gain first ("Finished look" fixes lead when the look loses most), each in plain words (what to
   change, where). Offer a pick: make the changes now, make some (name them), or leave it.
7. Changes that need drawing (a scene, a preview clip, a demo film) go to design-studio as scene requests, never into
   this repo's code. After changes, audit again (look and files) and show the new score.

## Never
Write drawing code in video-platform (scenes come from design-studio). Copy a creator's words, characters, logos or
music, or name them in a style. Ship a style with TODO left. Lower the visual standard to raise a score. Commit or push.
