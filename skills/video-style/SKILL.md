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
- **Proof**: `preview` (a 5 s loop and a poster in the folder), a clip per library scene in `previews/`, and a
  **rendered** 30-60 s demo film (`demo/<id>.mp4`) whose shot list in style.md `## Demo film` gives every shot a time
  and spends every signature by name. A signature counts as shown only by a clip named after it or by the rendered
  film, on a timed shot line that also names the library scene it plays (`- 5-11 s: radar-find (sweep-reveal): ...`);
  a signature named only in prose ("still to film") proves nothing. A shot list with nothing rendered is a plan and
  earns a quarter of the credit.
- **Hero subject**: the real object, person or place the demo film (and a video) centres on. Never a placeholder box:
  a placeholder caps the look review's hero score.
- **Depth** (precise enough to direct from): camera answers with a number or limit and what the move expresses
  ("a 3 s push until the town fills a third of the frame, so the eye lands on one stop"), signatures as timed recipes
  (first, next, last, with seconds or the word each step lands on), pitfalls as "failure: fix", 3+ numbers in the
  motion notes, sound that says what lands on what plus a mix rule (music N dB under the voice, where the silence
  goes), text sizes per role in px, a role in "The look" for every colour, and what the style is not.
- **The look review**: style.json `review`, Claude's per-area look score (AUDIT). It is 70% of the score.
- **Status**: style.json `status`. `draft` until the demo film is rendered, its shot list spends every signature, no
  TODO is left and a current look review is **8 or more**; then `ready`. `vp styles audit <id> --review` sets it. The
  auditor says `draft` whenever the bar is not met, whatever the file says.
- **style.md** sections (the scaffold writes them): Essence and what it is not, Order, The look (finish, a role per
  colour, text sizes per role, the hero), Motion (numbers), Camera (framing, transitions), Sound (sync, mix, silence),
  Library scenes, Demo film (hero and timed shot list), As a guest scene (when it can be one), Hard rules, Pitfalls.
- **The visual standard** in Hard rules: labels at least 40 px (credits may be smaller), meaningful lines 8-12 px (never
  under 6, hairlines included; only texture is exempt), the hero at least a quarter of the frame, one accent with one
  meaning, nothing off screen, camera moves continuous at an even rate (zooms at a log rate), a lock-on or key reading
  held at least 1.5 s, no move faster than `feel.maxSpeed`.
- **Licence**: only our own words and code. No outside style library's name, no film, artist, studio, creator or
  channel names, no "in the style of", no adapted-code headers (the credits file is gone: styles hold only our own
  writing and code). Imagery and data rules (public domain or CC BY with credit) go in style.md where they apply.

## MAKE: a new style (stop after each "you pick": offer 3 options, recommend one)
A new style is born at the bar, not raised to it later: every part is written deep from the first draft (a number, a
role, a time), and it ships only when a finished-looking film proves it.
1. **Gallery first** (auto). `vp styles` and `vp styles suggest "<what the owner wants it for>"`. If a style already
   does it, say so and offer to improve that one (AUDIT) instead. Near-duplicates cost the library more than they add.
   An outside style plugin, if installed on the owner's computer, may be read for ideas and used for the owner's own
   films. Its docs are non-commercial: never copy its text, names or code into the platform or a channel, never name
   it, and never ship it.
2. **Essence and what it is not** (you pick). 3 one-sentence essences, each a different picture and medium, from the
   owner's words, a reference they describe, or a mix of two of our styles. With each: the 3-5 traits that make one
   frame read as it, and the 2 nearest looks it must never turn into.
3. **Render mode** (you pick, often 1-2 real options): code, images or hybrid, with the reason (people? textures?).
4. **Scaffold** (auto): `vp styles new <id>` (`--like <id>` when it grows from one of ours; `--from-study <dir>` from
   FROM A VIDEO). It writes `status: draft` and a style.md whose every section asks for its deep part as a TODO. Fill
   them as the picks land; `vp styles audit <id>` shows what is left, biggest gain first.
