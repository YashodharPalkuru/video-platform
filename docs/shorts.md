# Shorts: `vp shorts`

Cuts vertical Shorts out of a long video. It does not crop: it rebuilds the picked scenes as a new 1080x1920
storyboard, so the channel's components lay themselves out for the tall frame, and every other `vp` command
(validate, stills, render, check) works on the result.

```sh
vp shorts <video> --dry                 # list picks and scores, write nothing
vp shorts <video>                       # write short storyboards + shorts.json
vp shorts <video> --stills              # + review frames, contact sheet, first frame per language
vp shorts <video> --render [--draft]    # + MP4 and SRT per language
        [--count 3] [--max 60] [--lang en,es] [--allow-below-standard]
```

Run `vp voice <video>` first: cuts use real voice lengths, and the shorts reuse those audio files (no new TTS).

## YouTube limits (checked 11 Dec 2026)

| Rule | Value | Source |
|---|---|---|
| Length | up to 3 minutes (uploads since 15 Oct 2024) | [YouTube Help 15424877](https://support.google.com/youtube/answer/15424877) |
| Aspect | square or vertical | same |
| Copyright | a Short over 1 minute with any active Content ID claim is blocked worldwide | same |

So the default limit is 60 s (`shorts.maxSeconds`, up to 180).

## How it picks

A candidate is a run of consecutive scenes, `minSeconds`..`maxSeconds` long in **every** language (translations run
longer). Scenes in `shorts.avoid`, scenes with `vertical.skip`, components with `skip` and sections in
`sections.avoid` are never used. Each candidate is scored, and every point has a reason (shown in the output,
`shorts.json` and the studio panel):

| Signal | Points |
|---|---|
| First line is a question / has a number / says "you" / is short (<= 12 words) | +15 / +10 / +8 / +7 |
| Starts the video, or a section; section in `sections.prefer` | +8, +10; +10 |
| First word continues an earlier line ("so", "and", "this"...) | -30 |
| Refers back ("as we saw", "remember"...) | -12 each |
| Ends where its section ends; on a full sentence (else -10) | +10; +5 |
| Length in `targetSeconds` (falls off outside) | up to +15 |
| Crosses sections | -6 per extra |
| Has a number; two or more kinds of visual | +4; +4 |

Picks never overlap. `storyboard.shorts.picks` (`{from, to, title?}`) always come first, in order. Word lists are
built in for English; add other languages in `channel.yaml shorts.language.<lang>` (`direct`, `dangling`,
`backRefs`). Without lists a language still scores on punctuation, numbers, length and structure.

## What changes in the short

- Frame `shorts.width` x `shorts.height`. Kits that size from the frame (design-studio video-core does) re-lay out:
  vertical content sits between the Shorts top bar (15%) and the caption band above the bottom UI (33%).
- `shorts.components.<Name>`: `use` another component and/or merge `props` in vertical; `skip` to keep it out.
  A scene's own `vertical: {component?, props?, skip?}` wins over the channel's.
- First scene: no lead-in silence, hard cut, entrance times (`at`, `...At`) set to 0 and `motion.preroll`
  (`shorts.preroll`, default 1 s) so frame 0 already shows the hook. Voice starts on frame 0.
- Burned-in captions in `shorts.captions` style (passed to the channel's `Caption` as `style`; `false` for none).
- Optional silent end card: `shorts.endCard` (`component`, `props`, `text`, `seconds`). `$text.title` is the long
  video's title. Off by default: Shorts loop, and a card at the end shows on every loop.
- Working title: the pick's title, else the first spoken sentence, else the long video's title.

## Files

| Path (from the channel root) | What |
|---|---|
| `videos/<slug>/shorts/<slug>-short-<n>.json` | short storyboards (`meta.derivedFrom` names the source) |
| `videos/<slug>/shorts/shorts.json` | manifest: picks, seconds per language, score + reasons, warnings, outputs, next-best runs |
| `public/voice/<slug>-short-<n>/<lang>/manifest.json` | the long video's voice entries for those scenes |
| `out/<slug>-short-<n>/<lang>/` | stills, `first-frame.png`, contact sheet, MP4, SRT, standard scores |

Re-running rewrites all of these; storyboards from an earlier run with more shorts are removed. Edit the long
video (or its `shorts` hints), not the short storyboards.

## channel.yaml

```yaml
shorts:                      # every key optional
  count: 3
  maxSeconds: 60
  minSeconds: 15
  targetSeconds: [25, 50]
  captions: karaoke          # or build, standard, false
  preroll: 1
  endCard:
    component: Title
    props: {kicker: "$text.cta", text: "$text.title"}
    text: {cta: {en: "FULL VIDEO ON THE CHANNEL"}}
    seconds: 2.5
  components:
    CompareTable: {use: StackedCompare}
    Map3D: {skip: true}
  sections: {prefer: [cold_open], avoid: [sponsor]}
  language:
    hi: {dangling: ["तो", "और"], direct: ["आप"]}
```

Renderer side: pass `Caption` to `createVideoRoot` (`captionsInSeconds(Captions)` for kits that take seconds).

## Review

`vp studio` shows a Shorts tab per video (`src/studio/extensions/shorts.ts`): picks with reasons, players, first
frames, contact sheets, next-best runs, and buttons for the commands above.

## Limits

- The picker reads narration and structure, not pictures. A scene that needs the previous scene's picture to make
  sense will not be caught; use `shorts.avoid` or `vertical.skip`.
- Final renders are held to the same visual standard as long videos (`docs/standard.md`). Its framing limits were
  set on 16:9 videos; a vertical profile is not defined yet.
