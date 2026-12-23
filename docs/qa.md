# vp qa: automatic checks on a render

`vp qa` looks at a rendered video and its storyboard and lists what is wrong, with the time and the scene. Run it
before every upload; the studio's QA panel shows the same report.

```sh
vp qa <slug>                    # every language; the mastered file if `vp master` made one, else the final render
vp qa <slug> --lang te --draft  # the 720p draft render
vp qa <slug> --short            # a vertical YouTube Short (Shorts safe area, 3-minute limit)
vp qa <slug> --only text,captions   # some checks; --skip a,b for the opposite
vp qa --file any.mp4            # a file without a storyboard: spec, picture and sound only
vp qa <slug> --json             # the report on stdout; --info also prints info findings
```

Exit code 1 when any finding is an **error** (it blocks upload). **Warnings** need a look; **info** is context.

## What it checks

| Check (`id`) | Finds | Severity | How |
|---|---|---|---|
| `spec` | not MP4, moov at the end, not H.264 / 4:2:0 / progressive, odd frame rate, not 16:9 or 9:16, under 1080p, no audio, not AAC/Opus 48 kHz, low bitrates (info), a Short over 3 min or not vertical | error: no audio, interlaced, Short rules | ffprobe + MP4 box order, against [YouTube's upload settings](https://support.google.com/youtube/answer/1722171) |
| `freshness` | the video is older than the storyboard or voice: length differs, scenes changed or gone | error | file length vs today's plan; `plan.json` saved at render vs today's plan |
| `blank` | black or one-colour frames for `qa.blankMinS` (0.5 s) or more | error if black ≥ 1 s | ffmpeg `signalstats` on 160×90 frames, 5 per second |
| `frozen` | every frozen stretch and beat gap over the standard (`standard.pace`), not just the worst | error (final) / warn (draft) for frozen; warn for gaps | `motion_bench.py --runs` (the standard's own method) |
| `audio` | a silent track, silences over `qa.silenceMaxS` (3 s), a scene whose narration is not audible, narration with no voice file | error for silent / missing voice | EBU R128 momentary loudness every 0.1 s |
| `loudness` | integrated loudness off `-14 LUFS ± qa.loudnessToleranceLU`, true peak over -1 dBTP, a scene's voice 4 LU off the others | error (final) / warn (draft) | ffmpeg `ebur128`; targets from `src/audio/mix.ts LEVELS.master` (same as `vp master`) |
| `captions` | no `.srt`, an `.srt` that no longer matches the voice, captions faster than `qa.captionMaxCps` (22 chars/s), word timings that drift from the real voice | error: stale/missing (final), drift over 2× `qa.captionDriftS` | SRT vs `toSrt(plan)`; phrase starts in each voice file (silencedetect) vs phrase starts in the word timings |
| `text` | text cut by the frame, clipped by its box, overflowing its element, outside the safe area, on top of other text | error: off frame / clipped | renders a few frames per scene in Chrome with a probe that measures every visible text box (below) |

Captions sync is checked only where timings are real (provider, aligner); estimated timing (draft voice) is noted
as info.

## How text is measured

`vp qa` renders `qa.textSamplesPerScene` (4) frames per scene: the settled end, just after markers (when new words
land) and the middle. The composition gets `qa: true` in its props, which mounts `QaProbe`
(`src/render/qa-probe.tsx`): after fonts load it walks the DOM, takes every visible text node's boxes (opacity over
5%), finds the nearest ancestor that hides overflow, and logs one `[vp-qa] {json}` line that the CLI reads.
Measurements are in composition pixels and include transforms (the camera push), so text that the push moves off
the frame is caught. A still of each problem frame is kept in `out/<slug>/<lang>/frames/` and the finding has a
`box` (shares of the frame) for an overlay.

Decoration that may bleed on purpose: put `data-vp-qa="ignore"` on it or an ancestor.

Not measured: text drawn into canvas or WebGL (maps, 3D labels), and missing glyphs (a font without Telugu shows
boxes but measures fine). Check those on the contact sheet (`vp explainer sheet`).

## Safe areas

| Profile | Top | Bottom | Left | Right | Source |
|---|---|---|---|---|---|
| long (16:9) | 7% | 7% | 5% | 5% | standard rule 7 |
| short (9:16) | 12% | 25% | 6% | 14% | creator guides, Dec 2026 (YouTube publishes no numbers): clear of the top bar, the title/caption block and the action buttons. Unsure; tune if the app changes |

## Channel settings (`channel.yaml`)

Every key is optional; omitted keys take the platform default (`DEFAULT_QA` in `src/schema/channel.ts`).

```yaml
qa:
  skip: [captions]           # checks off for this channel
  blankMinS: 0.5
  silenceMaxS: 3
  loudnessToleranceLU: 1
  captionDriftS: 0.25
  captionMaxCps: 22
  textSamplesPerScene: 4
  safeArea:
    short: {top: 0.12, bottom: 0.25, left: 0.06, right: 0.14}
```

Pace limits come from `standard.pace` (docs/standard.md), loudness targets from the mastering levels: one number,
one place.

## The report

`out/<slug>/<lang>/qa.json` (`qa-draft.json` for drafts; `<file>.qa.json` for `--file`). Type: `QaReport` in
`src/qa/report.ts`. Version 1:

```jsonc
{
  "version": 1, "ok": false, "slug": "hello", "lang": "en", "file": "out/hello/en/hello-en.master.mp4",
  "mode": "final", "profile": "long", "durationS": 312.4,
  "counts": {"error": 1, "warn": 3, "info": 2},
  "checks": [{"id": "spec", "title": "YouTube upload spec", "status": "pass"}],   // pass | warn | fail | skipped (+ note)
  "timings": {"probe": 80, "text": 41200},                                       // ms per measurement
  "scenes": [{"id": "hook", "time": 0, "end": 6.2, "counts": {"error": 1, "warn": 0, "info": 0}}],
  "findings": [{
    "id": "text:off-frame:hook:supercalifragilistic",   // stable across runs: check:kind:scene:subject
    "check": "text", "severity": "error", "scene": "hook", "time": 3.7,
    "msg": "text runs off the frame: \"…\"", "fix": "shorten the line or let it wrap (long hi/te lines)",
    "frame": "frames/hook-112.jpg", "box": [-0.006, 0.364, 1.011, 0.126]
  }]
}
```

## Add a check

1. `src/qa/checks/<id>.ts`: `export const myCheck = defineCheck({id, title, needs: ['probe'], run: (m, ctx) => findings})`.
   `run` is pure: measurements and context in, findings out (use `finding()` from `src/qa/util.ts` for stable ids
   and scene lookup). Return a string to report the check as skipped with that reason.
2. Add it to `CHECKS` in `src/qa/index.ts`.
3. A new measurement: add a field to `Measurements` (`src/qa/types.ts`) and a measurer in `cli/qa-measure.ts`; call
   it in `qaVideo` (`cli/qa.ts`). It runs only when an enabled check needs it.
4. Test it with synthetic measurements in `test/qa.test.ts`; measurers that call ffmpeg go in `test/qa-media.test.ts`.

Other platform tools can call `qaVideo()` from `cli/qa.ts` directly (for example on a cut Short with `profile: 'short'`).

## Try it

`examples/minimal/videos/qa-broken` is broken on purpose (a late title, a word too long for the frame):

```sh
node cli/vp.mjs --channel examples/minimal render qa-broken --allow-below-standard
node cli/vp.mjs --channel examples/minimal qa qa-broken
```