5. **Look, colour and type** (you pick). 3 palettes, each colour with its role (ground, ink, what a second hue marks)
   and one accent with one meaning, shown as swatches with a label at 40 px; the finish (the medium's material and
   light); text sizes per role at 1080p (the big reading, labels, captions; reading text 40 px or more); fonts for
   latin, devanagari and telugu.
6. **Hero subject** (you pick). The real object, person or place the demo film centres on: 3 candidates the essence
   shows at its best. Never a box or silhouette standing in.
7. **Camera grammar and motion** (you pick). 3 grammars as a table: intent, move, what the move expresses, and a
   number or limit ("a 3 s push until the town fills a third of the frame, so the eye lands on one stop"). Then the
   feel with numbers: maxSpeed, hold, zoom, minLine, how fast moves run, the longest still, how long a settle takes.
   Framing rules and the medium's own transitions (never a default fade). Check against the rules above first.
8. **Uses and bridges** (you pick). Where it is used, and 2 bridges (in and out) when it can be a guest.
9. **Signatures as timed recipes** (you pick). 3 sets of 2-4 signatures with `fits`. Each `how` is a recipe in steps
   with seconds or the word each step lands on ("0-1 s the town draws on; the seal lands on the name as it is said;
   hold 2 s; pull back 2x over 3 s"). Each is also a scene request for design-studio in "Library scenes".
10. **Sound** (you pick): the palette, the sync points (what lands on what), the mix rule (music N dB under the voice,
    about -14 LUFS) and the silence rule (how long, before which hit, what may sound in it).
11. **Variation and pitfalls** (auto, then show): at least 4 variations; at least 3 pitfalls written "failure: fix".
12. **Family, bestFor, needs** (auto, then show): the shelf, 2+ bestFor lines, 2-5 needs. Run `vp styles suggest` with
    2 topics it should win and 1 it should not, and check the ranking.
13. **Demo film shot list** (you pick). 3 outlines of a 30-60 s film on the hero that spends every signature in order:
    a table with time, shot, camera (move and speed) and the signature it spends, in style.md `## Demo film`.
14. **Build the proof** (auto, design-studio): the library scenes (`previews/<scene>.mp4`), the 5 s preview and
    poster, and the demo film rendered from the shot list to `demo/<id>.mp4`. Drawing happens in design-studio, never
    here. Look at the frames before showing them.
15. **Look review** (auto): AUDIT below on the demo film's frames, next to the reference. Record it with
    `vp styles audit <id> --review ...`: at 8 or more, with the film built and no TODO, the style becomes `ready`;
    otherwise it stays `draft`. Fix the biggest gains and review again until it is ready, or tell the owner why not.
16. **Done** only when the film is built and the review is recorded: `npm test` green, `vp styles audit <id>` shows
    the status, and the owner hears the score, the status and which files changed.

## FROM A VIDEO: learn a style from an example video
The owner gives a link or a file, or names a study the channel already has (`style/<id>/` from `vp style add`).
The study measures the same deep parts MAKE asks for, so it fills the scaffold section by section.
1. **The study** (auto). If there is none, run `vp style add <link|file> [--id <name>]` in the channel (it downloads at
   most 720p, makes contact sheets, a transcript, the pace and the deep measures, writes `style/<id>/style.md`, and
   deletes the video). For a local file the owner already has, `vp style measure <file> [--id <name>]` writes the deep
   measures alone (no download, no Claude).
2. **Read all of it** (auto). Every contact sheet (`sheet-*.jpg`), every reference frame (`frames/*.jpg`), the
   transcript, `source.json` and `measure.md` / `measure.json`:
   - shots: median, p25, p75 and longest shot, cuts a minute;
   - camera: share of time per move, each move found with its time and speed (frame widths a second), holds;
   - look: the palette with a guessed role per colour (ground, ink, accent, second), text line heights in px at 1080p
     (macOS) and how many are under 40 px;
   - sound: loudness (LUFS) and range, onsets and hard hits a minute, cuts on an onset (and on the beat when
     `vp beats setup` was run once), silences and the ones right before a hit;
   - candidate signatures: up to 4 moments written as timed recipes from those numbers.
   The numbers are estimates: a moving subject on a still frame can read as a small pan, a crossfaded dive as no move.
   Check each against the frames and say where they disagree.
3. **Scaffold** (auto): `vp styles new <id> --from-study <channel>/style/<study-id>`. It sets the palette from the
   measured roles, maxSpeed and hold from the measured speeds and holds, and puts each measure under the scaffold
   section it fills (Essence, The look, Motion, Camera, Sound, Library scenes, Demo film), marked TODO.
4. **Fill every section from what the video actually does** (auto, then show as one pick with 3 readings when the
   frames allow more than one): camera per intent (find a moment for each on the sheets; say which), signatures from
   the candidates (keep the timing, rename in our words), the colour roles and the one accent, text sizes per role
   (raised to 40 px or more where theirs are smaller), motion numbers, sound sync, mix and silence, the typography
   class (name our own fonts, never theirs). Delete each "Study" line once used.
5. **Borrow techniques, never identity.** No characters, mascots, logos, names, catchphrases, intros, music or exact
   layouts that belong to the creator. Write every sentence in our own words; never name the creator, the channel or
   the video in the style files. Where the frames are unclear, say so in the pick instead of guessing.
6. Then MAKE steps 6 and 8-16 (hero, bridges, signatures as scene requests, sound, gallery, demo film, proof, look
   review against the study's reference frames, done).

## AUDIT: score a style and list the changes
The overall score is **70% the look** (do the frames look like a finished video in this style?) and **30% the files**
(is the spec deep enough to direct from?). Complete files lift the look by 1 point at most; a style nobody has reviewed
scores 6 at most; a style with TODO left scores 6 at most.
1. **The file audit** (auto): `vp styles audit <id>` (or `--all` for the library table of look, files, overall and
   status; `--json` for the details; `--gate 8` exits 1 and lists every style under 8 or due a re-review, for loops). Files score 0-10 from eight weighted categories: completeness 15, camera and feel 10,
   visual standard 10, proof 15, depth 25, distinctness 5, discoverability 10, licence 10. Structure alone (every field
   there) lands near 7; the rest is **depth** (camera answers with a number or limit and what the move expresses,
   signatures as timed recipes, pitfalls as "failure: fix", numbers in the motion notes, sound sync and a mix rule,
   text sizes per role, a role for every colour, what the style is not) and **proof** (every signature shown by a clip
   or by the rendered demo film, and the demo film check: rendered, a timed shot list that spends every signature,
   30-60 s, a real hero). Hairlines count as lines (6 px or more). Sizes quoted in a pitfall's failure clause and in
   the look review's notes are not read as sizes the style sets. Each finding says what to change and its **gain**
   (how much the overall rises when that fix alone is done); the list is ordered by gain, prerequisites first.
   The status line says `ready` or `draft` and why (no review, look under 8, stale review, no film built, TODO left).
2. **Pick the reference** (auto, say which), first that exists: a channel's example-video study of this look (its
   `vp style add` contact sheets and `frames/`); the frame or film the style was learned from (FROM A VIDEO); the closest library
   style (`nearest` in the audit). When the owner has a reference library installed for their own use, its twin style's
   poster and style frame may be read and compared, never copied (words, names, code) into the repo, and recorded only
   as `outside`; keep notes on it outside the repo. Only with no reference at all, score against the essence.
3. **Contact sheet** (auto): 3 frames from each library scene at 20%, 50% and 85% of its length, rendered from the
   CURRENT kit (the clips in previews/ can be older than the kit), the poster, and 6 frames of the demo film when it
   is built (it is the best evidence: a film, not a loop):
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
   - **Faults that cap an area** (learned in the 21 Dec loop; check each before scoring, name the frame):
     | Fault | Caps | Fix (scene request) |
     |---|---|---|
     | Labels collide as the camera or object moves (one hides another at some frame) | type 7 | labels lift or stack by their overlap, smoothly |
     | Readouts, HUD, ruler or attribution under 40 px | type 7 | 40 px and up, stroked on busy ground |
     | A caption timed by the clock, so a frame (often the poster) shows a thing with no name | composition 7.5 | tie the caption to what is on screen (the camera's position), not to time |
     | Figures snap between key poses and then freeze | motion 8 | follow-through after each hit (head lags, arms swing past) and breathing in holds |
     | Light with no colour where the story names a source (a lamp, a sunset, a street light) | colour 7.5 | warm where the light lands, cool in the dark, flicker with the flame |
     | A map, chart or wall with no subject doing anything | hero 6 | a drawn subject doing the action (a train on the line, a passer-by under the signs) |
     | The last zoom step lands on noise or a drawn stand-in for a real place | hero 7, composition 6.5 | land on real imagery of the place |
     | Flat vector fills in a print look | finish 6 | a fixed paper tooth (static seed, so it never boils) and a faint fibre |
     | Nothing moves after the reveal or once the poster sets | motion 6.5 | a move that carries the find: push in on it, a pulse along the grid |
   - Judge each frame as a frame: a 5 s library scene is not marked down for being shorter than a film, but it is
     marked down for showing less in each frame. The look score is your overall judgement, not an average; 3-4 is a
     demo, 5 clean but placeholder, 7 convincing but missing a layer, 9 as good as the reference. Name the frame for
     each problem.
5. **Record it** (auto): `vp styles audit <id> --review <score> --areas finish=N,hero=N,composition=N,type=N,colour=N,motion=N
   --against reference|essence --ref "<what it was, in plain words, or outside>" --note "<frame: fix>"` (at most 3
   notes). It writes style.json `review` {score, areas, against, reference, at, notes} and `status` (ready at 8 or
   more with the film built and no TODO, else draft), and prints the new audit. Never commit the reference itself or
   name whose it is.
   **Re-review** when the audit says so: a review older than the latest change to the frames (previews, demo film,
   poster, kit; from git) scores frames that are gone, and a style with a stale review is never ready.
6. **Report** to the owner: the overall score, the status, the look and file scores, the reference and the gap to it,
   and at most 5 changes, biggest gain first (the audit's order and numbers) ("Finished look" fixes lead when the look loses most), each in plain words (what to
   change, where). Offer a pick: make the changes now, make some (name them), or leave it.
7. Changes that need drawing (a scene, a preview clip, a demo film) go to design-studio as scene requests, never into
   this repo's code. After changes, audit again (look and files) and show the new score.
   Before a scene change merges, run design-studio's scene lint on it (`npm run lint:scenes <style>` in
   packages/video; cut, overlapping and under-40 px text), then with `--stress latin` and `--stress telugu`, and
   regenerate `src/styles/scene-fit-data.ts` (`node scripts/scene-fit.mjs <design-studio>/packages/video/out/lint`):
   the shot check uses it to stop a title too long for its scene.
   A new scene that takes `images` or `hero` gets an entry in `src/styles/scene-media.ts` in the same change (what
   to fetch, `required` when it shows a placeholder without them), so the Media step fetches them for every video.
   Render new preview clips from design-studio's merged main, never from a branch or an older checkout, or the gallery
   shows code that is not live. A re-review never lowers the recorded score while the frames only gained: raise the
   areas that improved, keep the rest, and say in the note which fault from the table was fixed.
8. When a round teaches something the next video's planner should know (which scenes take a photo, a title limit, what
   kind of motion raised a score), add it to the platform's `lessons/styles.md` in the same change, as that file's
   "Adding a lesson" says. The planner reads it before every style pick.

## Never
Write drawing code in video-platform (scenes come from design-studio). Copy a creator's words, characters, logos or
music, or name them in a style. Ship a style with TODO left, or call it ready without a rendered demo film and a
current look review of 8 or more. Lower the visual standard to raise a score. Commit or push.
