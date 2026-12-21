---
name: video-visuals
description: Plan a video's visuals between script and storyboard for any channel: per-beat visual plan, design-system gap check, licensed asset list, style frames for approval, then the storyboard.
---

# Video visuals

Runs after video-script and the draft voice: topic → research → script → voice (draft) → VISUALS → stills → final voice → render → review.

**Voice first.** The Voice step has already seeded `storyboard.json` from `beats.md` (one scene per row, component `Draft`, base-language narration) and spoken it with the free draft voice. Plan on that real timing: `public/voice/<slug>/<base>/manifest.json` has every scene's length and each word's start and end. `vp pace <video>` and `vp stills` already measure the real voice. Replace every `Draft` scene with its component and props. Keep the scene ids, their order and the narration exactly as they are. A narration change goes back to Script, never here: the voice would no longer match. Tie every beat to a `{#marker}` in the narration (not to seconds): the paid final voice speaks at another pace, and markers re-time the picture to it with no edit.
Input: the script with `{#marker}` tokens and its beat sheet (`videos/<slug>/beats.md`, from video-script), the claims sheet and research notes.
Output in `videos/<slug>/visuals/`:
1. `visual-plan.md`: one row per beat.
2. `gaps.md`: what the channel's components lack and where each missing piece gets built.
3. `assets.json`: every external asset with source, licence and attribution.
4. `frames/`: 4-6 style frames for the owner to approve.
5. After approval: `videos/<slug>/storyboard.json`, passing `vp validate` and `vp check`.

## Channel context (do this first)

Find the channel root (folder with `channel.yaml`, here or above; none → ask which channel). Read `channel.yaml` (audience, languages, units, `content`, `factcheck`), then `playbook/visuals.md` if present (channel rules; they override defaults below), then `lessons/script.md` (`confirmed` = rule, `candidate` = note). "Owner" = `content.owner` or the user. See the platform `skills/README.md` for the layout.

The playbook holds the channel's **design frame**: grounds, fonts and roles, accent rule, treatment of real images, any motion standard. Components come from the channel registry (`channel.yaml remotion.registry`), usually built on design-studio `video-core` / `video-math`.

## Style and format (when the video has them)

A video is a **style** (how it looks, moves and sounds: `templates/styles/<id>`) times a **format** (what it does, in what order, at what pace: `templates/formats/<id>`). See the platform's `docs/styles.md`. When the video folder has `style.json` + `style.md` and `format.json` + `format.md` (`vp explainer style <slug> --use <id>` copies them in), read both before the plan. They win over the defaults in this skill where they differ; the channel's playbook still wins over both.

