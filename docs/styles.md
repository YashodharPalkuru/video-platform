# Styles and formats

Every video is a **style** times a **format**, plus the channel and the story.

| Layer | Says | Lives in |
|---|---|---|
| Style | How it looks, moves and sounds | `templates/styles/<id>/style.json` + `style.md` (+ `kit/`, `project/` for code-drawn styles) |
| Format | What the video does, in what order, at what pace | `templates/formats/<id>/format.json` + `format.md` |
| Channel | Brand, voice, language, fonts | the channel repo |
| Story | This video's script and shots | `videos/<slug>/` |

A style never holds a story, sections or pacing. A format never holds a colour, font or character.

## Formats
| Format | The story |
|---|---|
| `explainer` | One question, answered step by step |
| `what-went-wrong` | A real failure, worked as a case: event, clues, wrong suspect, cause |
| `build-it-up` | The simplest version fails, one part is added, repeat until it is the real thing |
| `real-reason` | A tall Short: the line everybody learnt by heart, and what it really means |

A format's `aspect` sets the frame: `9:16` makes a tall video. `shots.json` then needs `"size": [1080, 1920]` (the check
says so), library scenes get that size (Night Glow lays itself out for it; most other styles are drawn for a wide frame
only), the words being said are drawn on the picture (`"captions": false` turns that off), and there is no end card.

A new format is one folder: `templates/formats/<id>/` with `format.json` and `format.md`. Nothing else lists it. It has to
differ from the others in its story, not its look: `test/styles.test.ts` fails when two formats run the same way
(`formatLikeness` in `src/styles/spec.ts`, 0.6 at most). Test for a new idea: when the script would not change, it is a
style, not a format.

### What a video starts with

A video always starts with a full set of choices, so nobody has to be asked. For each line below, the first one that says
something wins (`layered` in `src/templates/defaults.ts`):

1. the owner's change for this video (the library that opens after the topic, its Set-up panel, or `vp explainer template <slug> --set style=<id>`)
2. its template (`templates/<id>/template.md` in the workspace; the platform ships some in `templates/videos/<id>/`)
3. the channel (Settings › Video defaults: `explainer.style`, `explainer.voice` and `explainer.defaults` in channel.yaml)
4. the platform (`PLATFORM_DEFAULTS`)

| Line | Picks from | Nobody says anything |
|---|---|---|
| `format`, `style`, `host`, `plan` (where the host sits) | The library entry's id | Explainer, Comic book, voice only |
| `guests` | Style ids, or `all` | Every style may be a guest |
| `voice` | A voice's id, then its name | Asked: it costs money |
| `music` | One line on the mood, or `none` | A track that fits (the lead finds it) |

- A video keeps its own copy, `videos/<slug>/template.md`, also when it follows no template. A change for one video lands
  there and never in the template or the channel. Another template keeps the lines the owner chose.
- `picks.json` says who decided: `"by": "template:<id>"`, `"channel"` or `"platform"`; no `by` = the owner.
- A template in prose only, without a header, decides nothing: the lead reads it and asks.
- `vp explainer fit <slug>` suggests what fits the story (`fit.json`). It only suggests.
- Paid work (the voice, a new music track) still waits for the owner's click.
- A new kind of choice is one entry in `CHOICES` (`src/templates/choices.ts`).

## Shot intents
A format says what each shot is for; a style says how its medium shows that. The shared words are in
`src/styles/intents.ts`:

- Intents: establish, focus, reveal, context, cause, compare, count, punchline, breath, section.
- Moves: push, pull, pan, tilt, drift, locked, whip, crash (whip and crash are hits; a format caps them).

Every style answers every intent in `style.json` `camera` (a move plus how it looks in that medium), so one shot list
renders in any style.

## Fields
The schemas are `Style` and `Format` in `src/styles/spec.ts`. Highlights:

- Style: `render` (scenes = drawn as code, painted = generated images moved by the camera, hybrid), `essence` (the one
  line that never changes), `camera`, `feel` (easing, top speed), `transitions` (the medium's own), `sound`,
  `variation` (at least 4 things that change from video to video), `pitfalls`.
- Format: `sections` (share of length + intents), `pace`, `camera` budget (min different moves, max hits, signature
  shot, max repeats), `text` reading rules (chars / cps + hold, subtitle minimum, title hold), `required`, `audit`.
- Style `feel` also takes optional `hold` (seconds a key reading stays readable, default 1.5), `zoom` (`log-even` for
  dives across scales, `eased`) and `minLine` (thinnest meaningful line, px at 1080p, default 6).

## Commands
- `vp explainer style <slug> [--use <id>] [--update]`: list styles, or pick one. Picking copies style.json + style.md
  into the video, sets the explainer format when the video has none, and for a code-drawn style copies its kit into
  the channel's scenes project (`src/styles/<id>`; channels set up earlier keep `src/formats/<id>`).
- `vp explainer format <slug> [--use <id>]`: list formats, or pick one. `--use comic` (a style id) still works and
  picks the style, for the studio's existing pick card.

## Making and auditing a style
The `video-style` skill (`skills/video-style/SKILL.md`) makes and audits styles, with the owner picking at each taste step.
It runs in three modes:

- **Make**: from the owner's words, a reference, or a mix of two styles. It checks the gallery and the suggester first so
  the new style does not repeat an old one. A new style is written deep from the first draft: essence and what it is
  not → render mode → scaffold → look, colour roles and text sizes → hero subject → camera (what each move expresses,
  with a number) and motion numbers → uses and bridges → signatures as timed recipes → sound (sync, mix, silence) →
  variation and pitfalls ("failure: fix") → family, bestFor and needs → demo film shot list → proof built by
  design-studio (scenes, preview, the demo film) → look review. It is done only when the demo film is built and the
  review is recorded: 8 or more makes it `ready`, anything less leaves it `draft`.
- **From a video**: starts from a channel's example-video study (`vp style add`, in `style/<id>/`). The study measures
  the same deep parts the maker asks for (below), and `vp styles new --from-study` places each under its section. It
  borrows techniques, never identity.
- **Audit**: the look review plus the file audit below. The look is 70% of the score: Claude scores frames from the
  current kit by eye per area (finish, hero, composition, type, colour, motion), next to a reference first (the
  channel's example-video study, else the frame or film the style was learned from, else the closest library style),
  and records it in style.json `review` with `vp styles audit <id> --review`. Complete files lift the look by 1 point
  at most, and a style nobody has reviewed scores 6 at most, so a full spec never reads as a finished look.

Commands:
- `vp styles new <id> [--from-study <channel>/style/<study-id>] [--like <id>]` scaffolds `templates/styles/<id>/`
  (`src/styles/scaffold.ts`). The `style.json` parses, with `status: draft` and TODO markers that ask for the deep
  version (camera answers with what the move expresses and a number, signatures as timed recipes, pitfalls as
  "failure: fix", sound sync, mix and silence). The `style.md` sections: Essence and what it is not, Order, The look
  (finish, a role per colour, text sizes per role, the hero subject), Motion (numbers), Camera, Sound, Library scenes,
  Demo film (30-60 s, hero, timed shot list with a row per signature), As a guest scene, Hard rules, Pitfalls.
  `--from-study` reads the study's `measure.json` and puts each measure under the section it fills, sets the palette
  from the measured roles and maxSpeed and hold from the measured speeds; it also copies the study's length, words a
  minute, pace and the colours of each contact sheet. `--like` starts from an existing style's grammar, with every
  sentence marked for rewriting. The command refuses an id that exists or is an old alias.
- `vp style measure <file> [--id name]` (in a channel; also part of `vp style add`) measures an example video on this
  computer with ffmpeg and Python (`cli/style_measure.py`, `cli/style-measure.ts`): shot lengths, camera moves with
  speeds in frame widths a second, holds, the palette with a role per colour, text line heights in px at 1080p (macOS
  Vision), loudness, onsets, hits and silences, cuts on an onset (and on the beat when `vp beats setup` was run), up to
  4 candidate signatures as timed recipes, and reference frames for the look review. It writes `measure.json`,
  `measure.md` and `frames/` in `style/<id>/`, and never downloads anything.
- `vp styles audit [<id> | --all] [--json] [--gate <0-10>]` runs `src/styles/audit.ts` (browser-safe). `--all` prints
  a table: look, files, overall, status and the first fix with its gain. `--gate N` (default 8) exits 1 and lists every
  style under N or due a re-review, with its next fix: the check a style loop runs until it passes.
- `vp styles audit <id> --review <0-10> --areas finish=N,hero=N,composition=N,type=N,colour=N,motion=N --against
  reference|essence [--ref "<what it was, in plain words>"] [--note "<frame: fix>"]...` records the look review in
  style.json `review` {score, areas, against, reference, at, notes (at most 3)} and prints the new audit. An outside
  reference is recorded only as `outside`. It also sets `status`: `ready` at 8 or more with the demo film built and no
  TODO, else `draft`.

**Overall = 0.7 x look + 0.3 x files**, and at most look + 1 (complete files never carry a weak look). No review: 6 at
most. TODO left: 6 at most.

- **Fix order**: every fix carries its gain, the overall score it adds when done alone; the list runs biggest gain
  first, with prerequisites (record the look review, re-review) on top. Under the 6 cap of an unreviewed style no file
  fix moves the score, and the list says so.
- **Re-review**: a look review older than the latest change to the frames (previews/, demo/, film/, kit/, the poster;
  the last commit that touched them, or the file time of an uncommitted change) is flagged; the style cannot be ready
  and fails the gate until it is scored again.
- **Status**: `ready` only with a current look review of 8 or more, a rendered demo film whose shot list spends every
  signature, and no TODO. Otherwise `draft`, and the audit says why, whatever style.json claims.

The **files** score is 0-10 from eight weighted categories, and each finding says what to change:

| Category | Weight | Checks |
|---|---|---|
| Completeness | 15 | fonts for 3 scripts, palette of 4+, variation of 4+, 2-4 signatures with `fits`, bridges for a guest, 2+ transitions, 3+ pitfalls, ambience, style.md sections, no TODO |
| Camera and feel | 10 | all 10 intents, 4+ different moves, hits only on punchline, section or reveal (2 at most), still count and compare, quiet breath, `feel.hold` and notes on speed |
| Visual standard | 10 | no label or text size under 40 px (credits exempt; sizes quoted in a pitfall's failure clause or the review notes are not the style's), meaningful lines 6 px or more (8-12 best; hairlines count, only texture is exempt), one accent with one meaning (a palette key `accent`, or a colour-role line in style.md that calls a palette colour the accent), maxSpeed 0.05-0.3, nothing off screen, even camera rate (`feel.zoom`), holds of 1.5 s or more (a cap like "nothing holds still more than 1 s" is not a hold) |
| Proof | 15 | preview clip and poster on disk, a library link, a clip for each library scene, every signature shown by a clip (ids share a word) or by the rendered demo film; the demo film check: rendered under `demo/`, a shot list with times in `## Demo film`, every signature spent, 30-60 s, a real hero. A written shot list with nothing rendered earns a quarter of the credit |
| Depth | 25 | camera answers that give a number or limit ("a third in from the edge", "3 s") and say what the move expresses ("which tells the viewer", "gives the object weight"); signatures as timed recipes (first, next, last, with seconds or the word they land on); pitfalls written "failure: fix"; 3+ numbers in the motion notes; sound that says what lands on what ("on every ring lock") and a mix rule; text sizes per role; a role in "The look" for every colour; what the style is not |
| Distinctness | 5 | needs, bestFor and essence words against the nearest style; near-duplicates are named |
| Discoverability | 10 | family, 2+ bestFor lines, 2-5 needs, a summary that starts with what it is for |
| Licence hygiene | 10 | no outside style library, film, artist or creator names, no "in the style of", no adapted-code headers |

Structure alone (every field there, every rule kept, clips on disk) lands near 7 on files; the rest needs depth and
proof. The weights were calibrated on one style against an outside reference spec of the same look (the reference
lands near 9, ours where a director would put it; notes kept outside the repo).

Studio › Styles shows the overall score as a chip on each card (look and files in its tooltip), and the fix list on
the style's page, "Finished look" first (`GET /api/styles` has `audit: {score, look, files, top}`;
`GET /api/styles/<id>` has the full `audit`).

## Guest scenes
A video has one base style (style.json). Any shot can borrow another style for that scene only: `"style": "<id>"` in
shots.json, with an `"intent"` so the guest's camera grammar picks the move.

- A style says where it can be used (`uses`: video, scene, title), how it enters and leaves another style's video
  (`bridges`), and its ready-made moments (`signatures`, each with the content it fits).
- The format advises on guests (`guests`): at most 3 guest styles, at most 30% of the runtime, each guest run at least 4 s.
  Going past it is the owner's choice: `check` prints it as advice, not as a problem. A library scene of another style
  counts as a guest even when the shot has no `"style"`.
  Title styles (openers, chapter cards, end cards) are exempt on the first, last and section shots.
- `vp explainer check <slug>` reports guest problems (unknown style, not made for scenes, no bridge) and advice once shots.json has guests.

## Who picks the style
| Where | What it sets | Kept in |
|---|---|---|
| Channel settings › Style | The main style new videos start in, and the guests single shots may borrow (none ticked = any) | channel.yaml `explainer.style: {main, guests}` |
| New video › Style | This video's style: the channel's, another one, or "Suggest some for me" (the lead offers a pick). With a template, the template's look unless one is picked | the video's `style.json` |
| Shots step › Styles, shot by shot | One shot's style. Saving writes `style` in shots.json and asks the lead to rework only those shots; the words stay | `shots.json` |

The nearest pick wins: shot, video, series or template, channel, suggester. `--suggest` offers only the channel's guests
when it has any, and `check` prints a guest from outside the list as advice. Server: `GET` and `POST
/api/channels/<ch>/videos/<slug>/shot-styles` (`{changes: {"<shot>": "<style>" | null}, check?: true}`; `check` saves nothing).

## Library scenes

The video kit (design-studio `packages/video/src/video-core/styles`, published as `@studio/video-core/styles` from 0.11.0) draws the style library (about 145 scenes across 31 styles in 0.22; `vp scenes list` prints them). From 0.12.0 every library scene carries its style's finish (grain, paper, light, glow, a slow camera drift) and takes `props.hero`, a real or generated picture of the shot's object that the scene grades to the style (thermal, hologram, blueprint...). From 0.19 some scenes also take `props.images`, several pictures in an order the scene's file header names (Manga Action's six moments of one character, History Comic's puppet bodies and arm pieces, Archive Desk's scans, Heat Vision's compare cards), and a picture can carry the style's one spot colour (Manga's red ball) through the grade. A shot uses one with `library`:

```json
{"id": "s04", "line": "...", "intent": "count", "style": "chart-story", "scene": "s04-bars",
 "library": {"scene": "chart-story/bar-build", "props": {"title": "Chips shipped", "items": ["2022", "2023", "2024"], "values": [34, 58, 97], "label": "millions"}}}
```

`vp scenes setup --kit` adds `src/library.tsx` (one composition, `StyleScene`) to the channel's scenes project and copies the kit fonts into `public/`. `vp explainer scenes` renders a library shot through `StyleScene` with its `props`, into `scenes/<scene>/` like any other scene. `scene` names the frames folder, so give each shot its own. The scene ids, what each one fits, its intents and its length are in the kit's `SCENE_CATALOG`; the platform keeps a copy with the props each scene reads (`src/styles/scene-contract-data.ts`, made by `node scripts/scene-contract.mjs <design-studio>/packages/video/src/video-core/styles`; re-run it with each kit release). From it:

- `vp scenes list [style] [--intent <i>]` is the planner's menu.
- `vp explainer check` stops a library shot that names a scene the kit doesn't have, leaves out a text field the scene reads (it would show the demo words, such as a drone called AERO 4), sets its own words but leaves out `values` on a scene that counts numbers (the demo readings would sit under a real title), or passes a prop the scene ignores; with timings, it flags a line the scene can't fill.
- `vp explainer scenes` plays each library scene at the pace that fills its line (scene length over line length, kept between 0.5 and 1.5) unless the shot sets `props.pace`, so a 9 s line under a 5 s scene no longer ends on a still frame for 4 s.
- A shot's own photos go in `props.images` / `props.hero` as `media/<file>` (what `vp media get` saved). `vp scenes setup --kit` and `vp explainer scenes` link the channel's media folder (`<remotion.publicDir>/<media.dir>`) into the scenes project's `public/`, and the kit (0.22.12+) draws a plain path through `staticFile`; URLs pass through.
- Before the voice (paid, the owner's call), `vp explainer times <slug> --estimate` times each shot from its word count (2.6 words/s, at least 4 s) so the check's length rules and `vp explainer scenes` run for a dry run or a preview; the voice replaces the estimates.

## Styles gallery and suggester
Each style says what it is for, so people and Claude can pick one by content rather than by name:

- `family`: the gallery shelf (titles, where, numbers, machine, scale, history, screens, worlds, characters, painted,
  comic). `bestFor`: plain words ("how a machine works inside"). `needs`: tags from `NEEDS` in `src/styles/intents.ts`.
- `preview`: `{"video": "preview.mp4", "poster": "poster.jpg"}`, files inside the style's folder: a 5 s loop and a still.

The suggester (`src/styles/suggest.ts`, browser-safe) finds needs in plain English with a small keyword table per need
(`NEED_WORDS`; Hindi or Telugu lines fall back to the English topic), ranks the styles made for a whole video by the
needs and `bestFor` words they share with the topic and shot lines, and proposes guest styles for single shots whose
need the base style does not serve (title styles on the first, last and section shots). Guests are accepted strongest
first while `guestProblems` stays clean, with shot lengths estimated from the words, so the format's caps hold.

- `vp explainer style <slug> --suggest`: for a video (its brief, picked topic and shots.json if there is one).
- `vp styles` lists the library by shelf; `vp styles suggest "<what the video is about>"` works without a video.
- Studio › **Library** › Styles (next to Formats, Hosts and Voices): cards on shelves, each with its 5 s loop (plays when on screen, muted) or
  the palette until a preview exists, "Best for", and chips for Whole video / Guest scene / Titles and Needs images.
  "What's your video about?" marks the best base styles and good guests with the reason. A style's page shows its
  essence, camera table, transitions, bridges, signatures, sound, pitfalls and style.md. Read-only.
- Server: `GET /api/styles`, `GET /api/styles/<id>` (style.json + style.md), `GET /api/styles/<id>/file?p=<file>`
  (images and clips inside that style's folder only), `POST /api/styles/suggest {topic}`.
