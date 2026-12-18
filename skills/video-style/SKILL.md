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
- **Proof**: `preview` (a 5 s loop and a poster in the folder) and a clip per library scene in `previews/`.
- **style.md** sections: Order, The look, Motion, Library scenes, As a guest scene (when it can be one), Hard rules,
  Pitfalls.
- **The visual standard** in Hard rules: labels at least 40 px (credits may be smaller), meaningful lines 8-12 px (never
  under 6), the hero at least a quarter of the frame, one accent with one meaning, nothing off screen, camera moves
  continuous at an even rate (zooms at a log rate), a lock-on or key reading held at least 1.5 s, no move faster than
  `feel.maxSpeed`.
- **Licence**: only our own words and code. No outside style library's name, no film, artist, studio, creator or
  channel names, no "in the style of", no adapted-code headers (the credits file is gone: styles hold only our own
  writing and code). Imagery and data rules (public domain or CC BY with credit) go in style.md where they apply.

## MAKE: a new style (stop after each "you pick": offer 3 options, recommend one)
1. **Gallery first** (auto). `vp styles` and `vp styles suggest "<what the owner wants it for>"`. If a style already
   does it, say so and offer to improve that one (AUDIT) instead. Near-duplicates cost the library more than they add.
   The `lemo-opuscar` plugin, if installed on the owner's computer, may be read for ideas and used for the owner's own
   films. Its docs are CC BY-NC: never copy its text, names or code into the platform or a channel, and never ship it.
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
A score needs both halves: the file audit (is the spec deep enough to direct from?) and the visual check (do the frames
look like the essence, next to a reference?). Without the visual check the score is **provisional**.
1. **The file audit** (auto): `vp styles audit <id>` (or `--all` for the library table; `--json` for the details). It
   scores 0-10 from eight weighted categories: completeness 15, camera and feel 10, visual standard 10, proof 15, depth
   25, distinctness 5, discoverability 10, licence 10. Structure alone lands near 7-7.5: the rest is **depth** (camera
   answers with a number or limit and what the move expresses, signatures as timed recipes, pitfalls as "failure: fix",
   numbers in the motion notes, sound sync and a mix rule, text sizes per role, a role for every colour, what the style
   is not) and **proof** (every signature shown by a clip or by the demo film's shot list, and a demo film). A style
   with TODO left scores 6 at most. Each finding says what to change.
2. **Pick the reference** (auto, say which): the frame or film the style was learned from (FROM A VIDEO: its study
   sheets); else, when the owner has a reference library installed for their own use, the twin style's poster and
   style frame there (read it, compare, never copy its words, names or code into the repo); else the closest library
   style (`nearest` in the audit). An outside reference is named only as `outside` in the repo; keep the notes on it
   outside the repo.
3. **The visual check** (auto, you do it): take 3 frames from each preview clip at 20%, 50% and 85% of its length:
   `ffmpeg -v error -ss <t> -i templates/styles/<id>/previews/<scene>.mp4 -frames:v 1 /tmp/<id>-<n>.png`
   (`ffprobe -v error -show_entries format=duration -of csv=p=0 <clip>` gives the length), plus the poster. Put them in
   one contact sheet next to the reference frames and look at all of them. Score **0-10**:
   - Is it the picture the essence promises (the medium, the material, the camera), in every clip? A clip that shows a
     different medium than the essence (a flat vector map for "real terrain", a photo for "painted") caps the score at 5.
   - Are the signatures visible, or are the clips generic scenes that could belong to any style?
   - Is the accent the only use of its colour, with one meaning across all frames?
   - Are labels readable on a phone (40 px at 1080p; instruments and captions included), is anything cut by the frame
     edge, is the hero at least a quarter of the frame, is any frame empty or a placeholder?
   - Next to the reference: is the finish (texture, light, detail, type) at the same level? Say the gap in one line.
   Anchors: 9 = as good as the reference and true to the essence in every frame; 7 = right medium, one or two flaws
   (small type, a second accent); 5 = partly the essence or a generic scene; 3 = a different medium than the essence;
   no frames = no visual score (the style stays provisional; making the clips is the first fix). Name the frame for
   each problem.
4. **Record it** (auto): `vp styles audit <id> --visual <score> --notes "<frame by frame problems, the reference gap>"
   --ref <frame|film|style|outside>[:<id>[:<its score>]] --frames <clip@20%,...>`. This writes
   `templates/styles/<id>/audit.json`; the final score is 0.6 x file + 0.4 x visual and the studio shows it.
5. **Report** to the owner: the file score, the visual score, the final score, the reference and the gap to it, and at
   most 5 changes, biggest gain first, each in plain words (what to change, where). Offer a pick: make the changes now,
   make some (name them), or leave it.
6. Changes that need drawing (a scene, a preview clip, a demo film) go to design-studio as scene requests, never into
   this repo's code. After changes, audit again (file and visual) and show the new score.

## Never
Write drawing code in video-platform (scenes come from design-studio). Copy a creator's words, characters, logos or
music, or name them in a style. Ship a style with TODO left. Lower the visual standard to raise a score. Commit or push.
