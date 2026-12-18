# Styles and formats

Every video is a **style** times a **format**, plus the channel and the story.

| Layer | Says | Lives in |
|---|---|---|
| Style | How it looks, moves and sounds | `templates/styles/<id>/style.json` + `style.md` (+ `kit/`, `project/` for code-drawn styles) |
| Format | What the video does, in what order, at what pace | `templates/formats/<id>/format.json` + `format.md` |
| Channel | Brand, voice, language, fonts | the channel repo |
| Story | This video's script and shots | `videos/<slug>/` |

A style never holds a story, sections or pacing. A format never holds a colour, font or character.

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
  the new style does not repeat an old one. Then it goes essence → render mode → palette and fonts → camera grammar and
  feel → transitions → uses and bridges → signatures → sound, variation and pitfalls → family, bestFor and needs →
  proof → audit. Each signature becomes a scene request to design-studio, which owns all drawing code.
- **From a video**: starts from a channel's example-video study (`vp style add`, in `style/<id>/`). It fills every field
  from what the video does and borrows techniques, never identity.
- **Audit**: the look review plus the file audit below. The look is 70% of the score: Claude scores frames from the
  current kit by eye per area (finish, hero, composition, type, colour, motion), next to a reference first (the
  channel's example-video study, else the frame or film the style was learned from, else the closest library style),
  and records it in style.json `review` with `vp styles audit <id> --review`. Complete files lift the look by 1 point
  at most, and a style nobody has reviewed scores 6 at most, so a full spec never reads as a finished look.

Commands:
- `vp styles new <id> [--from-study <channel>/style/<study-id>] [--like <id>]` scaffolds `templates/styles/<id>/`.
  The `style.json` parses, with TODO markers. The `style.md` has the standard sections: Order, The look, Motion, Library
  scenes, As a guest scene, Hard rules, Pitfalls. `--from-study` copies the study's length, words a minute, measured
  pace and the colours sampled from each contact sheet into notes. `--like` starts from an existing style's grammar,
  with every sentence marked for rewriting. The command refuses an id that exists or is an old alias.
- `vp styles audit [<id> | --all] [--json]` runs `src/styles/audit.ts` (browser-safe). `--all` prints a table: look,
  files, overall and the first fix per style.
- `vp styles audit <id> --review <0-10> --areas finish=N,hero=N,composition=N,type=N,colour=N,motion=N --against
  reference|essence [--ref "<what it was, in plain words>"] [--note "<frame: fix>"]...` records the look review in
  style.json `review` {score, areas, against, reference, at, notes (at most 3)} and prints the new audit. An outside
  reference is recorded only as `outside`.

**Overall = 0.7 x look + 0.3 x files**, and at most look + 1 (complete files never carry a weak look). No review: 6 at
most. TODO left: 6 at most. The "Finished look" category leads the fix list whenever the look is the biggest loss.

The **files** score is 0-10 from eight weighted categories, and each finding says what to change:

| Category | Weight | Checks |
|---|---|---|
| Completeness | 15 | fonts for 3 scripts, palette of 4+, variation of 4+, 2-4 signatures with `fits`, bridges for a guest, 2+ transitions, 3+ pitfalls, ambience, style.md sections, no TODO |
| Camera and feel | 10 | all 10 intents, 4+ different moves, hits only on punchline, section or reveal (2 at most), still count and compare, quiet breath, `feel.hold` and notes on speed |
| Visual standard | 10 | no label or text size under 40 px (credits exempt), meaningful lines 6 px or more (8-12 best; hairlines count, only texture is exempt), one `accent` with one meaning, maxSpeed 0.05-0.3, nothing off screen, even camera rate (`feel.zoom`), holds of 1.5 s or more |
| Proof | 15 | preview clip and poster on disk, a library link, a clip for each library scene, every signature shown by a clip (ids share a word) or by the demo film's shot list, and a demo film (`## Demo film` in style.md with times, render under `demo/`) |
| Depth | 25 | camera answers that give a number or limit and say what the move expresses; signatures as timed recipes (first, next, last, with seconds or the word they land on); pitfalls written "failure: fix"; 3+ numbers in the motion notes; sound that says what lands on what and a mix rule; text sizes per role; a role in "The look" for every colour; what the style is not |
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
- The format caps guests (`guests`): at most 3 guest styles, at most 30% of the runtime, each guest run at least 4 s.
  Title styles (openers, chapter cards, end cards) are exempt on the first, last and section shots.
- `vp explainer check <slug>` reports guest problems once shots.json has guests.

## Library scenes

The video kit (design-studio `packages/video/src/video-core/styles`, published as `@studio/video-core/styles` from 0.11.0) draws 24 styles with two signature scenes each. From 0.12.0 every library scene carries its style's finish (grain, paper, light, glow, a slow camera drift) and takes `props.hero`, a real or generated picture of the shot's object that the scene grades to the style (thermal, hologram, blueprint...). A shot uses one with `library`:

```json
{"id": "s04", "line": "...", "intent": "count", "style": "chart-story", "scene": "s04-bars",
 "library": {"scene": "chart-story/bar-build", "props": {"title": "Chips shipped", "items": ["2022", "2023", "2024"], "values": [34, 58, 97], "label": "millions"}}}
```

`vp scenes setup --kit` adds `src/library.tsx` (one composition, `StyleScene`) to the channel's scenes project and copies the kit fonts into `public/`. `vp explainer scenes` renders a library shot through `StyleScene` with its `props`, into `scenes/<scene>/` like any other scene. `scene` names the frames folder, so give each shot its own. The scene ids, what each one fits, its intents and its length are in the kit's `SCENE_CATALOG`. The scenes' built-in text is only a demo: pass the video's own words and checked numbers.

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
- Studio › **Styles** (next to Templates): cards on shelves, each with its 5 s loop (plays when on screen, muted) or
  the palette until a preview exists, "Best for", and chips for Whole video / Guest scene / Titles and Needs images.
  "What's your video about?" marks the best base styles and good guests with the reason. A style's page shows its
  essence, camera table, transitions, bridges, signatures, sound, pitfalls and style.md. Read-only.
- Server: `GET /api/styles`, `GET /api/styles/<id>` (style.json + style.md), `GET /api/styles/<id>/file?p=<file>`
  (images and clips inside that style's folder only), `POST /api/styles/suggest {topic}`.