- **Pick a style by content, not by name.** No style yet? `vp explainer style <slug> --suggest` ranks the library for this video (its brief, topic and shots) and proposes guests; `vp styles suggest "<what the video is about>"` works before there is a video, and `vp styles` lists every style by shelf. Offer the top 3 to the owner with the reason the suggester gives.
- **Every beat has an intent.** Add an intent column to the visual plan: establish, focus, reveal, context, cause, compare, count, punchline, breath or section (`src/styles/intents.ts`), taken from the format's section. The style's `camera` answers each intent with one move (push, pull, pan, tilt, drift, locked, whip, crash) and how that move looks in its medium: use that answer, not a move you like. The format's camera budget holds: at least its `minMoves` different moves, at most `maxHits` whips or crashes, one signature shot, never the same move more than `maxRepeat` shots in a row.
- **Transitions and feel come from the style.** Use only the style's own `transitions` (they replace the transition list under §The hand-made layer when the video has a style), its `feel` (easing, top speed) and its `sound`. Plan with its `variation` list so this video differs from the last one in the same style, and read its `pitfalls` before the style frames.
- **Guest scenes.** A moment another style shows better (a zoom from orbit for "where", a chart for numbers, a cutaway for "inside") can borrow that style for one shot: `"style": "<id>"` plus an `"intent"` on the shot, only a style whose `uses` include `scene`. Keep guests rare: at most 3 guest styles, at most 30% of the runtime, each guest run at least 4 s (the format's `guests` may set other caps). Each guest enters and leaves through a `bridges` entry of the base style, never a bare cut. Title styles (openers, chapter cards, end cards) are exempt on the first, last and section shots. `vp explainer check <slug>` reports guest problems.
- **Library scenes before new code.** The video kit's style library has about 145 scenes across its styles. `vp scenes list [style] [--intent <intent>]` is the menu: what each scene fits, its intents, its length and the props it reads. Pick one per beat by the beat's intent and content. A shot uses it with `"library": {"scene": "<style>/<scene>", "props": {...}}` and its own `scene` name for the frames (unique per shot), after `vp scenes setup --kit`. Give every text field the scene reads (title, sub, label, items) this video's real words and checked numbers: a field left out shows the scene's demo words, and `vp explainer check` stops it, as it stops a prop the scene doesn't read or a scene name the kit doesn't have. The line under a library shot should run about the scene's length: the render slows or speeds the scene to fill it (half to 1.5x), and the check flags a line the scene can't fill (split a long line over two shots). Reach for the style's `signatures` the same way, on the content each one fits.

## 1. Visual plan

Columns: scene id (section prefix + 2 digits) · ground (§Grounds below) · narration (first words and markers) · shot type (real object | map | device | globe/space | diagram | data | type | breath) · intent (when the video has a style; its camera answer is the motion) · what the viewer sees (hero object and what changes) · motion (camera + element moves) · beats (one big beat per clause: its `{#marker}` and the gap to the next beat) · component (existing, NEW-CORE, NEW-CHANNEL or NEW-ASSET) · assets (ids) · accent (the one accent element) · sfx (optional).

Shot rules:
- Show the real thing first, then the diagram.
- The hero object is big and cropped, never small in empty space.
- No more than 2 scenes in a row of the same shot type.
- **Visual standard: the platform default (`docs/standard.md` in video-platform; in a channel repo under `node_modules/`, and `vp channel` prints the resolved numbers) plus the channel's additions (`channel.yaml standard.doc`, usually `playbook/visual-standard.md`), which win where they differ.** Read both before planning. In short: nothing frozen > 1.5 s, a big change at least every 2.8 s, one big beat per clause (a change of at least 1% of the screen that shows something new: a card, a counter, a filled shape, a new object or photo); thin lines never carry a beat alone; pull back to the whole picture after a close-up resolves; hard cuts inside a section, transitions only at section changes.
- **Variety (gate: `vp variety`, docs/standard.md §10):** one home ground on half the scenes or more and at most 3 grounds (above), a transition into every section, no component in more than 20% of scenes, never the same component three times in a row, real media in at least 30% of scenes and never more than 6 scenes in a row without it, no media file in more than 2 scenes, a presenter scene in every section, and a declared motion for every beat (below). Autopilot runs the same gate after Visuals and sends the storyboard back with the failures. Plan grounds per section in the visual plan first, then vary within the section.
- **Real media first:** the Media step ran before you. Read `videos/<slug>/media/shots.json` and `media/sheet.png` and build the scenes it covers around its picks: the real object, screen or place is the subject, the diagram explains it beside or after. A screenshot goes in the kit's Browser frame; a cutout sits on any ground with its sticker border; a photo is the scene's subject or one side of a split, never wallpaper under a diagram or chart. Missing a picture you need? `vp media search` / `get` / `capture` / `cutout` and add it to the shot list.
- **Fit pass (gate):** after the storyboard is written, open every image it shows next to its scene's line and layout (the video-media skill's vision check). Record `checks: [{file, score, why}]` on that scene's shot in `media/shots.json` (add a shot when the scene has none). Under 6: find a better one for that scene (2-3 candidates, best placed) or draw the scene instead. A photo reused in another scene needs its own check there. Write one line per scene in the shot's `fit` ("fits" or what you changed).
- **Character (gate):** if the channel has a presenter character (avatar component in the registry), every section has at least one scene with it: introducing a question, reacting to a surprise, pointing at the key object or photo. Never as filler.
- **Motion vocabulary (gate):** every beat names how it moves in `motion.beats` (`[{"at": "@marker", "type": "draw", "what": "wire draws from browser to website"}]`). Types: `draw` (builds a shape, path or connection), `reveal` (uncovers), `enter` (a new object comes in from its side), `travel` (a thing moves A to B), `count` (a number changes), `transform` (one thing becomes another), `highlight` (points at a part), `camera` (moves attention to a named detail, at most once a scene), `swap` (replaces the picture). Pick the one the narration's verb implies. No type above 30% of beats, 5+ types per video. Never a zoom in and out, a pulse, a breathing scale or a colour flip that repeats just to keep the picture moving: it is not a beat, the gates do not count it, and viewers find it irritating.
- **Titles vary:** a top title pill in at most half the scenes. Others: no title (the picture speaks), a big number, a label on the object, or the channel's accent label.
- **Film rules (standard v1.5; `vp film` measures the render against the channel's reference video):**
  - **Sound under everything (gate):** set `music.bed` to one of the channel's beds (`channel.yaml sounds`); it ducks under the voice and fills every pause. Scene `music: "open"` for a held picture with no voice. Never more than `pace.maxVoiceGapS` (2 s) between two spoken words anywhere (gate at Voice): shorten holds, drop scenes with no narration.
  - **Calm, then one clear move:** between beats the frame rests (the ground's slow drift only). The big change lands on its word. No ambient pulsing, breathing, camera cycles or label swaps: they raise the typical motion and make the real changes invisible (`vp film`: calm between changes ≥ 3x).
  - **A running example carries a section:** pick one object or sentence per section and keep it on screen while each line adds one step to it (a numbered step badge plus one keyword), instead of a new picture per line. Cut to a new picture when the idea changes (aim: 7 to 16 new pictures a minute). In a channel with a `Stage` (meaning-driven motion) component, the running example is a Stage run; use it for at most half the scenes and at most 4 in a row, and put the real thing between runs: the hook, the payoff and the ending want a photo, footage, a screenshot or the presenter (`vp variety` checks this).
  - **Two text layers at most per frame:** one heading or keyword, plus labels that belong to the object. No source lines, dates in small print or monospace captions on screen (sources go in the description and the Sources card). Every word readable on a phone: at least 4% of frame height.
  - **One metaphor, used sparingly:** the same icon (a padlock, a chip) in at most a quarter of the scenes; elsewhere show the real thing or the next idea.
  - **Hook and ending (gates `hookMediaS`, `endingNew`):** real media or the presenter within the first 10 s; the last 20 s show something new, not only a callback, and the last picture shows what the last line says. Never a teaser for another video ("Next: ...") or a label the voice does not say.
  - **Screenshots are read, not glanced at:** crop a browser screenshot to the one line or figure the narration quotes and show it large (that line at 4%+ of frame height); a page thumbnail nobody can read is decoration.
- **No decoration that frames nothing:** no moving grey panels or discs behind content to keep the picture "alive". Motion comes from the content (the next beat, a build, a counter). Rendered frames fail on empty tonal panels (`maxEmptyPanel`).
- Give every clause its beat and the word it lands on.
- One accent per scene, in the playbook's design frame.
- The narration must match the picture.
- Quantities show both unit systems on screen where the channel's languages differ in units (`{q:key}`).
- On-screen text ≤ `factcheck.screenWords` and never copies the narration.
- Transitions only from `channel.yaml transitions`; sounds only from `channel.yaml sounds` or licensed files.

### Grounds

A ground is the scene's background (`scene.ground`; unset = `meta.ground`, default `light`). Videos have no light/dark mode: never set `meta.theme`. Names come from `channel.yaml grounds` (the kit's list); a channel playbook may rename or restrict them. The @studio/video-core set and when to use each:

| Ground | Use when |
|---|---|
| `paper` | Main teaching ground: words, cards, diagrams, treated photos and cutouts |
| `ink` | Hooks, tension, space and night scenes, big numbers |
| `blueprint` | Mechanisms, cutaways, measurements, how a part is built |
| `deep` | Electronics, computing, data, "inside the machine" |
| `accent` | At most one or two beats per video: the thesis, the twist, a section title |
| `photo` | The scene fills the frame with treated media (photo, b-roll, map) |
| `light` | Calm explanation on a cool off-white (flatter than paper) |

`dark` is an old name for `ink`: do not write it (`vp validate` warns); the variety gate counts them as one ground.

**One home world (standard v1.5, gate):** pick one home ground for the video (usually `paper`; set `meta.ground`) and keep at least half the scenes on it. Use at most two other grounds, as fields for a section's key moment (the twist on `ink`, one mechanism on `blueprint`), never a new background per section: the reference stays on warm paper the whole time, and a ground per section reads as a template carousel. Variety comes from the pictures (a new object, a cut, a build), not from the background. `photo` scenes count as their own ground.

### Layouts

Scene layouts from @studio/video-core (`layouts/`) when the channel registry exposes them. Each takes a `media` spec (`{src, kind?, treatment?, frame?}`); `vp library --catalogue` prints the current list.

| Layout | Use when |
|---|---|
| `MediaSplit` | Image one side, words the other: most explaining scenes |
| `FullBleed` | The image is the scene, words on a scrim: cold opens, places, scale |
| `PortraitQuote` | A person: cutout portrait and a pull quote |
| `Callouts` | Numbered pins on an image: "what you are looking at" |
| `Compare` | A vs B images and a verdict: then/now, theirs/ours |
| `CardRow` | 2–4 media cards with depth: examples, kinds, steps |
| `PhotoTimeline` | Dated thumbnails along an axis: history |
| `PinBoard` | A map or plan with photo pins: where things are |

More layouts: `Parallax` (2.5D photo: 2–4 layers, far first, nearer ones cutouts; the camera pushes or pans for the whole scene), `MapZoom` (country or city down to the street, with pins), `LineChart` (a trend with one highlighted point), `Pictogram` ("7 in 10" as icons), `Object3D` (a `.glb` model or simple shape on a turntable, for a mechanism a photo cannot show).

### The hand-made layer

These are what make a video read as made by a person. Use several in every video, each at the word that names the thing:

| Piece | Use when |
|---|---|
| `Headline` | Section titles and theses. Words arrive one by one; put `*stars*` round the one phrase that carries the point (accent serif italic) |
| `Annotate` | Point at the exact thing in an image: `circle`, `underline`, `arrow`, `box`, `bracket`, `cross`, `tick`, `scribble`, drawn on at the marker |
| `HandLabel` | A 3–6 word note beside an arrow, in your own words ("this dial did all the work"), never a repeat of the narration |
| `Puppet` | A cutout person or object that slides, drops, flips or swings in. Good for a visual joke or a "these two met" beat |
| `Character` | The presenter, in about 1 scene in 10. Poses: `think` asks the question, `point` and `pointUp` say look here, `explain` walks through it, `hold` presents an object, `wow` for the twist, `oops` for the mistake, `shrug` for a trade-off, `cheer` and `thumbsUp` for the payoff, `wave` to open and close, `idle` otherwise. The face follows the pose (set `expression` to override). One `outfit` per video that fits the topic: `casual`, `lab`, `site`, `workshop`, `space`. `talk: 'voice'` moves the mouth with the narration. A speech bubble (`say`) holds at most 8 words |
| `Grade` | One film look per section: `sepia` or `warm` for history, `cool` for computing, `noir` for a flashback |

Transitions (only those in `channel.yaml transitions`): `dotWipe` chapter change, `iris` into the idea, `lineWipe` topic switch, `pan` next step, `zoomThrough` one level deeper, `whip` "meanwhile", `push` next item, `tear` chapter change on paper. Vary them: not the same transition at every section.

Sound follows the picture (gate: cues in half the scenes, one after every transition): after the storyboard is done run `vp sfx <video>` (lists a cue per transition and entry), then `vp sfx <video> --write` and remove any that crowd the voice.

Use at least 3 different layouts in a video and the full ground rotation. Before handing over, run `vp library <video>`: it lists the grounds, layouts and media the video uses and what it left unused. An unused item needs a reason in your summary (doesn't fit the topic), not habit.

## 2. Gap check

| Class | Where it gets built |
|---|---|
| EXISTS | - |
| NEW-CORE (device, map, globe, chart, motion or camera primitive; anything 2+ channels or videos need) | design-studio `video-core` / `video-math`, issue labelled `from:<channel>/<slug>` |
| NEW-CHANNEL | the channel repo's `remotion/` components, registered in its registry |
| NEW-ASSET (a static line-art icon or wordless diagram the kit lacks) | the channel's `assets/`, drawn with the video-assets skill (`vp asset`), approved on its contact sheet |
| EXTERNAL | `assets.json` |

Icons: list every icon name the plan uses; `npx vp asset missing <slug>` (once a storyboard exists) or the kit's icon names tell you which are NEW-ASSET. Draw them before the style frames so the frames show the real icons.

Rule of two: a NEW-CHANNEL piece moves to video-core when a second video or channel needs it. Size each gap S (<2 h), M (<1 day), L (>1 day); flag any L. Open issues only with the owner's go-ahead; until then list them in `gaps.md`.

## 3. Assets and licences

Allowed: public-domain agency media (NASA, NOAA, USGS; ESA where marked) credited in the description; OpenStreetMap data (ODbL, "© OpenStreetMap contributors" on screen and in the description); Wikimedia Commons CC0 or CC BY only (author + licence in the description); own work.
Banned: brand device look-alikes and logos as subjects; YouTube or TV screenshots; unlicensed stock; AI images of real people or events presented as real. The playbook may tighten this list.

Real images: aim for at least one real image (photo, archive scan, footage, GIF or cutout) per section, more in history and "what it looks like" beats. Find them with `vp media search "<query>"` (NASA, The Met, Commons, Library of Congress, Pexels, Pixabay), take one with `vp media get <n> --as <name>`, which writes the licence record. Use them in the storyboard as `media/<file>` with `Photo` (treatment `mono` default, `duotone` for people and places, `accent` for the section's hero object, `print` for engravings and documents), `Cutout` (objects and portraits as stickers), `Broll` (full-bleed footage, `photo` ground) or `Gif`. Never leave a frame's colour to the image: `treatment: "none"` only when colour is the point.
`vp media check <video>` must pass (exit 0). Exit 3 means a file needs a person (people, logos, share-alike): list it in your summary and do not clear it yourself. `vp media credits <video>` gives the credit lines for the publish pack.

## 4. Style frames (human gate)

Pick 4-6 scenes covering different shot types, every NEW component and the cold open. `vp stills <slug>` and the contact sheet. Do not write the full storyboard until the owner approves. Log notes in `videos/<slug>/feedback.md`, tagged visuals.

## 5. Storyboard

Write `videos/<slug>/storyboard.json` in the platform schema (`vp schema` prints it). Components and props come from the channel registry (`channel.yaml remotion.registry`); props are strict.

Redoing an existing storyboard: edit it in place and keep every other language's `narration`/`text` fields (hi, te…) as they are; never rewrite the file with the base language only. Localize re-adapts the scenes whose base text changed.

```json
{
  "version": 1,
  "meta": {"slug": "how-x-works", "title": {"en": "..."}, "ground": "paper", "langs": ["en"]},
  "scenes": [
    {"id": "cold-01", "section": "cold_open", "component": "Title",
     "narration": {"en": "The {#peak}summit stands {q:height} above the sea."},
     "props": {"title": "$text.big", "at": "@peak"},
     "text": {"big": {"en": "{q:height}"}},
     "sfx": [{"sound": "tick", "at": "@peak"}]}
  ],
  "quantities": {"height": {"value": 8849, "unit": "m", "source": "everest-height"}}
}
```

- Scene ids, sections, markers and quantities come from the beat sheet. `meta.ground` (optional) is the ground of scenes without their own; pick grounds per section in the visual plan, the owner approves them at the style frames.
- Props named `at` or ending in `At` take `"@marker"`, `"@marker+0.4"`, seconds or `"end-0.5"`. Scene length follows the voice; `duration: {padAfter: 1}` for a beat, `{fixed: n}` for a silent scene.
- Every on-screen word goes in `text` as `"$text.key"`, never typed into props; units via `{q:key}`.
- `sfx`, `music`, `motion.transition` as needed. Leave other languages to video-localize. Voices come from `channel.yaml voices`.
- `ground` on every scene that leaves `meta.ground`; `motion.transition` on the last scene of each section.
- Then `vp validate`, `vp variety` (must pass), `vp media check` (must pass), `vp library` (report), `vp check`, `vp stills`, and check the contact sheet against the plan; fix overlaps before handing over.

## Meaning-driven motion (cast and acts)

For mechanism and explanation scenes (the picture has to act out the line: a lock breaks, a key grows, a packet travels), use the channel's stage component with `acts` instead of label pills that swap on a timer. Cast the story's objects once in `storyboard.cast` (real images from `media/shots.json` picks as `photo`/`cutout`), then give each scene `acts` tied to a spoken word or `{#marker}`: one focus at a time, objects that persist and change state across scenes (`place`, `exit`), at most one short hand note per moment, and a plain-words `what` on every act. Read `meaning.md` in this skill folder for the meanings, actor kinds, cue syntax, a worked example and the self-check.

## Checklist (pass/fail)

1. Every sentence is covered.
2. Real thing before diagram.
3. `vp pace` passes (no scene goes longer than the standard's limit without a new visual beat; it is the check the studio runs on the storyboard as soon as this step ends, so run it before you finish). `vp variety` passes (grounds per section, runs ≤ 3, 4+ grounds, transitions into sections, layout share ≤ 20%, media in ≥ 20% of scenes, ≤ 6 scenes without media); `vp media check` passes; `vp library` shows 3+ layouts. ≤2 same shot types in a row; one big beat per clause. After render: the visual standard check `vp render` prints passes (platform defaults frozen ≤ 1.5 s, gap ≤ 2.8 s, solid 8–15%, centre 45–55%, merged with `channel.yaml standard` overrides). A final render that fails it stops.
4. One accent per scene; design frame followed; real assets treated per playbook.
5. Gaps classed and sized.
6. Assets licensed and attributed; nothing banned.
7. Units per channel on screen; narration names nothing the picture doesn't show.
8. Frames approved by the owner.
9. Storyboard validates; `vp check` clean; contact sheet checked. After the render: `vp qa` clean (frozen frames, beat gaps, camera motion), `vp watch <video> --scenes <ids>` on any scene whose motion you doubt, and the studio's blind checks (`vp watch-gate`, `vp audit`) read, not skipped.
10. With a style: every beat has an intent and the style's move for it; camera budget, guest caps and bridges hold (`vp explainer check`); library scenes carry the video's own words and numbers.
