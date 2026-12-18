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

## Commands
- `vp explainer style <slug> [--use <id>] [--update]`: list styles, or pick one. Picking copies style.json + style.md
  into the video, sets the explainer format when the video has none, and for a code-drawn style copies its kit into
  the channel's scenes project (`src/styles/<id>`; channels set up earlier keep `src/formats/<id>`).
- `vp explainer format <slug> [--use <id>]`: list formats, or pick one. `--use comic` (a style id) still works and
  picks the style, for the studio's existing pick card.

## Adding a style
1. Make `templates/styles/<id>/` with `style.json` (folder name = id) and `style.md` (how Claude makes it).
2. Prove the look with 3 still frames before any animation, then a 15-30 s demo.
3. `npm test` checks it parses and answers every intent.

## Guest scenes
A video has one base style (style.json). Any shot can borrow another style for that scene only: `"style": "<id>"` in
shots.json, with an `"intent"` so the guest's camera grammar picks the move.

- A style says where it can be used (`uses`: video, scene, title), how it enters and leaves another style's video
  (`bridges`), and its ready-made moments (`signatures`, each with the content it fits).
- The format caps guests (`guests`): at most 3 guest styles, at most 30% of the runtime, each guest run at least 4 s.
  Title styles (openers, chapter cards, end cards) are exempt on the first, last and section shots.
- `vp explainer check <slug>` reports guest problems once shots.json has guests.

## Library scenes

The video kit (design-studio `packages/video/src/video-core/styles`, published as `@studio/video-core/styles` from 0.11.0) draws 24 styles with two signature scenes each. A shot uses one with `library`:

```json
{"id": "s04", "line": "...", "intent": "count", "style": "data-story", "scene": "s04-bars",
 "library": {"scene": "chart-story/bar-build", "props": {"title": "Chips shipped", "items": ["2022", "2023", "2024"], "values": [34, 58, 97], "label": "millions"}}}
```

`vp scenes setup --kit` adds `src/library.tsx` (one composition, `StyleScene`) to the channel's scenes project and copies the kit fonts into `public/`. `vp explainer scenes` renders a library shot through `StyleScene` with its `props`, into `scenes/<scene>/` like any other scene. `scene` names the frames folder, so give each shot its own. The scene ids, what each one fits, its intents and its length are in the kit's `SCENE_CATALOG`. The scenes' built-in text is only a demo: pass the video's own words and checked numbers.
